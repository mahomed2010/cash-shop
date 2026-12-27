#!/usr/bin/env python3
# بوابة الهوية: اللوجو في الهيدر + أيقونة التطبيق (adaptive + كل الكثافات) — ملفات موجودة ومقاساتها صح
import io, os, sys, re
from PIL import Image

fails = []
def need(c, m):
    if not c: fails.append(m)

# 1) الهيدر: المارك لوحده + اسم التطبيق جنبه (v150: لوجو Gemini الجديد بدون أحمر)
html = io.open('app/src/main/assets/index.html', encoding='utf-8').read()
need(os.path.exists('app/src/main/assets/brand/mark.png'), 'مارك الهيدر ناقص: brand/mark.png')
need('brand/mark.png' in html, 'index.html مش بيستخدم brand/mark.png')
need('img.brandmark{height:40px' in html, 'المارك مش بارتفاع ثابت 40px في الهيدر')
need('<span class="brandname">CITY CASH</span>' in html, 'اسم التطبيق مش جنب المارك في الهيدر')
need('.brandname{font:800 15px/1 var(--num-font)' in html and 'color:var(--sky)' in html, 'اسم التطبيق في الهيدر مش بنفس ستايل التطبيق')
need('<h1 id="shop">' in html, 'اسم المحل (h1#shop) اتشال من الهيدر')
need('brand/logo-light.png' not in html and 'brand/logo-dark.png' not in html, 'لسه فيه لوجو قديم مستخدم في index.html')

# 1ب) الكارت: اللوجو الكامل الجديد 250px في الركن الأيمن فوق (130 يمين / 56 فوق)
m = re.search(r"BRAND\.src='data:image/png;base64,([^']+)'", html)
need(bool(m), 'لوجو الكارت (base64) مش موجود في index.html')
need('var brand=false,bh=210,bw=0,bx=0,by=0;' in html, 'ارتفاع لوجو الكارت مش 210')
need('bx=W-bw; by=0;' in html, 'لوجو الكارت مش ملزوق في الركن الأيمن فوق (0 يمين / 0 فوق)')
if m:
    import base64
    from io import BytesIO
    try:
        im = Image.open(BytesIO(base64.b64decode(m.group(1))))
        need(im.size == (187, 250), 'لوجو الكارت لازم 187×250 (لوك-أب) — الحالي %s' % (im.size,))
        need(im.mode == 'RGBA', 'لوجو الكارت لازم بخلفية شفافة — الحالي %s' % im.mode)
        if im.mode == 'RGBA':
            need(im.split()[-1].getextrema()[0] == 0, 'لوجو الكارت مش شفاف فعلاً')
    except Exception as e:
        fails.append('لوجو الكارت مش صورة صالحة: %s' % e)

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
        need(w >= 160, 'الكلام صغير أوي في الأيقونة: عرضه %d من 432' % w)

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
print('gate-brand: PASS — مارك + اسم التطبيق في الهيدر، لوجو الكارت 210px فوق يمين، وأيقونة adaptive بكل الكثافات جوه المنطقة الآمنة')
