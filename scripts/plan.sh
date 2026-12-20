#!/usr/bin/env bash
# Manage isolated live trip plans & per-trip passwords on the Raspberry Pi.
#
#   scripts/plan.sh pull                        # default trip -> docs/trip.json & docs/i18n/en.json
#   scripts/plan.sh push "what changed"         # upload default trip from docs/trip.json
#
#   scripts/plan.sh pull japan-2028             # <slug> -> docs/trips/japan-2028/{trip.json,i18n/en.json}
#   scripts/plan.sh push "initial" japan-2028   # upload (or bootstrap + generate password) <slug> on the Pi
#   scripts/plan.sh set-code japan-2028 mycode  # set/rotate the dedicated password for <slug>
#   scripts/plan.sh get-code japan-2028         # print the dedicated password stored for <slug>
#   scripts/plan.sh set-visibility japan-2028 public-itinerary|private
#   scripts/plan.sh get-visibility japan-2028   # print visibility mode for <slug>
#   scripts/plan.sh invite-link japan-2028      # print public + one-tap group invite URLs for <slug>
#   scripts/plan.sh list                        # list all live trips stored on the Pi
#
# Members (Google sign-in):
#   scripts/plan.sh members [slug]                          # who is on the trip, and open invite links
#   scripts/plan.sh add-member <slug> <email> [owner|member]  # they join on their first Google sign-in
#   scripts/plan.sh remove-member <slug> <email>
#   scripts/plan.sh invite <slug> [days] [owner|member]     # print a one-time-use-per-person invite link
#
# set-code / get-code / invite-link are for the old shared access codes (LEGACY_ACCESS_CODES on the Pi).
set -euo pipefail
PI_HOST=${PI_HOST:-xiao215@pi.tail3d8516.ts.net}
SITE_URL=${SITE_URL:-https://xiao215.github.io/trip/}
S='~/services/trip'
DEFAULT_SLUG=${DEFAULT_TRIP:-nordic-2027}
cd "$(dirname "$0")/.."

# POST a JSON body to the Pi's admin members endpoint for <slug>, with the admin token that never leaves the Pi.
admin_members() {
  local slug=$1 body=$2 ep
  if [ "$slug" = "$DEFAULT_SLUG" ] || [ "$slug" = "default" ]; then
    ep="http://127.0.0.1:8791/api/admin/members"
  else
    ep="http://127.0.0.1:8791/t/$slug/api/admin/members"
  fi
  printf '%s' "$body" | ssh "$PI_HOST" "curl -sS -X POST $ep -H 'Content-Type: application/json' \
    -H \"X-Admin-Token: \$(cat $S/data/admin.token 2>/dev/null || grep -s '^ADMIN_TOKEN=' $S/.env | cut -d= -f2-)\" \
    --data-binary @-"
}
show_members() {
  python3 -c '
import json, sys
d = json.load(sys.stdin)
if "detail" in d:
    sys.exit("error: " + str(d["detail"]))
for m in d.get("members", []):
    a = m.get("account") or {}
    nm = a.get("name") or m.get("name") or ""
    st = "joined" if m.get("joined") else "not signed in yet"
    print("%-7s %-36s %-24s %s" % (m["role"], m["email"], nm, st))
if d.get("invites"):
    print("%d open invite link(s)" % len(d["invites"]))
'
}
json_body() { python3 -c 'import json, sys; print(json.dumps(dict(zip(sys.argv[1::2], sys.argv[2::2]))))' "$@"; }

cmd=${1:-}
case "$cmd" in
  pull)
    slug=${2:-}
    if [ -z "$slug" ] || [ "$slug" = "$DEFAULT_SLUG" ] || [ "$slug" = "default" ]; then
      mkdir -p docs/i18n
      ssh "$PI_HOST" "cat $S/data/plan/trip.json" > docs/trip.json.tmp
      ssh "$PI_HOST" "cat $S/data/plan/en.json" > docs/i18n/en.json.tmp
      mv docs/trip.json.tmp docs/trip.json
      mv docs/i18n/en.json.tmp docs/i18n/en.json
      echo "pulled default plan into docs/trip.json and docs/i18n/en.json"
    else
      [[ "$slug" =~ ^[a-z0-9][a-z0-9_-]{0,39}$ ]] || { echo "invalid slug: $slug" >&2; exit 2; }
      mkdir -p "docs/trips/$slug/i18n"
      ssh "$PI_HOST" "cat $S/data/trips/$slug/plan/trip.json" > "docs/trips/$slug/trip.json.tmp"
      ssh "$PI_HOST" "cat $S/data/trips/$slug/plan/en.json" > "docs/trips/$slug/i18n/en.json.tmp"
      mv "docs/trips/$slug/trip.json.tmp" "docs/trips/$slug/trip.json"
      mv "docs/trips/$slug/i18n/en.json.tmp" "docs/trips/$slug/i18n/en.json"
      echo "pulled '$slug' into docs/trips/$slug/trip.json and docs/trips/$slug/i18n/en.json"
    fi
    ;;
  push)
    summary=${2:-"Edited on a laptop"}
    slug=${3:-}
    if [ -z "$slug" ] || [ "$slug" = "$DEFAULT_SLUG" ] || [ "$slug" = "default" ]; then
      tfile="docs/trip.json"
      efile="docs/i18n/en.json"
      ep="http://127.0.0.1:8791/api/plan/replace"
    else
      [[ "$slug" =~ ^[a-z0-9][a-z0-9_-]{0,39}$ ]] || { echo "invalid slug: $slug" >&2; exit 2; }
      tfile="docs/trips/$slug/trip.json"
      efile="docs/trips/$slug/i18n/en.json"
      ep="http://127.0.0.1:8791/t/$slug/api/plan/replace"
    fi
    [ -f "$tfile" ] || { echo "missing $tfile" >&2; exit 1; }
    up=$(mktemp)
    python3 - "$tfile" "$efile" "$summary" > "$up" <<'PY'
