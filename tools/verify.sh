#!/usr/bin/env bash
# Every gate must pass before an APK is built or shipped, and the change summary
# must be read before the build so an edit cannot quietly touch shared code.
set -euo pipefail
cd "$(dirname "$0")/.."

BASE="${1:-snapshot-pre-v55}"

echo "== change summary (against $BASE) =="
python3 tools/diff-summary.py --base "$BASE" || true

echo
echo "== gate 1/6: static =="
python3 tools/gate-static.py app/src/main/assets/index.html

echo
echo "== gate 2/6: behaviour =="
node tools/gate-behaviour.js app/src/main/assets/index.html tools/seed.json

echo
echo "== gate 3/6: backup =="
python3 tools/gate-backup.py

echo
echo "== gate 4/6: share (مشاركة الخط على أندرويد: Intent + FileProvider + الملف نفسه) =="
python3 tools/gate-share.py

echo
echo "== gate 5/6: brand (اللوجو في الهيدر + أيقونة التطبيق) =="
python3 tools/gate-brand.py

echo
echo "== gate 6/6: soak (بيانات صناعية: عشرات العملاء · مئات الحركات · تعديل/حذف/أرشفة/نسخ واسترجاع) =="
if node tools/soak.js app/src/main/assets/index.html > /tmp/soak-out.json; then
  python3 -c "import json;d=json.load(open('/tmp/soak-out.json'));print('gate-soak: PASS - '+str(d['checks'])+' invariant checks, 0 diffs')"
else
  python3 -c "import json;d=json.load(open('/tmp/soak-out.json'));print('gate-soak: FAIL');[print('   '+f) for f in d.get('fails',[])[:20]]"
  exit 1
fi

echo "== all gates passed =="
