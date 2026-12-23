"""Accounts, login sessions and per-trip member lists.

- People sign in with Google. The page gets a Google-signed ID token and sends it to `/api/auth/google`; the backend
  checks it (signature, audience, issuer, expiry, verified email) and gives back its own login token, which the page
  sends as `Authorization: Bearer <token>`. One login works for every trip on this server.
- Or, without Google, with a personal invite link: it works once, and the person only types their name. Their account
  (id `l:...`, no email) is reached again only through a new link made for that member, by an owner or by themselves.
- Accounts and sessions live in `DATA/auth/` (`users.json`, `sessions.json`); only a SHA-256 hash of each login token
  is stored.
- Each trip keeps its own member list in `<trip data>/members.json`: who is a member and with what role (`owner` or
  `member`), emails added ahead of time (they join on their first sign-in), and invite links (stored
  hashed; open links' tokens are in `invite_tokens.json` beside it, which the backup skips).
"""

import hashlib
import hmac
import re
import secrets
import time
from pathlib import Path

from atomic import read_json, write_json

SESSION_DAYS = 90
ROLES = ("owner", "member")
EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$")
MAX_MEMBERS = 50
MAX_INVITES = 50
LINK_UID = "l:"  # accounts made from a personal invite link; Google's are "g:"


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _read(path: Path, default):
    data = read_json(path, default)
    return data if isinstance(data, type(default)) else default


def _write(path: Path, obj) -> None:
    write_json(path, obj, private=True)


def norm_email(email: str | None) -> str:
    return (email or "").strip().lower()


def valid_email(email: str) -> bool:
    return bool(EMAIL_RE.fullmatch(email))


def is_link_user(uid: str | None) -> bool:
    return (uid or "").startswith(LINK_UID)


def clean_name(name: str) -> str:
    """A name as typed: control and invisible characters out, runs of spaces to one, at most 24 characters."""
    return " ".join("".join(c if c.isprintable() else " " for c in name or "").split())[:24].strip()


def public_user(u: dict | None) -> dict | None:
    if not u:
        return None
    return {k: u.get(k, "") for k in ("id", "email", "name", "given", "picture")}


_google_transport = None


def verify_google(credential: str, client_id: str) -> dict:
    """Check a Google Identity Services ID token (signature, audience, issuer, expiry) and return its claims. Raises
    ValueError when it isn't valid."""
    global _google_transport
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token

    if _google_transport is None:  # one HTTP session, so Google's signing keys are fetched once and reused
        _google_transport = google_requests.Request()
    info = id_token.verify_oauth2_token(credential, _google_transport, client_id)
    if not info.get("email_verified") or not info.get("email") or not info.get("sub"):
        raise ValueError("email not verified")
    return info


