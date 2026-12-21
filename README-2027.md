# سيتى كاش 2 2027

إعادة بناء تطبيق «سيتى كاش» بـ Kotlin + Jetpack Compose، في مشروع منفصل عن التطبيق الحالي
(التطبيق القديم عايش في فرع `main` في نفس المستودع، والباكدج بتاعه `com.mohamed.arafa.cashshop`).

- الباكدج: `com.mohamed.arafa.cashshop2`
- نفس مفتاح التوقيع بتاع التطبيق القديم، فالتحديث بيتثبت فوق القديم وبياخد بياناته.
- الحالة: M7 — الرئيسية، العملاء، الخطوط، الأرباح وربح اليوم، المصروفات، التقارير، المزيد، والإعدادات (فاتح/غامق).

## البناء
```
export JAVA_HOME=<jdk17>
export ANDROID_HOME=<android-sdk>
./gradlew assembleDebug          # APK
./gradlew testDebugUnitTest      # الاختبارات + صور Paparazzi
```

## بيانات الاختبار
`app/src/test/resources/seed.json` و`app/src/main/assets/seed.json` بيانات تجريبية مصطنعة
(«عميل رقم 1»، أرقام 01000000001…) — مفيش أي بيانات عملاء حقيقية في المستودع.