import json, os, sys
tfile, efile, summary = sys.argv[1], sys.argv[2], sys.argv[3]
en_data = json.load(open(efile)) if os.path.exists(efile) else {}
print(json.dumps({"trip": json.load(open(tfile)), "en": en_data, "summary": summary[:200]}, ensure_ascii=False))
PY
    ssh "$PI_HOST" "curl -sS -X POST $ep -H 'Content-Type: application/json' \
      -H \"X-Admin-Token: \$(cat $S/data/admin.token 2>/dev/null || grep -s '^ADMIN_TOKEN=' $S/.env | cut -d= -f2-)\" \
      --data-binary @- -w '\nHTTP %{http_code}\n'" < "$up"
    rm -f "$up"
    ;;
  set-code)
    slug=${2:-}
    code=${3:-}
    [[ "$slug" =~ ^[a-z0-9][a-z0-9_-]{0,39}$ ]] || { echo "usage: scripts/plan.sh set-code <slug> <access-code>" >&2; exit 2; }
    [ -n "$code" ] || { echo "access code cannot be empty" >&2; exit 2; }
    if [ "$slug" = "$DEFAULT_SLUG" ] || [ "$slug" = "default" ]; then
      printf '%s\n' "$code" | ssh "$PI_HOST" "mkdir -p $S/data && umask 077 && cat > $S/data/access.code"
    else
      printf '%s\n' "$code" | ssh "$PI_HOST" "mkdir -p $S/data/trips/$slug && umask 077 && cat > $S/data/trips/$slug/access.code"
    fi
    echo "set dedicated access code for '$slug' on the Pi"
    ;;
  get-code)
    slug=${2:-}
    [[ "$slug" =~ ^[a-z0-9][a-z0-9_-]{0,39}$ ]] || { echo "usage: scripts/plan.sh get-code <slug>" >&2; exit 2; }
    if [ "$slug" = "$DEFAULT_SLUG" ] || [ "$slug" = "default" ]; then
      ssh "$PI_HOST" "cat $S/data/access.code 2>/dev/null || grep -s '^ACCESS_CODE=' $S/.env | cut -d= -f2-"
    else
      ssh "$PI_HOST" "cat $S/data/trips/$slug/access.code"
    fi
    ;;
  set-visibility)
    slug=${2:-}
    vis=${3:-}
    [[ "$slug" =~ ^[a-z0-9][a-z0-9_-]{0,39}$ ]] || { echo "usage: scripts/plan.sh set-visibility <slug> <public-itinerary|private>" >&2; exit 2; }
    [[ "$vis" = "public-itinerary" || "$vis" = "private" ]] || { echo "visibility must be 'public-itinerary' or 'private'" >&2; exit 2; }
    if [ "$slug" = "$DEFAULT_SLUG" ] || [ "$slug" = "default" ]; then
      printf '%s\n' "$vis" | ssh "$PI_HOST" "mkdir -p $S/data && cat > $S/data/visibility"
    else
      printf '%s\n' "$vis" | ssh "$PI_HOST" "mkdir -p $S/data/trips/$slug && cat > $S/data/trips/$slug/visibility"
    fi
    echo "set visibility for '$slug' to '$vis' on the Pi"
    ;;
  get-visibility)
    slug=${2:-$DEFAULT_SLUG}
    [[ "$slug" =~ ^[a-z0-9][a-z0-9_-]{0,39}$ ]] || { echo "usage: scripts/plan.sh get-visibility [slug]" >&2; exit 2; }
    if [ "$slug" = "$DEFAULT_SLUG" ] || [ "$slug" = "default" ]; then
      ssh "$PI_HOST" "cat $S/data/visibility 2>/dev/null || echo public-itinerary"
    else
      ssh "$PI_HOST" "cat $S/data/trips/$slug/visibility 2>/dev/null || echo public-itinerary"
    fi
    ;;
  invite-link)
    slug=${2:-$DEFAULT_SLUG}
    [[ "$slug" =~ ^[a-z0-9][a-z0-9_-]{0,39}$ ]] || { echo "usage: scripts/plan.sh invite-link [slug]" >&2; exit 2; }
    if [ "$slug" = "$DEFAULT_SLUG" ] || [ "$slug" = "default" ]; then
      code=$(ssh "$PI_HOST" "cat $S/data/access.code 2>/dev/null || grep -s '^ACCESS_CODE=' $S/.env | cut -d= -f2-" | tr -d '\r\n')
      vis=$(ssh "$PI_HOST" "cat $S/data/visibility 2>/dev/null || echo public-itinerary" | tr -d '\r\n')
    else
      code=$(ssh "$PI_HOST" "cat $S/data/trips/$slug/access.code" | tr -d '\r\n')
      vis=$(ssh "$PI_HOST" "cat $S/data/trips/$slug/visibility 2>/dev/null || echo public-itinerary" | tr -d '\r\n')
    fi
    enc=$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$code")
    base="${SITE_URL%/}/?trip=$slug"
    echo "Visibility: $vis"
    echo "Public itinerary link: ${base}#all"
    echo "One-tap group link:    ${base}#key=${enc}"
    ;;
  members)
    slug=${2:-$DEFAULT_SLUG}
    [[ "$slug" =~ ^[a-z0-9][a-z0-9_-]{0,39}$ ]] || { echo "usage: scripts/plan.sh members [slug]" >&2; exit 2; }
    admin_members "$slug" '{"op":"list"}' | show_members
    ;;
  add-member)
    slug=${2:-}; email=${3:-}; role=${4:-member}
    [[ "$slug" =~ ^[a-z0-9][a-z0-9_-]{0,39}$ && -n "$email" ]] || { echo "usage: scripts/plan.sh add-member <slug> <email> [owner|member]" >&2; exit 2; }
    [[ "$role" = "owner" || "$role" = "member" ]] || { echo "role must be 'owner' or 'member'" >&2; exit 2; }
    admin_members "$slug" "$(json_body op add email "$email" role "$role")" | show_members
    ;;
  remove-member)
    slug=${2:-}; email=${3:-}
    [[ "$slug" =~ ^[a-z0-9][a-z0-9_-]{0,39}$ && -n "$email" ]] || { echo "usage: scripts/plan.sh remove-member <slug> <email>" >&2; exit 2; }
    admin_members "$slug" "$(json_body op remove email "$email")" | show_members
    ;;
  invite)
    slug=${2:-}; days=${3:-14}; role=${4:-member}
    [[ "$slug" =~ ^[a-z0-9][a-z0-9_-]{0,39}$ && "$days" =~ ^[0-9]+$ ]] || { echo "usage: scripts/plan.sh invite <slug> [days] [owner|member]" >&2; exit 2; }
    [[ "$role" = "owner" || "$role" = "member" ]] || { echo "role must be 'owner' or 'member'" >&2; exit 2; }
    out=$(admin_members "$slug" "{\"op\":\"invite\",\"days\":$days,\"role\":\"$role\"}")
    tok=$(printf '%s' "$out" | python3 -c 'import json, sys; d = json.load(sys.stdin); print(d.get("token") or sys.exit("error: " + str(d.get("detail", d))))')
    echo "Invite link ($role, valid $days days, up to 10 people):"
    echo "${SITE_URL%/}/?trip=$slug#invite=$tok"
    ;;
  list)
    ssh "$PI_HOST" "echo 'default ($DEFAULT_SLUG):' && ls -ld $S/data/plan 2>/dev/null || true; if [ -d $S/data/trips ]; then echo 'named trips:'; ls -1 $S/data/trips; fi"
    ;;
  *)
    echo "usage: scripts/plan.sh pull [slug] | push \"what changed\" [slug] | members [slug] | add-member <slug> <email> [owner|member] | remove-member <slug> <email> | invite <slug> [days] [owner|member] | set-visibility <slug> <public-itinerary|private> | get-visibility [slug] | list | set-code <slug> <code> | get-code <slug> | invite-link [slug]" >&2
    exit 2
    ;;
esac
