"""Backend for the trip planner: live plans, the chat assistant, shared expense ledgers and private booking files.

Every trip lives in its own folder, `DATA/trips/<slug>/` (plan history, ledger, vault, member list, place caches), and
its API is under `/t/<slug>/api/...`. Two server-wide routes sit at the root: `/api/health` and `/api/trips`. Accounts
and login sessions are shared by all trips (`DATA/auth/`, see auth.py).

Access: anyone may read a `public-itinerary` trip's itinerary. Members sign in with Google or a personal invite link and are on the trip's
member list as `owner` or `member`; only they see bookings, files, the ledger and the assistant.
"""

import asyncio
import base64
import gzip
import hashlib
import hmac
import json
import math
import os
import re
import secrets
import time
import unicodedata
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path
from typing import Annotated, Any
from zoneinfo import ZoneInfo

import anthropic
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from atomic import read_json, write_bytes, write_json
from auth import LINK_UID, MAX_MEMBERS, Accounts, Members, bearer, clean_name, is_link_user, norm_email, public_user, verify_google
from plan import Plan, PlanError

load_dotenv(Path(__file__).with_name(".env"))  # settings already in the environment (systemd, a launcher) win

DOCS = Path(__file__).resolve().parent.parent / "docs"
DATA = Path(os.getenv("DATA_DIR") or Path(__file__).with_name("data")).expanduser()
DATA.mkdir(parents=True, exist_ok=True)

SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,39}$")

MODEL = os.getenv("MODEL", "claude-opus-5-5")
EFFORT = os.getenv("EFFORT", "low")
BASE_URL = os.getenv("ANTHROPIC_BASE_URL", "")
LOCAL_AI = bool(re.match(r"https?://(localhost|127\.0\.0\.1)(:|/|$)", BASE_URL))
FALLBACKS = os.getenv("FALLBACKS", "off" if LOCAL_AI else "default")
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "").strip()
# Local testing only: lets /api/auth/dev sign anyone in without Google, from a page on localhost. Never set on a server.
AUTH_DEV_FAKE = os.getenv("AUTH_DEV_FAKE", "").strip() == "1"
if not GOOGLE_CLIENT_ID and not AUTH_DEV_FAKE:
    raise SystemExit("Set GOOGLE_CLIENT_ID (the OAuth web client ID for Google sign-in) in backend/.env.")
if AUTH_DEV_FAKE:
    print("AUTH_DEV_FAKE=1: fake sign-in is on for localhost. Never use this on the Pi.", flush=True)

ALLOWED_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]
DAILY_LIMIT = int(os.getenv("DAILY_LIMIT", "1000"))
GOOGLE_PLACES_KEY = os.getenv("GOOGLE_PLACES_KEY", "").strip()
GOOGLE_PLACES_MONTHLY_CAP = int(os.getenv("GOOGLE_PLACES_MONTHLY_CAP", "995"))
GOOGLE_PLACES_MAX_PHOTOS = int(os.getenv("GOOGLE_PLACES_MAX_PHOTOS", "8"))
# The server's clock for the daily chat cap and the monthly Places cap. A trip's own "homeTz" sets the time the
# assistant is told it is.
SERVER_TZ = ZoneInfo(os.getenv("SERVER_TZ", "UTC"))

if LOCAL_AI:
    print(f"Using the local AI server at {BASE_URL}.", flush=True)
elif not os.getenv("ANTHROPIC_API_KEY"):
    print("Warning: ANTHROPIC_API_KEY is not set in backend/.env; chat requests will fail.", flush=True)
client = anthropic.AsyncAnthropic(api_key=os.getenv("ANTHROPIC_API_KEY") or ("unused" if LOCAL_AI else None))

app = FastAPI(title="Travel planner backend", docs_url=None, redoc_url=None)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization"],
    expose_headers=["X-Raw-Length"],
)


# ---------- Currencies & Formatting ----------

CURRENCIES = (
    "USD", "CAD", "CNY", "EUR", "GBP", "CHF", "JPY", "KRW", "AUD", "NZD",
    "HKD", "SGD", "TWD", "THB", "VND", "MYR", "IDR", "PHP", "INR", "AED",
    "QAR", "ILS", "TRY", "ISK", "NOK", "SEK", "DKK", "PLN", "CZK", "HUF",
    "RON", "BGN", "MXN", "BRL", "ARS", "CLP", "PEN", "COP", "MAD", "ZAR", "EGP",
)
ZERO_DEC_CURS = {"ISK", "JPY", "KRW", "VND", "CLP", "HUF"}
CATEGORIES = ("food", "groceries", "fuel", "transport", "stay", "tickets", "other")
CAT_NAMES = {
    "food": ("吃饭", "Eating out"), "groceries": ("超市", "Groceries"), "fuel": ("油费", "Fuel"),
    "transport": ("交通", "Transport"), "stay": ("住宿", "Lodging"), "tickets": ("门票活动", "Tickets"), "other": ("其他", "Other"),
}

COUNTRY_CUR_MAP = {
    "is": "ISK", "fo": "DKK", "no": "NOK", "se": "SEK", "dk": "DKK", "fi": "EUR", "ee": "EUR", "lv": "EUR", "lt": "EUR",
    "pl": "PLN", "de": "EUR", "fr": "EUR", "it": "EUR", "es": "EUR", "pt": "EUR", "nl": "EUR", "at": "EUR", "gr": "EUR",
    "ch": "CHF", "gb": "GBP", "cz": "CZK", "hu": "HUF", "tr": "TRY", "us": "USD", "ca": "CAD", "mx": "MXN",
    "jp": "JPY", "kr": "KRW", "cn": "CNY", "hk": "HKD", "tw": "TWD", "sg": "SGD", "th": "THB", "vn": "VND", "au": "AUD", "nz": "NZD",
}


def fmt_amount(v: float, cur: str) -> str:
    return f"{v:,.0f} {cur}" if cur in ZERO_DEC_CURS or abs(v) >= 1000 else f"{v:,.2f} {cur}"


# ---------- Trip Rendering & Dynamic Assistant System Prompt ----------

PLACE = re.compile(r"\[\[([\w-]+)\]\]")


def _maps(ll) -> str:
    return f"https://www.google.com/maps/search/?api=1&query={ll[0]}%2C{ll[1]}"


def render_trip(t: dict) -> str:
    """Turn trip.json into plain text the model can read. [[place]] becomes '中文名 (Local name)'."""
    places, countries = t.get("places", {}), t.get("countries", {})
    kinds = t.get("kinds", {})

    def name(pid: str) -> str:
        p = places.get(pid) or countries.get(pid)
        if not p:
            return pid
        zh, local, en = p.get("zh"), p.get("local"), p.get("en")
        others = [x for x in dict.fromkeys([local, en]) if x and x != zh]
        return f"{zh} ({' / '.join(others)})" if zh and others else (zh or local or en or pid)

    def tx(s) -> str:
        return PLACE.sub(lambda m: name(m.group(1)), str(s or ""))

    wk = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
    out = [f"# {t.get('title', 'Trip')} ({t.get('titleEn', '')})"]
    if t.get("eyebrow"):
        out.append(tx(t["eyebrow"]))
    if t.get("lede"):
        out.append(tx(t["lede"]))
    if countries:
        out += ["", "## Countries and time zones"]
        out += [f"- {c.get('zh') or c.get('en') or cid} ({c.get('local', '')} / {c.get('en', '')}): time zone {c.get('tz', 'UTC')}"
                for cid, c in countries.items()]
    if t.get("conditions"):
        out += ["", "## Notes"]
        out += [f"- {tx(c[0])}: {tx(c[1])}" for c in t["conditions"]]
    if t.get("legs"):
        out += ["", "## Route legs (overview)"]
        for leg in t["legs"]:
            out.append(f"### {tx(leg['title'])}: {leg['from']} to {leg['to']}")
            if leg.get("body"):
                out.append(tx(leg["body"]))
            out += [f"- {tx(x)}" for x in leg.get("items", [])]
    seen_story: set[str] = set()

    def place_story(pid: str | None, indent: str = "    ") -> list[str]:
        if not pid or pid in seen_story or pid not in places or not places[pid].get("story"):
            return []
        seen_story.add(pid)
        return [f"{indent}{k} (places/{pid}/story): {tx(v)}" for k, v in places[pid]["story"]]

    def flat(v) -> str:
        if isinstance(v, list):  # keep the structure; drop a dish photo's links and credit
            v = [{k: x for k, x in d.items() if k not in ("img", "page", "by", "lic")} if isinstance(d, dict) else d for d in v]
            return tx(json.dumps(v, ensure_ascii=False))
        return tx(v)

    # the card extras (README "Card extras"), as short labelled lines
    EXTRAS = [("notice", "Check before going"), ("safety", "Safety"), ("hook", "Hook"), ("era", "Timeline"), ("look", "Look for"),
              ("rules", "House rules"), ("slot", "Slot"), ("checkin", "Check-in"), ("meet", "Meet at"), ("incl", "Included"),
              ("bring", "Bring"), ("minAge", "Minimum age"), ("dishes", "Dishes"), ("hours", "Hours Mon-Sun (null closed)"),
              ("order", "How to order"), ("say", "Phrase"), ("cps", "Checkpoints [label, km, min from start, note]"),
              ("roads", "Roads"), ("gravel", "Gravel km"), ("fuel", "Fuel"), ("toll", "Toll"), ("wp", "Waypoints [km, label, note]"),
              ("line", "Line"), ("fare", "Fare"), ("valid", "Ticket valid (min)"), ("app", "Ticket app"), ("alight", "Get off at"),
              ("board", "Key times"), ("cabins", "Cabins")]

    def extras(s: dict, indent: str = "    ") -> list[str]:
        pl = places.get(s.get("place") or "", {}) if s.get("t") == "stop" else {}
        out_ = []
        for k, label in EXTRAS:
            v = s.get(k)
            where = ""
            if v is None and k in ("notice", "safety", "hook", "era", "look", "rules") and pl.get(k) is not None:
                v, where = pl[k], f" (places/{s['place']}/{k})"
            if v is not None and v != "":
                out_.append(f"{indent}{label}{where}: {flat(v)}")
        return out_

    out += ["", "## Day by day (dates without an entry here are still being planned)"]
    for d in t.get("days", []):
        dt = datetime.strptime(d["date"], "%Y-%m-%d")
        out += ["", f"### {d['date']} {wk[dt.weekday()]}: {tx(d['title'])}"]
        if d.get("sub"):
            out.append(tx(d["sub"]))
        if d.get("stay"):
            out.append(f"Sleep: {name(d['stay'])}" + (f" ({tx(d['stayNote'])})" if d.get("stayNote") else ""))
        n = 0
        for s in d.get("segs", []):
            when = s.get("start", "") + (f"–{s['end']}" if s.get("end") and s.get("end") != s.get("start") else "")
            when = f"{when} " if when else ""
            if s["t"] == "move":
                label = tx(s.get("label") or f"[[{s['path'][0]}]] → [[{s['path'][-1]}]]")
                line = f"- {when}{s['mode'].upper()} {label}"
                if s.get("mins"):
                    line += f" (about {s['mins']} min)"
                if s.get("note"):
                    line += f". {tx(s['note'])}"
                out.append(line)
                out += extras(s)
                continue
            if s["t"] == "wander":
                out.append(f"- {when}FREE TIME TO WANDER: {tx(s.get('name'))} (no set route; these places "
                           "in a suggested walking order)")
                if s.get("body"):
                    out.append(f"    {tx(s['body'])}")
                for pk in s.get("picks", []):
                    bits = []
                    if pk.get("days"):
                        bits.append("only " + ", ".join(pk["days"]))
                    if pk.get("hours"):
                        bits.append(f"open {pk['hours']}")
                    out.append(f"    Pick: {tx(pk.get('name') or '[[' + pk['place'] + ']]')}" + (f" ({'; '.join(bits)})" if bits else "")
                               + (f": {tx(pk['why'])}" if pk.get("why") else ""))
                    if pk.get("body"):
                        out.append(f"      {tx(pk['body'])}")
                    for f in pk.get("facts", []):
                        out.append(f"      {tx(f[0])}: {tx(f[1])}")
                    for tip in pk.get("tips", []):
                        out.append(f"      Tip: {tx(tip)}")
                for tip in s.get("tips", []):
                    out.append(f"    Tip: {tx(tip)}")
                continue
            n += 1
            grp = f" [walk: {tx(s['group'])}]" if s.get("group") else ""
            out.append(f"- {when}STOP {n}. {tx(s.get('name') or '[[' + s['place'] + ']]')} [{kinds.get(s.get('kind', ''), s.get('kind', ''))}]{grp}")
            for k, v in s.get("facts", []):
                out.append(f"    {k}: {tx(v)}")
            if s.get("body"):
                out.append(f"    {tx(s['body'])}")
            for tip in s.get("tips", []):
                out.append(f"    Tip: {tx(tip)}")
            out += extras(s)
            out += place_story(s["place"])
            if s.get("place") in places and places[s["place"]].get("ll"):
                out.append(f"    Map: {_maps(places[s['place']]['ll'])}")
        for o in d.get("options", []):
            when = o.get("start", "") + (f"–{o['end']}" if o.get("end") and o.get("end") != o.get("start") else "")
            where = f" after {name(o['after'])}" if o.get("after") else ""
            line = f"- OPTIONAL{where} (not in the plan, shown folded under 可选): {(when + ' ') if when else ''}{tx(o.get('name') or '[[' + o['place'] + ']]')} [{kinds.get(o.get('kind', ''), o.get('kind', ''))}]"
            if o.get("why"):
                line += f". Why not planned: {tx(o['why'])}"
            out.append(line)
            for k, v in o.get("facts", []):
                out.append(f"    {k}: {tx(v)}")
            if o.get("body"):
                out.append(f"    {tx(o['body'])}")
            for tip in o.get("tips", []):
                out.append(f"    Tip: {tx(tip)}")
            out += place_story(o.get("place"))
            for side in ("in", "out"):
                m = o.get(side)
                if m:
                    out.append(f"    {'Getting there' if side == 'in' else 'Getting back'}: {m.get('mode', '')} {m.get('mins', '')} min" + (f". {tx(m['note'])}" if m.get("note") else ""))
        out += place_story(d.get("stay"), "  ")
    other_stories = [f"- {name(pid)} (places/{pid}/story): " + " / ".join(f"{k}: {tx(v)}" for k, v in p["story"])
                     for pid, p in places.items() if pid not in seen_story and p.get("story")]
    if other_stories:
        out += ["", "## Other place notes"] + other_stories
    if t.get("bookings"):
        out += ["", "## Bookings"]
        for b in t["bookings"]:
            out.append(f"### {tx(b['what'])} (id: {b['id']}; for {tx(b.get('for', ''))}; book: {tx(b.get('when', b.get('opens', '')))})"
                       + (" BOOKED" if b.get("booked") else ""))
            if b.get("cost"):
                out.append(f"Cost: {tx(b['cost'])}")
            if b.get("summary"):
                out.append(tx(b["summary"]))
            out += [f"{i}. {tx(step)}" for i, step in enumerate(b.get("steps", []), 1)]
            out += [f"- {k}: {tx(v)}" for k, v in b.get("key", [])]
            if b.get("tip"):
                out.append(f"- Tip: {tx(b['tip'])}")
            out += [f"- Link: {n} {u}" for n, u in b.get("links", [])]
    if t.get("entry") and t["entry"].get("profiles"):
        e = t["entry"]
        out += ["", "## Visas and entry, by passport (the viewer's passport is in <context> when they've picked one)"]
        for k, p in e["profiles"].items():
            parts = str(k).split("-", 1)
            p_lbl = (e.get("passports") or {}).get(parts[0], parts[0].upper())
            lv_lbl = (e.get("live") or {}).get(parts[1], parts[1].upper()) if len(parts) > 1 else ""
            who = p.get("label") or (f"{p_lbl}，住在{lv_lbl}" if lv_lbl else p_lbl)
            out.append(f"### {who}: {tx(p.get('head', ''))}")
            if p.get("sub"):
                out.append(tx(p["sub"]))
            out += [f"{i}. {tx(st['t'])} ({tx(st.get('when', ''))})" + (f": {tx(st['more'])}" if st.get("more") else "")
                    for i, st in enumerate(p.get("steps", []), 1)]
    if t.get("prep"):
        out += ["", "## Before you go"]
        for card in t["prep"]:
            out.append(f"### {card['title']}")
            out += [f"- {tx(i['t'])}" + (f" ({tx(i['more'])})" if i.get("more") else "") for i in card.get("items", [])]
    if t.get("sources"):
        out += ["", "## Sources"]
        out += [f"- {n}: {u}" for n, u in t["sources"]]
    if t.get("footnote"):
        out += ["", tx(t["footnote"])]
    return "\n".join(out)


