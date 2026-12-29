#!/usr/bin/env bash
# بوابات سيتي كاش 3: 6 بوابات على الواجهة + بناء APK + 10 فحوص على الملف الناتج.
set -uo pipefail
cd "$(dirname "$0")/.."
export JAVA_HOME=${JAVA_HOME:-/tmp/sdk/jdk-17.0.21.1+2}
export ANDROID_HOME=${ANDROID_HOME:-/tmp/sdk/android-sdk}
export ANDROID_SDK_ROOT=$ANDROID_HOME
export PATH="$JAVA_HOME/bin:$PATH"

echo "=== بوابة الواجهة (6 فحوص) ==="
node tools/gate.js ${SHOTS:+--shots "$SHOTS"} || { echo "الواجهة فشلت — مفيش بناء"; exit 1; }

echo
echo "=== بناء APK ==="
./gradlew --no-daemon -Dorg.gradle.jvmargs="-Xmx900m -XX:MaxMetaspaceSize=400m" --console=plain assembleDebug 2>&1 | tail -4 || { echo "البناء فشل"; exit 1; }

echo
echo "=== فحص الـAPK ==="
bash tools/apk-check.sh
