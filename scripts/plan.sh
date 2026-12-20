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
set -euo pipefail
PI_HOST=${PI_HOST:-xiao215@pi.tail3d8516.ts.net}
SITE_URL=${SITE_URL:-https://xiao215.github.io/trip/}
S='~/services/trip'
DEFAULT_SLUG=${DEFAULT_TRIP:-nordic-2027}
cd "$(dirname "$0")/.."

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
  list)
    ssh "$PI_HOST" "echo 'default ($DEFAULT_SLUG):' && ls -ld $S/data/plan 2>/dev/null || true; if [ -d $S/data/trips ]; then echo 'named trips:'; ls -1 $S/data/trips; fi"
    ;;
  *)
    echo "usage: scripts/plan.sh pull [slug] | push \"what changed\" [slug] | set-code <slug> <code> | get-code <slug> | set-visibility <slug> <public-itinerary|private> | get-visibility [slug] | invite-link [slug] | list" >&2
    exit 2
    ;;
esac
