#!/usr/bin/env python3
# بوابة الهوية: اللوجو في الهيدر + أيقونة التطبيق (adaptive + كل الكثافات) — ملفات موجودة ومقاساتها صح
import io, os, sys, re
from PIL import Image

fails = []
def need(c, m):
    if not c: fails.append(m)

# 1) الهيدر: الصورتين موجودين ومستخدمين في index.html
html = io.open('app/src/main/assets/index.html', encoding='utf-8').read()
for f in ('brand/logo-light.png', 'brand/logo-dark.png'):
    need(os.path.exists('app/src/main/assets/' + f), 'صورة اللوجو ناقصة: ' + f)
    need(f in html, 'index.html مش بيستخدم ' + f)
need('img.brand-dark{display:none}' in html, 'نسخة اللوجو الغامقة مش مخفية افتراضيًا')
need(':root[data-theme="dark"] img.brand-dark{display:block}' in html, 'مفيش تبديل للوجو في الوضع الغامق')
need('<h1 id="shop">' in html, 'اسم المحل (h1#shop) اتشال من الهيدر')

# 2) الأيقونة المكيّفة
for f in ('app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml',
          'app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml'):
    need(os.path.exists(f), 'ملف الأيقونة المكيّفة ناقص: ' + f)
    if os.path.exists(f):
        x = io.open(f, encoding='utf-8').read()
        need('adaptive-icon' in x and 'foreground' in x and 'background' in x, 'الأيقونة المكيّفة مش مظبوطة: ' + f)

fg = 'app/src/main/res/drawable-nodpi/ic_launcher_foreground.png'
bg = 'app/src/main/res/drawable-nodpi/ic_launcher_background.png'
for f in (fg, bg):
    need(os.path.exists(f), 'طبقة أيقونة ناقصة: ' + f)
if os.path.exists(fg):
    im = Image.open(fg).convert('RGBA')
    need(im.size == (432, 432), 'طبقة المقدمة لازم 432×432 — الحالية %s' % (im.size,))
    # الكلام لازم يكون جوه دايرة 66dp (المنطقة الآمنة) عشان أي قناع يقصّه
    box = im.getbbox()
    need(box is not None, 'طبقة المقدمة فاضية')
    if box:
        w = box[2] - box[0]; h = box[3] - box[1]
        cx = (box[0] + box[2]) / 2 - 216; cy = (box[1] + box[3]) / 2 - 216
        need(abs(cx) <= 3 and abs(cy) <= 3, 'الكلام مش متوسّط في طبقة المقدمة')
        need(((w / 2) ** 2 + (h / 2) ** 2) ** 0.5 <= 132.5, 'الكلام خارج الدايرة الآمنة (ممكن يتقص مع قناع دائري)')
        need(w >= 200, 'الكلام صغير أوي في الأيقونة: عرضه %d من 432' % w)

# 3) الأيقونات العادية لكل كثافة
DENS = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
for d, sz in DENS.items():
    for name in ('ic_launcher.png', 'ic_launcher_round.png'):
        p = 'app/src/main/res/mipmap-%s/%s' % (d, name)
        need(os.path.exists(p), 'أيقونة ناقصة: ' + p)
        if os.path.exists(p):
            im = Image.open(p)
            need(im.size == (sz, sz), '%s مقاسها %s والمفروض %d×%d' % (p, im.size, sz, sz))
need(not os.path.exists('app/src/main/res/drawable/ic_launcher_foreground.xml'),
     'لسه فيه foreground قديم (vector) بيتعارض مع الـPNG')

if fails:
    print('gate-brand: FAIL')
    for f in fails: print('   ' + f)
    sys.exit(1)
print('gate-brand: PASS — اللوجو في الهيدر (فاتح/غامق) وأيقونة adaptive بكل الكثافات، والكلام جوه المنطقة الآمنة')
