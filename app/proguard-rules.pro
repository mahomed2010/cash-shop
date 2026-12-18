# الـWebView بينده على @JavascriptInterface بالاسم، فلازم نحافظ على الأسماء.
-keepclassmembers class com.mohamed.arafa.cashshop.MainActivity$Bridge {
    public *;
}
-keepattributes JavascriptInterface
