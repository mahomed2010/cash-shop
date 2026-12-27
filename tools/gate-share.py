#!/usr/bin/env python3
# بوابة مشاركة الخط: بتتأكد إن الـIntent بيتبني بالشكل الصح على أندرويد،
# وإن الصورة بتتكتب فعلاً وبايتاتها سليمة — قبل ما النسخة تطلع.
import io, os, sys, glob, shutil, subprocess, tempfile

KT = 'app/src/main/java/com/mohamed/arafa/cashshop/MainActivity.kt'
SHARE = 'app/src/main/java/com/mohamed/arafa/cashshop/ShareImage.kt'
MAN = 'app/src/main/AndroidManifest.xml'
PATHS = 'app/src/main/res/xml/file_paths.xml'
HTML = 'app/src/main/assets/index.html'

for f in (KT, SHARE, MAN, PATHS, HTML):
    if not os.path.exists(f):
        print('gate-share: FAIL — ملف ناقص: ' + f)
        sys.exit(1)

kt = io.open(KT, encoding='utf-8').read()
man = io.open(MAN, encoding='utf-8').read()
paths = io.open(PATHS, encoding='utf-8').read()
html = io.open(HTML, encoding='utf-8').read()

fails = []
def need(cond, msg):
    if not cond:
        fails.append(msg)

# ===== 1) الإذن والـprovider =====
need('androidx.core.content.FileProvider' in man, 'المانيفست: مفيش FileProvider معلن')
need('android:authorities="${applicationId}.fileprovider"' in man,
     'المانيفست: authority مش ${applicationId}.fileprovider')
need('android:exported="false"' in man, 'المانيفست: الـprovider لازم exported=false')
need('android:grantUriPermissions="true"' in man, 'المانيفست: grantUriPermissions مش true')
need('@xml/file_paths' in man, 'المانيفست: مفيش ربط بـfile_paths')

# ===== 2) المسار اللي الصورة بتتحفظ فيه =====
need('cache-path' in paths and 'path="shared/"' in paths, 'file_paths: مفيش cache-path للمجلد shared')
need('File(cacheDir, "shared")' in kt, 'الكود مش بيحفظ في cacheDir/shared المعلن في file_paths')
need('FileProvider.getUriForFile' in kt, 'مفيش FileProvider.getUriForFile')
need('.fileprovider"' in kt, 'authority في الكود مش مطابق للمانيفست')
need('Uri.fromFile' not in kt, 'فيه Uri.fromFile — بيرمي FileUriExposedException على أندرويد 7+')

# ===== 3) شكل الـIntent =====
need('Intent.ACTION_SEND' in kt, 'مفيش Intent.ACTION_SEND')
need('type = "image/*"' in kt, 'نوع الـIntent لازم يكون image/*')
need('putExtra(Intent.EXTRA_STREAM' in kt, 'مفيش EXTRA_STREAM (الصورة)')
need('putExtra(Intent.EXTRA_TEXT' in kt, 'مفيش EXTRA_TEXT (النص المرفق)')
need('Intent.EXTRA_TITLE' not in kt, 'فيه EXTRA_TITLE — بيكسر الشير')
need('FLAG_GRANT_READ_URI_PERMISSION' in kt, 'مفيش FLAG_GRANT_READ_URI_PERMISSION')
need('clipData = ClipData.newRawUri' in kt, 'مفيش clipData على الـIntent')
need('grantUriPermission(' in kt, 'مفيش منح صريح للتطبيقات اللي هتستقبل الصورة')
need('Intent.createChooser' in kt, 'مفيش createChooser')

# ===== 4) الترتيب: الملف يتكتب قبل ما الـURI يتعمل =====
need('writeBytes' in kt, 'الصورة مش بتتكتب على الملف')
need('f.length() <= 0L' in kt, 'مفيش تأكيد إن الملف اتكتب ببايتات')
if 'writeBytes' in kt and 'FileProvider.getUriForFile' in kt:
    need(kt.index('writeBytes') < kt.index('FileProvider.getUriForFile'),
         'الـURI بيتعمل قبل ما الملف يتكتب')