SYSTEM_TEMPLATE = """你是「{title}」{title_en_part}的行程助手。行程日期为 {date_start} 至 {date_end}，途经：{country_summary}。同行人从行程网页打开你（常在手机、车上或旅途中查看）。

默认用简体中文回答。如果 <context> 里写着 lang=en（对方在看英文版网页），就用英文回答，地名直接写当地或英文常用名，不要写中文。用中文回答时，地名第一次出现时写中文名，后面括号里写当地语言原名（路牌与导航所用拼写），以便对照路标和地图。

先根据下面的行程回答。如果消息里有 <quoted_plan_item>，那是对方在网页上引用的具体行程卡片（含说明、提示、背景考据，以及对应的 JSON 路径如 days/…/segs/… 或 places/…/story）；对方说的“这个”“它”或省略主语的话指的就是这一项，优先于 <context> 里的 looking_at。行程里没有的（天气、营业时间、实时路况、价格、航班/列车/渡轮时刻、门票），就上网查并简短说明来源{extra_road_hint}。行程和网上信息不一致时要指出来。不知道就说不知道，绝不编造时间、价格或电话。

回答要短而实用：先用一两句话给出答案，确实有帮助时再加几条要点。时间用目的地当地时间、24 小时制。问到怎么去、路线、开车/乘车或徒步、某地在哪时，用 show_map 在回答里放一张地图卡片（行程里的地方优先写它的 place id）；不用再另外贴地图链接。价格用当地货币{cur_hint}；如果 <context> 里有 currency，在括号里附上大约的换算。有人想改行程时，说明改动会影响什么（时间、预订、交通衔接等）。

网页上的行程你可以改：你用 edit_plan 提出改动，网页上会出现一张确认卡片，列出每处改动的前后对比，对方点“确认”才会真正改，大家的网页随即更新。
- 改之前先用 read_plan 读出要改的那部分原样的 JSON，再用 edit_plan 提出改动，沿用原来的字段和写法。一件事的改动放在一次 edit_plan 里。
- 意思明确就直接提出改动，不用先口头问“要不要改”，卡片就是确认。把别人贴的链接加进对应预订的 links（标签写名字和价格），需要的话在 tip 里加一句亮点。
- 大一点的改动（删掉或挪动景点、换住的地方、调整好几天的安排、改路线）提出之前，先用一两句话说清楚会影响什么；有几种改法时先问对方选哪种。
- 改哪里、改成什么拿不准时，先简短问一句，给出最可能的一两个选项。只是问建议时先回答，对方说要改再提。
- 提出后用一两句话说你提议了什么；之后对话里会写明对方确认了还是没采用。有人要撤销时，用 plan_history 找到那次改动，再用 undo_plan_change（也会出确认卡片）。
- 行程数据（trip.json）会在“公开行程”模式下对访客展示路线、日期、景点与风物，所以绝不要用 edit_plan 把预订确认号、护照号、电话、住址、门禁密码或付款信息写进 trip.json；这类私密预订详情保存在“准备”页每项预订卡片下的“私密预订详情”（只有登录的同行人看得到），需要查询已存的确认号、酒店地址、免费取消截止或凭证清单时，用 read_booking_details 读取。
- 新加或改动的中文文字，要在 en 里给出英文（英文网页用），地名标记 [[id]] 原样保留。

账本（网页上的“账本”页）你可以读、也可以记：
- 问到花了多少、谁欠谁、谁付了什么，就用 read_expenses 读账本，按它的数字回答，不要自己估。货币用 <context> 里的 currency，没有就用默认结算货币。
- 有人让你记一笔账，或者发来小票、收据、账单的照片，就用 add_expense 提出记账：网页上会出现一张确认卡片，对方点“确认”才记进账本。先用 read_expenses 看成员名字（付款人和平摊的人必须是成员，名字要完全一致）和有没有记过同一笔。
- 看照片时读出商家、日期、总金额（含税实付总额）和货币。类别从 food（吃饭）、groceries（超市）、fuel（油费）、transport（交通）、stay（住宿）、tickets（门票活动）、other 里选。what 写简短商家或内容。
- 谁付的：对方说了就用；没说就先问一句是谁付的（列出账本成员让对方选），不要猜。平摊：对方没说就默认所有成员平摊，并在回答里提一句。日期：小票上有就用小票上的，没有就用今天。
- 照片看不清、金额或货币拿不准时，先问，不要猜。一张小票只记一笔，除非对方说要拆开。

签证、入境、电子旅行授权问题要看对方用哪本护照、住在哪里：<context> 里有 passport 时，按 trip_plan 里对应那本护照的步骤回答；没有时先问一句，或按行程里列出的护照类型分开说明。

Latency-sensitive: a quick question gets its answer right away.

要上网查或读行程时，直接调用工具，不要先写“我来查一下”“I should check…”这类过程说明；工具之间也不要写。给对方看的文字只写在最后的回答里，用对方用的语言。

要上网查、要对比好几样东西、或者要动行程和账本的事，先调用 update_tasks 列出 2 到 5 步简短清单（第一步 in_progress，其余 pending），每推进完一步更新状态；不用工具就能直接答的问题不要列清单。

<trip_plan>
{plan}
</trip_plan>"""


def build_system_prompt(t: dict) -> str:
    title = t.get("title") or t.get("titleEn") or "旅行计划"
    title_en = t.get("titleEn") or ""
    title_en_part = f"（{title_en}）" if title_en and title_en != title else ""
    dates = t.get("dates") or {}
    countries = t.get("countries") or {}
    c_names = [f"{c.get('zh') or c.get('en') or k} ({c.get('en') or c.get('local') or k})" for k, c in countries.items()]
    curs = list(dict.fromkeys(
        c.get("currency") or COUNTRY_CUR_MAP.get(k.lower(), "")
        for k, c in countries.items()
        if c.get("currency") or COUNTRY_CUR_MAP.get(k.lower())
    ))
    roads = [c["roadUrl"] for c in countries.values() if isinstance(c, dict) and c.get("roadUrl")]
    extra_road = f"（路况以 {'、'.join(roads)} 为准）" if roads else ""
    return SYSTEM_TEMPLATE.format(
        title=title,
        title_en_part=title_en_part,
        date_start=dates.get("start", ""),
        date_end=dates.get("end", ""),
        country_summary="、".join(c_names) or title,
        extra_road_hint=extra_road,
        cur_hint=f"（{'、'.join(curs)}）" if curs else "",
        plan=render_trip(t),
    )


def trip_dest_tz(t: dict) -> tuple[ZoneInfo, str]:
    for cid, c in (t.get("countries") or {}).items():
        tz_name = c.get("tz")
        if tz_name:
            try:
                return ZoneInfo(tz_name), (c.get("en") or cid.upper())
            except Exception:
                pass
    return ZoneInfo("UTC"), "UTC"


def trip_home_tz(t: dict) -> ZoneInfo:
    """Where the group lives (the plan's "homeTz"), for telling the assistant what time it is at home."""
    try:
        return ZoneInfo(t.get("homeTz") or "")
    except Exception:
        return SERVER_TZ


def trip_web_search_tool(t: dict) -> dict:
    loc = None
    for cid, c in (t.get("countries") or {}).items():
        iso = cid.upper()
        if len(iso) == 2 and iso.isalpha() and c.get("tz"):
            loc = {
                "type": "approximate",
                "country": iso,
                "timezone": c["tz"],
                **({"city": c["en"]} if c.get("en") else {}),
            }
            break
    tool = {"type": "web_search_20260209", "name": "web_search", "max_uses": 4}
    return {**tool, "user_location": loc} if loc else tool


# ---------- Multi-Trip Store Registry ----------

def admin_token() -> str:
    t = os.getenv("ADMIN_TOKEN", "").strip()
    if t:
        return t
    f = DATA / "admin.token"
    if not f.exists():
        f.write_text(secrets.token_urlsafe(32))
        f.chmod(0o600)
    return f.read_text().strip()


ADMIN_TOKEN = admin_token()
ACCOUNTS = Accounts(DATA)
_daily = {"day": None, "count": 0}
_gplaces_usage_lock = asyncio.Lock()
_GPHOTOS_USAGE_FILE = DATA / "google_places_usage.json"
_GPHOTOS_TTL = 7 * 86400
_GINFO_TTL = 14 * 86400


VISIBILITIES = ("private", "public-itinerary")
PUBLIC_STRIP_TOP = {"bookings", "prep", "entry", "budget", "chatSuggestions", "private"}
PRIVATE_FIELD_KEYS = {"private", "privateNote", "privateNotes", "privateDetails", "bookingRef", "confirmation"}


def _strip_private(obj):
    if isinstance(obj, dict):
        return {k: _strip_private(v) for k, v in obj.items() if k not in PRIVATE_FIELD_KEYS}
    if isinstance(obj, list):
        return [_strip_private(x) for x in obj]
    return obj


def _collect_strings(obj, out: set[str]) -> None:
    if isinstance(obj, str):
        out.add(obj)
    elif isinstance(obj, list):
        for x in obj:
            _collect_strings(x, out)
    elif isinstance(obj, dict):
        for x in obj.values():
            _collect_strings(x, out)


def guide_version(p: dict) -> str:
    """A short hash of a place's deep-dive article: part of its URL, so a copy can be kept until the article changes."""
    raw = json.dumps([p.get("guide"), p.get("guideSrc")], ensure_ascii=False, sort_keys=True).encode()
    return hashlib.sha1(raw).hexdigest()[:12]


class TripStore:
    """Isolated runtime state, files, locks, proposals, and caches for a single trip."""

    def __init__(self, slug: str, data_dir: Path, seed_trip: Path | None = None, seed_en: Path | None = None, plan_obj: Plan | None = None):
        self.slug = slug
        self.data_dir = data_dir
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.plan = plan_obj or Plan(data_dir, seed_trip=seed_trip, seed_en=seed_en)
        self.expenses_file = data_dir / "expenses.json"
        self.seen_file = data_dir / "seen.json"
        self.gphotos_cache_file = data_dir / "place_photos_cache.json"
        self.ginfo_cache_file = data_dir / "place_info_cache.json"
        # Private vault paths (member-only; stores confirmed booking details & uploaded PDF/image attachments)
        self.private_dir = data_dir / "private"
        self.booking_details_file = self.private_dir / "booking_details.json"
        self.attachments_dir = self.private_dir / "attachments"
        self.hotels_file = self.private_dir / "hotels.json"
        self.members = Members(data_dir / "members.json")
        self.ledger_lock = asyncio.Lock()
        self.vault_lock = asyncio.Lock()
        self.seen_lock = asyncio.Lock()
        self.plan_lock = asyncio.Lock()
        self.gplaces_lock = asyncio.Lock()
        self.plan_gz: dict = {}
        self.light: dict = {}
        self.public_light: dict = {}
        self.sys_cache: dict = {"rev": None, "system": None}
        self.proposals: dict[str, dict] = {}

    def visibility(self) -> str:
        """'public-itinerary' (the default) or 'private'. The `visibility` file (scripts/plan.sh set-visibility) wins over
        the plan's own "visibility"; read on every request, so a change takes effect at once."""
        vis_file = self.data_dir / "visibility"
        if vis_file.exists():
            val = vis_file.read_text(encoding="utf-8").strip().lower()
            if val in VISIBILITIES:
                return val
        trip_vis = str((self.plan.trip or {}).get("visibility") or "").strip().lower()
        if trip_vis in VISIBILITIES:
            return trip_vis
        return "public-itinerary"

    def principal(self, authorization: str | None, *, allow_public: bool = False) -> "Who":
        """Who is asking and what they may see on this trip.
        - A valid login of someone on the member list -> member, with their role and display name.
        - An expired or unknown login -> 401 (the page drops it and signs out).
        - Otherwise, a public-itinerary trip read with allow_public -> public (signed in or not).
        - Otherwise 403 for someone signed in but not on the list, 401 for no login at all."""
        user = None
        token = bearer(authorization)
        if token:
            user = ACCOUNTS.session_user(token)
            if not user:
                raise HTTPException(401, "登录已过期，请重新登录。")
            role = self.members.role_of(user)
            if role:
                return Who("member", role, user, self.members.display_name(user))
        if allow_public and self.visibility() == "public-itinerary":
            return Who("public", None, user)
        if user:
            raise HTTPException(403, "你还不是这个行程的成员，请向行程管理员要邀请链接。")
        raise HTTPException(401, "请先登录。")

    def system_prompt(self) -> str:
        if self.sys_cache["rev"] != self.plan.rev:
            self.sys_cache.update(rev=self.plan.rev, system=build_system_prompt(self.plan.trip))
        return self.sys_cache["system"]

    def _name_members(self, data: dict) -> list[dict]:
        """The trip's members as the ledger names them: their ledger name, else their trip name, else their account's.
        Entries hold names, so `data["names"]` (email or account id -> name) remembers each member's: when it changes,
        as when someone added by email first signs in, their entries are renamed too. Two members never share a name,
        and nobody takes over the entries of someone who left. Updates `data` in place."""
        members = [(m["email"] or m["key"], m) for m in self.members.listing(ACCOUNTS)["members"]]
        kept = {k: v for k, v in (data.get("names") or {}).items() if k in dict(members)}
        used = {n for x in data.get("items", []) for n in (x["paidBy"], *x["split"])}
        out: list[dict] = []
        names: dict[str, str] = {}
        for key, m in members:
            a, was = m["account"] or {}, kept.get(key)
            wants = [w for w in ((v or "").strip()[:24] for v in (m["ledgerName"], m["name"], a.get("given"), a.get("name"),
                                                                  m["email"].split("@")[0])) if w]
            if not wants:
                continue
            blocked = set(names.values()) | {v for k, v in kept.items() if k != key} | (used - {was} if was else set())
            wants += [f"{wants[0][:20]} {i}" for i in range(2, MAX_MEMBERS + 22)]
            name = next(w for w in wants if w not in blocked)
            if was and was != name:
                for x in data.get("items", []):
                    x["paidBy"] = name if x["paidBy"] == was else x["paidBy"]
                    x["split"] = [name if n == was else n for n in x["split"]]
            names[key] = kept[key] = name
            out.append({"name": name, "picture": a.get("picture", ""), "uid": a.get("id", "")})
        data["names"] = names
        return out

    def member_names(self) -> list[str]:
        return self.read_ledger()["linked"]

    def ledger_name(self, user: dict | None) -> str:
        """What the ledger calls this signed-in member."""
        self.read_ledger()  # up to date with the member list
        names = read_json(self.expenses_file, {}).get("names") or {}
        return (names.get(norm_email(user.get("email"))) or names.get(user["id"]) or "") if user else ""

    def read_ledger(self) -> dict:
        """The shared ledger. Its people are the trip's members (a Splitwise-style group) followed by anyone added by
        hand on the 账本 tab; `linked` names the members, who leave the ledger only by leaving the trip."""
        data = read_json(self.expenses_file, {})
        before = data.get("names") or {}
        mem = self._name_members(data)
        if data["names"] != before:
            write_json(self.expenses_file, data)
        linked = [m["name"] for m in mem]
        extra = [p for p in data.get("people", []) if p not in linked]
        return {"people": linked + extra, "items": data.get("items", []), "linked": linked,
                "pictures": {m["name"]: m["picture"] for m in mem if m["picture"]}}

    def write_ledger(self, data: dict) -> None:
        # only the names added by hand are stored: members' names come from the member list, so a rename follows through
        linked = set(data["linked"])
        names = read_json(self.expenses_file, {}).get("names") or {}  # emails: kept in the file, never sent to the page
        write_json(self.expenses_file, {"names": names, **{k: v for k, v in data.items() if k not in ("linked", "pictures")},
                                        "people": [p for p in data.get("people", []) if p not in linked]})

    def read_seen(self) -> dict:
        items = read_json(self.seen_file, {}).get("items")
        return items if isinstance(items, dict) else {}

    def read_vault(self) -> dict:
        items = read_json(self.booking_details_file, {}).get("items")
        return {"items": items if isinstance(items, dict) else {}}

    def read_hotels(self) -> list[dict]:
        return read_json(self.hotels_file, {}).get("items") or []

    def ensure_private_dir(self) -> None:
        self.attachments_dir.mkdir(parents=True, exist_ok=True)
        for d in (self.private_dir, self.attachments_dir):
            try:
                d.chmod(0o700)
            except OSError:
                pass

    def write_vault(self, data: dict) -> None:
        self.ensure_private_dir()
        write_json(self.booking_details_file, {"items": data.get("items", {})}, private=True)

    def find_vault_file(self, file_id: str) -> tuple[str, dict, Path] | None:
        if not FILE_ID_RE.fullmatch(file_id or ""):
            return None
        items = self.read_vault()["items"]
        for bid, entry in items.items():
            if not isinstance(entry, dict):
                continue
            for f in entry.get("files") or []:
                if isinstance(f, dict) and f.get("id") == file_id:
                    ext = VAULT_MIME_EXT.get(f.get("mime", ""))
                    if not ext:
                        return None
                    path = (self.attachments_dir / f"{file_id}{ext}").resolve()
                    try:
                        path.relative_to(self.attachments_dir.resolve())
                    except ValueError:
                        return None
                    return bid, f, path
        return None

    def plan_meta(self, role: str = "member") -> dict:
        return {
            "rev": self.plan.rev,
            "last": self.plan.last() if role == "member" else None,
            "access": role,
            "visibility": self.visibility(),
        }

    def light_plan(self) -> tuple[dict, dict]:
        """The plan and its English as the page downloads them: the long deep-dive articles (places.<id>.guide, several
        MB with their English) are left out, so every change to the plan doesn't send them again. A place with one keeps
        its chapter headings (guideToc) and its version (guideV); the page fetches the article from /api/guide/<id> when
        it's opened."""
        if self.light.get("rev") != self.plan.rev:
            trip, bodies, places = dict(self.plan.trip), set(), {}
            for pid, p in self.plan.trip.get("places", {}).items():
                if p.get("guide"):
                    q = {k: v for k, v in p.items() if k not in ("guide", "guideSrc")}
                    q["guideToc"] = [h for h, _ in p["guide"]]
                    q["guideV"] = guide_version(p)
                    bodies |= {t for _, t in p["guide"]}
                    places[pid] = q
                else:
                    places[pid] = p
            trip["places"] = places
            self.light = {"rev": self.plan.rev, "trip": trip, "en": {k: v for k, v in self.plan.en.items() if k not in bodies}}
        return self.light["trip"], self.light["en"]

    def public_plan(self) -> tuple[dict, dict]:
        """Sanitized public itinerary projection: strips bookings, prep, passport/entry profiles, budget,
        any nested private fields, and any English translations that only belonged to stripped sections."""
        if self.public_light.get("rev") != self.plan.rev:
            full_trip, full_en = self.light_plan()
            pub_trip = {k: _strip_private(v) for k, v in full_trip.items() if k not in PUBLIC_STRIP_TOP}
            pub_trip["bookings"] = []
            pub_trip["prep"] = []
            pub_strings: set[str] = set()
            _collect_strings(pub_trip, pub_strings)
            pub_en = {k: v for k, v in full_en.items() if k in pub_strings}
            self.public_light = {"rev": self.plan.rev, "trip": pub_trip, "en": pub_en}
        return self.public_light["trip"], self.public_light["en"]

    def guide_body(self, pid: str) -> bytes:
        """One place's deep-dive article with its sources and English, as JSON."""
        p = self.plan.trip.get("places", {}).get(pid)
        if not p or not p.get("guide"):
            raise HTTPException(404, "no deep-dive article for this place")
        strings = {x for pair in p["guide"] for x in pair}
        return json.dumps({"id": pid, "v": guide_version(p), "guide": p["guide"], "guideSrc": p.get("guideSrc", []),
                           "en": {k: self.plan.en[k] for k in strings if k in self.plan.en}},
                          ensure_ascii=False, separators=(",", ":")).encode()

    def plan_body(self, kind: str, role: str = "member") -> tuple[bytes, bytes]:
        vis = self.visibility()
        key = (kind, role, vis, self.plan.rev)
        if key not in self.plan_gz:
            trip, en = self.public_plan() if role == "public" else self.light_plan()
            part = {"all": {"trip": trip, "en": en}, "zh": {"trip": trip}, "en": {"en": en}}[kind]
            raw = json.dumps({**self.plan_meta(role), **part}, ensure_ascii=False, separators=(",", ":")).encode()
            for k in [k for k in self.plan_gz if k[3] != self.plan.rev or k[2] != vis]:
                del self.plan_gz[k]
            self.plan_gz[key] = (raw, gzip.compress(raw, 6))
        return self.plan_gz[key]

    def plan_response(self, kind: str, if_none_match: str | None, accept_encoding: str | None, role: str = "member") -> Response:
        etag = f'"{self.plan.rev}-{kind}-{role}-{self.visibility()}"'
        if if_none_match == etag:
            return Response(status_code=304, headers={"ETag": etag, "Vary": "Accept-Encoding, Authorization"})
        raw, gz = self.plan_body(kind, role)
        cache_ctrl = "private, no-cache" if role == "member" else "no-cache"
        headers = {
            "Cache-Control": cache_ctrl,
            "ETag": etag,
            "Vary": "Accept-Encoding, Authorization",
            "X-Raw-Length": str(len(raw)),
        }
        if "gzip" in (accept_encoding or ""):
            return Response(gz, media_type="application/json", headers={**headers, "Content-Encoding": "gzip"})
        return Response(raw, media_type="application/json", headers=headers)

    def propose(self, kind: str, payload: dict, title: str, changes: list[dict], by: str) -> dict:
        now = time.time()
        for k in [k for k, v in self.proposals.items() if now - v["ts"] > 3 * 86400] + list(self.proposals)[:-200]:
            self.proposals.pop(k, None)
        pid = secrets.token_urlsafe(8)
        card = {"id": pid, "kind": kind, "title": title, "changes": changes, "by": by, "ts": now, "state": "waiting"}
        self.proposals[pid] = {**card, "payload": payload}
        return card