class Accounts:
    """Users and their login sessions, shared by every trip on this server."""

    def __init__(self, data_dir: Path):
        self.dir = data_dir / "auth"
        self.users_file = self.dir / "users.json"
        self.sessions_file = self.dir / "sessions.json"
        self.users: dict = _read(self.users_file, {})
        self.sessions: dict = _read(self.sessions_file, {})
        self._prune()

    def _save_users(self) -> None:
        _write(self.users_file, self.users)

    def _save_sessions(self) -> None:
        _write(self.sessions_file, self.sessions)

    def _prune(self) -> None:
        now = time.time()
        dead = [k for k, s in self.sessions.items() if not isinstance(s, dict) or s.get("exp", 0) < now]
        for k in dead:
            self.sessions.pop(k, None)
        if dead:
            self._save_sessions()

    def upsert(self, uid: str, email: str, name: str = "", given: str = "", picture: str = "") -> dict:
        now = int(time.time())
        u = dict(self.users.get(uid) or {"id": uid, "created": now})
        u.update(
            email=norm_email(email),
            name=(name or "").strip()[:60],
            given=(given or "").strip()[:40],
            picture=picture[:600] if (picture or "").startswith("https://") else "",
            seen=now,
        )
        self.users[uid] = u
        self._save_users()
        return u

    def get(self, uid: str) -> dict | None:
        return self.users.get(uid)

    def start_session(self, uid: str) -> str:
        self._prune()
        token = secrets.token_urlsafe(32)
        now = int(time.time())
        self.sessions[_hash(token)] = {"uid": uid, "created": now, "exp": now + SESSION_DAYS * 86400}
        self._save_sessions()
        return token

    def session_user(self, token: str) -> dict | None:
        if not token:
            return None
        s = self.sessions.get(_hash(token))
        now = int(time.time())
        if not s or s.get("exp", 0) < now:
            return None
        u = self.users.get(s.get("uid", ""))
        if not u:
            return None
        # Sliding expiry: renewed at most once a day, so a busy page doesn't rewrite the file on every request.
        if s["exp"] - now < (SESSION_DAYS - 1) * 86400:
            s["exp"] = now + SESSION_DAYS * 86400
            self._save_sessions()
        return u

    def delete(self, uid: str) -> None:
        """Remove an account and sign it out everywhere."""
        self.sessions = {k: s for k, s in self.sessions.items() if s.get("uid") != uid}
        self._save_sessions()
        if self.users.pop(uid, None) is not None:
            self._save_users()

    def end_session(self, token: str) -> None:
        if self.sessions.pop(_hash(token or ""), None) is not None:
            self._save_sessions()