# ===== 5) الواجهة: المعاينة والزرار والرد =====
need("data-a='lmsend'" in html, 'مفيش زرار مشاركة في المعاينة')
need("if(a=='lmsend'){lineShareSend();return}" in html, 'زرار المشاركة مش موصّل بالدالة')
need("id='lshimg'" in html, 'مفيش معاينة صورة في الشيت')
need('window.Android.shareLineImage(' in html, 'الواجهة مش بتنادي shareLineImage')
need("r.indexOf('err')===0" in html, 'الواجهة مش بتقرا رد الأندرويد — الزرار هيسكت لو حصل خطأ')
need('function lineShareText(' in html, 'مفيش دالة نص المشاركة')
need('split(\',\')[1]' in html, 'الصورة لازم تتبعت base64 من غير data: prefix')

# ===== 5ب) حماية من الكراش: مفيش استثناء يخرج من الجسر أو من أي Thread =====
need('private fun noteCrash(' in kt, 'مفيش تسجيل لآخر خطأ (noteCrash)')
need('fun lastError()' in kt, 'مفيش lastError للواجهة')
need('catch (t: Throwable)' in kt, 'في مسارات من غير catch Throwable (ممكن تقفل التطبيق)')
for th in ('drive.upload(', 'writeLocalBackup(json)', 'drive.uploadAuto('):
    idx = kt.find('Thread {', kt.find(th) - 400) if kt.find(th) > 0 else -1
    need(idx >= 0, 'مفيش Thread حوالين ' + th)
# كل Thread في الملف لازم جواه try/catch
import re as _re
for m in _re.finditer(r'Thread \{(.{0,400}?)\}\.start\(\)', kt, _re.S):
    need('try {' in m.group(1), 'Thread من غير try/catch: ' + m.group(1)[:60].replace('\n', ' '))
need('function crashLog(' in html, 'مفيش تسجيل أخطاء في الواجهة (crashLog)')
need("window.addEventListener('error'" in html, 'مفيش شبكة أمان لأخطاء الواجهة')
need('window.addEventListener(\'unhandledrejection\'' in html, 'مفيش شبكة أمان للـpromise المرفوضة')
need('function lineToggle(id){try{' in html, 'دالة تغيير حالة الخط مش جوه try/catch')
need("function lineShare(id){try{" in html, 'مسار المشاركة مش جوه try/catch')
need('window.Android.lastError' in html, 'الواجهة مش بتقرا آخر خطأ من الأندرويد')

# ===== 6) اختبار فعلي على الـJVM لمنطق التجهيز والكتابة =====
def kotlin_env():
    jh = os.environ.get('JAVA_HOME', '/tmp/sdk/jdk-17.0.21.1+2')
    java = os.path.join(jh, 'bin', 'java')
    libs = glob.glob(os.path.expanduser('~/.gradle/wrapper/dists/gradle-*/**/gradle-*/lib'), recursive=True)
    if not libs:
        return None, None, None
    lib = sorted(libs)[-1]
    cp = [
        os.path.join(lib, 'kotlin-compiler-embeddable-2.0.21.jar'),
        os.path.join(lib, 'kotlin-reflect-2.0.21.jar'),
        os.path.join(lib, 'kotlin-stdlib-2.0.21.jar'),
        os.path.join(lib, 'kotlin-daemon-embeddable-2.0.21.jar'),
        os.path.join(lib, 'trove4j-1.0.20200330.jar'),
    ]
    cor = glob.glob(os.path.expanduser('~/.gradle/caches/modules-2/**/kotlinx-coroutines-core-jvm-*.jar'), recursive=True)
    if cor:
        cp.append(sorted(cor)[-1])
    ann = glob.glob(os.path.expanduser('~/.gradle/caches/modules-2/**/org.jetbrains/annotations/*/*/annotations-*.jar'), recursive=True)
    if ann:
        cp.append(sorted(ann)[-1])
    if not all(os.path.exists(x) for x in cp[:5]):
        return None, None, None
    return java, ':'.join(cp), os.path.join(lib, 'kotlin-stdlib-2.0.21.jar')