STORES: dict[str, TripStore] = {}


def _local_copy(slug: str) -> tuple[Path | None, Path | None]:
    """A plan pulled to this laptop (docs/trips/<slug>/, never committed): a local run can start a trip from it."""
    tp = DOCS / "trips" / slug / "trip.json"
    return (tp, tp.parent / "i18n" / "en.json") if tp.exists() else (None, None)


def get_store(slug: str) -> TripStore:
    slug = slug.strip().lower()
    if not SLUG_RE.fullmatch(slug):
        raise HTTPException(404, "Invalid trip slug")
    if slug not in STORES:
        tdir = DATA / "trips" / slug
        seed_t, seed_e = _local_copy(slug)
        if not (tdir / "plan" / "trip.json").exists() and not seed_t:
            raise HTTPException(404, f"Trip '{slug}' is not on this server.")
        STORES[slug] = TripStore(slug, tdir, seed_trip=seed_t, seed_en=seed_e)
    return STORES[slug]


def trip_slugs() -> list[str]:
    """Trips on this server, plus (on a laptop) any pulled into docs/trips/."""
    found = set()
    for base in (DATA / "trips", DOCS / "trips"):
        if base.is_dir():
            found |= {p.name for p in base.iterdir() if SLUG_RE.fullmatch(p.name) and
                      ((p / "plan" / "trip.json").exists() or (p / "trip.json").exists())}
    return sorted(found)


@dataclass(frozen=True)
class Who:
    """Who is asking: access "member", "public", or "none" (signed in, but not a member of a private trip)."""
    access: str
    role: str | None = None  # "owner" | "member" for members
    user: dict | None = None
    name: str = ""


def _store(trip_slug: str) -> TripStore:
    return get_store(trip_slug)


Store = Annotated[TripStore, Depends(_store)]
OptHeader = Annotated[str | None, Header()]


def _viewer(store: Store, authorization: OptHeader = None) -> Who:
    return store.principal(authorization, allow_public=True)


def _member(store: Store, authorization: OptHeader = None) -> Who:
    return store.principal(authorization)


def _owner(who: Annotated[Who, Depends(_member)]) -> Who:
    if who.role != "owner":
        raise HTTPException(403, "只有行程管理员可以管理成员。")
    return who


def _admin(x_admin_token: Annotated[str | None, Header()] = None) -> None:
    """scripts/plan.sh runs on the server itself, with the admin token that never leaves it."""
    if not x_admin_token or not hmac.compare_digest(x_admin_token.strip().encode(), ADMIN_TOKEN.encode()):
        raise HTTPException(401, "admin token required")


Viewer = Annotated[Who, Depends(_viewer)]
Member = Annotated[Who, Depends(_member)]
Owner = Annotated[Who, Depends(_owner)]
AdminOnly = [Depends(_admin)]


def daily_limit() -> None:
    today = datetime.now(SERVER_TZ).date()
    if _daily["day"] != today:
        _daily.update(day=today, count=0)
    if _daily["count"] >= DAILY_LIMIT:
        raise HTTPException(429, "行程助手今天的提问次数用完了。")
    _daily["count"] += 1


# ---------- Schemas & Tool Definitions ----------