class Members:
    """One trip's member list and invite links (`members.json` in the trip's data folder)."""

    def __init__(self, path: Path):
        self.path = path
        self.tokens_file = path.with_name("invite_tokens.json")
        self._cache: tuple[int, dict] | None = None

    def tokens(self) -> dict:
        """Open links' tokens by hash, so an owner can copy a link again. Kept out of members.json, which is backed up."""
        t = _read(self.tokens_file, {})
        return t if isinstance(t, dict) else {}

    def load(self) -> dict:
        try:
            mt = self.path.stat().st_mtime_ns
        except FileNotFoundError:
            return {"members": [], "invites": []}
        if self._cache and self._cache[0] == mt:
            return self._cache[1]
        raw = _read(self.path, {})
        data = {
            "members": [m for m in raw.get("members", []) if isinstance(m, dict) and m.get("role") in ROLES],
            "invites": [i for i in raw.get("invites", []) if isinstance(i, dict)],
        }
        self._cache = (mt, data)
        return data

    def save(self, data: dict) -> None:
        now = time.time()
        data["invites"] = [i for i in data.get("invites", []) if i.get("exp", 0) > now and i.get("left", 0) > 0][-MAX_INVITES:]
        _write(self.path, data)
        self._cache = None
        tokens, still = self.tokens(), {i.get("hash") for i in data["invites"]}
        if tokens.keys() - still:
            _write(self.tokens_file, {h: t for h, t in tokens.items() if h in still})

    def entry(self, user: dict | None) -> dict | None:
        """The member entry for this signed-in user. An entry added by email (no account yet) is claimed on first match."""
        if not user:
            return None
        data = self.load()
        for m in data["members"]:
            if m.get("uid") == user["id"]:
                return m
        email = user.get("email") or ""
        for m in data["members"]:
            if not m.get("uid") and email and norm_email(m.get("email")) == email:
                m["uid"] = user["id"]
                m["joined"] = int(time.time())
                self.save(data)
                return m
        return None

    def lists(self, uid: str, email: str) -> bool:
        """Whether this person is on the list: by their account, or by an email added ahead of time."""
        email = norm_email(email)
        return any(m.get("uid") == uid or (email and norm_email(m.get("email")) == email) for m in self.load()["members"])

    def find_invite(self, token: str) -> dict | None:
        """The invite this link's token belongs to, if it can still be used."""
        h, now = _hash(token or ""), time.time()
        return next((i for i in self.load()["invites"]
                     if hmac_eq(i.get("hash", ""), h) and i.get("exp", 0) > now and i.get("left", 0) > 0), None)

    def invite_open(self, token: str) -> bool:
        """Whether an invite link can still bring someone new onto the trip."""
        inv = self.find_invite(token)
        return bool(inv and not inv.get("uid"))

    def use_invite(self, inv: dict, data: dict | None = None) -> None:
        """Count one use of the invite and save, along with any member just added to `data`."""
        data = data or self.load()
        for i in data["invites"]:
            if i.get("hash") == inv["hash"]:
                i["left"] = i.get("left", 1) - 1
        self.save(data)

    def role_of(self, user: dict | None) -> str | None:
        m = self.entry(user)
        return m["role"] if m else None

    def display_name(self, user: dict | None) -> str:
        if not user:
            return ""
        m = self.entry(user) or {}
        return (m.get("name") or user.get("given") or user.get("name") or user.get("email", "").split("@")[0])[:24]

    def _find_key(self, data: dict, key: str) -> dict | None:
        k = (key or "").strip()
        if not k:  # people who joined by link have no email, so an empty key would match them
            return None
        return next((m for m in data["members"] if m.get("uid") == k or norm_email(m.get("email")) == norm_email(k)), None)

    def listing(self, accounts: Accounts) -> dict:
        data = self.load()
        now = time.time()
        out = []
        for m in data["members"]:
            u = accounts.get(m["uid"]) if m.get("uid") else None
            out.append({
                "key": m.get("uid") or norm_email(m.get("email")),
                "email": norm_email(m.get("email")) or (u or {}).get("email", ""),
                "role": m["role"],
                "name": m.get("name", ""),
                "ledgerName": m.get("ledgerName", ""),
                "joined": bool(m.get("uid")),
                "account": public_user(u),
                "link": is_link_user(m.get("uid")),
            })
        tokens = self.tokens()
        invites = [{"id": i["hash"][:10], "token": tokens.get(i["hash"], ""), "role": i.get("role", "member"), "exp": i.get("exp"), "left": i.get("left", 0),
                    "name": i.get("name", ""), "personal": bool(i.get("personal")), "uid": i.get("uid", "")}
                   for i in data["invites"] if i.get("exp", 0) > now and i.get("left", 0) > 0]
        return {"members": out, "invites": invites}

    def owners(self, data: dict | None = None) -> int:
        return sum(1 for m in (data or self.load())["members"] if m["role"] == "owner")

    def add(self, email: str, role: str = "member", by: str = "") -> dict:
        email = norm_email(email)
        if not valid_email(email):
            raise ValueError("邮箱格式不对。")
        if role not in ROLES:
            raise ValueError("角色只能是 owner 或 member。")
        data = self.load()
        m = self._find_key(data, email)
        if m:
            m["role"] = role
        else:
            if len(data["members"]) >= MAX_MEMBERS:
                raise ValueError(f"最多 {MAX_MEMBERS} 个成员。")
            m = {"email": email, "role": role, "added": int(time.time()), **({"by": by} if by else {})}
            data["members"].append(m)
        self.save(data)
        return m

    def update(self, key: str, role: str | None = None, name: str | None = None, ledger_name: str | None = None) -> dict:
        data = self.load()
        m = self._find_key(data, key)
        if not m:
            raise LookupError("没有这个成员。")
        if role is not None:
            if role not in ROLES:
                raise ValueError("角色只能是 owner 或 member。")
            if m["role"] == "owner" and role != "owner" and self.owners(data) <= 1:
                raise ValueError("至少要留一个管理员（owner）。")
            m["role"] = role
        if name is not None:
            m["name"] = name.strip()[:24]
        if ledger_name is not None:
            m["ledgerName"] = ledger_name.strip()[:24]
        self.save(data)
        return m

    def remove(self, key: str) -> dict:
        data = self.load()
        m = self._find_key(data, key)
        if not m:
            raise LookupError("没有这个成员。")
        if m["role"] == "owner" and self.owners(data) <= 1:
            raise ValueError("至少要留一个管理员（owner）。")
        data["members"] = [x for x in data["members"] if x is not m]
        if m.get("uid"):  # a link that signs back in as them goes too
            data["invites"] = [i for i in data["invites"] if i.get("uid") != m["uid"]]
        self.save(data)
        return m

    def create_invite(self, role: str = "member", by: str = "", days: int = 14, uses: int = 10,
                      personal: bool = False, name: str = "", uid: str = "", reuse: bool = False) -> str:
        """An invite link's token. `personal`: for one person, who may join by typing a name instead of using Google.
        `uid`: signs back in as that member (who joined by link) and brings nobody new. Both work once.
        `reuse`: gives the open group link, or this person's open link, again and restarts its time and uses."""
        if personal or uid:
            role, uses = "member", 1
        if role not in ROLES:
            raise ValueError("角色只能是 owner 或 member。")
        data, name = self.load(), clean_name(name)
        exp, left = int(time.time()) + max(1, min(days, 90)) * 86400, max(1, min(uses, 50))
        if reuse and (name or not personal):
            tokens = self.tokens()
            for i in data["invites"]:
                if (i.get("hash") in tokens and i.get("exp", 0) > time.time() and i.get("left", 0) > 0 and not i.get("uid")
                        and bool(i.get("personal")) == personal and i.get("role") == role
                        and i.get("name", "").casefold() == name.casefold()):
                    i.update(exp=exp, left=left)
                    self.save(data)
                    return tokens[i["hash"]]
        token = secrets.token_urlsafe(18)
        if uid:  # one open link per member: a new one replaces the last
            data["invites"] = [i for i in data["invites"] if i.get("uid") != uid]
        data["invites"].append({
            "hash": _hash(token), "role": role, "by": by, "created": int(time.time()),
            "exp": exp, "left": left,
            **({"personal": True} if personal else {}), **({"name": name} if name else {}), **({"uid": uid} if uid else {}),
        })
        self.save(data)
        if not uid:
            _write(self.tokens_file, {**self.tokens(), _hash(token): token})
        return token

    def cancel_invite(self, invite_id: str) -> None:
        data = self.load()
        left = [i for i in data["invites"] if i.get("hash", "")[:10] != invite_id]
        if len(left) == len(data["invites"]):
            raise LookupError("这个链接已经用过或取消了。")
        data["invites"] = left
        self.save(data)

    def join_by_link(self, inv: dict, uid: str) -> None:
        """Add the new account made from a personal invite, and use the invite up."""
        data = self.load()
        if len(data["members"]) >= MAX_MEMBERS:
            raise ValueError(f"最多 {MAX_MEMBERS} 个成员。")
        now = int(time.time())
        data["members"].append({"email": "", "uid": uid, "role": "member", "added": now, "joined": now,
                                "by": "invite:" + inv["hash"][:10]})
        self.use_invite(inv, data)

    def accept_invite(self, token: str, user: dict) -> str:
        """Add the signed-in user with the invite's role. Someone already in the trip keeps their role and the
        invite isn't used up. Raises LookupError for an unknown, used-up or expired invite."""
        existing = self.entry(user)  # first: people reopen the same link from the chat long after it was used
        if existing:
            return existing["role"]
        inv = self.find_invite(token)
        if not inv:
            raise LookupError("邀请链接已失效。")
        if inv.get("uid"):
            raise ValueError("这个链接是给另一位成员的，先退出登录再打开它。")
        data = self.load()
        if len(data["members"]) >= MAX_MEMBERS:
            raise ValueError(f"最多 {MAX_MEMBERS} 个成员。")
        data["members"].append({"email": user.get("email", ""), "uid": user["id"], "role": inv.get("role", "member"),
                                "added": int(time.time()), "joined": int(time.time()), "by": "invite:" + inv["hash"][:10]})
        self.use_invite(inv, data)
        return inv.get("role", "member")


def hmac_eq(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode(), b.encode())


def bearer(authorization: str | None) -> str:
    a = (authorization or "").strip()
    return a[7:].strip() if a[:7].lower() == "bearer " else ""
