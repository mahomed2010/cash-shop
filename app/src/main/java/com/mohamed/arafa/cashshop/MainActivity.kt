package com.mohamed.arafa.cashshop

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.ClipData
import android.content.Intent
import android.Manifest
import android.content.pm.PackageManager
import android.content.pm.ApplicationInfo
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import android.window.OnBackInvokedDispatcher
import androidx.annotation.RequiresApi
import androidx.core.content.FileProvider
import androidx.webkit.WebViewAssetLoader
import org.json.JSONException
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors

/**
 * شاشة واحدة بتحمّل التطبيق (assets/index.html) جوه WebView.
 *
 * كل الملفات محلية: التطبيق مش محتاج إنترنت، والمانيفست مش طالب صلاحية INTERNET.
 *
 * التخزين: الصفحة بتحفظ في localStorage، والتطبيق بيحتفظ بنسخة مطابقة في ملف
 * جوه ذاكرة التطبيق الخاصة (filesDir/webapp-state.json). النسخة دي بتنجّي البيانات
 * لو اتمسح كاش الويب فيو، وبتترجع تلقائي أول ما الصفحة تفتح وتلاقي localStorage فاضي.
 */
class MainActivity : Activity() {

    private lateinit var webView: WebView
    private lateinit var drive: DriveOAuth
    private lateinit var fb: FirebaseSync
    private lateinit var assetLoader: WebViewAssetLoader
    private val ui = Handler(Looper.getMainLooper())
    private val updater = Executors.newSingleThreadExecutor()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        drive = DriveOAuth(this)
        fb = FirebaseSync(this) { code -> jsCall(code) }
        webView = findViewById(R.id.webview)
        intent?.data?.let { fb.handleRedirect(it); drive.handleRedirect(it) }

