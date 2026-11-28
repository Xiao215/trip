#!/usr/bin/env bash
# One-time setup of the multi-trip backend on the Raspberry Pi, laid out like the other services there:
#   ~/services/trip/repo    checkout of main; pi-dash pulls it and runs scripts/pi-update.sh on new commits
#   ~/services/trip/.venv   Python packages
#   ~/services/trip/.env    settings and secrets (from backend/.env.example; never in git)
#   ~/services/trip/data    each trip's expense log and live plan: back this up
# It runs as the user service trip on 127.0.0.1:8791, answers through cli-bridge (127.0.0.1:8787),
# and is public through Tailscale Funnel at https://pi.tail3d8516.ts.net/trip (docs/config.js points there).
# Run on the Pi (safe to run again):  bash <(curl -fsSL https://raw.githubusercontent.com/Xiao215/trip/main/scripts/pi-setup.sh)
set -euo pipefail
DIR=~/services/trip
mkdir -p "$DIR/data"
chmod 700 "$DIR/data"
cd "$DIR"

[ -d repo/.git ] || git clone -q git@github.com:Xiao215/trip.git repo
[ -x .venv/bin/python ] || python3 -m venv .venv

if [ ! -f .env ]; then
  cp repo/backend/.env.example .env && chmod 600 .env
  echo "Wrote $DIR/.env from the example. Fill in ACCESS_CODE (and keep ANTHROPIC_BASE_URL=http://127.0.0.1:8787), then run this again." >&2
  exit 1
fi

bash repo/scripts/pi-update.sh
systemctl --user enable -q trip

# public at /trip on the Pi's Funnel (443); ports 8443 and 10000 are taken on the Pi
sudo tailscale funnel --bg --set-path /trip http://127.0.0.1:8791 >/dev/null

# list it on pi-dash, which health-checks it and deploys new commits from GitHub
python3 - <<'PY'
import json, os, shutil, time
p = os.path.expanduser("~/services/services.json")
d = json.load(open(p))
if not any(s["name"] == "trip" for s in d["services"]):
    shutil.copy(p, p + time.strftime(".bak-%Y%m%d-%H%M%S"))
    d["services"] = [s for s in d["services"] if s["name"] != "nordic-trip"]
    d["services"].append({
        "name": "trip",
        "kind": "systemd-user",
        "description": "Multi-trip planner backend: live itineraries, AI chat & shared expense ledgers (public at /trip)",
        "dir": "~/services/trip",
        "repo": "repo",
        "unit": "trip.service",
        "health": "http://127.0.0.1:8791/api/health",
        "url": "https://pi.tail3d8516.ts.net/trip/api/health",
        "update": ["git -C repo pull --ff-only", "bash repo/scripts/pi-update.sh"],
    })
    with open(p + ".tmp", "w") as f:
        json.dump(d, f, indent=1, ensure_ascii=False)
        f.write("\n")
    os.replace(p + ".tmp", p)
PY
curl -fsS -m 10 -X POST -H "X-Pi-Dash: 1" http://127.0.0.1:9000/api/reload >/dev/null || echo "pi-dash didn't reload; restart it to see trip" >&2

for _ in $(seq 30); do curl -fsS -m 2 http://127.0.0.1:8791/api/health >/dev/null 2>&1 && break; sleep 1; done
echo "Local:  $(curl -fsS -m 5 http://127.0.0.1:8791/api/health || echo 'not answering: journalctl --user -u trip')"
echo "Public: $(curl -fsS -m 10 https://pi.tail3d8516.ts.net/trip/api/health || echo 'not answering through Funnel')"
