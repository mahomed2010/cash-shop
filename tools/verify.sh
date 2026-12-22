#!/usr/bin/env bash
# Both gates must pass before an APK is built or shipped, and the change summary
# must be read before the build so an edit cannot quietly touch shared code.
set -euo pipefail
cd "$(dirname "$0")/.."

BASE="${1:-snapshot-pre-v55}"

echo "== change summary (against $BASE) =="
python3 tools/diff-summary.py --base "$BASE" || true

echo
echo "== gate 1/3: static =="
python3 tools/gate-static.py app/src/main/assets/index.html

echo
echo "== gate 2/3: behaviour =="
node tools/gate-behaviour.js app/src/main/assets/index.html tools/seed.json

echo
echo "== gate 3/3: backup =="
python3 tools/gate-backup.py

echo "== all gates passed =="