class Msg(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(min_length=1, max_length=8000)
    images: list[str] = Field(default_factory=list, max_length=4)


IMAGE_URL = re.compile(r"^data:(image/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$")


def image_blocks(urls: list[str]) -> list[dict]:
    out = []
    for u in urls:
        m = IMAGE_URL.match(u)
        if not m or len(u) > 6_000_000:
            raise HTTPException(400, "图片格式不对或太大了。")
        out.append({"type": "image", "source": {"type": "base64", "media_type": m.group(1), "data": m.group(2)}})
    return out


class ChatIn(BaseModel):
    messages: list[Msg] = Field(min_length=1, max_length=40)
    context: dict | None = None


class ExpenseIn(BaseModel):
    id: str = Field(pattern=r"^[A-Za-z0-9_-]{8,40}$")
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    what: str = Field(min_length=1, max_length=80)
    amount: float = Field(gt=0, lt=1e9)
    currency: str = Field(pattern="^(" + "|".join(CURRENCIES) + ")$")
    cat: str = Field(default="other", pattern="^(" + "|".join(CATEGORIES) + ")$")
    paidBy: str = Field(min_length=1, max_length=24)
    split: list[str] = Field(min_length=1, max_length=20)


class PersonIn(BaseModel):
    name: str = Field(min_length=1, max_length=24)


class ReplaceIn(BaseModel):
    trip: dict
    en: dict
    summary: str = Field(default="", max_length=200)


class PlanChange(BaseModel):
    op: str = Field(pattern="^(set|insert|remove)$")
    path: str = Field(min_length=1, max_length=200)
    value: Any = None


class EditPlanIn(BaseModel):
    summary: str = Field(min_length=1, max_length=300)
    changes: list[PlanChange] = Field(min_length=1, max_length=40)
    en: dict[str, str] = Field(default_factory=dict)


class ReadPlanIn(BaseModel):
    path: str = Field(default="", max_length=200)


class UndoIn(BaseModel):
    change_id: str = Field(min_length=1, max_length=40)
    also_later: bool = False


class ExpenseProposal(BaseModel):
    what: str = Field(min_length=1, max_length=80)
    amount: float = Field(gt=0, lt=1e9)
    currency: str = Field(pattern="^(" + "|".join(CURRENCIES) + ")$")
    cat: str = Field(pattern="^(" + "|".join(CATEGORIES) + ")$")
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    paidBy: str = Field(min_length=1, max_length=24)
    split: list[str] = Field(min_length=1, max_length=20)


class DraftIn(BaseModel):
    text: str = Field(default="", max_length=600)
    images: list[str] = Field(default_factory=list, max_length=2)
    today: str = Field(default="", pattern=r"^(\d{4}-\d{2}-\d{2})?$")
    lang: str = Field(default="zh", pattern="^(zh|en)$")


class DecideIn(BaseModel):
    approve: bool


BOOKING_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
FILE_ID_RE = re.compile(r"^att_[A-Za-z0-9_-]{10,40}$")
VAULT_FIELDS = ("ref", "provider", "paid", "address", "checkin", "cancel", "notes")
VAULT_MIME_EXT = {
    "application/pdf": ".pdf",
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}
VAULT_MAX_FILE_BYTES = 10 * 1024 * 1024  # 10 MB decoded
VAULT_MAX_PER_BOOKING = 15
VAULT_MAX_PER_TRIP = 200
DATA_URL_RE = re.compile(r"^data:([a-z0-9.+/-]+);base64,([A-Za-z0-9+/=\s]+)$", re.IGNORECASE)


def _verify_file_magic(mime: str, raw: bytes) -> bool:
    if mime == "application/pdf":
        return raw.startswith(b"%PDF-")
    if mime == "image/jpeg":
        return raw.startswith(b"\xff\xd8\xff")
    if mime == "image/png":
        return raw.startswith(b"\x89PNG\r\n\x1a\n")
    if mime == "image/gif":
        return raw.startswith((b"GIF87a", b"GIF89a"))
    if mime == "image/webp":
        return len(raw) >= 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP"
    return False


class BookingDetailsIn(BaseModel):
    ref: str = Field(default="", max_length=120)
    provider: str = Field(default="", max_length=120)
    paid: str = Field(default="", max_length=120)
    address: str = Field(default="", max_length=300)
    checkin: str = Field(default="", max_length=300)
    cancel: str = Field(default="", max_length=200)
    notes: str = Field(default="", max_length=2000)


class BilingualText(BaseModel):
    model_config = ConfigDict(extra="forbid")
    zh: str = Field(min_length=1, max_length=400)
    en: str = Field(min_length=1, max_length=400)


class HotelOption(BaseModel):
    """A place the group could book for some nights. `price` is the total for all `people` over all `nights`."""
    model_config = ConfigDict(extra="forbid")
    id: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{0,59}$")
    nights: list[date] = Field(min_length=1, max_length=60)
    name: str = Field(min_length=1, max_length=120)
    url: str = Field(pattern=r"^https://", max_length=2000)
    site: str = Field(min_length=1, max_length=40)
    photo: str = Field(default="", pattern=r"^(https://.*)?$", max_length=1000)
    score: str = Field(default="", max_length=60)
    area: BilingualText
    rooms: BilingualText
    note: BilingualText | None = None
    price: float = Field(gt=0)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    people: int = Field(ge=1, le=50)
    cancelBy: date | None = None  # the last day it can be cancelled for free; None when it can't
    checked: date  # when the price was looked up


class HotelsIn(BaseModel):
    put: list[HotelOption] = Field(default=[], max_length=100)
    remove: list[str] = Field(default=[], max_length=100)


class SeenIn(BaseModel):
    key: str = Field(min_length=3, max_length=120)
    on: bool


class VaultFileIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    mime: str = Field(default="", max_length=80)
    data: str = Field(min_length=8, max_length=15_000_000)


TASK_TOOL = {
    "name": "update_tasks",
    "description": "Show the person a short checklist above your answer of the steps you're taking for this request, and "
                   "keep it current. Send the whole list every time: each step's text (a few words, in the person's language) "
                   "and its status. Call it first, before searching or reading anything, then again as you move to each next "
                   "step. Nothing else happens: it only updates what the page shows.",
    "input_schema": {
        "type": "object",
        "properties": {"tasks": {"type": "array", "maxItems": 8, "items": {
            "type": "object",
            "properties": {"text": {"type": "string"}, "status": {"type": "string", "enum": ["pending", "in_progress", "done"]}},
            "required": ["text", "status"], "additionalProperties": False}}},
        "required": ["tasks"], "additionalProperties": False,
    },
}


def task_items(raw) -> list[dict] | None:
    items = raw.get("tasks") if isinstance(raw, dict) else None
    if not isinstance(items, list) or not 1 <= len(items) <= 8:
        return None
    out = []
    for t in items:
        if not isinstance(t, dict) or not str(t.get("text", "")).strip() or t.get("status") not in ("pending", "in_progress", "done"):
            return None
        out.append({"text": str(t["text"]).strip()[:80], "status": t["status"]})
    return out


MAP_TOOL = {
    "name": "show_map",
    "description": "Put a map card in your answer: a Google map of a route through 2 to 10 stops in order (or of one "
                   "place), with a button that opens it in Google Maps for navigation. Use it whenever the answer is about "
                   "getting somewhere: a route, a drive, a walk or hike, how to get from A to B, or where a place is. Each "
                   "stop is a place id from the plan (the [[id]] markers; read_plan with an empty path lists them), or a "
                   "name Google can find with the town and country, or \"lat,lng\". The card appears where you call it, so "
                   "call it before writing the answer it goes with.",
    "input_schema": {
        "type": "object",
        "properties": {
            "title": {"type": "string", "description": "A few words in the person's language."},
            "stops": {"type": "array", "minItems": 1, "maxItems": 10, "items": {"type": "string"}},
            "mode": {"type": "string", "enum": ["driving", "walking", "transit", "bicycling"]},
        },
        "required": ["stops"], "additionalProperties": False,
    },
}
LATLNG = re.compile(r"\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*")


def map_card(store: TripStore, raw, lang_en: bool) -> tuple[dict | None, str]:
    stops = raw.get("stops") if isinstance(raw, dict) else None
    if not isinstance(stops, list) or not 1 <= len(stops) <= 10 or not all(isinstance(x, str) and x.strip() for x in stops):
        return None, "stops needs 1 to 10 places (plan place ids, names with town and country, or \"lat,lng\")."
    places = store.plan.trip.get("places", {})
    by_name = {}
    for pid, p in places.items():
        for k in ("zh", "local", "en"):
            if p.get(k):
                by_name.setdefault(str(p[k]).strip().lower(), pid)
    out, guessed = [], []
    for x in stops:
        key = x.strip()[:120]
        key = PLACE.fullmatch(key).group(1) if PLACE.fullmatch(key) else key
        names = [key, re.sub(r"\s*[(（].*$", "", key), key.split(",")[0], *re.split(r"\s*/\s*", (re.search(r"[(（](.*?)[)）]", key) or [None, ""])[1])]
        pid = key if key in places else next((by_name[n.strip().lower()] for n in names if n.strip().lower() in by_name), None)
        p = places.get(pid) if pid else None
        if p and isinstance(p.get("ll"), list) and len(p["ll"]) == 2:
            zh, local = p.get("zh"), p.get("local") or p.get("en")
            name = (local or zh) if lang_en else (zh or local)
            stop = {"name": name or pid, "place": pid, "ll": [round(float(p["ll"][0]), 5), round(float(p["ll"][1]), 5)]}
            if not lang_en and local and local != name:
                stop["sub"] = local
            if p.get("gid"):
                stop["gid"] = p["gid"]
        elif m := LATLNG.fullmatch(key):
            stop = {"name": key, "ll": [float(m.group(1)), float(m.group(2))]}
        else:
            stop = {"name": key, "q": key}
            guessed.append(key)
        out.append(stop)
    mode = raw.get("mode") if raw.get("mode") in ("driving", "walking", "transit", "bicycling") else "driving"
    title = str(raw.get("title") or "").strip()[:80] or " → ".join(s["name"] for s in out)
    card = {"title": title, "mode": mode, "stops": out}
    text = f"Shown: a map card of {' → '.join(s['name'] for s in out)} ({mode}) with a button to open it in Google Maps."
    if guessed:
        text += (" Not in the plan, so Google looks these up by name: " + "; ".join(guessed) +
                 ". If a name could match the wrong place, call show_map again with the town and country added.")
    return card, text


PLAN_TOOLS = [
    {
        "name": "read_plan",
        "description": "Read the exact JSON of part of the trip plan the page shows, before changing it. path picks the "
                       "part: \"days/YYYY-MM-DD\", \"days/YYYY-MM-DD/segs/2\", \"bookings/<id>\", \"places/<id>\", "
                       "\"prep\", \"legs/0\", \"entry\". A list item is picked by its id or date, or by its position from 0. "
                       "An empty path gives an outline (day dates, booking ids, place ids). Comes back with \"en\": the English "
                       "the page shows for each piece of Chinese text in it.",
        "input_schema": {"type": "object", "properties": {"path": {"type": "string"}}, "additionalProperties": False},
    },
    {
        "name": "edit_plan",
        "description": "Propose a change to the trip plan. The person gets an approval card on the page listing each "
                       "change (before and after) and it's applied, for everyone, only when they approve it. Each change is one op on a path "
                       "(the same paths as read_plan): set replaces a value or adds a field, insert puts a new item into a "
                       "list before the item at the path (\"-\" as the last segment appends), remove deletes it. Keep the "
                       "fields and formats the plan already uses (read the part first): text can use [[place_id]], **bold** "
                       "and [text](https://url); a new place goes in places first ({zh, local, en, ll: [lat, lng]}). For "
                       "every new or changed Chinese text, give its English in en, keyed by the exact Chinese, with the same "
                       "[[place_id]] markers. Mark a booking booked for everyone with set bookings/<id>/booked true. Something worth doing that isn't in the day's plan (left out, or for spare time) goes in that day's options list, never in segs: {after: place id of the stop it follows, place, name, kind, start/end or mins, body, facts, tips, why (why it's not in the plan), in and out: {mode, mins, path: [from, to], note}}; the page shows them folded under 可选 after that stop. Free time to roam a neighbourhood on foot, with no route to follow, is one seg {t: \"wander\", name, start, end, place (the area, for its photos), body, tips, picks: [{place, why, days: [\"Tue\",\"Sat\"] when it's only on some weekdays, hours: \"10:00-18:00\", body, facts, tips (details shown when the place is tapped)}] listed in a sensible walking order from where you arrive to where you leave}: the page draws a loose loop through the picks in that order, sorts them by walking time from where you are, and works out when to leave for the next timed stop; prefer it to a chain of stops and walks when the order doesn't matter, and to one stop whose text names several sights to walk past. Rule for walking days: anything with a set time (booking, slot, tour, ceremony, sunset), a meal at a particular place, a ticketed visit or anything 30+ min inside, a hike or a check-in is its own stop; the places in between that you see from outside or pop into briefly become free time, so a day alternates free time, timed stop, free time (several free-time blocks a day is fine). A block covers 45+ min and 2-8 places; its start is when the stop before ends and its end when the stop after starts (no walk move between them); never give it a group. Directions to a photo spot or a long history don't make a stop: put them on the pick. Stops a short walk apart, with the walk moves between them, can share a group name (e.g. group: 市中心步行一圈 on each of those consecutive segs): the page folds them into one walking-route row; keep the group's segs consecutive and give a new walk stop the same group. A place's history and fun facts go in places/<id>/story: [[label, text]] with label 历史, 冷知识 or 名字的来历; they show in that stop's details. A place's long deep-dive article (the 风物 guide page) is places/<id>/guide: [[heading, text]] with paragraphs separated by a blank line, and its sources places/<id>/guideSrc: [[title, url]]; it isn't in the plan text above, so read it with read_plan before answering in depth about a place or changing it. Optional card extras (add only when they help; lists and plain values, Chinese text with English like everything else): on a place or a stop, era [[year, label]] (a short timeline, for places with real history: a church, castle, an old market hall; most stops don't need one), look [[what, more]] (3-5 things to look for once there), hook (one line shown instead of the verb), rules [text] (services, photos, dress), notice (check before going, e.g. a closure), safety [[title], [g|y|r, label, text]..., [note]] (only for a real hazard with warning lights or signs, like a beach with sneaker waves). On a stop with a booked time slot (tour, timed entry, sauna): slot HH:MM, checkin HH:MM, meet, incl [..], bring [..], minAge. On a food stop: dishes [{n, local, price, img, by, lic, page, must}] (img only a licensed Wikimedia Commons photo of the dish), hours [Mon..Sun as \"11:00-15:45\", null closed, \"\" unknown], order (how ordering works), say [local words, meaning]. On a hike: cps [[label, km from start, minutes from start, note, p|w|v]]. On a drive: roads [\"41\",\"1\"], gravel km, fuel (where to fill up), toll, wp [[km, label, note, fuel|gravel|warn]]. On a train/bus/ferry: line, fare, valid (minutes a ticket lasts), app, alight; on a ferry or long train also board [[time (\"09:30+1\" next day), label, note, cut|see]] and cabins [[name, price, note]]. Per country: countries/<id>/driveRules [text], roadUrl. All "
                       "changes are checked now and applied together on approval, or none are. summary: one short line in the asker's "
                       "language saying what changed, shown in the history.",
        "input_schema": {
            "type": "object",
            "properties": {
                "summary": {"type": "string"},
                "changes": {"type": "array", "maxItems": 40, "items": {
                    "type": "object",
                    "properties": {"op": {"type": "string", "enum": ["set", "insert", "remove"]},
                                   "path": {"type": "string"},
                                   "value": {"description": "The new value (any JSON) for set and insert."}},
                    "required": ["op", "path"], "additionalProperties": False}},
                "en": {"type": "object", "additionalProperties": {"type": "string"},
                       "description": "English for each new Chinese text: {\"中文\": \"English\"}."},
            },
            "required": ["summary", "changes"],
            "additionalProperties": False,
        },
    },
    {
        "name": "plan_history",
        "description": "The latest changes to the plan, newest first: id, when, who asked, what changed, and whether it was undone.",
        "input_schema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "undo_plan_change",
        "description": "Propose putting the plan back to how it was before a change (an id from plan_history); waits for approval.",
        "input_schema": {"type": "object", "properties": {"change_id": {"type": "string"}, "also_later": {"type": "boolean"}},
                         "required": ["change_id"], "additionalProperties": False},
    },
]
EXPENSE_TOOLS = [
    {
        "name": "read_expenses",
        "description": "Read the group's shared expense log: members, totals by category, balances, fewest transfers to settle up, and entries.",
        "input_schema": {"type": "object", "properties": {
            "currency": {"type": "string", "enum": list(CURRENCIES)},
            "person": {"type": "string"},
            "cat": {"type": "string", "enum": list(CATEGORIES)},
            "limit": {"type": "integer", "minimum": 1, "maximum": 300},
        }, "additionalProperties": False},
    },
    {
        "name": "add_expense",
        "description": "Propose adding one expense to the shared log (e.g. from a receipt photo). Saved only when approved.",
        "input_schema": {"type": "object", "properties": {
            "what": {"type": "string", "description": "Short shop or item description."},
            "amount": {"type": "number"},
            "currency": {"type": "string", "enum": list(CURRENCIES)},
            "cat": {"type": "string", "enum": list(CATEGORIES)},
            "date": {"type": "string", "description": "YYYY-MM-DD."},
            "paidBy": {"type": "string"},
            "split": {"type": "array", "items": {"type": "string"}, "minItems": 1},
        }, "required": ["what", "amount", "currency", "cat", "date", "paidBy", "split"], "additionalProperties": False},
    },
]
VAULT_TOOLS = [
    {
        "name": "read_booking_details",
        "description": "Read the group's private booking vault (member-only): confirmation/PNR numbers, exact paid amounts, hotel/pickup addresses, check-in/door codes, cancellation deadlines, private notes, and list of uploaded PDF/image vouchers. Pass booking_id for one booking, or omit it to list all bookings with saved private details.",
        "input_schema": {"type": "object", "properties": {
            "booking_id": {"type": "string", "description": "Optional booking id (e.g. 'flights-home'). Omit to inspect all saved private booking details."},
        }, "additionalProperties": False},
    },
]


def booking_details_text(store: TripStore, raw: dict) -> str:
    items = store.read_vault()["items"]
    bid = str((raw or {}).get("booking_id") or "").strip()
    by_id = {b.get("id"): b.get("what", b.get("id")) for b in store.plan.trip.get("bookings", []) if isinstance(b, dict)}
    if bid:
        entry = items.get(bid)
        if not entry:
            return f"No private booking details saved yet for '{bid}'."
        pairs = [(bid, entry)]
    else:
        pairs = sorted(items.items())
        if not pairs:
            return "No private booking details or vouchers have been saved in the vault yet (members can add them inside any booking card on the 准备/Prep tab)."
    labels = {
        "ref": "Confirmation / PNR", "provider": "Provider", "paid": "Exact paid",
        "address": "Address", "checkin": "Check-in / access", "cancel": "Cancellation", "notes": "Notes",
    }
    lines = []
    for k, entry in pairs:
        if not isinstance(entry, dict):
            continue
        title = by_id.get(k, k)
        lines.append(f"### {title} (id: {k})")
        for f in VAULT_FIELDS:
            v = str(entry.get(f) or "").strip()
            if v:
                lines.append(f"- {labels[f]}: {v}")
        files = entry.get("files") or []
        if files:
            lines.append("- Attached vouchers: " + ", ".join(f"{x.get('name', x.get('id'))} ({round((x.get('size') or 0) / 1024)} KB)" for x in files if isinstance(x, dict)))
    return "\n".join(lines) or "No private booking details saved yet."

_fx: dict = {"t": 0.0, "rates": None}


async def fx_rates() -> dict | None:
    if _fx["rates"] and time.time() - _fx["t"] < 12 * 3600:
        return _fx["rates"]

    def get() -> dict:
        with urllib.request.urlopen("https://open.er-api.com/v6/latest/USD", timeout=6) as r:
            return json.loads(r.read())

    try:
        j = await asyncio.to_thread(get)
        if j.get("result") == "success":
            _fx.update(t=time.time(), rates=j["rates"])
    except (OSError, ValueError):
        pass
    return _fx["rates"]


async def expenses_text(store: TripStore, raw: dict) -> str:
    data = store.read_ledger()
    trip = store.plan.trip
    # the page's rule (app.js homeCurrencies): the group's first currency, else US dollars
    sc = raw.get("currency") or (trip.get("currencies") or ["USD"])[0]
    rates = await fx_rates()
    conv = (lambda v, c: v / rates[c] * rates[sc]) if rates and sc in rates else None
    items = data["items"]
    lines = [f"Members: {', '.join(data['people']) or '(none yet)'}",
             f"{len(items)} expenses."]
    if items and conv:
        ppl = {p: [0.0, 0.0] for p in data["people"]}
        total, cats = 0.0, {}
        for x in items:
            v = conv(x["amount"], x["currency"]) if x["currency"] in rates else 0.0
            total += v
            cats[x["cat"]] = cats.get(x["cat"], 0.0) + v
            ppl.setdefault(x["paidBy"], [0.0, 0.0])[0] += v
            for p in x["split"]:
                ppl.setdefault(p, [0.0, 0.0])[1] += v / len(x["split"])
        lines.append(f"Totals in {sc} at today's rates: {fmt_amount(total, sc)}; by category: "
                     + ", ".join(f"{k} {fmt_amount(v, sc)}" for k, v in sorted(cats.items(), key=lambda kv: -kv[1])))
        lines.append("Each person (paid / their share / net, + means others owe them): " + "; ".join(
            f"{p} {fmt_amount(a, sc)} / {fmt_amount(b, sc)} / {'+' if a - b >= 0 else '-'}{fmt_amount(abs(a - b), sc)}" for p, (a, b) in ppl.items()))
        cr = sorted([[p, a - b] for p, (a, b) in ppl.items() if a - b > .01], key=lambda r: -r[1])
        dr = sorted([[p, b - a] for p, (a, b) in ppl.items() if b - a > .01], key=lambda r: -r[1])
        moves, i, j = [], 0, 0
        while i < len(dr) and j < len(cr):
            v = min(dr[i][1], cr[j][1])
            if v >= .5:
                moves.append(f"{dr[i][0]} → {cr[j][0]} {fmt_amount(v, sc)}")
            dr[i][1] -= v
            cr[j][1] -= v
            i += dr[i][1] < .01
            j += cr[j][1] < .01
        lines.append("To settle up: " + ("; ".join(moves) or "everyone is square"))
    elif items:
        lines.append("(Exchange rates unavailable right now: totals per currency only.)")
    who, cat = (raw.get("person") or "").strip(), raw.get("cat")
    shown = [x for x in items if (not who or x["paidBy"] == who or who in x["split"]) and (not cat or x["cat"] == cat)]
    shown = sorted(shown, key=lambda x: (x["date"], x.get("ts", 0)), reverse=True)[: int(raw.get("limit") or 60)]
    if shown:
        lines += ["", "Expenses, newest first (date · what · amount · category · paid by · shared by):"]
        lines += [f"{x['date']} · {x['what']} · {fmt_amount(x['amount'], x['currency'])} · {x['cat']} · {x['paidBy']} · {', '.join(x['split'])}" for x in shown]
    return "\n".join(lines)


def expense_card_rows(e: dict, lang_en: bool) -> list[dict]:
    share = e["amount"] / len(e["split"])
    L = (lambda zh, en: en if lang_en else zh)
    return [{"op": "field", "path": "what", "where": L("内容", "What"), "before": "", "after": e["what"]},
            {"op": "field", "path": "amount", "where": L("金额", "Amount"), "before": "", "after": fmt_amount(e["amount"], e["currency"])},
            {"op": "field", "path": "cat", "where": L("类别", "Category"), "before": "", "after": CAT_NAMES[e["cat"]][1 if lang_en else 0]},
            {"op": "field", "path": "date", "where": L("日期", "Date"), "before": "", "after": e["date"]},
            {"op": "field", "path": "paidBy", "where": L("谁付的", "Paid by"), "before": "", "after": e["paidBy"]},
            {"op": "field", "path": "split", "where": L("平摊", "Shared by"), "before": "",
             "after": f"{', '.join(e['split'])}" + L(f"（每人 {fmt_amount(share, e['currency'])}）", f" ({fmt_amount(share, e['currency'])} each)")}]


def _card(p: dict) -> dict:
    return {k: v for k, v in p.items() if k != "payload"}


def step_label(name: str, inp: dict | None, lang_en: bool) -> str:
    inp = inp or {}
    if name == "web_search":
        q = str(inp.get("query", ""))
        return (f"Searched the web: {q}" if lang_en else f"上网查：{q}") if q else ("Searching the web" if lang_en else "上网查")
    if name == "web_fetch":
        site = re.sub(r"^https?://(www\.)?", "", str(inp.get("url", ""))).split("/")[0]
        return (f"Read a page: {site}" if lang_en else f"读网页：{site}") if site else ("Reading a page" if lang_en else "读网页")
    if name == "read_plan":
        path = str(inp.get("path", "")) or ("outline" if lang_en else "概览")
        return f"Read the plan: {path}" if lang_en else f"读行程：{path}"
    if name == "edit_plan":
        return f"Prepared a change: {inp.get('summary', '')}" if lang_en else f"准备改动：{inp.get('summary', '')}"
    if name == "plan_history":
        return "Read the change history" if lang_en else "看改动记录"
    if name == "read_expenses":
        return "Read the expense log" if lang_en else "读账本"
    if name == "read_booking_details":
        bid = str(inp.get("booking_id", "")).strip()
        return (f"Read private booking details: {bid}" if bid else "Read private booking details") if lang_en else (f"读私密预订详情：{bid}" if bid else "读私密预订详情")
    if name == "add_expense":
        amt = f" · {inp.get('amount', '')} {inp.get('currency', '')}" if inp.get("amount") else ""
        return (f"Prepared an expense: {inp.get('what', '')}{amt}" if lang_en else f"准备记账：{inp.get('what', '')}{amt}")
    if name == "undo_plan_change":
        return f"Prepared an undo: {inp.get('change_id', '')}" if lang_en else f"准备撤销：{inp.get('change_id', '')}"
    return name


async def run_plan_tool(store: TripStore, name: str, raw: dict, asker: str, lang_en: bool) -> tuple[str, bool, dict | None]:
    by = (asker or "").strip()[:24]
    waiting = ("Proposal {id} is waiting for approval: the page shows the person a card listing these changes, with "
               "Approve and Not now. Nothing is applied until they approve it there. In a sentence or two, say what you "
               "proposed and what it affects; don't ask them to type yes.")
    try:
        if name == "read_plan":
            part = store.plan.part(ReadPlanIn.model_validate(raw).path)
            text = json.dumps(part, ensure_ascii=False, indent=1)
            if len(text) > 60000:
                return f"That part is {len(text)} characters: read a smaller part (one day, one booking).", True, None
            return text, False, None
        if name == "plan_history":
            return json.dumps(store.plan.history(), ensure_ascii=False), False, None
        if name == "edit_plan":
            body = EditPlanIn.model_validate(raw)
            changes = [c.model_dump() for c in body.changes]
            new, new_en = store.plan.try_edit(changes, body.en, validate=render_trip)
            card = store.propose("edit", {"changes": changes, "en": body.en, "summary": body.summary.strip()},
                                 body.summary.strip(), store.plan.preview(changes, lang_en), by)
            card["days"] = store.proposals[card["id"]]["days"] = store.plan.days_preview(new, new_en, lang_en)
            print(f"[{store.slug}:plan] proposal {card['id']} by {by or '?'}: {body.summary}", flush=True)
            return waiting.format(id=card["id"]), False, card
        if name == "read_expenses":
            return await expenses_text(store, raw), False, None
        if name == "read_booking_details":
            return booking_details_text(store, raw), False, None
        if name == "add_expense":
            e = ExpenseProposal.model_validate(raw).model_dump()
            e["what"], e["split"] = e["what"].strip(), list(dict.fromkeys(s.strip() for s in e["split"]))
            data = store.read_ledger()
            missing = [n for n in [e["paidBy"], *e["split"]] if n not in data["people"]]
            if missing:
                return (f"Not members of the log: {', '.join(missing)}. Members are: {', '.join(data['people']) or '(none)'}. "
                        "Use their names exactly, or ask; new people are added on the 账本 tab."), True, None
            same = [x for x in data["items"] if x["date"] == e["date"] and x["currency"] == e["currency"] and abs(x["amount"] - e["amount"]) < .01]
            title = f"{e['what']} · {fmt_amount(e['amount'], e['currency'])}"
            card = store.propose("expense", e, ("Expense: " if lang_en else "记账：") + title, expense_card_rows(e, lang_en), by)
            print(f"[{store.slug}:money] proposal {card['id']} by {by or '?'}: {title}", flush=True)
            note = (f" Note: the log already has {same[0]['what']} for the same amount on that day; mention it in case it's a duplicate." if same else "")
            return ("Proposal {id} is waiting for approval: the page shows the person a card with this expense, with "
                    "Approve and Not now. Nothing is saved until they approve it. In a sentence, say what you read and "
                    "proposed, in the language they wrote in; don't ask them to type yes.").format(id=card["id"]) + note, False, card
        if name == "undo_plan_change":
            body = UndoIn.model_validate(raw)
            r, later, _ = store.plan.try_undo(body.change_id, body.also_later)
            undone = [{"op": "undo", "path": x["id"], "before": x.get("summary", ""), "after": ""} for x in [r] + later]
            card = store.propose("undo", {"change_id": body.change_id, "also_later": body.also_later},
                                 ("Undo: " if lang_en else "撤销：") + r.get("summary", ""), undone, by)
            print(f"[{store.slug}:plan] proposal {card['id']} by {by or '?'}: undo {body.change_id}", flush=True)
            return waiting.format(id=card["id"]), False, card
    except PlanError as e:
        return str(e), True, None
    except ValueError as e:
        return json.dumps({"INVALID_INPUT": str(e)[:800]}), True, None
    return f"Unknown tool {name}.", True, None


# ---------- Streaming Chat ----------

INTERRUPTED = "This part of the response was interrupted before it finished."
STRAY_ONE = re.compile(
    r"^\s*(?:<(?:thinking_mode|max_thinking_length|thinking_effort)>[^<]{0,80}</(?:thinking_mode|max_thinking_length|thinking_effort)>"
    r"|<thinking>[\s\S]{0,4000}?</thinking>)\s*"
)
STRAY_OPEN = ("<thinking_mode>", "<max_thinking_length>", "<thinking_effort>", "<thinking>")


def unstray(hold: str) -> tuple[str | None, str]:
    while True:
        m = STRAY_ONE.match(hold)
        if not m:
            break
        hold = hold[m.end():]
    head = hold.lstrip()
    if not head:
        return None, ""
    if any(head.startswith(t) or t.startswith(head) for t in STRAY_OPEN):
        limit = 4100 if head.startswith("<thinking>") else 120
        return (hold, "") if len(hold) > limit else (None, hold)
    return hold, ""


def sse(obj: dict) -> str:
    return f"data: {json.dumps(obj)}\n\n"


async def answer(store: TripStore, messages: list[dict], lang_en: bool = False, asker: str = ""):
    betas, extra = [], {}
    if FALLBACKS != "off":
        betas.append("server-side-fallback-2026-07-01")
        extra["fallbacks"] = FALLBACKS
    thinking = None
    if not LOCAL_AI:
        betas.append("thinking-display-updates-2026-08-18")
        thinking = {"type": "adaptive", "display": "updates"}
    web_tool = trip_web_search_tool(store.plan.trip)
    mine = [TASK_TOOL, MAP_TOOL, *PLAN_TOOLS, *EXPENSE_TOOLS, *VAULT_TOOLS]
    own = [dict(t, eager_input_streaming=True) for t in mine] if not LOCAL_AI else mine
    tools = [web_tool, *own]
    wrote = False
    try:
        for rnd in range(12):
            try:
                stream_cm = client.beta.messages.stream(
                    model=MODEL,
                    max_tokens=16000,
                    system=[{"type": "text", "text": store.system_prompt(), "cache_control": {"type": "ephemeral"}}],
                    messages=messages,
                    tools=tools,
                    output_config={"effort": EFFORT},
                    **({"thinking": thinking} if thinking else {}),
                    **({"betas": betas} if betas else {}),
                    **extra,
                )
                stream = await stream_cm.__aenter__()
            except anthropic.BadRequestError as e:
                if thinking and ("display" in str(e) or "thinking" in str(e)):
                    print(f"[{store.slug}:chat] progress notes not available: {e.message}", flush=True)
                    thinking = None
                    betas = [b for b in betas if not b.startswith("thinking-display")]
                    continue
                if tools and "tool" in str(e).lower():
                    if web_tool in tools:
                        print(f"[{store.slug}:chat] web search not available on this AI server; continuing without it", flush=True)
                        tools = [t for t in tools if t is not web_tool]
                    else:
                        print(f"[{store.slug}:chat] tools not available on this AI server; answering from the plan alone", flush=True)
                        tools = []
                    continue
                raise
            try:
                fresh, hold = True, ""
                async for event in stream:
                    if event.type == "content_block_delta" and event.delta.type == "thinking_delta":
                        if thinking and event.delta.thinking and event.delta.thinking != INTERRUPTED:
                            yield sse({"type": "note", "id": f"{rnd}-{event.index}", "text": event.delta.thinking})
                    elif event.type == "text":
                        out = event.text
                        if fresh:
                            out, hold = unstray(hold + out)
                            if not out:
                                continue
                            if wrote:
                                yield sse({"type": "text", "text": "\n\n"})
                        fresh, wrote = False, True
                        yield sse({"type": "text", "text": out})
                    elif event.type == "content_block_start":
                        b = event.content_block
                        if b.type != "text" and hold.strip():
                            yield sse({"type": "text", "text": ("\n\n" if wrote else "") + hold})
                            fresh, wrote, hold = False, True, ""
                        if b.type == "tool_use" and b.name in (TASK_TOOL["name"], MAP_TOOL["name"]):
                            pass
                        elif b.type in ("server_tool_use", "tool_use"):
                            yield sse({"type": "step", "id": b.id, "label": step_label(b.name, None, lang_en), "state": "running"})
                        elif b.type in ("web_search_tool_result", "web_fetch_tool_result"):
                            yield sse({"type": "step", "id": b.tool_use_id, "state": "done"})
                    elif event.type == "content_block_stop":
                        b = getattr(event, "content_block", None)
                        if b is not None and b.type == "tool_use" and b.name == TASK_TOOL["name"]:
                            items = task_items(b.input)
                            if items:
                                yield sse({"type": "tasks", "items": items})
                        elif b is not None and b.type in ("server_tool_use", "tool_use") and b.name != MAP_TOOL["name"]:
                            yield sse({"type": "step", "id": b.id, "label": step_label(b.name, b.input if isinstance(b.input, dict) else {}, lang_en)})
                if hold.strip():
                    yield sse({"type": "text", "text": ("\n\n" if wrote else "") + hold})
                    wrote = True
                final = await stream.get_final_message()
            except ValueError:
                print(f"[{store.slug}:chat] unreadable tool input; asking again", flush=True)
                continue
            finally:
                await stream_cm.__aexit__(None, None, None)

            u = final.usage
            print(f"[{store.slug}:chat] stop={final.stop_reason} in={u.input_tokens} cache_read={u.cache_read_input_tokens} out={u.output_tokens}", flush=True)
            if final.stop_reason == "pause_turn":
                messages.append({"role": "assistant", "content": final.content})
                continue
            if final.stop_reason == "tool_use":
                messages.append({"role": "assistant", "content": final.content})
                results = []
                for b in final.content:
                    if b.type != "tool_use":
                        continue
                    if b.name == TASK_TOOL["name"]:
                        ok = task_items(b.input) is not None
                        results.append({"type": "tool_result", "tool_use_id": b.id,
                                        **({"content": "Shown."} if ok else {"content": "Each task needs text and a status of pending, in_progress or done; at most 8.", "is_error": True})})
                        continue
                    if b.name == MAP_TOOL["name"]:
                        mc, text = map_card(store, b.input, lang_en)
                        if mc:
                            yield sse({"type": "map", "map": mc})
                        results.append({"type": "tool_result", "tool_use_id": b.id, "content": text, **({} if mc else {"is_error": True})})
                        continue
                    text, err, card = await run_plan_tool(store, b.name, b.input if isinstance(b.input, dict) else {}, asker, lang_en)
                    yield sse({"type": "step", "id": b.id, "state": "error" if err else "done"})
                    if card:
                        yield sse({"type": "approval", "card": card})
                    results.append({"type": "tool_result", "tool_use_id": b.id, "content": text, **({"is_error": True} if err else {})})
                messages.append({"role": "user", "content": results})
                continue
            if final.stop_reason == "refusal":
                yield sse({"type": "error", "message": "助手没法回答这个问题，换个说法试试。"})
            break
    except anthropic.RateLimitError:
        yield sse({"type": "error", "message": "AI 服务正忙，过一分钟再试。"})
    except anthropic.AuthenticationError:
        print("[chat] Anthropic authentication failed: check ANTHROPIC_API_KEY in backend/.env", flush=True)
        yield sse({"type": "error", "message": "行程服务器的 AI 密钥没配置好。"})
    except anthropic.APIStatusError as e:
        print(f"[chat] API error {e.status_code}: {e.message}", flush=True)
        yield sse({"type": "error", "message": f"AI 服务返回了错误（{e.status_code}）。"})
    except anthropic.APIConnectionError:
        yield sse({"type": "error", "message": "行程服务器连不上 AI 服务。"})
    except Exception as e:
        print(f"[chat] {type(e).__name__}: {e}", flush=True)
        yield sse({"type": "error", "message": "行程服务器出错了，告诉行程作者。"})
    yield sse({"type": "done"})


# ---------- Google Places Helpers (Shared Monthly Cap, Per-Trip Cache) ----------

def _read_cache(path: Path) -> dict:
    """A place cache: safe to start over if the file is damaged, since everything in it can be fetched again."""
    try:
        return read_json(path, {})
    except ValueError:
        print(f"[places] {path.name} was damaged; starting it over", flush=True)
        return {}


def _gplaces_take_budget(n: int = 1) -> bool:
    month = datetime.now(SERVER_TZ).strftime("%Y-%m")
    u = read_json(_GPHOTOS_USAGE_FILE, {"month": month, "calls": 0})
    if u.get("month") != month:
        u = {"month": month, "calls": 0}
    if u["calls"] + n > GOOGLE_PLACES_MONTHLY_CAP:
        return False
    u["calls"] += n
    write_json(_GPHOTOS_USAGE_FILE, u, indent=None)
    return True


def _gplaces_req(url: str, *, method: str = "GET", body: dict | None = None, field_mask: str | None = None) -> dict:
    headers = {"X-Goog-Api-Key": GOOGLE_PLACES_KEY, "Accept": "application/json"}
    if field_mask:
        headers["X-Goog-FieldMask"] = field_mask
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode("utf-8"))


