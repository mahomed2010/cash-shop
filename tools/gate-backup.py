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

# ===== v138: اختبار فعلي لمنطق الرفع والاحتفاظ على درايف (Kotlin حقيقي، بدون شبكة) =====
import os, subprocess, tempfile, glob, shutil

policy = 'app/src/main/java/com/mohamed/arafa/cashshop/DrivePolicy.kt'
drive = io.open('app/src/main/java/com/mohamed/arafa/cashshop/DriveOAuth.kt', encoding='utf-8').read()

need(os.path.exists(policy), 'DrivePolicy.kt مش موجود')
need('DrivePolicy.plan(' in drive, 'DriveOAuth مش بيستخدم DrivePolicy.plan')
need('DrivePolicy.idsToPrune(' in drive, 'DriveOAuth مش بيستخدم DrivePolicy.idsToPrune')
need('DrivePolicy.namesToDelete(' in kt, 'MainActivity مش بيستخدم DrivePolicy.namesToDelete')

# نسخة واحدة بس من الرفع التلقائي جوه writeLocalBackup، ومن غير أي حلقة إعادة
upload_calls = kt.count('drive.uploadAuto(')
need(upload_calls == 2, 'الرفع التلقائي بيتنادى %d مرة (المفروض مرة لكل مجموعة: ربع ساعة + ١٢ ساعة)' % upload_calls)
_m12 = kt[kt.index('private fun maybeWrite12h'):]
_m12 = _m12[:_m12.index('private fun backupInfoJson')] if 'private fun backupInfoJson' in _m12 else _m12
need('while (' not in _m12 and 'for (' not in _m12, 'maybeWrite12h فيه حلقة — ممكن يرفع أكتر من مرة')
auto = drive[drive.index('fun uploadAuto('):]
auto = auto[:auto.index('private fun prune')] if 'private fun prune' in auto else auto
need('while (' not in auto and 'for (' not in auto, 'uploadAuto فيه حلقة — ممكن يرفع أكتر من مرة')

def _kotlin_env():
    jh = os.environ.get('JAVA_HOME', '/tmp/sdk/jdk-17.0.21.1+2')
    java = os.path.join(jh, 'bin', 'java')
    libs = glob.glob(os.path.expanduser('~/.gradle/wrapper/dists/gradle-*/**/gradle-*/lib'), recursive=True)
    if not libs:
        return None, None, None
    lib = sorted(libs)[-1]
    need_cp = [
        os.path.join(lib, 'kotlin-compiler-embeddable-2.0.21.jar'),
        os.path.join(lib, 'kotlin-reflect-2.0.21.jar'),
        os.path.join(lib, 'kotlin-stdlib-2.0.21.jar'),
        os.path.join(lib, 'kotlin-daemon-embeddable-2.0.21.jar'),
        os.path.join(lib, 'trove4j-1.0.20200330.jar'),
    ]
    cor = glob.glob(os.path.expanduser('~/.gradle/caches/modules-2/**/kotlinx-coroutines-core-jvm-*.jar'), recursive=True)
    if cor:
        need_cp.append(sorted(cor)[-1])
    ann = glob.glob(os.path.expanduser('~/.gradle/caches/modules-2/**/org.jetbrains/annotations/*/*/annotations-*.jar'), recursive=True)
    if ann:
        need_cp.append(sorted(ann)[-1])
    if not all(os.path.exists(x) for x in need_cp[:5]):
        return None, None, None
    return java, ':'.join(need_cp), os.path.join(lib, 'kotlin-stdlib-2.0.21.jar')

TEST_KT = r"""
import com.mohamed.arafa.cashshop.DrivePolicy

fun main() {
    val fails = ArrayList<String>()
    fun check(c: Boolean, m: String) { if (!c) fails.add(m) }

    // 1) نسخة جديدة → ارفع مرة واحدة
    val p1 = DrivePolicy.plan(true, true, emptyList(), "citycash-1.json")
    check(p1.upload && p1.state == "uploading", "نسخة جديدة مااترفعتش: " + p1)

    // 2) نفس اسم النسخة تاني → مفيش رفع
    val p2 = DrivePolicy.plan(true, true, listOf("citycash-1.json"), "citycash-1.json")
    check(!p2.upload && p2.state == "skip", "نفس النسخة اترفعت تاني: " + p2)

    // 3) توكن منتهي → محتاج إعادة ربط ومش بيحاول
    val p3 = DrivePolicy.plan(true, false, emptyList(), "citycash-2.json")
    check(!p3.upload && p3.state == "relink", "التوكن المنتهي مش relink: " + p3)

    // 4) مش متصل → مفيش رفع
    val p4 = DrivePolicy.plan(false, false, emptyList(), "citycash-3.json")
    check(!p4.upload, "رفع وهو مش متصل: " + p4)

    // 5) 21 نسخة محلية → يمسح الأقدم ويفضل 20
    val names = (1..21).map { "citycash-%02d.json".format(it) }
    val del = DrivePolicy.namesToDelete(names, 20)
    check(del.size == 1 && del[0] == names[0], "حذف المحلي غلط: " + del)
    check(names.size - del.size == 20, "العدد بعد الحذف المحلي مش 20")

    // 6) 21 ملف على الدرايف (من الأحدث) → يمسح الأقدم ويفضل 20
    val ids = (1..21).map { "id$it" }
    val prune = DrivePolicy.idsToPrune(ids, 20)
    check(prune.size == 1 && prune[0] == "id21", "حذف الدرايف غلط: " + prune)
    check(ids.size - prune.size == 20, "العدد بعد حذف الدرايف مش 20")

    // 7) 20 بالظبط → مفيش حذف
    check(DrivePolicy.namesToDelete((1..20).map { "f$it" }, 20).isEmpty(), "بيحذف وهو على 20")
    check(DrivePolicy.idsToPrune((1..20).map { "i$it" }, 20).isEmpty(), "بيحذف على الدرايف وهو على 20")

    if (fails.isEmpty()) { println("policy-ok") } else { fails.forEach { println("FAIL: " + it) }; kotlin.system.exitProcess(1) }
}
"""

java, cp, stdlib = _kotlin_env()
if java is None:
    fails.append('مش لاقي Kotlin compiler جوه Gradle cache لاختبار DrivePolicy')
else:
    tmp = tempfile.mkdtemp(prefix='policy-')
    try:
        src = os.path.join(tmp, 'PolicyTest.kt')
        io.open(src, 'w', encoding='utf-8').write(TEST_KT)
        out = os.path.join(tmp, 'out')
        comp = subprocess.run([java, '-cp', cp, 'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler',
                               policy, src, '-d', out, '-no-stdlib', '-cp', stdlib],
                              capture_output=True, text=True)
        if comp.returncode != 0:
            fails.append('DrivePolicy مااتجمعش: ' + (comp.stderr or comp.stdout)[:200])
        else:
            run = subprocess.run([java, '-cp', out + ':' + stdlib, 'PolicyTestKt'],
                                 capture_output=True, text=True)
            if 'policy-ok' not in (run.stdout or ''):
                fails.append('اختبار منطق الرفع/الاحتفاظ فشل: ' + ((run.stdout or '') + (run.stderr or ''))[:300])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

if fails:
    print('gate-backup: FAIL')
    for f in fails:
        print('   ' + f)
    sys.exit(1)
print('gate-backup: PASS — اسم النسخة و«آخر نسخة» فيهم تاريخ وساعة')