TEST = r"""
import com.mohamed.arafa.cashshop.ShareImage
import java.io.File
import java.util.Base64

fun main() {
    val fails = ArrayList<String>()
    fun check(c: Boolean, m: String) { if (!c) fails.add(m) }

    val pngBytes = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D)
    val b64 = Base64.getEncoder().encodeToString(pngBytes)

    check(ShareImage.payload(b64) == b64, "payload بوّظ base64 سليم")
    check(ShareImage.payload("data:image/png;base64," + b64) == b64, "payload مش بيشيل data: prefix")
    check(ShareImage.payload("  " + b64.take(8) + "\n" + b64.drop(8) + "  ") == b64, "payload مش بيشيل المسافات والأسطر")
    check(ShareImage.payload("   ") == null, "payload بيرجع نص فاضي بدل null")
    check(ShareImage.payload(null) == null, "payload مش بيتعامل مع null")
    check(ShareImage.payload("data:image/png;base64") == null, "payload مش بيتعامل مع data: من غير فاصلة")

    val bytes = Base64.getDecoder().decode(ShareImage.payload("data:image/png;base64," + b64)!!)
    check(ShareImage.isPng(bytes), "isPng رفض PNG سليم")
    check(!ShareImage.isPng("hello world".toByteArray()), "isPng قَبِل نص مش صورة")
    check(!ShareImage.isPng(ByteArray(0)), "isPng قَبِل مصفوفة فاضية")
    check(!ShareImage.isPng(null), "isPng مش بيتعامل مع null")

    check(ShareImage.fileName("line-3.png", "line") == "line-3.png", "اسم الملف اتغيّر")
    check(ShareImage.fileName("../../etc/passwd", "line") == "passwd.png", "اسم الملف مش آمن: " + ShareImage.fileName("../../etc/passwd", "line"))
    check(ShareImage.fileName("", "line") == "line.png", "الاسم الافتراضي غلط")
    check(ShareImage.fileName("..", "line") == "line.png", "الاسم «..» مش آمن")
    check(ShareImage.fileName("x.jpg", "line") == "x.jpg.png", "الامتداد مش png: " + ShareImage.fileName("x.jpg", "line"))

    val dir = File(System.getProperty("java.io.tmpdir"), "gate-share/shared").apply { mkdirs() }
    dir.listFiles()?.forEach { it.delete() }
    val f = File(dir, ShareImage.fileName("line-9.png", "line"))
    f.writeBytes(bytes)
    check(f.length() > 0L, "الملف اتكتب بصفر بايت")
    check(ShareImage.isPng(f.readBytes()), "الملف اللي اتكتب مش PNG")
    check(f.parentFile?.name == "shared", "الملف مش جوه مجلد shared")
    f.delete(); dir.delete()

    if (fails.isEmpty()) { println("share-ok") }
    else { fails.forEach { println("FAIL: " + it) }; kotlin.system.exitProcess(1) }
}
"""

java, cp, stdlib = kotlin_env()
if java is None:
    fails.append('مش لاقي Kotlin compiler جوه Gradle cache لاختبار تجهيز الصورة')
else:
    tmp = tempfile.mkdtemp(prefix='share-')
    try:
        src = os.path.join(tmp, 'ShareTest.kt')
        io.open(src, 'w', encoding='utf-8').write(TEST)
        out = os.path.join(tmp, 'out')
        comp = subprocess.run([java, '-cp', cp, 'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler',
                               SHARE, src, '-d', out, '-no-stdlib', '-cp', stdlib],
                              capture_output=True, text=True)
        if comp.returncode != 0:
            fails.append('ShareImage مااتجمعش: ' + (comp.stderr or comp.stdout)[:300])
        else:
            run = subprocess.run([java, '-cp', out + ':' + stdlib, 'ShareTestKt'],
                                 capture_output=True, text=True)
            if 'share-ok' not in (run.stdout or ''):
                fails.append('اختبار تجهيز الصورة فشل: ' + ((run.stdout or '') + (run.stderr or ''))[:400])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

if fails:
    print('gate-share: FAIL')
    for f in fails:
        print('   ' + f)
    sys.exit(1)
print('gate-share: PASS — Intent (stream + text + clipData + flag) و provider والملف مظبوطين، واختبار الكتابة نجح')