def _fetch_google_place_photos(place: dict, cached_gid: str = "") -> tuple[str, list[dict], bool]:
    gid = cached_gid or (place.get("gid") or "").strip()
    ll = place.get("ll") or []
    query = place.get("local") or place.get("en") or place.get("zh") or ""
    raw_photos: list[dict] = []

    if gid:
        if not _gplaces_take_budget(1):
            return gid, [], True
        res = _gplaces_req(f"https://places.googleapis.com/v1/places/{gid}", field_mask="id,photos")
        raw_photos = res.get("photos") or []
    else:
        if not query or len(ll) != 2:
            return "", [], False
        if not _gplaces_take_budget(1):
            return "", [], True
        res = _gplaces_req(
            "https://places.googleapis.com/v1/places:searchText",
            method="POST",
            body={
                "textQuery": query,
                "locationBias": {"circle": {"center": {"latitude": ll[0], "longitude": ll[1]}, "radius": 3000.0}},
                "maxResultCount": 1,
            },
            field_mask="places.id,places.photos",
        )
        hits = res.get("places") or []
        if not hits:
            return "", [], False
        gid = hits[0].get("id") or ""
        raw_photos = hits[0].get("photos") or []

    out: list[dict] = []
    capped = False
    alt = place.get("en") or place.get("local") or place.get("zh") or ""
    for p in raw_photos[:GOOGLE_PLACES_MAX_PHOTOS]:
        pname = p.get("name")
        if not pname:
            continue
        if not _gplaces_take_budget(1):
            capped = True
            break
        try:
            media = _gplaces_req(f"https://places.googleapis.com/v1/{pname}/media?maxWidthPx=1600&skipHttpRedirect=true")
        except Exception:
            continue
        uri = media.get("photoUri")
        if not uri:
            continue
        attrs = p.get("authorAttributions") or []
        a0 = attrs[0] if attrs else {}
        out.append({
            "src": uri,
            "w": p.get("widthPx") or 1600,
            "h": p.get("heightPx") or 1067,
            "author": a0.get("displayName") or "Google Maps",
            "page": a0.get("uri") or "https://maps.google.com/",
            "source": "google",
            "alt": alt,
        })
    return gid, out, capped


