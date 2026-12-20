#!/usr/bin/env bash
# One-time setup of the trip backend on a small always-on Linux machine (a Raspberry Pi works well):
#   ~/services/trip/repo    checkout of main; scripts/pi-update.sh brings it up to date
#   ~/services/trip/.venv   Python packages
#   ~/services/trip/.env    settings and secrets (from backend/.env.example; never in git)
#   ~/services/trip/data    every trip's plan, ledger, files and member list: back this up
# It runs as the user service `trip` on 127.0.0.1:8791 and is published at https://<this machine>.<tailnet>.ts.net/trip
# by Tailscale Funnel; put that address in docs/config.js (apiRoot).
# Run on the server (safe to run again), with your fork's clone URL:
#   TRIP_REPO=git@github.com:you/trip.git bash <(curl -fsSL https://raw.githubusercontent.com/you/trip/main/scripts/pi-setup.sh)
set -euo pipefail
DIR=~/services/trip
mkdir -p "$DIR/data"
chmod 700 "$DIR/data"
cd "$DIR"

if [ ! -d repo/.git ]; then
  : "${TRIP_REPO:?set TRIP_REPO to the clone URL of your fork, e.g. git@github.com:you/trip.git}"
  git clone -q "$TRIP_REPO" repo
fi
[ -x .venv/bin/python ] || python3 -m venv .venv

if [ ! -f .env ]; then
  cp repo/backend/.env.example .env && chmod 600 .env
  echo "Wrote $DIR/.env from the example. Fill in GOOGLE_CLIENT_ID, ALLOWED_ORIGINS and the AI settings, then run this again." >&2
  exit 1
fi

bash repo/scripts/pi-update.sh
systemctl --user enable -q trip

# public at /trip on this machine's Funnel address (port 443)
sudo tailscale funnel --bg --set-path /trip http://127.0.0.1:8791 >/dev/null
HOST=$(tailscale status --json | python3 -c 'import json, sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))')
PUBLIC="https://$HOST/trip"

# If pi-dash runs here (~/services/services.json), list the backend there so it health-checks it and deploys new commits.
[ -f ~/services/services.json ] && PUBLIC="$PUBLIC" python3 - <<'PY'
import json, os, shutil, time
p = os.path.expanduser("~/services/services.json")
d = json.load(open(p))
if not any(s["name"] == "trip" for s in d["services"]):
    shutil.copy(p, p + time.strftime(".bak-%Y%m%d-%H%M%S"))
    d["services"].append({
        "name": "trip",
        "kind": "systemd-user",
        "description": "Multi-trip planner backend: live itineraries, AI chat & shared expense ledgers (public at /trip)",
        "dir": "~/services/trip",
        "repo": "repo",
        "unit": "trip.service",
        "health": "http://127.0.0.1:8791/api/health",
        "url": os.environ["PUBLIC"] + "/api/health",
        "update": ["git -C repo pull --ff-only", "bash repo/scripts/pi-update.sh"],
    })
    with open(p + ".tmp", "w") as f:
        json.dump(d, f, indent=1, ensure_ascii=False)
        f.write("\n")
    os.replace(p + ".tmp", p)
PY
[ -f ~/services/services.json ] && { curl -fsS -m 10 -X POST -H "X-Pi-Dash: 1" http://127.0.0.1:9000/api/reload >/dev/null || echo "pi-dash didn't reload; restart it to see trip" >&2; }

for _ in $(seq 30); do curl -fsS -m 2 http://127.0.0.1:8791/api/health >/dev/null 2>&1 && break; sleep 1; done
echo "Local:  $(curl -fsS -m 5 http://127.0.0.1:8791/api/health || echo 'not answering: journalctl --user -u trip')"
echo "Public: $(curl -fsS -m 10 "$PUBLIC/api/health" || echo 'not answering through Funnel')"
echo "Set apiRoot in docs/config.js to $PUBLIC"
