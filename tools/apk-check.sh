#!/usr/bin/env bash
# فحص الـAPK بعد البناء: الحزمة، الأرقام، الصلاحيات، التوقيع v1+v2+v3، وبصمة الشهادة.
set -uo pipefail
export JAVA_HOME=${JAVA_HOME:-/tmp/sdk/jdk-17.0.21.1+2}
export ANDROID_HOME=${ANDROID_HOME:-/tmp/sdk/android-sdk}
BT="$ANDROID_HOME/build-tools/35.0.0"
APK="${1:-app/build/outputs/apk/debug/app-debug.apk}"
FAIL=0
say(){ printf '%-58s %s\n' "$1" "$2"; }
chk(){ if [ "$2" = "$3" ]; then say "$1" "PASS ($3)"; else say "$1" "FAIL (متوقع $3 · لقيت $2)"; FAIL=1; fi }

BADGING="$("$BT/aapt2" dump badging "$APK" 2>/dev/null)"
PKG="$(printf '%s' "$BADGING" | sed -n "s/^package: name='\([^']*\)'.*/\1/p")"
VC="$(printf '%s' "$BADGING" | sed -n "s/.*versionCode='\([^']*\)'.*/\1/p" | head -1)"
VN="$(printf '%s' "$BADGING" | sed -n "s/.*versionName='\([^']*\)'.*/\1/p" | head -1)"
MINSDK="$(printf '%s' "$BADGING" | sed -n "s/^minSdkVersion:'\([^']*\)'.*/\1/p")"
TARGET="$(printf '%s' "$BADGING" | sed -n "s/^targetSdkVersion:'\([^']*\)'.*/\1/p")"
PERMS="$(printf '%s' "$BADGING" | grep -c 'uses-permission')"

chk "الحزمة" "$PKG" "com.mohamed.arafa.cashshop3"
chk "versionCode" "$VC" "5"
chk "versionName" "$VN" "1.2.2-m2"
chk "minSdk" "$MINSDK" "21"
chk "targetSdk" "$TARGET" "35"
chk "عدد الصلاحيات" "$PERMS" "0"

VER="$("$BT/apksigner" verify -v "$APK" 2>&1)"
for v in 1 2 3; do
  if printf '%s' "$VER" | grep -q "Verified using v$v scheme.*: true"; then say "توقيع v$v" "PASS (true)"; else say "توقيع v$v" "FAIL"; FAIL=1; fi
done

SHA1="$("$BT/apksigner" verify --print-certs "$APK" 2>/dev/null | sed -n 's/.*SHA-1 digest: //p' | head -1 | tr -d ':' | tr 'a-f' 'A-F')"
WANT="1E8BBEC1F6C4F18CF2F2ABD0F082BD64D65A3EF8"
if [ "$SHA1" = "$WANT" ]; then
  say "بصمة الشهادة SHA-1" "PASS (نفس مفتاح محمد)"
else
  say "بصمة الشهادة SHA-1" "FAIL ($SHA1)"; FAIL=1
fi

echo "sha256: $(sha256sum "$APK" | cut -d' ' -f1)"
echo "size:   $(stat -c%s "$APK")"
exit $FAIL