_GINFO_FIELDS = "id,displayName,location,primaryType,types,websiteUri,businessStatus,regularOpeningHours"
# Google types for places that are areas or open ground rather than a building with a door: their
# "opening hours", when Google has any, belong to a visitor centre or car park, not the place itself.
_GINFO_AREA_TYPES = {
    "locality", "political", "administrative_area_level_1", "administrative_area_level_2",
    "administrative_area_level_3", "sublocality", "neighborhood", "natural_feature", "park",
    "national_park", "state_park", "hiking_area", "beach", "island", "archipelago", "lake", "river",
    "mountain_peak", "campground", "plaza", "marina", "scenic_spot", "colloquial_area", "route",
}
_GINFO_MAX_DIST_M = 1000  # a venue Google puts further than this from the plan's pin is someone else
_GINFO_MAX_DIST_AREA_M = 5000  # areas are big, and Google's pin for one can sit far from ours


def _dist_m(a: list, b: list) -> float:
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(h))


def _name_words(text: str) -> set[str]:
    t = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode().lower()
    return {w for w in re.split(r"[^a-z0-9]+", t) if len(w) >= 3}


_NAME_STOP = {"the", "and", "old", "new", "gamle", "museum", "church", "kirke", "kirkja", "kyrka",
              "station", "centre", "center", "city", "town", "visitor", "national", "park"}


def _ginfo_match(place: dict, h: dict) -> dict:
    """Judge whether Google's hit is the place the plan means: close to the plan's pin and sharing a
    real word of its name (local or English). Returns the fields the page needs to trust the hours."""
    loc = h.get("location") or {}
    g_ll = [loc.get("latitude"), loc.get("longitude")] if loc else []
    name = ((h.get("displayName") or {}).get("text") or "").strip()
    types = [h.get("primaryType") or ""] + list(h.get("types") or [])
    types = [t for t in dict.fromkeys(types) if t]
    area = any(t in _GINFO_AREA_TYPES for t in types)
    ll = place.get("ll") or []
    dist = round(_dist_m(ll, g_ll)) if len(ll) == 2 and len(g_ll) == 2 and None not in g_ll else None
    ours = _name_words(place.get("local", "")) | _name_words(place.get("en", ""))
    theirs = _name_words(name)
    strong = (ours - _NAME_STOP) & (theirs - _NAME_STOP)
    name_ok = bool(strong) if ours and theirs else None  # None: nothing comparable (e.g. Chinese-only)
    near = dist is not None and dist <= (_GINFO_MAX_DIST_AREA_M if area else _GINFO_MAX_DIST_M)
    match = near and name_ok is not False
    return {"name": name, "types": types, "area": area, "dist_m": dist, "match": bool(match)}


def _fetch_google_place_info(place: dict, cached_gid: str = "") -> tuple[str, dict, bool]:
    gid = cached_gid or (place.get("gid") or "").strip()
    ll = place.get("ll") or []
    query = place.get("local") or place.get("en") or place.get("zh") or ""
    if gid:
        if not _gplaces_take_budget(1):
            return gid, {}, True
        h = _gplaces_req(
            f"https://places.googleapis.com/v1/places/{gid}?languageCode=en",
            field_mask=_GINFO_FIELDS,
        )
    else:
        if not query or len(ll) != 2:
            return "", {}, False
        if not _gplaces_take_budget(1):
            return "", {}, True
        res = _gplaces_req(
            "https://places.googleapis.com/v1/places:searchText",
            method="POST",
            body={
                "textQuery": query,
                "languageCode": "en",
                "locationBias": {"circle": {"center": {"latitude": ll[0], "longitude": ll[1]}, "radius": 3000.0}},
                "maxResultCount": 1,
            },
            field_mask=",".join("places." + f for f in _GINFO_FIELDS.split(",")),
        )
        hits = res.get("places") or []
        if not hits:
            return "", {}, False
        h = hits[0]
        gid = h.get("id") or ""
    return gid, {
        "website": h.get("websiteUri") or "",
        "status": h.get("businessStatus") or "",
        "hours": h.get("regularOpeningHours") or {},
        **_ginfo_match(place, h),
    }, False


def _ginfo_out(entry: dict, *, enabled: bool, cached: bool) -> dict:
    return {
        "enabled": enabled,
        "cached": cached,
        "website": entry.get("website", ""),
        "status": entry.get("status", ""),
        "hours": entry.get("hours") or {},
        # Older cache entries predate the match check: report them as unchecked (None), not as a match.
        "match": entry.get("match"),
        "name": entry.get("name", ""),
        "area": entry.get("area", False),
        "dist_m": entry.get("dist_m"),
    }


# ---------- Trip API (mounted at /t/{trip_slug}) ----------

router = APIRouter()


@router.get("/api/health")
async def trip_health(store: Store, authorization: OptHeader = None):
    """What the page needs before it loads a trip: whether it's up, how to sign in, and what this visitor may see."""
    try:
        access = store.principal(authorization, allow_public=True).access
    except HTTPException:
        access = "locked"
    return {"ok": True, "model": MODEL, "trip": store.slug, "visibility": store.visibility(), "access": access, "auth": _auth_options()}


# ---------- Accounts, Sign-In & Trip Members ----------

class GoogleIn(BaseModel):
    credential: str = Field(min_length=20, max_length=8000)
    invite: str = Field(default="", max_length=200)  # the invite link's token, when signing in from one


class DevSignInIn(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    name: str = Field(default="", max_length=60)
    invite: str = Field(default="", max_length=200)


class MemberIn(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    role: str = Field(default="member", pattern="^(owner|member)$")


class MemberUpdateIn(BaseModel):
    key: str = Field(min_length=1, max_length=200)
    role: str | None = Field(default=None, pattern="^(owner|member)$")
    name: str | None = Field(default=None, max_length=24)
    ledgerName: str | None = Field(default=None, max_length=24)


class MemberKeyIn(BaseModel):
    key: str = Field(min_length=1, max_length=200)


class InviteIn(BaseModel):
    role: str = Field(default="member", pattern="^(owner|member)$")
    days: int = Field(default=14, ge=1, le=90)
    uses: int = Field(default=10, ge=1, le=50)
    personal: bool = False  # one person's link: it works once, and they can join with just a name
    name: str = Field(default="", max_length=60)


class InviteIdIn(BaseModel):
    id: str = Field(pattern=r"^[0-9a-f]{10}$")


class LinkSignInIn(BaseModel):
    invite: str = Field(min_length=8, max_length=200)
    name: str = Field(default="", max_length=60)


class AcceptIn(BaseModel):
    token: str = Field(min_length=8, max_length=200)


class AdminMembersIn(BaseModel):
    op: str = Field(pattern="^(list|add|remove|invite)$")
    email: str = Field(default="", max_length=200)
    role: str = Field(default="member", pattern="^(owner|member)$")
    days: int = Field(default=14, ge=1, le=90)


def _auth_options() -> dict:
    return {"google": GOOGLE_CLIENT_ID, "dev": AUTH_DEV_FAKE}


def _me_fields(store: TripStore, who: Who) -> dict:
    return {
        "user": public_user(who.user),
        "tripRole": who.role,
        "name": who.name,
        "ledgerName": store.ledger_name(who.user) if who.role else "",
    }


def _signed_in(authorization: str | None) -> tuple[str, dict]:
    token = bearer(authorization)
    user = ACCOUNTS.session_user(token) if token else None
    if not user:
        raise HTTPException(401, "请先登录。")
    return token, user


def _session_reply(store: TripStore, token: str, user: dict) -> dict:
    role = store.members.role_of(user)
    if role:
        who = Who("member", role, user, store.members.display_name(user))
    else:
        who = Who("public" if store.visibility() == "public-itinerary" else "none", None, user)
    return {"token": token, "access": who.access, "visibility": store.visibility(), **_me_fields(store, who)}


_auth_hits: list[float] = []


def _auth_rate_limit() -> None:
    """At most 60 sign-ins a minute for the whole server. Behind a tunnel every request arrives from localhost and any
    forwarded address can be made up, so there's no honest per-person key to use."""
    now = time.time()
    _auth_hits[:] = [t for t in _auth_hits if now - t < 60]
    if len(_auth_hits) >= 60:
        raise HTTPException(429, "登录太频繁了，请稍后再试。")
    _auth_hits.append(now)


def _approve(store: TripStore, uid: str, email: str, invite: str, picture: str = "") -> None:
    """Only people someone added may sign in: an email on any trip's member list on this server (added by an owner, or
    with scripts/plan.sh add-member), or someone holding an open invite link to this trip. Anyone else gets a 403 and no
    account is made for them."""
    if invite and store.members.invite_open(invite):
        return
    for slug in trip_slugs():
        try:
            if get_store(slug).members.lists(uid, email):
                return
        except (HTTPException, SystemExit, ValueError, OSError):
            continue
    print(f"[auth] {email} isn't on any trip: sign-in refused", flush=True)
    raise HTTPException(403, {"code": "not_listed", "email": email, "picture": picture})


@router.post("/api/auth/google")
async def auth_google(body: GoogleIn, store: Store):
    """Sign in with a Google ID token from Google Identity Services. Returns this server's login token and what the
    person may see on this trip."""
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(503, "这个服务器还没有开启 Google 登录。")
    _auth_rate_limit()
    try:
        info = await asyncio.to_thread(verify_google, body.credential, GOOGLE_CLIENT_ID)
    except Exception as e:
        print(f"[auth] Google sign-in refused: {e}", flush=True)
        raise HTTPException(401, "Google 登录没有通过，请再试一次。")
    _approve(store, "g:" + info["sub"], info["email"], body.invite, info.get("picture", ""))
    user = ACCOUNTS.upsert("g:" + info["sub"], info["email"], info.get("name", ""), info.get("given_name", ""), info.get("picture", ""))
    token = ACCOUNTS.start_session(user["id"])
    print(f"[auth] {user['email']} signed in", flush=True)
    return _session_reply(store, token, user)


@router.post("/api/auth/dev")
async def auth_dev(body: DevSignInIn, req: Request, store: Store):
    """Local testing only (AUTH_DEV_FAKE=1 and a localhost Host): sign in as any email without Google."""
    host = (req.headers.get("host") or "").split(":")[0]
    if not AUTH_DEV_FAKE or host not in ("localhost", "127.0.0.1") or req.headers.get("x-forwarded-for"):
        raise HTTPException(404, "Not Found")
    email = norm_email(body.email)
    _approve(store, "dev:" + email, email, body.invite)
    user = ACCOUNTS.upsert("dev:" + email, email, body.name or email.split("@")[0], (body.name or email.split("@")[0]).split(" ")[0])
    return _session_reply(store, ACCOUNTS.start_session(user["id"]), user)


def _open_invite(store: TripStore, token: str) -> dict:
    inv = store.members.find_invite(token)
    if not inv or (inv.get("uid") and not (ACCOUNTS.get(inv["uid"]) and store.members.lists(inv["uid"], ""))):
        raise HTTPException(410, "邀请链接已失效。")
    return inv


@router.post("/api/invites/info")
async def invite_info(body: AcceptIn, store: Store):
    """What the sign-in card offers whoever opened an invite link. Looking doesn't use the link up."""
    inv = _open_invite(store, body.token)
    name = ACCOUNTS.get(inv["uid"]).get("name", "") if inv.get("uid") else inv.get("name", "")
    return {"personal": bool(inv.get("personal")), "relink": bool(inv.get("uid")), "name": name}


@router.post("/api/auth/link")
async def auth_link(body: LinkSignInIn, store: Store):
    """Sign in with a personal invite link, without Google: a new person joins under the name they type; a link made
    for someone who already joined this way signs them back in. Either works once. There is no await between checking
    the link and using it up, so two people can't both use it."""
    _auth_rate_limit()
    inv = _open_invite(store, body.invite)
    if inv.get("uid"):
        user = ACCOUNTS.get(inv["uid"])
        store.members.use_invite(inv)
    else:
        if not inv.get("personal"):
            raise HTTPException(403, "这个链接要用 Google 登录。")
        name = clean_name(body.name)
        if not name:
            raise HTTPException(400, "写一下你的名字。")
        # the ledger and approvals go by name, so two people can't share one
        if any(n.casefold() == name.casefold() for n in store.member_names()):
            raise HTTPException(409, "已经有同行人叫这个名字了，换一个吧。")
        uid = LINK_UID + secrets.token_urlsafe(12)
        try:
            store.members.join_by_link(inv, uid)
        except ValueError as e:
            raise HTTPException(400, str(e))
        user = ACCOUNTS.upsert(uid, "", name, name)
    print(f"[{store.slug}:members] {user['id']} signed in with an invite link", flush=True)
    return _session_reply(store, ACCOUNTS.start_session(user["id"]), user)


@router.post("/api/auth/logout")
async def auth_logout(authorization: OptHeader = None):
    ACCOUNTS.end_session(bearer(authorization))
    return {"ok": True}


@router.get("/api/me")
async def me(store: Store, authorization: OptHeader = None):
    """Who this page is signed in as, and what they may see on this trip. Never 403: someone signed in who isn't a
    member of a private trip gets access "none"."""
    try:
        who = store.principal(authorization, allow_public=True)
    except HTTPException as e:
        if e.status_code != 403:
            raise
        _, user = _signed_in(authorization)
        who = Who("none", None, user)
    return {"access": who.access, "visibility": store.visibility(), "auth": _auth_options(), **_me_fields(store, who)}


@router.get("/api/members")
async def list_members(store: Store, who: Member):
    out = store.members.listing(ACCOUNTS)
    if who.role != "owner":
        # Members see who else is coming, not emails or invites.
        out = {"members": [{"name": m["name"] or ((m["account"] or {}).get("given") or ""), "role": m["role"], "joined": m["joined"],
                            "account": {"picture": (m["account"] or {}).get("picture", ""), "name": (m["account"] or {}).get("name", "")}}
                           for m in out["members"]], "invites": []}
    return out


@router.post("/api/members")
async def add_member(body: MemberIn, store: Store, who: Owner):
    try:
        store.members.add(body.email, body.role, by=who.user["email"] or who.user["id"])
    except ValueError as e:
        raise HTTPException(400, str(e))
    return store.members.listing(ACCOUNTS)


@router.post("/api/members/update")
async def update_member(body: MemberUpdateIn, store: Store, who: Member):
    """Owners can change anyone; a member can change only their own display name and ledger name."""
    mine = body.key in (who.user["id"], who.user.get("email"))
    if who.role != "owner" and (not mine or body.role is not None):
        raise HTTPException(403, "只有行程管理员可以管理成员。")
    try:
        store.members.update(body.key, role=body.role, name=body.name, ledger_name=body.ledgerName)
    except LookupError as e:
        raise HTTPException(404, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))
    if who.role == "owner":
        return store.members.listing(ACCOUNTS)
    return {"ok": True, **_me_fields(store, Who("member", who.role, who.user, store.members.display_name(who.user)))}


def _other_trips(store: TripStore, uid: str) -> bool:
    """Whether this account is on another trip's list. A trip that can't be read counts as yes, to be safe."""
    for slug in trip_slugs():
        if slug == store.slug:
            continue
        try:
            if get_store(slug).members.lists(uid, ""):
                return True
        except (HTTPException, SystemExit, ValueError, OSError):
            return True
    return False


def _remove_member(store: TripStore, key: str) -> None:
    uid = store.members.remove(key).get("uid", "")
    if is_link_user(uid) and not _other_trips(store, uid):
        ACCOUNTS.delete(uid)  # nothing else can reach an account made from a link


@router.post("/api/members/remove")
async def remove_member(body: MemberKeyIn, store: Store, who: Owner):
    try:
        _remove_member(store, body.key)
    except LookupError as e:
        raise HTTPException(404, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))
    return store.members.listing(ACCOUNTS)


