package com.mohamed.arafa.cashshop3

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import java.io.File

/**
 * سيتي كاش 3 — الغلاف الأندرويدي.
 *
 * الوحدة 1 (الأساس): WebView بيحمّل index.html من assets،
 * وجسر صغير للحفظ والتحميل. مفيش أي صلاحية ومفيش شبكة.
 */
class MainActivity : Activity() {

    private lateinit var web: WebView
    private lateinit var root: FrameLayout

    private val bg = Color.parseColor("#eaf3fd")

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        root = FrameLayout(this)
        root.setBackgroundColor(bg)

        web = WebView(this)
        web.setBackgroundColor(bg)
        root.addView(web, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        setContentView(root)

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            textZoom = 100
            cacheMode = WebSettings.LOAD_NO_CACHE
            mediaPlaybackRequiresUserGesture = true
        }
        web.isLongClickable = false
        web.setOnLongClickListener { true }

        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                applyBars()
            }
        }
        web.webChromeClient = WebChromeClient()
        web.addJavascriptInterface(Bridge(), "Android")

        applyInsets()
        web.loadUrl("file:///android_asset/index.html")
    }

    /** شريط الحالة والنوتش: المحتوى بيتزق تحتهم بدل ما يتغطى. */
    private fun applyInsets() {
        root.setOnApplyWindowInsetsListener { v, insets ->
            val top: Int
            val bottom: Int
            if (Build.VERSION.SDK_INT >= 30) {
                val i = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                top = i.top
                bottom = i.bottom
            } else {
                @Suppress("DEPRECATION")
                top = insets.systemWindowInsetTop
                @Suppress("DEPRECATION")
                bottom = insets.systemWindowInsetBottom
            }
            v.setPadding(0, top, 0, bottom)
            insets
        }
        root.requestApplyInsets()
    }

    /** أيقونات الشريط غامقة على الخلفية الفاتحة. */
    private fun applyBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            window.insetsController?.setSystemBarsAppearance(
                WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS,
                WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
            )
        } else if (Build.VERSION.SDK_INT >= 23) {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
        }
    }

    private fun stateFile(): File = File(filesDir, "state.json")

    override fun onBackPressed() {
        web.evaluateJavascript("(function(){try{return window.__back?!!window.__back():false}catch(e){return false}})()") { r ->
            if (r == null || !r.contains("true")) {
                @Suppress("DEPRECATION")
                super.onBackPressed()
            }
        }
    }

    override fun onPause() {
        // فلاش أخير قبل ما التطبيق يخفى: مفيش سطر بيتكتب ومش محفوظ.
        web.evaluateJavascript("(function(){try{if(window.__flush)window.__flush()}catch(e){}})()", null)
        super.onPause()
    }

    inner class Bridge {

        /** بيرجّع نص الحالة المحفوظة، أو "" لو مفيش حاجة محفوظة. */
        @JavascriptInterface
        fun loadState(): String {
            return try {
                val f = stateFile()
                if (f.exists()) f.readText(Charsets.UTF_8) else ""
            } catch (e: Exception) {
                ""
            }
        }

        /**
         * حفظ ذرّي: بنكتب ملف مؤقت الأول، بناخد نسخة احتياطية من القديم،
         * وبعدين بنبدّل. لو التطبيق اتقفل في النص، الحالة القديمة سليمة.
         */
        @JavascriptInterface
        fun saveState(json: String): Boolean {
            return try {
                val f = stateFile()
                val tmp = File(filesDir, "state.json.tmp")
                val bak = File(filesDir, "state.json.bak")
                tmp.writeText(json, Charsets.UTF_8)
                if (f.exists()) {
                    f.copyTo(bak, overwrite = true)
                }
                if (tmp.renameTo(f)) true else {
                    tmp.copyTo(f, overwrite = true)
                    tmp.delete()
                    true
                }
            } catch (e: Exception) {
                false
            }
        }

        /** نسخة احتياطية من آخر ملف سليم — بتستخدمها شاشة الخطأ. */
        @JavascriptInterface
        fun loadBackup(): String {
            return try {
                val bak = File(filesDir, "state.json.bak")
                if (bak.exists()) bak.readText(Charsets.UTF_8) else ""
            } catch (e: Exception) {
                ""
            }
        }

        @JavascriptInterface
        fun appVersion(): String = "1.0-m1 (1)"

        @JavascriptInterface
        fun toast(msg: String) {
            runOnUiThread { Toast.makeText(this@MainActivity, msg, Toast.LENGTH_SHORT).show() }
        }
    }
}