        assetLoader = WebViewAssetLoader.Builder()
            .setDomain(APP_DOMAIN)
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            javaScriptCanOpenWindowsAutomatically = false
            mediaPlaybackRequiresUserGesture = true
            loadWithOverviewMode = true
            useWideViewPort = true
            setSupportZoom(false)
            setBuiltInZoomControls(false)
            textZoom = 100
            cacheMode = WebSettings.LOAD_NO_CACHE
        }
        webView.setBackgroundColor(getColor(R.color.window_bg))
        webView.addJavascriptInterface(Bridge(), JS_BRIDGE)
        webView.webViewClient = object : WebViewClient() {

            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? = assetLoader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean = handleUrl(request.url)

            @Suppress("DEPRECATION")
            override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean =
                handleUrl(Uri.parse(url))
        }

        if ((applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true)
        }

        // A new build must never run the previous page from the WebView cache.
        /* v227: الكاش بيتكسر برقم البناء نفسه، مش برقم ثابت — عشان محدش يفضل شغال على صفحة قديمة بعد التحديث */
        val assetVer = BuildConfig.VERSION_CODE
        val prefs = getSharedPreferences("cashshop", MODE_PRIVATE)
        if (prefs.getInt("assetVersion", 0) != assetVer) {
            webView.clearCache(true)
            prefs.edit().putInt("assetVersion", assetVer).apply()
        }

        // v111: نسخة محلية عند فتح التطبيق لو آخر نسخة أقدم من الربع ساعة
        Thread {
            try {
                val last = bkPrefs().getLong("bk_last_ok", 0L)
                if (System.currentTimeMillis() - last >= BK_EVERY_MS) {
                    val cur = readState()
                    if (!cur.isNullOrBlank()) { bkLastTry = System.currentTimeMillis(); writeLocalBackup(cur) }
                }
            } catch (e: Exception) { }
        }.start()

        if (Build.VERSION.SDK_INT >= 33) {
            try {
                onBackInvokedDispatcher.registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT
                ) { handleBack() }
            } catch (t: Throwable) { }
        }

        if (savedInstanceState == null) {
            webView.loadUrl("https://$APP_DOMAIN/assets/index.html?v=$assetVer")
        } else {
            webView.restoreState(savedInstanceState)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        intent.data?.let { fb.handleRedirect(it); drive.handleRedirect(it) }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    /**
     * زرار الرجوع: بيسأل الصفحة الأول (تقفل شيت، ترجع من شاشة تفاصيل، ترجع للرئيسية)،
     * ولو الصفحة قالت مفيش حاجة ترجع لها، بنقفل التطبيق.
     */
    @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
    /* v227: الرجوع بيتبعت للصفحة الأول في كل الحالات.
       من أندرويد 13 والتطبيق targetSdk 34، النظام بيستخدم OnBackInvokedDispatcher
       ومابيناديش onBackPressed خالص — عشان كده كان زرار الرجوع بيتصرّف native
       (بيقفل التطبيق) والـJS عمره ما بيشوفه. دلوقتي الاتنين بيروحوا لنفس المكان. */
    private fun handleBack() {
        try {
            webView.evaluateJavascript(BACK_JS) { result ->
                val handled = result != null && result != "null" && result != "false" && result != "\"false\""
                if (!handled) finish()
            }
        } catch (t: Throwable) { finish() }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() { handleBack() }

    override fun onDestroy() {
        updater.shutdownNow()
        if (::webView.isInitialized) {
            webView.removeJavascriptInterface(JS_BRIDGE)
            webView.destroy()
        }
        super.onDestroy()
    }

    @Deprecated("startActivityForResult is used only for the backup import picker.")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQ_IMPORT || resultCode != RESULT_OK) return
        val uri = data?.data ?: return

        val text = try {
            contentResolver.openInputStream(uri)?.use { stream ->
                val bytes = stream.readBytes()
                if (bytes.size > MAX_BACKUP_BYTES) null else String(bytes, Charsets.UTF_8)
            }
        } catch (e: Exception) {
            null
        }
        if (text.isNullOrBlank()) {
            toast(getString(R.string.backup_import_failed))
            return
        }
        if (!isStateJson(text)) {
            toast(getString(R.string.backup_import_invalid))
            return
        }
        val picked = uri.lastPathSegment ?: ""
        webView.evaluateJavascript(
            "window.__importState && window.__importState(${JSONObject.quote(text)}, ${JSONObject.quote(picked)})"
        ) { }
    }

    private fun handleUrl(uri: Uri): Boolean {
        val scheme = uri.scheme?.lowercase()
        if ((scheme == "http" || scheme == "https") && uri.host == APP_DOMAIN) return false
        val intent = Intent(Intent.ACTION_VIEW, uri)
        try {
            startActivity(intent)
        } catch (e: ActivityNotFoundException) {
            toast(getString(R.string.no_app_for_link))
        }
        return true
    }

    private fun toast(message: String) {
        Toast.makeText(this, message, Toast.LENGTH_LONG).show()
    }

    /* ===== v141: سجل آخر خطأ — عشان أي كراش يبان سببه بدل ما التطبيق يقفل ===== */
    @Volatile private var crashAt = 0L
    @Volatile private var crashWhere = ""
    @Volatile private var crashMsg = ""

    private fun noteCrash(where: String, t: Throwable) {
        crashAt = System.currentTimeMillis()
        crashWhere = where
        crashMsg = (t.message ?: t.javaClass.simpleName).take(300)
        try {
            File(filesDir, "last-crash.txt").writeText(
                crashAt.toString() + "\n" + where + "\n" + crashMsg + "\n" +
                    android.util.Log.getStackTraceString(t)
            )
        } catch (e: Throwable) { }
    }

    private fun crashJson(): String = try {
        JSONObject().put("at", crashAt).put("where", crashWhere).put("msg", crashMsg).toString()
    } catch (e: Throwable) {
        "{\"at\":0,\"where\":\"\",\"msg\":\"\"}"
    }

    private fun isStateJson(text: String): Boolean = try {
        val json = JSONObject(text)
        json.has("capital") || json.has("ops") || json.has("lines") || json.has("cust")
    } catch (e: JSONException) {
        false
    }

    private fun stateFile(): File = File(filesDir, STATE_FILE)

    /* ===== v111: النسخ الاحتياطي المحلي التلقائي ===== */
    private val BK_KEEP = 20
    /* v179: مجموعة تانية كل 12 ساعة على عجلة لوحدها — 20 × 12 ساعة = 10 أيام تاريخ */
    private val BK12_KEEP = 20
    private val BK12_EVERY_MS = 12L * 60L * 60L * 1000L
    private val BK_EVERY_MS = 15L * 60L * 1000L
    private var bkLastTry = 0L
    private fun bkPrefs() = getSharedPreferences("cashshop", MODE_PRIVATE)
    private fun bkDir(): File = File(filesDir, "backups").apply { if (!exists()) mkdirs() }
    private fun bk12Dir(): File = File(filesDir, "backups12").apply { if (!exists()) mkdirs() }
    private fun sha256(b: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) }

    /** بيكتب نسخة، بيقراها تاني ويتأكد إنها سليمة، وبيحتفظ بآخر N. بيرجع null لو نجحت. */
    private fun writeLocalBackup(json: String): String? {
        val p = bkPrefs()
        return try {
            val dir = bkDir()
            val stamp = SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(Date())
            val f = File(dir, "citycash-$stamp.json")
            val bytes = json.toByteArray(Charsets.UTF_8)
            val tmp = File(dir, f.name + ".tmp")
            tmp.writeBytes(bytes)
            if (!tmp.renameTo(f)) { f.writeBytes(bytes); tmp.delete() }
            val back = f.readBytes()
            if (!back.contentEquals(bytes) || sha256(back) != sha256(bytes)) {
                f.delete()
                p.edit().putLong("bk_last_fail", System.currentTimeMillis())
                    .putString("bk_last_err", "الملف اتحفظ بس مراجعة السلامة فشلت").apply()
                return "verify"
            }
            val all = dir.listFiles { fl -> fl.name.startsWith("citycash-") && fl.name.endsWith(".json") }
                ?.sortedBy { it.name } ?: emptyList()
            DrivePolicy.namesToDelete(all.map { it.name }, BK_KEEP).forEach { n ->
                all.firstOrNull { it.name == n }?.delete()
            }
            p.edit().putLong("bk_last_ok", System.currentTimeMillis())
                .putString("bk_last_file", f.name).putLong("bk_last_size", f.length())
                .remove("bk_last_err").apply()
            // v127: رفع تلقائي للنسخة الجديدة على درايف — محاولة واحدة، والنسخة المحلية هي الأساس دايماً
            try {
                if (drive.isConnected()) Thread {
                    try { drive.uploadAuto(f.name, bytes) } catch (t: Throwable) { noteCrash("uploadAuto", t) }
                }.start()
            } catch (t: Throwable) { noteCrash("uploadAutoStart", t) }
            try { maybeWrite12h(json) } catch (t: Throwable) { noteCrash("bk12", t) }
            null
        } catch (e: Exception) {
            p.edit().putLong("bk_last_fail", System.currentTimeMillis())
                .putString("bk_last_err", e.message ?: "خطأ غير معروف").apply()
            "err"
        }
    }

    /** v179: نسخة كل 12 ساعة — نفس فحص السلامة، بس في مسار وعجلة واسم مختلفين. */
    private fun maybeWrite12h(json: String): String? {
        val p = bkPrefs()
        val now = System.currentTimeMillis()
        val last = p.getLong("bk12_last_ok", 0L)
        if (last > 0L && now - last < BK12_EVERY_MS) return null
        return try {
            val dir = bk12Dir()
            val stamp = SimpleDateFormat("yyyyMMdd-HHmm", Locale.US).format(Date(now))
            val f = File(dir, "citycash12-$stamp.json")
            val bytes = json.toByteArray(Charsets.UTF_8)
            val tmp = File(dir, f.name + ".tmp")
            tmp.writeBytes(bytes)
            if (!tmp.renameTo(f)) { f.writeBytes(bytes); tmp.delete() }
            val back = f.readBytes()
            if (!back.contentEquals(bytes) || sha256(back) != sha256(bytes)) {
                f.delete()
                p.edit().putString("bk12_last_err", "مراجعة السلامة فشلت").apply()
                return "verify"
            }
            val all = dir.listFiles { fl -> fl.name.startsWith("citycash12-") && fl.name.endsWith(".json") }
                ?.sortedBy { it.name } ?: emptyList()
            DrivePolicy.namesToDelete(all.map { it.name }, BK12_KEEP).forEach { n ->
                all.firstOrNull { it.name == n }?.delete()
            }
            p.edit().putLong("bk12_last_ok", now).putString("bk12_last_file", f.name)
                .putLong("bk12_last_size", f.length()).remove("bk12_last_err").apply()
            try {
                if (drive.isConnected()) Thread {
                    try { drive.uploadAuto(f.name, bytes, BK12_KEEP) } catch (t: Throwable) { noteCrash("upload12", t) }
                }.start()
            } catch (t: Throwable) { noteCrash("upload12Start", t) }
            null
        } catch (e: Exception) {
            p.edit().putString("bk12_last_err", e.message ?: "خطأ غير معروف").apply()
            "err"
        }
    }

    private fun backupInfoJson(): String {
        val p = bkPrefs()
        val dir = bkDir()
        val files = dir.listFiles { fl -> fl.name.startsWith("citycash-") && fl.name.endsWith(".json") }
            ?.sortedByDescending { it.name } ?: emptyList()
        return try {
            JSONObject()
                .put("ok", true)
                .put("lastOk", p.getLong("bk_last_ok", 0L))
                .put("lastFile", p.getString("bk_last_file", "") ?: "")
                .put("lastSize", p.getLong("bk_last_size", 0L))
                .put("lastFail", p.getLong("bk_last_fail", 0L))
                .put("lastErr", p.getString("bk_last_err", "") ?: "")
                .put("count", files.size)
                .put("keep", BK_KEEP)
                .put("dir", "files/backups")
                .put("count12", (bk12Dir().listFiles { fl -> fl.name.startsWith("citycash12-") && fl.name.endsWith(".json") } ?: emptyArray()).size)
                .put("keep12", BK12_KEEP)
                .put("last12Ok", p.getLong("bk12_last_ok", 0L))
                .put("last12File", p.getString("bk12_last_file", "") ?: "")
                .put("last12Size", p.getLong("bk12_last_size", 0L))
                .put("last12Err", p.getString("bk12_last_err", "") ?: "")
                .put("dir12", "files/backups12")
                .put("drive", "not_configured")
                .toString()
        } catch (e: Exception) { "{\"ok\":false}" }
    }

    private fun readState(): String? = try {
        val file = stateFile()
        if (file.exists()) file.readText(Charsets.UTF_8).takeIf { it.isNotBlank() } else null
    } catch (e: Exception) {
        null
    }

    private fun writeState(json: String) {
        try {
            val target = stateFile()
            val tmp = File(filesDir, "$STATE_FILE.tmp")
            tmp.writeText(json, Charsets.UTF_8)
            if (!tmp.renameTo(target)) {
                target.writeText(json, Charsets.UTF_8)
                tmp.delete()
            }
        } catch (e: Exception) {
            // مش هنوقف التطبيق لو النسخة الاحتياطية المحلية فشلت.
        }
    }

    /** الواجهة اللي الـJavaScript بينده عليها. */
    inner class Bridge {

        /** الصفحة بتبعت ملف الـPDF كـbase64، وهنا بنحفظه ونفتح قائمة المشاركة. */
        private fun js(code: String) { webView.post { webView.evaluateJavascript(code, null) } }

        /**
         * v141: صورة الخط + النص المرفق في شير واحد (صورة وكاتشن).
         * بيرجع "ok" أو "err:..." عشان الواجهة تعرف تعرض السبب بدل ما تسكت.
         */
        /**
         * v162: تصوير جزء من الشاشة (كارت الإيصال) كصورة وبعته في شير واحد مع الكابشن.
         * بياخد مستطيل الكارت بالـCSS px، ويرسم الـWebView في bitmap بنفس المقاس.
         */
        @JavascriptInterface
        fun shareViewImage(left: Float, top: Float, width: Float, height: Float, text: String?, fileName: String?): String {
            val d = resources.displayMetrics.density
            val w = (width * d).toInt()
            val h = (height * d).toInt()
            if (w <= 0 || h <= 0) return "err:size"
            runOnUiThread {
                try {
                    val bmp = android.graphics.Bitmap.createBitmap(w, h, android.graphics.Bitmap.Config.ARGB_8888)
                    val cv = android.graphics.Canvas(bmp)
                    cv.drawColor(android.graphics.Color.WHITE)
                    cv.translate(-left * d, -top * d)
                    webView.draw(cv)
                    val out = java.io.ByteArrayOutputStream()
                    bmp.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, out)
                    bmp.recycle()
                    val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
                    shareLineImage(b64, text, fileName)
                } catch (t: Throwable) {
                    noteCrash("shareViewImage", t)
                    Toast.makeText(this@MainActivity, "مش قادرين نجهّز الصورة", Toast.LENGTH_SHORT).show()
                }
            }
            return "ok"
        }

        @JavascriptInterface
        fun shareLineImage(base64: String?, text: String?, fileName: String?): String {
            val payload = ShareImage.payload(base64) ?: return "err:empty"
            val bytes = try { Base64.decode(payload, Base64.DEFAULT) } catch (e: Exception) { return "err:decode" }
            if (bytes.isEmpty()) return "err:empty"
            if (!ShareImage.isPng(bytes)) return "err:notpng"
            val uri = try {
                val dir = File(cacheDir, "shared").apply { if (!exists()) mkdirs() }
                dir.listFiles()?.forEach { if (it.isFile && it.name.endsWith(".png")) it.delete() }
                val f = File(dir, ShareImage.fileName(fileName, "line"))
                f.writeBytes(bytes)
                if (f.length() <= 0L) return "err:write"
                FileProvider.getUriForFile(this@MainActivity, packageName + ".fileprovider", f)
            } catch (t: Throwable) {
                noteCrash("shareLineImage.uri", t)
                return "err:uri:" + (t.message ?: t.javaClass.simpleName)
            }
            runOnUiThread {
                try {
                    val send = Intent(Intent.ACTION_SEND).apply {
                        type = "image/*"
                        putExtra(Intent.EXTRA_STREAM, uri)
                        putExtra(Intent.EXTRA_TEXT, text ?: "")
                        clipData = ClipData.newRawUri("line", uri)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    try {
                        packageManager.queryIntentActivities(send, 0).forEach {
                            grantUriPermission(
                                it.activityInfo.packageName, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION
                            )
                        }
                    } catch (e: Exception) { }
                    startActivity(
                        Intent.createChooser(send, "مشاركة الخط")
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    )
                } catch (t: Throwable) {
                    noteCrash("shareLineImage.chooser", t)
                    Toast.makeText(this@MainActivity, "مش قادرين نفتح المشاركة", Toast.LENGTH_SHORT).show()
                }
            }
            return "ok"
        }

        /** v134: شير شيت أندرويد عادي بنص جاهز (اسم الخط ورقمه). */
        @JavascriptInterface
        fun shareText(text: String?) {
            val t = (text ?: "").trim()
            if (t.isEmpty()) return
            runOnUiThread {
                try {
                    val i = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_TEXT, t)
                    }
                    startActivity(Intent.createChooser(i, "مشاركة الخط"))
                } catch (e: Exception) {
                    Toast.makeText(this@MainActivity, "مش قادرين نفتح المشاركة", Toast.LENGTH_SHORT).show()
                }
            }
        }

        @JavascriptInterface
        fun openAppSettings() {
            try {
                startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    android.net.Uri.parse("package:" + packageName)))
            } catch (e: Exception) { }
        }

        @JavascriptInterface
        fun syncStatus(): String = try { fb.statusJson() } catch (t: Throwable) { noteCrash("syncStatus", t); "{}" }

        @JavascriptInterface
        fun syncConfig(): String = try { fb.configJson() } catch (t: Throwable) { "{}" }

        @JavascriptInterface
        fun syncSignIn(): String = try { fb.startAuth() } catch (t: Throwable) { noteCrash("syncSignIn", t); fb.statusJson() }

        @JavascriptInterface
        fun syncPush(json: String): String { try { fb.push(json) } catch (t: Throwable) { noteCrash("syncPush", t) }; return "1" }

        @JavascriptInterface
        fun syncPull(): String { try { fb.pull() } catch (t: Throwable) { noteCrash("syncPull", t) }; return "1" }

        @JavascriptInterface
        fun syncSignOut(): String = try { fb.signOut() } catch (t: Throwable) { "{}" }

        @JavascriptInterface
        fun driveAuth(): String = try { drive.startAuth() } catch (t: Throwable) { noteCrash("driveAuth", t); "" }

        @JavascriptInterface
        fun driveStatus(): String = try { drive.statusJson() } catch (t: Throwable) { noteCrash("driveStatus", t); "{\"state\":\"idle\",\"connected\":false,\"err\":\"\",\"last\":\"\",\"last_at\":0}" }

        @JavascriptInterface
        fun driveUpload(json: String, name: String): String {
            Thread {
                try { drive.upload(name, json.toByteArray(Charsets.UTF_8)) } catch (t: Throwable) { noteCrash("driveUpload", t) }
            }.start()
            return "1"
        }

        @JavascriptInterface
        fun savePdf(fileName: String?, base64: String?) {
            if (base64.isNullOrEmpty()) return
            val bytes = try {
                Base64.decode(base64, Base64.DEFAULT)
            } catch (e: IllegalArgumentException) {
                return
            }
            if (bytes.isEmpty()) return
            ui.post { saveAndShare(fileName, "application/pdf", ".pdf", bytes, R.string.share_pdf) }
        }

        /** v141: آخر خطأ حصل جوه التطبيق — الواجهة بتعرضه عشان نعرف السبب. */
        @JavascriptInterface
        fun lastError(): String = crashJson()

        /** نسخة البيانات المحفوظة جوه التطبيق (بترجع للصفحة قبل ما تشتغل). */
        @JavascriptInterface
        fun loadState(): String = readState() ?: ""

        /** الصفحة بتبعت البيانات بعد كل حفظ، وبنكتبها في ملف داخل التطبيق. */
        @JavascriptInterface
        fun saveState(json: String?) {
            if (json.isNullOrBlank()) return
            writeState(json)
            val now = System.currentTimeMillis()
            if (now - bkLastTry >= BK_EVERY_MS) {
                bkLastTry = now
                Thread {
                    try { writeLocalBackup(json) } catch (t: Throwable) { noteCrash("localBackup", t) }
                }.start()
            }
        }

        /** نسخة محلية دلوقتي (من الواجهة) — بترجع حالة النسخ بعد المحاولة. */
        @JavascriptInterface
        fun backupNow(json: String?): String {
            if (json.isNullOrBlank()) return backupInfoJson()
            bkLastTry = System.currentTimeMillis()
            writeLocalBackup(json)
            return backupInfoJson()
        }

        /** حالة النسخ المحلي (آخر نجاح/فشل، العدد، الاحتفاظ). */
        @JavascriptInterface
        fun backupInfo(): String = backupInfoJson()

        /** حفظ نسخة احتياطية كملف JSON ومشاركتها (واتساب، Drive، أي مكان). */
        @JavascriptInterface
        fun exportBackup(json: String?) {
            if (json.isNullOrBlank()) return
            ui.post {
                val stamp = SimpleDateFormat("dd-MM-yyyy_HH-mm", Locale.US).format(Date())
                val name = "cash-shop-backup-$stamp.json"
                saveAndShare(name, "application/json", ".json", json.toByteArray(Charsets.UTF_8), R.string.share_backup)
            }
        }

        /** اختيار ملف نسخة احتياطية من الموبايل واسترجاعه. */
        @JavascriptInterface
        fun importBackup() {
            ui.post {
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    putExtra(
                        Intent.EXTRA_MIME_TYPES,
                        arrayOf("application/json", "text/plain", "application/octet-stream")
                    )
                }
                try {
                    @Suppress("DEPRECATION")
                    startActivityForResult(intent, REQ_IMPORT)
                } catch (e: ActivityNotFoundException) {
                    toast(getString(R.string.backup_import_failed))
                }
            }
        }
        /** نسخة التطبيق المثبتة، للصفحة عشان تقارنها بملف التحديث. */
        @JavascriptInterface
        fun appVersion(): String = try {
            val info = packageManager.getPackageInfo(packageName, 0)
            @Suppress("DEPRECATION")
            val code = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode else info.versionCode.toLong()
            JSONObject().put("code", code).put("name", info.versionName ?: "").put("bt", com.mohamed.arafa.cashshop.BuildConfig.BUILD_TS).toString()
        } catch (e: Exception) {
            "{\"code\":0,\"name\":\"\"}"
        }

        /** تنزيل نسخة التحديث والتحقق من الـsha256 (في ثريد منفصل). */
        @JavascriptInterface
        fun startUpdateDownload(url: String?, sha256: String?) {
            if (url.isNullOrBlank() || sha256.isNullOrBlank()) {
                updaterFail("net")
                return
            }
            updater.execute { downloadUpdate(url, sha256) }
        }

        /** فتح مثبّت أندرويد على الملف اللي نزل. */
        @JavascriptInterface
        fun installUpdate(path: String?) {
            ui.post { openInstaller(path) }
        }

        /** شاشة السماح بالتثبيت من مصدر غير معروف. */
        @JavascriptInterface
        fun openInstallSettings() {
            ui.post {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    try {
                        startActivity(
                            Intent(
                                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                Uri.parse("package:$packageName")
                            )
                        )
                    } catch (e: Exception) {
                        toast(getString(R.string.update_install_blocked))
                    }
                }
            }
        }
    }

    private fun saveAndShare(
        rawName: String?,
        mime: String,
        extension: String,
        bytes: ByteArray,
        shareTitleRes: Int
    ) {
        if (isFinishing || isDestroyed) return
        val name = safeFileName(rawName, extension)

        val dir = File(cacheDir, "shared")
        if (!dir.exists() && !dir.mkdirs()) {
            toast(getString(R.string.file_failed))
            return
        }
        val file = File(dir, name)
        try {
            file.writeBytes(bytes)
        } catch (e: Exception) {
            toast(getString(R.string.file_failed))
            return
        }

        val savedToDownloads =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) saveToDownloads(name, mime, bytes) else null

        val shareUri = try {
            FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
        } catch (e: Exception) {
            null
        }

        if (shareUri == null) {
            toast(getString(if (savedToDownloads != null) R.string.file_saved else R.string.file_failed))
            return
        }

        val send = Intent(Intent.ACTION_SEND).apply {
            type = mime
            putExtra(Intent.EXTRA_STREAM, shareUri)
            putExtra(Intent.EXTRA_SUBJECT, name)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val chooser = Intent.createChooser(send, getString(shareTitleRes))
        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        try {
            startActivity(chooser)
        } catch (e: ActivityNotFoundException) {
            toast(getString(if (savedToDownloads != null) R.string.file_saved else R.string.file_failed))
        }
    }

    @RequiresApi(Build.VERSION_CODES.Q)
    private fun saveToDownloads(name: String, mime: String, bytes: ByteArray): Uri? {
        val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, name)
            put(MediaStore.Downloads.MIME_TYPE, mime)
            put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val collection = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        val uri = try {
            contentResolver.insert(collection, values)
        } catch (e: Exception) {
            null
        } ?: return null

        return try {
            val stream = contentResolver.openOutputStream(uri)
                ?: throw IllegalStateException("openOutputStream returned null")
            stream.use { it.write(bytes) }
            values.clear()
            values.put(MediaStore.Downloads.IS_PENDING, 0)
            contentResolver.update(uri, values, null, null)
            uri
        } catch (e: Exception) {
            try {
                contentResolver.delete(uri, null, null)
            } catch (ignored: Exception) {
                // مفيش حاجة نقدر نعملها هنا.
            }
            null
        }
    }

    private fun updateDir(): File = File(cacheDir, "shared")

    private fun jsCall(script: String) {
        ui.post {
            if (::webView.isInitialized && !isFinishing && !isDestroyed) {
                webView.evaluateJavascript(script, null)
            }
        }
    }

    private fun updaterFail(code: String) {
        jsCall("window.__upd&&window.__upd.fail(${JSONObject.quote(code)})")
    }

    private fun downloadUpdate(url: String, expectedSha: String) {
        var conn: HttpURLConnection? = null
        val dir = updateDir()
        val tmp = File(dir, "$UPDATE_APK.part")
        val target = File(dir, UPDATE_APK)
        try {
            if (!dir.exists() && !dir.mkdirs()) {
                updaterFail("dir")
                return
            }
            conn = (URL(url).openConnection() as HttpURLConnection).apply {
                connectTimeout = 15000
                readTimeout = 30000
                instanceFollowRedirects = true
                setRequestProperty("Accept", "application/octet-stream")
                setRequestProperty("User-Agent", "CashShop-Updater")
            }
            val code = conn.responseCode
            if (code !in 200..299) {
                updaterFail("http")
                return
            }
            conn.inputStream.use { input ->
                tmp.outputStream().use { out -> input.copyTo(out, 64 * 1024) }
            }
            if (tmp.length() <= 0L) {
                tmp.delete()
                updaterFail("net")
                return
            }
            val actual = sha256Of(tmp)
            if (!actual.equals(expectedSha.trim(), ignoreCase = true)) {
                tmp.delete()
                updaterFail("sha")
                return
            }
            if (target.exists() && !target.delete()) {
                tmp.delete()
                updaterFail("dir")
                return
            }
            if (!tmp.renameTo(target)) {
                target.writeBytes(tmp.readBytes())
                tmp.delete()
            }
            val path = target.absolutePath
            val size = target.length()
            jsCall("window.__upd&&window.__upd.done(${JSONObject.quote(path)},$size)")
        } catch (e: Exception) {
            try { tmp.delete() } catch (ignored: Exception) { }
            updaterFail("net")
        } finally {
            conn?.disconnect()
        }
    }

    private fun sha256Of(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { stream ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val read = stream.read(buffer)
                if (read <= 0) break
                digest.update(buffer, 0, read)
            }
        }
        val out = StringBuilder()
        for (b in digest.digest()) out.append(String.format("%02x", b))
        return out.toString()
    }

    private fun openInstaller(path: String?) {
        if (path.isNullOrBlank()) {
            updaterFail("file")
            return
        }
        val file = try { File(path).canonicalFile } catch (e: Exception) { null }
        val dir = try { updateDir().canonicalFile } catch (e: Exception) { null }
        if (file == null || dir == null || !file.exists() || !file.path.startsWith(dir.path + File.separator)) {
            updaterFail("file")
            return
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
            jsCall("window.__upd&&window.__upd.needPermission()")
            return
        }
        val uri = try {
            FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
        } catch (e: Exception) {
            updaterFail("file")
            return
        }
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        try {
            startActivity(intent)
            jsCall("window.__upd&&window.__upd.installerOpened()")
        } catch (e: ActivityNotFoundException) {
            updaterFail("no_installer")
        } catch (e: Exception) {
            updaterFail("file")
        }
    }

    private fun safeFileName(raw: String?, extension: String): String {
        val base = (raw ?: "").trim().ifEmpty { "file" }
        val cleaned = base
            .replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "_")
            .trim()
            .take(60)
            .ifEmpty { "file" }
        return if (cleaned.endsWith(extension, ignoreCase = true)) cleaned else cleaned + extension
    }

    private companion object {
        const val APP_DOMAIN = "appassets.androidplatform.net"
        const val ASSET_VERSION = 70
        const val JS_BRIDGE = "Android"
        const val STATE_FILE = "webapp-state.json"
        const val REQ_IMPORT = 4711
        const val MAX_BACKUP_BYTES = 8 * 1024 * 1024
        const val UPDATE_APK = "cash-shop-update.apk"
        const val BACK_JS =
            "(function(){try{return window.__androidBack?window.__androidBack():false}catch(e){return false}})()"
    }
}