@router.post("/api/invites")
async def create_invite(body: InviteIn, store: Store, who: Owner):
    token = store.members.create_invite(body.role, by=who.user["email"] or who.user["id"], days=body.days, uses=body.uses,
                                        personal=body.personal, name=body.name, reuse=True)
    return {"token": token, "days": body.days, "uses": 1 if body.personal else body.uses, "role": body.role}


@router.post("/api/invites/cancel")
async def cancel_invite(body: InviteIdIn, store: Store, who: Owner):
    try:
        store.members.cancel_invite(body.id)
    except LookupError as e:
        raise HTTPException(404, str(e))
    return store.members.listing(ACCOUNTS)


@router.post("/api/invites/relink")
async def relink_member(body: MemberKeyIn, store: Store, who: Member):
    """A link that signs back in as someone who joined by link: for their other device, or after they lost their login.
    They can make their own. An owner can make one only for someone on no other trip, since it would open those too."""
    mine = body.key == who.user["id"]
    if not mine and who.role != "owner":
        raise HTTPException(403, "只有行程管理员可以管理成员。")
    if not is_link_user(body.key) or not ACCOUNTS.get(body.key) or not store.members.lists(body.key, ""):
        raise HTTPException(404, "没有这个成员。")
    if not mine and _other_trips(store, body.key):
        raise HTTPException(409, "对方也在别的行程里，请让对方自己生成链接，或移除后重新邀请。")
    days = 1 if mine else 14
    token = store.members.create_invite(by=who.user["email"] or who.user["id"], days=days, uid=body.key)
    return {"token": token, "days": days, "uses": 1}


@router.post("/api/invites/accept")
async def accept_invite(body: AcceptIn, store: Store, authorization: OptHeader = None):
    token, user = _signed_in(authorization)
    try:
        role = store.members.accept_invite(body.token, user)
    except LookupError as e:
        raise HTTPException(410, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))
    print(f"[{store.slug}:members] {user['email'] or user['id']} joined as {role}", flush=True)
    return _session_reply(store, token, user)


@router.post("/api/admin/members", dependencies=AdminOnly)
async def admin_members(body: AdminMembersIn, store: Store):
    """For scripts/plan.sh on the server (admin token): list, add or remove members, or make an invite link."""
    try:
        if body.op == "add":
            store.members.add(body.email, body.role, by="admin")
        elif body.op == "remove":
            _remove_member(store, body.email)
        elif body.op == "invite":
            return {"token": store.members.create_invite(body.role, by="admin", days=body.days), "days": body.days, "role": body.role}
    except LookupError as e:
        raise HTTPException(404, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))
    return store.members.listing(ACCOUNTS)


@router.post("/api/chat")
async def chat(body: ChatIn, store: Store, who: Member):
    daily_limit()

    msgs = [m.model_dump() for m in body.messages][-20:]
    while msgs and msgs[0]["role"] != "user":
        msgs.pop(0)
    if not msgs or msgs[-1]["role"] != "user":
        raise HTTPException(400, "最后一条消息必须是提问。")
    merged: list[dict] = []
    for m in msgs:
        if merged and merged[-1]["role"] == m["role"]:
            merged[-1]["content"] += "\n\n" + m["content"]
            merged[-1]["images"] += m["images"]
        else:
            merged.append(dict(m))

    now = datetime.now(trip_home_tz(store.plan.trip)).strftime("%A %B %-d, %Y, %H:%M")
    dest_tz, dest_label = trip_dest_tz(store.plan.trip)
    trip_now = datetime.now(dest_tz).strftime("%H:%M")
    ctx = [f"Right now it is {now} ({trip_now} in {dest_label})."]
    asker = who.name
    if asker:
        ctx.append(f"Asked by {asker}.")
    if body.context:
        view = {k: str(v)[:160] for k, v in body.context.items() if k in ("lang", "currency", "day", "time", "looking_at", "passport") and v}
        if view:
            ctx.append("On the planner they're viewing: " + ", ".join(f"{k}={v}" for k, v in view.items()) + ".")
    merged[-1]["content"] = f"<context>{' '.join(ctx)}</context>\n\n{merged[-1]['content']}"
    for i, m in enumerate(merged):
        imgs = m.pop("images", [])
        if imgs and i == len(merged) - 1 and m["role"] == "user":
            m["content"] = [*image_blocks(imgs[:4]), {"type": "text", "text": m["content"]}]

    lang_en = bool(body.context and body.context.get("lang") == "en")
    return StreamingResponse(
        answer(store, merged, lang_en, asker),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/api/expenses")
async def expenses(store: Store, who: Member):
    return store.read_ledger()


@router.post("/api/expenses")
async def add_expense(body: ExpenseIn, store: Store, who: Member):
    async with store.ledger_lock:
        data = store.read_ledger()
        if any(x["id"] == body.id for x in data["items"]):
            return data
        people = set(data["people"])
        if body.paidBy not in people or not set(body.split) <= people:
            raise HTTPException(400, "付款人和平摊的人都要先加进成员里。")
        if len(data["items"]) >= 5000:
            raise HTTPException(400, "账本满了。")
        item = body.model_dump()
        item["what"] = item["what"].strip()
        item["split"] = list(dict.fromkeys(item["split"]))
        item["ts"] = int(time.time() * 1000)
        if who.name:
            item["addedBy"] = who.name
        data["items"].append(item)
        store.write_ledger(data)
        return data


DRAFT_PROMPT = """You fill in one expense for a group travel ledger from what a traveller typed or a photo of a receipt.
Return the expense as JSON. Rules:
- what: a short label in the traveller's language ({lang}), e.g. 晚餐 · Noma or Groceries at Netto. At most 60 characters.
- amount: the total actually paid (on a receipt: the final total, tip included), as a number. null if you can't tell.
- currency: the ISO code. On a receipt, the one printed; otherwise what they said; otherwise the local currency of the
  trip day ({local}). null only if there is no clue at all.
- date: YYYY-MM-DD. "today" is {today}; resolve "yesterday", "last night", weekday names and receipt dates from it.
- cat: food (restaurants, cafés, bars), groceries (supermarkets), fuel, transport (trains, buses, ferries, taxis,
  parking, tolls, car rental), stay (lodging), tickets (museums, tours, activities), other.
- paidBy: who paid, as one of the members' names exactly. "I", "me", "我" means {me}. null if not said.
- split: who shares it, as members' names exactly. Everyone unless they say otherwise ("just me", "我和小王",
  "Anna and I"). "Just me" / "我自己" means only the payer.
- missing: what you could not tell and they should check, in {lang}, in a few words (e.g. 金额看不清). Empty if nothing.
Members: {members}."""


def draft_schema(people: list[str]) -> dict:
    name = {"type": "string", "enum": people} if people else {"type": "string"}
    return {
        "type": "object",
        "properties": {
            "what": {"type": "string"},
            "amount": {"anyOf": [{"type": "number"}, {"type": "null"}]},
            "currency": {"anyOf": [{"type": "string", "enum": list(CURRENCIES)}, {"type": "null"}]},
            "date": {"anyOf": [{"type": "string"}, {"type": "null"}]},
            "cat": {"type": "string", "enum": list(CATEGORIES)},
            "paidBy": {"anyOf": [name, {"type": "null"}]},
            "split": {"type": "array", "items": name},
            "missing": {"type": "string"},
        },
        "required": ["what", "amount", "currency", "date", "cat", "paidBy", "split", "missing"],
        "additionalProperties": False,
    }


def _json_in(text: str) -> dict:
    m = re.search(r"\{.*\}", text or "", re.S)
    return json.loads(m.group(0)) if m else {}


@router.post("/api/expenses/draft")
async def draft_expense(body: DraftIn, store: Store, who: Member):
    """Fill in the 账本 form from a sentence or a receipt photo. Nothing is saved: the traveller checks it and saves."""
    if not body.text.strip() and not body.images:
        raise HTTPException(400, "写一句话或者拍张小票。")
    daily_limit()
    data = store.read_ledger()
    people = data["people"]
    me = store.ledger_name(who.user) or who.name or "the person typing"
    dest_tz, _ = trip_dest_tz(store.plan.trip)
    today = body.today or datetime.now(dest_tz).strftime("%Y-%m-%d")
    local = ", ".join(store.plan.trip.get("currencies") or []) or "unknown"
    system = DRAFT_PROMPT.format(lang="English" if body.lang == "en" else "Chinese", local=local, today=today, me=me,
                                 members=", ".join(people) or "(none)")
    content = [*image_blocks(body.images), {"type": "text", "text": body.text.strip() or "(the receipt in the photo)"}]
    req = dict(model=MODEL, max_tokens=4000, system=system, messages=[{"role": "user", "content": content}],
               output_config={"effort": "low", "format": {"type": "json_schema", "schema": draft_schema(people)}})
    if FALLBACKS != "off":
        req.update(betas=["server-side-fallback-2026-07-01"], fallbacks=FALLBACKS)
    try:
        try:
            msg = await client.beta.messages.create(**req)
        except anthropic.BadRequestError as e:
            if "format" not in str(e) and "schema" not in str(e):
                raise
            # a local AI server without structured outputs: ask for JSON in words instead
            req["output_config"] = {"effort": "low"}
            req["system"] = system + "\nReply with only the JSON object, keys: what, amount, currency, date, cat, paidBy, split, missing."
            msg = await client.beta.messages.create(**req)
    except anthropic.RateLimitError:
        raise HTTPException(429, "AI 现在太忙了，等一下再试。")
    except (anthropic.APIStatusError, anthropic.APIConnectionError) as e:
        print(f"[{store.slug}:draft] {e}", flush=True)
        raise HTTPException(502, "AI 暂时连不上，请手动填写。")
    if msg.stop_reason == "refusal":
        raise HTTPException(422, "AI 没法识别这一笔，请手动填写。")
    try:
        d = _json_in(next((b.text for b in msg.content if b.type == "text"), ""))
    except ValueError:
        d = {}
    if not d:
        raise HTTPException(422, "AI 没看懂，请换个说法或手动填写。")
    # keep only what the form can take
    amt = d.get("amount")
    split = [n for n in dict.fromkeys(d.get("split") or []) if n in people]
    return {
        "what": str(d.get("what") or "")[:80],
        "amount": round(float(amt), 2) if isinstance(amt, (int, float)) and 0 < amt < 1e9 else None,
        "currency": d.get("currency") if d.get("currency") in CURRENCIES else None,
        "date": d.get("date") if re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(d.get("date") or "")) else None,
        "cat": d.get("cat") if d.get("cat") in CATEGORIES else "other",
        "paidBy": d.get("paidBy") if d.get("paidBy") in people else None,
        "split": split,
        "missing": str(d.get("missing") or "")[:120],
    }


@router.post("/api/expenses/people")
async def add_person(body: PersonIn, store: Store, who: Member):
    name = body.name.strip()
    if not name:
        raise HTTPException(400, "名字不能是空的。")
    async with store.ledger_lock:
        data = store.read_ledger()
        if name not in data["people"]:
            if len(data["people"]) >= 20:
                raise HTTPException(400, "最多 20 个人。")
            data["people"].append(name)
            store.write_ledger(data)
        return data


@router.post("/api/expenses/people/delete")
async def delete_person(body: PersonIn, store: Store, who: Member):
    async with store.ledger_lock:
        data = store.read_ledger()
        if body.name in data["linked"]:
            raise HTTPException(409, "这是行程成员，要在右上角的成员菜单里移除。")
        if any(x["paidBy"] == body.name or body.name in x["split"] for x in data["items"]):
            raise HTTPException(409, "这个人还有账目，先删掉相关的账再移除。")
        data["people"] = [p for p in data["people"] if p != body.name]
        store.write_ledger(data)
        return data


@router.post("/api/expenses/{item_id}/delete")
async def delete_expense(item_id: str, store: Store, who: Member):
    async with store.ledger_lock:
        data = store.read_ledger()
        data["items"] = [x for x in data["items"] if x["id"] != item_id]
        store.write_ledger(data)
        return data


# ---------- Places seen while wandering (shared ticks: "<date>|<place id>" -> who and when) ----------

SEEN_KEY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}\|[\w-]{1,80}$")


@router.get("/api/seen")
async def get_seen(store: Store, who: Member):
    return {"items": store.read_seen()}


@router.post("/api/seen")
async def set_seen(body: SeenIn, store: Store, who: Member):
    if not SEEN_KEY_RE.fullmatch(body.key):
        raise HTTPException(400, "Invalid key")
    async with store.seen_lock:
        items = store.read_seen()
        if body.on:
            items.setdefault(body.key, {"at": int(time.time() * 1000), "by": who.name or ""})
        else:
            items.pop(body.key, None)
        write_json(store.seen_file, {"items": items})
        return {"items": items}


# ---------- Private Booking Vault (Member-Only Details & PDF/Image Vouchers) ----------

@router.get("/api/bookings/details")
async def get_booking_details(store: Store, who: Member):
    return Response(json.dumps(store.read_vault(), ensure_ascii=False), media_type="application/json", headers={"Cache-Control": "private, no-store"})


@router.post("/api/bookings/{booking_id}/details")
async def save_booking_details(booking_id: str, body: BookingDetailsIn, store: Store, who: Member):
    if not BOOKING_ID_RE.fullmatch(booking_id):
        raise HTTPException(400, "Invalid booking id")
    async with store.vault_lock:
        data = store.read_vault()
        prev = data["items"].get(booking_id) or {}
        files = prev.get("files") if isinstance(prev.get("files"), list) else []
        cleaned = {f: getattr(body, f).strip() for f in VAULT_FIELDS if getattr(body, f).strip()}
        if not cleaned and not files:
            data["items"].pop(booking_id, None)
        else:
            entry = {**cleaned, "updatedAt": int(time.time() * 1000)}
            if files:
                entry["files"] = files
            data["items"][booking_id] = entry
        store.write_vault(data)
        return data


