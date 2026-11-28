#!/usr/bin/env bash
# Keeps a git history of all live trips' data on the Pi (~/services/nordic-trip/data: both the default
# plan/ + expenses.json and any additional trips/<slug>/ folders), committed every 15 minutes by
# nordic-trip-backup.timer when something changed. Secrets (`admin.token`, `access.code`) are gitignored.
set -euo pipefail
S=~/services/nordic-trip
cd "$S/data"
if [ ! -d .git ]; then
  git init -q
fi
cat > .gitignore <<'EOF'
plan/snapshots/
trips/*/plan/snapshots/
*.tmp
admin.token
access.code
trips/*/access.code
EOF
git add -A
git diff --cached --quiet && exit 0
last=$(tail -n 1 plan/history.jsonl trips/*/plan/history.jsonl 2>/dev/null | grep -E '^\{' | tail -n 1 | python3 -c 'import json,sys; print(json.load(sys.stdin).get("summary",""))' 2>/dev/null || true)
git -c user.name="trip-planner pi" -c user.email="pi@localhost" commit -q -m "Backup $(date -Is)" -m "Latest plan change: ${last:-none}"
echo "backed up: $(git rev-parse --short HEAD)"
remote=$(grep -s '^BACKUP_REMOTE=' "$S/.env" | cut -d= -f2- || true)
if [ -n "$remote" ]; then git push -q "$remote" HEAD:main && echo "pushed to the backup remote"; fi
