#!/usr/bin/env bash
# Both gates must pass before an APK is built or shipped.
#   1. static gate  — no identifier is referenced without being declared
#   2. behavioural  — every screen and control driven, console must be clean, numbers must match
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== gate 1/2: static =="
python3 tools/gate-static.py app/src/main/assets/index.html

echo
echo "== gate 2/2: behaviour =="
node tools/gate-behaviour.js app/src/main/assets/index.html tools/seed.json

echo
echo "== both gates passed =="
