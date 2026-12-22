#!/usr/bin/env python3
# بوابة النسخة الاحتياطية: اسم الملف لازم يكون فيه تاريخ وساعة واضحين،
# ولازم «آخر نسخة» في الإعدادات توري التاريخ.
import io, sys

kt = io.open('app/src/main/java/com/mohamed/arafa/cashshop/MainActivity.kt', encoding='utf-8').read()
br = io.open('app/src/main/assets/bridge.js', encoding='utf-8').read()

fails = []
def need(cond, msg):
    if not cond:
        fails.append(msg)

need('SimpleDateFormat("dd-MM-yyyy_HH-mm"' in kt, 'اسم ملف النسخة مش فيه تاريخ مقروء (dd-MM-yyyy_HH-mm)')
need('cash-shop-backup-$stamp.json' in kt, 'اسم الملف مش بيستخدم الطابع الزمني المقروء')
need('backup-${System.currentTimeMillis()}' not in kt, 'اسم الملف لسه بالمللي ثانية')
need('Locale.US' in kt, 'التاريخ لازم أرقام لاتينية (Locale.US)')
need('val picked = uri.lastPathSegment' in kt, 'الاسترجاع مش بيمرر اسم الملف المختار')
need('function bkLabel' in br, 'bridge.js: مفيش دالة عرض التاريخ')
need('vcshop1.backupAt' in br, 'bridge.js: مفيش تسجيل وقت آخر نسخة')
need("'آخر نسخة: '" in br, 'bridge.js: مفيش نص «آخر نسخة: …»')
need('id="bklast"' in br, 'bridge.js: مفيش سطر تاريخ في الإعدادات')
need('paintBackupAt();' in br, 'bridge.js: سطر التاريخ مش بيترسم')
need("'ص' : 'م'" in br, 'bridge.js: صيغة الساعة مش ص/م')

if fails:
    print('gate-backup: FAIL')
    for f in fails:
        print('   ' + f)
    sys.exit(1)
print('gate-backup: PASS — اسم النسخة و«آخر نسخة» فيهم تاريخ وساعة')
