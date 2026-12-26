#!/usr/bin/env bash
# Manage trips on your server from a laptop. Every command runs over ssh on the server (or right here, with
# TRIP_SERVER=local), with the admin token that never leaves it.
#
#   scripts/plan.sh new <slug> <your-email>               # create a trip from docs/trips/<slug>/ and make you its owner
#   scripts/plan.sh pull <slug>                           # live plan -> docs/trips/<slug>/trip.json and i18n/en.json
#   scripts/plan.sh push <slug> "what changed"            # upload docs/trips/<slug>/ as the new live plan (undoable)
#   scripts/plan.sh list                                  # trips on the server
#
#   scripts/plan.sh members <slug>                        # who is on the trip, and open invite links
#   scripts/plan.sh add-member <slug> <email> [owner|member]  # they join on their first Google sign-in
#   scripts/plan.sh remove-member <slug> <email>        # joined by link: the l:... id that "members" shows
#   scripts/plan.sh invite <slug> [days] [owner|member]   # print an invite link (up to 10 people)
#
#   scripts/plan.sh hotels <slug>                         # hotels the group is choosing between, as JSON
#   scripts/plan.sh add-hotels <slug> <file.json>         # add them (a list; the same id replaces one)
#   scripts/plan.sh remove-hotel <slug> <id>
#
#   scripts/plan.sh visibility <slug> [public-itinerary|private]  # show or set who can see the itinerary
#
# Settings come from trip.env at the top of the repo (copy trip.env.example; it isn't committed), or the file named by
# TRIP_ENV:
#   TRIP_SERVER   ssh target of the server, e.g. me@my-pi.example.ts.net, or "local" when the backend runs on this machine
#   TRIP_SITE     the public site, e.g. https://me.github.io/trip/
#   TRIP_DIR      the backend's folder on the server (default ~/services/trip)
#   TRIP_PORT     the backend's local port on the server (default 8791)
set -euo pipefail
cd "$(dirname "$0")/.."
TRIP_ENV=${TRIP_ENV:-trip.env}  # another settings file, e.g. one for a test server
if [ -f "$TRIP_ENV" ]; then case $TRIP_ENV in /*) . "$TRIP_ENV" ;; *) . "./$TRIP_ENV" ;; esac; fi
: "${TRIP_SERVER:?set TRIP_SERVER in trip.env (see trip.env.example)}"
: "${TRIP_SITE:?set TRIP_SITE in trip.env (see trip.env.example)}"
TRIP_DIR=${TRIP_DIR:-'~/services/trip'}
TRIP_PORT=${TRIP_PORT:-8791}

# Run a shell command where the backend lives.
on_server() { if [ "$TRIP_SERVER" = local ]; then bash -c "$1"; else ssh "$TRIP_SERVER" "$1"; fi; }

usage() { sed -n '4,19p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2; }
need_slug() { [[ "${1:-}" =~ ^[a-z0-9][a-z0-9_-]{0,39}$ ]] || { echo "invalid or missing trip slug: '${1:-}' (lowercase letters, digits, - and _)" >&2; exit 2; }; }
need_role() { [[ "$1" = "owner" || "$1" = "member" ]] || { echo "role must be 'owner' or 'member'" >&2; exit 2; }; }

# POST stdin as JSON to the trip's API on the server, with the admin token.
admin_post() {
  local slug=$1 path=$2
  # Same order as the server: ADMIN_TOKEN in .env, else the token it wrote to data/admin.token.
  on_server "cd $TRIP_DIR && t=\$(grep -s '^ADMIN_TOKEN=' .env | cut -d= -f2-); [ -n \"\$t\" ] || t=\$(cat data/admin.token); \
    curl -sS -X POST http://127.0.0.1:$TRIP_PORT/t/$slug/api/$path -H 'Content-Type: application/json' -H \"X-Admin-Token: \$t\" --data-binary @-"
}
members_op() { python3 -c 'import json, sys; print(json.dumps(dict(zip(sys.argv[1::2], sys.argv[2::2]))))' "$@" | admin_post "$slug" admin/members; }
show_members() {
  python3 -c '
import json, sys
d = json.load(sys.stdin)
if "detail" in d:
    sys.exit("error: " + str(d["detail"]))
for m in d.get("members", []):
    a = m.get("account") or {}
    st = "joined" if m.get("joined") else "not signed in yet"
    print("%-7s %-36s %-24s %s" % (m["role"], m["email"] or m["key"], a.get("name") or m.get("name") or "", st))
if d.get("invites"):
    print("%d open invite link(s)" % len(d["invites"]))
'
}
show_hotels() {
  python3 -c '
import json, sys
d = json.load(sys.stdin)
if "items" not in d:
    sys.exit("error: " + json.dumps(d.get("detail", d), ensure_ascii=False))
print(json.dumps(d["items"], ensure_ascii=False, indent=1))
'
}
upload() {
  local slug=$1 summary=$2 dir="docs/trips/$1"
  [ -f "$dir/trip.json" ] || { echo "missing $dir/trip.json" >&2; exit 1; }
  python3 - "$dir/trip.json" "$dir/i18n/en.json" "$summary" <<'PY' | admin_post "$slug" plan/replace
import json, os, sys
tfile, efile, summary = sys.argv[1:4]
en = json.load(open(efile)) if os.path.exists(efile) else {}
print(json.dumps({"trip": json.load(open(tfile)), "en": en, "summary": summary[:200]}, ensure_ascii=False))
PY
  echo
}

cmd=${1:-}; slug=${2:-}
case "$cmd" in
  new)
    need_slug "$slug"; email=${3:-}
    [ -n "$email" ] || { echo "usage: scripts/plan.sh new <slug> <your-email>" >&2; exit 2; }
    upload "$slug" "New trip"
    members_op op add email "$email" role owner | show_members
    echo
    echo "Trip page:  ${TRIP_SITE%/}/?trip=$slug#all"
    echo "Sign in there with $email, then invite people from the menu under your name."
    ;;
  pull)
    need_slug "$slug"
    dir="docs/trips/$slug"; mkdir -p "$dir/i18n"
    on_server "cat $TRIP_DIR/data/trips/$slug/plan/trip.json" > "$dir/trip.json.tmp"
    on_server "cat $TRIP_DIR/data/trips/$slug/plan/en.json 2>/dev/null || echo '{}'" > "$dir/i18n/en.json.tmp"
    mv "$dir/trip.json.tmp" "$dir/trip.json"
    mv "$dir/i18n/en.json.tmp" "$dir/i18n/en.json"
    echo "pulled '$slug' into $dir/"
    ;;
  push)
    need_slug "$slug"
    upload "$slug" "${3:-Edited on a laptop}"
    ;;
  list)
    on_server "curl -sS http://127.0.0.1:$TRIP_PORT/api/trips" | python3 -c '
import json, sys
for t in json.load(sys.stdin)["trips"]:
    print("%-20s %-12s %s" % (t["slug"], t["dates"]["start"], t["titleEn"] or t["title"]))
'
    ;;
  members)
    need_slug "$slug"
    members_op op list | show_members
    ;;
  add-member)
    need_slug "$slug"; email=${3:-}; role=${4:-member}
    [ -n "$email" ] || { echo "usage: scripts/plan.sh add-member <slug> <email> [owner|member]" >&2; exit 2; }
    need_role "$role"
    members_op op add email "$email" role "$role" | show_members
    ;;
  remove-member)
    need_slug "$slug"; email=${3:-}
    [ -n "$email" ] || { echo "usage: scripts/plan.sh remove-member <slug> <email>" >&2; exit 2; }
    members_op op remove email "$email" | show_members
    ;;
  invite)
    need_slug "$slug"; days=${3:-14}; role=${4:-member}
    [[ "$days" =~ ^[0-9]+$ ]] || { echo "usage: scripts/plan.sh invite <slug> [days] [owner|member]" >&2; exit 2; }
    need_role "$role"
    tok=$(printf '{"op":"invite","days":%s,"role":"%s"}' "$days" "$role" | admin_post "$slug" admin/members |
      python3 -c 'import json, sys; d = json.load(sys.stdin); print(d.get("token") or sys.exit("error: " + str(d.get("detail", d))))')
    echo "Invite link ($role, valid $days days, up to 10 people):"
    echo "${TRIP_SITE%/}/?trip=$slug#invite=$tok"
    ;;
  hotels)
    need_slug "$slug"
    echo '{}' | admin_post "$slug" admin/hotels | show_hotels
    ;;
  add-hotels)
    need_slug "$slug"; file=${3:-}
    [ -f "$file" ] || { echo "usage: scripts/plan.sh add-hotels <slug> <file.json>" >&2; exit 2; }
    python3 -c 'import json, sys; print(json.dumps({"put": json.load(open(sys.argv[1]))}))' "$file" | admin_post "$slug" admin/hotels | show_hotels
    ;;
  remove-hotel)
    need_slug "$slug"; id=${3:-}
    [ -n "$id" ] || { echo "usage: scripts/plan.sh remove-hotel <slug> <id>" >&2; exit 2; }
    python3 -c 'import json, sys; print(json.dumps({"remove": [sys.argv[1]]}))' "$id" | admin_post "$slug" admin/hotels | show_hotels
    ;;
  visibility)
    need_slug "$slug"; vis=${3:-}
    if [ -z "$vis" ]; then
      on_server "curl -sS http://127.0.0.1:$TRIP_PORT/t/$slug/api/health" | python3 -c 'import json, sys; print(json.load(sys.stdin).get("visibility"))'
    else
      [[ "$vis" = "public-itinerary" || "$vis" = "private" ]] || { echo "visibility must be 'public-itinerary' or 'private'" >&2; exit 2; }
      printf '%s\n' "$vis" | on_server "test -d $TRIP_DIR/data/trips/$slug && cat > $TRIP_DIR/data/trips/$slug/visibility"
      echo "'$slug' is now $vis"
    fi
    ;;
  *) usage ;;
esac