@router.post("/api/bookings/{booking_id}/files")
async def upload_booking_file(booking_id: str, body: VaultFileIn, store: Store, who: Member):
    if not BOOKING_ID_RE.fullmatch(booking_id):
        raise HTTPException(400, "Invalid booking id")

    raw_str = body.data.strip()
    mime = body.mime.strip().lower()
    m = DATA_URL_RE.match(raw_str)
    if m:
        mime = mime or m.group(1).lower()
        b64_payload = m.group(2)
    else:
        b64_payload = raw_str

    if mime not in VAULT_MIME_EXT:
        raise HTTPException(400, "仅支持 PDF、JPG、PNG、WEBP 或 GIF 文件。")
    try:
        raw_bytes = base64.b64decode(b64_payload, validate=True)
    except Exception:
        raise HTTPException(400, "文件编码无效。")
    if not raw_bytes or len(raw_bytes) > VAULT_MAX_FILE_BYTES:
        raise HTTPException(400, "文件为空或超过 10 MB 上限。")
    if not _verify_file_magic(mime, raw_bytes):
        raise HTTPException(400, "文件内容与声明的格式不匹配。")

    safe_name = re.sub(r"[\r\n\x00/\\]+", "_", body.name.strip())[:140] or f"voucher{VAULT_MIME_EXT[mime]}"

    async with store.vault_lock:
        data = store.read_vault()
        total_files = sum(len(v.get("files") or []) for v in data["items"].values() if isinstance(v, dict))
        if total_files >= VAULT_MAX_PER_TRIP:
            raise HTTPException(400, "该行程上传的凭证数量已达上限。")
        entry = dict(data["items"].get(booking_id) or {})
        files = list(entry.get("files") or [])
        if len(files) >= VAULT_MAX_PER_BOOKING:
            raise HTTPException(400, "单项预订最多上传 15 个凭证文件。")

        fid = "att_" + secrets.token_urlsafe(12)
        ext = VAULT_MIME_EXT[mime]
        store.private_dir.mkdir(parents=True, exist_ok=True)
        store.ensure_private_dir()
        write_bytes(store.attachments_dir / f"{fid}{ext}", raw_bytes, private=True)

        meta = {
            "id": fid,
            "name": safe_name,
            "mime": mime,
            "size": len(raw_bytes),
            "ts": int(time.time() * 1000),
        }
        files.append(meta)
        entry["files"] = files
        entry["updatedAt"] = meta["ts"]
        data["items"][booking_id] = entry
        store.write_vault(data)
        return {"file": meta, "items": data["items"]}


@router.get("/api/bookings/files/{file_id}")
async def get_booking_file(file_id: str, store: Store, who: Member):
    found = store.find_vault_file(file_id)
    if not found:
        raise HTTPException(404, "凭证文件不存在。")
    _, meta, path = found
    if not path.is_file():
        raise HTTPException(404, "凭证文件已丢失。")
    ascii_name = re.sub(r'[^A-Za-z0-9._ -]', "_", meta.get("name") or file_id).strip() or file_id
    utf8_name = urllib.parse.quote(meta.get("name") or file_id, safe="")
    headers = {
        "Content-Disposition": f'inline; filename="{ascii_name}"; filename*=UTF-8\'\'{utf8_name}',
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
    }
    return Response(path.read_bytes(), media_type=meta.get("mime") or "application/octet-stream", headers=headers)


@router.post("/api/bookings/{booking_id}/files/{file_id}/delete")
async def delete_booking_file(booking_id: str, file_id: str, store: Store, who: Member):
    if not BOOKING_ID_RE.fullmatch(booking_id) or not FILE_ID_RE.fullmatch(file_id):
        raise HTTPException(400, "Invalid id")
    async with store.vault_lock:
        data = store.read_vault()
        entry = dict(data["items"].get(booking_id) or {})
        files = list(entry.get("files") or [])
        removed = [f for f in files if isinstance(f, dict) and f.get("id") == file_id]
        if not removed:
            raise HTTPException(404, "凭证文件不存在。")
        remaining = [f for f in files if not (isinstance(f, dict) and f.get("id") == file_id)]
        ext = VAULT_MIME_EXT.get(removed[0].get("mime", ""))
        if ext:
            path = (store.attachments_dir / f"{file_id}{ext}").resolve()
            try:
                path.relative_to(store.attachments_dir.resolve())
                path.unlink(missing_ok=True)
            except (ValueError, OSError):
                pass
        if remaining:
            entry["files"] = remaining
        else:
            entry.pop("files", None)
        has_text = any(str(entry.get(f) or "").strip() for f in VAULT_FIELDS)
        if not has_text and not remaining:
            data["items"].pop(booking_id, None)
        else:
            entry["updatedAt"] = int(time.time() * 1000)
            data["items"][booking_id] = entry
        store.write_vault(data)
        return data


# ---------- Hotels the group is choosing between (member-only) ----------

@router.get("/api/hotels")
async def get_hotels(store: Store, who: Member):
    return Response(json.dumps({"items": store.read_hotels()}, ensure_ascii=False), media_type="application/json", headers={"Cache-Control": "private, no-store"})


@router.post("/api/admin/hotels", dependencies=AdminOnly)
async def admin_hotels(body: HotelsIn, store: Store):
    """For scripts/plan.sh on the server (admin token): add, replace (same id) or remove hotels; returns the list."""
    days = {d["date"] for d in store.plan.trip["days"]}
    items = {h["id"]: h for h in store.read_hotels()}
    for h in body.put:
        off = [n.isoformat() for n in h.nights if n.isoformat() not in days]
        if off:
            raise HTTPException(400, f"{h.id}: not a day of this trip: {', '.join(off)}")
        items[h.id] = h.model_dump(mode="json")
    for hid in body.remove:
        if items.pop(hid, None) is None:
            raise HTTPException(404, f"no hotel '{hid}'")
    if body.put or body.remove:
        store.ensure_private_dir()
        write_json(store.hotels_file, {"items": list(items.values())}, private=True)
    return {"items": list(items.values())}


@router.get("/api/plan/rev")
async def plan_rev(store: Store, who: Viewer):
    role = who.access
    return Response(json.dumps(store.plan_meta(role), ensure_ascii=False), media_type="application/json", headers={"Cache-Control": "no-store", "Vary": "Authorization"})


@router.get("/api/plan")
async def get_plan(store: Store, who: Viewer, en: int = 1, if_none_match: OptHeader = None, accept_encoding: OptHeader = None):
    role = who.access
    return store.plan_response("all" if en else "zh", if_none_match, accept_encoding, role=role)


@router.get("/api/plan/en")
async def get_plan_en(store: Store, who: Viewer, if_none_match: OptHeader = None, accept_encoding: OptHeader = None):
    role = who.access
    return store.plan_response("en", if_none_match, accept_encoding, role=role)


# One place's deep-dive article with its English. The URL carries the article's version (?v=, from guideV in the
# plan), so the answer never changes for that URL: the page keeps it until the article changes.
@router.get("/api/guide/{pid}")
async def get_guide(pid: str, store: Store, who: Viewer, accept_encoding: OptHeader = None):
    raw = store.guide_body(pid)
    headers = {"Cache-Control": "private, max-age=31536000, immutable", "Vary": "Accept-Encoding, Authorization"}
    if "gzip" in (accept_encoding or ""):
        return Response(gzip.compress(raw, 6), media_type="application/json", headers={**headers, "Content-Encoding": "gzip"})
    return Response(raw, media_type="application/json", headers=headers)


@router.post("/api/plan/replace", dependencies=AdminOnly)
async def replace_plan(body: ReplaceIn, trip_slug: str):
    """A whole new version of the plan from a laptop (scripts/plan.sh push). The first push of a new slug creates
    the trip; its members are added separately (scripts/plan.sh add-member)."""
    slug = trip_slug.strip().lower()
    if not SLUG_RE.fullmatch(slug):
        raise HTTPException(400, "Invalid trip slug (use lowercase letters, digits, hyphens, underscores)")
    tdir = DATA / "trips" / slug
    if slug not in STORES and not (tdir / "plan" / "trip.json").exists():
        try:
            plan = Plan.bootstrap(tdir, body.trip, body.en, body.summary.strip(), validate=render_trip)
        except PlanError as e:
            raise HTTPException(422, str(e))
        STORES[slug] = TripStore(slug, tdir, plan_obj=plan)
        print(f"[{slug}] new trip created", flush=True)
        return {"change_id": "init", "rev": plan.rev, "created": True}
    store = get_store(slug)
    async with store.plan_lock:
        try:
            return store.plan.replace(body.trip, body.en, "laptop", body.summary.strip(), validate=render_trip)
        except PlanError as e:
            raise HTTPException(422, str(e))


@router.post("/api/plan/proposals/{pid}")
async def decide(pid: str, body: DecideIn, store: Store, who: Member):
    p = store.proposals.get(pid)
    if not p:
        raise HTTPException(410, "这个提议已经失效了（服务器重启过），请让助手再提一次。")
    if p["state"] == "waiting":
        p.update(decided=time.time(), decided_by=who.name)
        if not body.approve:
            p["state"] = "declined"
        elif p["kind"] == "expense":
            async with store.ledger_lock:
                e, data = p["payload"], store.read_ledger()
                missing = [n for n in [e["paidBy"], *e["split"]] if n not in data["people"]]
                if missing:
                    p.update(state="failed", error=f"{', '.join(missing)} 已经不在账本成员里了。")
                else:
                    iid = secrets.token_urlsafe(9)
                    data["items"].append({"id": iid, **e, "ts": int(time.time() * 1000), **({"addedBy": who.name} if who.name else {})})
                    store.write_ledger(data)
                    p.update(state="applied", change_id=iid)
                    print(f"[{store.slug}:money] {iid} added from proposal {pid} (approved by {who.name or '?'})", flush=True)
        else:
            async with store.plan_lock:
                try:
                    q, extra = p["payload"], {"approved_by": who.name} if who.name else {}
                    if p["kind"] == "edit":
                        out = store.plan.edit(q["changes"], q["en"], p["by"], q["summary"], validate=render_trip, extra=extra)
                    else:
                        out = store.plan.undo(q["change_id"], p["by"], q["also_later"], extra=extra)
                    p.update(state="applied", change_id=out["change_id"])
                    print(f"[{store.slug}:plan] {out['change_id']} applied proposal {pid} (approved by {who.name or '?'})", flush=True)
                except PlanError as e:
                    p.update(state="failed", error=str(e)[:600])
    return {"card": _card(p), **store.plan_meta()}


@router.get("/api/place-photos/{pid}")
async def place_photos(pid: str, store: Store, who: Viewer):
    role = who.access
    place = store.plan.trip.get("places", {}).get(pid)
    if not place:
        raise HTTPException(404, "Unknown place")

    now = time.time()
    cache = _read_cache(store.gphotos_cache_file)
    entry = cache.get(pid)
    if entry and now - entry.get("ts", 0) < _GPHOTOS_TTL and entry.get("photos"):
        return {"enabled": bool(GOOGLE_PLACES_KEY), "cached": True, "capped": False, "photos": entry["photos"]}

    # Guests on public itineraries only receive already-cached photos (never spend Google Places quota)
    if role == "public":
        return {"enabled": bool(GOOGLE_PLACES_KEY), "cached": bool(entry and entry.get("photos")), "capped": False, "photos": (entry or {}).get("photos", [])}

    if not GOOGLE_PLACES_KEY:
        return {"enabled": False, "cached": False, "capped": False, "photos": []}

    async with store.gplaces_lock:
        cache = _read_cache(store.gphotos_cache_file)
        entry = cache.get(pid)
        if entry and now - entry.get("ts", 0) < _GPHOTOS_TTL and entry.get("photos"):
            return {"enabled": True, "cached": True, "capped": False, "photos": entry["photos"]}
        try:
            async with _gplaces_usage_lock:
                gid, photos, capped = await asyncio.to_thread(
                    _fetch_google_place_photos, place, (entry or {}).get("gid", "")
                )
        except Exception as e:
            print(f"[{store.slug}:gphotos] {pid} failed: {e}", flush=True)
            return {"enabled": True, "cached": False, "capped": False, "photos": (entry or {}).get("photos", [])}
        if photos or gid:
            cache[pid] = {"gid": gid, "ts": now if photos else 0, "photos": photos or (entry or {}).get("photos", [])}
            write_json(store.gphotos_cache_file, cache, indent=None)
        return {"enabled": True, "cached": False, "capped": capped, "photos": cache.get(pid, {}).get("photos", [])}


@router.get("/api/place-info/{pid}")
async def place_info(pid: str, store: Store, who: Viewer):
    role = who.access
    place = store.plan.trip.get("places", {}).get(pid)
    if not place:
        raise HTTPException(404, "Unknown place")

    def fresh(e: dict | None) -> bool:
        # An entry from before the match check ("match" missing) is refetched once, by its saved id.
        return bool(e) and "match" in e and time.time() - e.get("ts", 0) < _GINFO_TTL

    now = time.time()
    cache = _read_cache(store.ginfo_cache_file)
    entry = cache.get(pid)
    if fresh(entry):
        return _ginfo_out(entry, enabled=bool(GOOGLE_PLACES_KEY), cached=True)

    # Guests on public itineraries only receive already-cached info (never spend Google Places quota)
    if role == "public":
        return _ginfo_out(entry or {}, enabled=bool(GOOGLE_PLACES_KEY), cached=bool(entry))

    if not GOOGLE_PLACES_KEY:
        return _ginfo_out({}, enabled=False, cached=False)

    async with store.gplaces_lock:
        cache = _read_cache(store.ginfo_cache_file)
        entry = cache.get(pid)
        if fresh(entry):
            return _ginfo_out(entry, enabled=True, cached=True)
        try:
            async with _gplaces_usage_lock:
                gid, info, capped = await asyncio.to_thread(
                    _fetch_google_place_info, place, (entry or {}).get("gid", "")
                )
        except Exception as e:
            print(f"[{store.slug}:ginfo] {pid} failed: {e}", flush=True)
            return _ginfo_out(entry or {}, enabled=True, cached=False)
        if not capped and isinstance(info, dict):
            cache[pid] = {"gid": gid, "ts": now, **info}
            write_json(store.ginfo_cache_file, cache, indent=None)
            if info and not info.get("match"):
                print(f"[{store.slug}:ginfo] {pid}: Google matched {info.get('name')!r} "
                      f"{info.get('dist_m')} m away, not trusted", flush=True)
        return _ginfo_out(cache.get(pid, info if isinstance(info, dict) else {}), enabled=True, cached=False)


@app.get("/api/health")
async def health():
    """Server-wide: is the backend up (for uptime checks)."""
    return {"ok": True, "model": MODEL, "trips": len(trip_slugs())}


@app.get("/api/trips")
async def list_trips(authorization: OptHeader = None):
    """The public trip list for the bare page: slug, title, dates and countries of each trip on this server, nothing
    else (the plan itself is behind each trip's own access rules). A trip whose plan has "hidden": true is left out."""
    token = bearer(authorization)
    user = ACCOUNTS.session_user(token) if token else None
    out = []
    for slug in trip_slugs():
        try:
            st = get_store(slug)
        except (HTTPException, SystemExit, ValueError, OSError) as e:
            print(f"[{slug}] can't be listed: {e}", flush=True)
            continue
        t = st.plan.trip
        if t.get("hidden"):
            continue
        role = st.members.role_of(user) if user else None
        out.append({
            "slug": slug,
            "title": t.get("title") or slug,
            "titleEn": t.get("titleEn") or "",
            "dates": {k: (t.get("dates") or {}).get(k, "") for k in ("start", "end")},
            "countries": [{"zh": c.get("zh", ""), "en": c.get("en", "")} for c in (t.get("countries") or {}).values() if isinstance(c, dict)],
            "visibility": st.visibility(),
            **({"role": role} if role else {}),
        })
    out.sort(key=lambda x: x["dates"]["start"] or "9999")
    return {"trips": out}


app.include_router(router, prefix="/t/{trip_slug}")


# ---------- Static Frontend Hosting ----------

@app.get("/config.js", include_in_schema=False)
async def config_js():
    """Served by this backend, the site talks to this same server rather than the one config.js names."""
    js = (DOCS / "config.js").read_text(encoding="utf-8")
    js = re.sub(r'apiRoot:\s*"https?://[^"]+"', 'apiRoot: window.location.origin', js)
    return Response(js, media_type="text/javascript", headers={"Cache-Control": "no-cache"})


class SiteFiles(StaticFiles):
    """The site's own files. A plan pulled to a laptop (docs/trips/<slug>/) is never served as a file: only the API
    hands out plans, with the public/private split applied."""

    async def get_response(self, path: str, scope):
        if path.replace("\\", "/").lstrip("/").split("/", 1)[0] == "trips":
            raise HTTPException(404, "Not Found")
        return await super().get_response(path, scope)


app.mount("/", SiteFiles(directory=DOCS, html=True), name="site")


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8791"))
    print(f"Site + multi-trip API: http://localhost:{port}/", flush=True)
    uvicorn.run(app, host="127.0.0.1", port=port)
