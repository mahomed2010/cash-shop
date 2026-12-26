package com.mohamed.arafa.cashshop

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Intent
import android.Manifest
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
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
import android.webkit.WebChromeClient
import android.webkit.PermissionRequest
import android.webkit.WebViewClient
import android.widget.Toast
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
    private lateinit var groq: GroqStt
    private lateinit var voice: VoiceRec
    private lateinit var assetLoader: WebViewAssetLoader
    private val ui = Handler(Looper.getMainLooper())
    private val updater = Executors.newSingleThreadExecutor()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        drive = DriveOAuth(this)
        groq = GroqStt(this)
        voice = VoiceRec(this)
        webView = findViewById(R.id.webview)
        intent?.data?.let { drive.handleRedirect(it) }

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

        // v117: المايك بتاع جلسة الأوامر — WebView بيطلب الإذن من التطبيق، والتطبيق بيسمح بالصوت بس
        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                val audio = request.resources.any { it == PermissionRequest.RESOURCE_AUDIO_CAPTURE }
                if (audio && hasMic()) {
                    request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                } else {
                    request.deny()
                }
            }
        }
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
        val prefs = getSharedPreferences("cashshop", MODE_PRIVATE)
        if (prefs.getInt("assetVersion", 0) != ASSET_VERSION) {
            webView.clearCache(true)
            prefs.edit().putInt("assetVersion", ASSET_VERSION).apply()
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

        if (savedInstanceState == null) {
            webView.loadUrl("https://$APP_DOMAIN/assets/index.html?v=$ASSET_VERSION")
        } else {
            webView.restoreState(savedInstanceState)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        intent.data?.let { drive.handleRedirect(it) }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_MIC) {
            val ok = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            webView.post { webView.evaluateJavascript("window.micGranted&&window.micGranted(" + ok + ")", null) }
        }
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
    override fun onBackPressed() {
        webView.evaluateJavascript(BACK_JS) { result ->
            if (result == null || result == "null" || result == "false") finish()
        }
    }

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

    private fun isStateJson(text: String): Boolean = try {
        val json = JSONObject(text)
        json.has("capital") || json.has("ops") || json.has("lines") || json.has("cust")
    } catch (e: JSONException) {
        false
    }

    private fun stateFile(): File = File(filesDir, STATE_FILE)

    /* ===== v111: النسخ الاحتياطي المحلي التلقائي ===== */
    private val BK_KEEP = 20
    private val BK_EVERY_MS = 15L * 60L * 1000L
    private var bkLastTry = 0L
    private fun bkPrefs() = getSharedPreferences("cashshop", MODE_PRIVATE)
    private fun bkDir(): File = File(filesDir, "backups").apply { if (!exists()) mkdirs() }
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
            if (all.size > BK_KEEP) all.take(all.size - BK_KEEP).forEach { it.delete() }
            p.edit().putLong("bk_last_ok", System.currentTimeMillis())
                .putString("bk_last_file", f.name).putLong("bk_last_size", f.length())
                .remove("bk_last_err").apply()
            // v122: رفع تلقائي للنسخة الجديدة على درايف — محاولة واحدة، والنسخة المحلية هي الأساس دايماً
            try {
                if (drive.isConnected()) {
                    Thread { drive.uploadAuto(f.name, bytes) }.start()
                }
            } catch (e: Exception) { }
            null
        } catch (e: Exception) {
            p.edit().putLong("bk_last_fail", System.currentTimeMillis())
                .putString("bk_last_err", e.message ?: "خطأ غير معروف").apply()
            "err"
        }
    }

    private fun hasMic(): Boolean =
        checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    private fun askMic(): Boolean {
        if (hasMic()) return true
        requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQ_MIC)
        return false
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
        @JavascriptInterface
        fun diagPerm(): String = if (hasMic()) "granted" else "denied"

        @JavascriptInterface
        fun diagStart(): String = voice.start()

        @JavascriptInterface
        fun diagStop(): String {
            val ms = voice.stop()
            val b = voice.bytes()
            val head = b?.take(16)?.joinToString(" ") { String.format("%02x", it) } ?: ""
            return org.json.JSONObject().put("ms", ms).put("bytes", b?.size ?: 0)
                .put("head", head).put("empty", b == null || b.isEmpty()).toString()
        }

        @JavascriptInterface
        fun diagGroq(): String {
            val b = voice.bytes()
            if (b == null || b.isEmpty()) return "nofile"
            Thread { groq.diagTranscribe(b, "audio/mp4") }.start()
            return "ok"
        }

        @JavascriptInterface
        fun diagStatus(): String = groq.diagStatusJson()

        @JavascriptInterface
        fun copyText(txt: String): String {
            runOnUiThread {
                try {
                    val cm = getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager
                    cm.setPrimaryClip(android.content.ClipData.newPlainText("citycash-report", txt))
                } catch (e: Exception) { }
            }
            return "ok"
        }

        @JavascriptInterface
        fun shareText(txt: String) {
            runOnUiThread {
                try {
                    val i = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"; putExtra(Intent.EXTRA_TEXT, txt)
                    }
                    startActivity(Intent.createChooser(i, "ابعت تقرير التشخيص"))
                } catch (e: Exception) { }
            }
        }

        @JavascriptInterface
        fun recStart(): String = voice.start()

        @JavascriptInterface
        fun recAmp(): Int = voice.amp()

        @JavascriptInterface
        fun recStop(): Long = voice.stop()

        @JavascriptInterface
        fun recCancel() { voice.cancel() }

        @JavascriptInterface
        fun recTranscribe(): String {
            val b = voice.bytes()
            if (b == null || b.isEmpty()) return "empty"
            Thread { groq.transcribe(b, "audio/mp4") }.start()
            return "ok"
        }

        @JavascriptInterface
        fun micState(): String = when {
            hasMic() -> "granted"
            !shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO) -> "denied"
            else -> "ask"
        }

        @JavascriptInterface
        fun openAppSettings() {
            runOnUiThread {
                try {
                    startActivity(android.content.Intent(
                        android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        android.net.Uri.parse("package:$packageName")))
                } catch (e: Exception) { }
            }
        }

        @JavascriptInterface
        fun groqAskKey() {
            // v123: إدخال المفتاح في نافذة أندرويد أصلية (EditText) — الكيبورد مضمون يفتح
            runOnUiThread {
                val ed = android.widget.EditText(this@MainActivity).apply {
                    hint = "gsk_..."
                    setSingleLine(true)
                    setText(groqHint())
                    setSelection(text.length)
                }
                val pad = android.widget.LinearLayout(this@MainActivity).apply {
                    orientation = android.widget.LinearLayout.VERTICAL
                    val lp = android.widget.LinearLayout.LayoutParams(
                        android.widget.LinearLayout.LayoutParams.MATCH_PARENT,
                        android.widget.LinearLayout.LayoutParams.WRAP_CONTENT)
                    val m = (16 * resources.displayMetrics.density).toInt()
                    lp.setMargins(m, m / 2, m, 0)
                    addView(ed, lp)
                }
                val dlg = android.app.AlertDialog.Builder(this@MainActivity)
                    .setTitle("مفتاح Groq")
                    .setMessage("الصق المفتاح من console.groq.com — بيتخزن مشفّر على الجهاز")
                    .setView(pad)
                    .setPositiveButton("حفظ", null)
                    .setNeutralButton("لصق", null)
                    .setNegativeButton("إلغاء", null)
                    .create()
                dlg.setOnShowListener {
                    ed.requestFocus()
                    dlg.window?.setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE)
                    dlg.getButton(android.app.AlertDialog.BUTTON_NEUTRAL).setOnClickListener {
                        try {
                            val cm = getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager
                            val c = cm.primaryClip
                            if (c != null && c.itemCount > 0) {
                                ed.setText(c.getItemAt(0).coerceToText(this@MainActivity)?.toString()?.trim() ?: "")
                                ed.setSelection(ed.text.length)
                            }
                        } catch (e: Exception) { }
                    }
                    dlg.getButton(android.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                        val v = ed.text.toString().trim()
                        if (!v.startsWith("gsk_")) {
                            android.widget.Toast.makeText(this@MainActivity, "المفتاح لازم يبدأ بـ gsk_", android.widget.Toast.LENGTH_LONG).show()
                        } else {
                            groq.setKey(v)
                            webView.evaluateJavascript("window.groqKeySaved&&window.groqKeySaved(" + org.json.JSONObject.quote(groq.keyMask()) + ")", null)
                            dlg.dismiss()
                        }
                    }
                }
                dlg.show()
            }
        }

        private fun groqHint(): String = ""

        @JavascriptInterface
        fun pasteKey(): String {
            // v123: لصق المفتاح من الحافظة — مسار مضمون لو الكتابة اليدوية في الويب فيو تعبت
            return try {
                val cm = getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager
                val clip = cm.primaryClip
                val raw = if (clip != null && clip.itemCount > 0) (clip.getItemAt(0).coerceToText(this@MainActivity)?.toString() ?: "") else ""
                val txt = raw.trim()
                if (!txt.startsWith("gsk_")) "" else { groq.setKey(txt); groq.keyMask() }
            } catch (e: Exception) { "" }
        }

        @JavascriptInterface
        fun groqSetKey(key: String): String { groq.setKey(key); return groq.keyMask() }

        @JavascriptInterface
        fun groqKeyMask(): String = groq.keyMask()

        @JavascriptInterface
        fun groqStatus(): String = groq.statusJson()

        @JavascriptInterface
        fun groqTranscribe(b64: String, mime: String): String {
            val bytes = android.util.Base64.decode(b64, android.util.Base64.DEFAULT)
            Thread { groq.transcribe(bytes, mime) }.start()
            return "1"
        }

        @JavascriptInterface
        fun driveAuth(): String = drive.startAuth()

        @JavascriptInterface
        fun driveStatus(): String = drive.statusJson()

        @JavascriptInterface
        fun driveUpload(json: String, name: String): String {
            Thread { drive.upload(name, json.toByteArray(Charsets.UTF_8)) }.start()
            return "1"
        }

        @JavascriptInterface
        fun askMic(): Boolean = this@MainActivity.askMic()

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
                Thread { writeLocalBackup(json) }.start()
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
            JSONObject().put("code", code).put("name", info.versionName ?: "").toString()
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
        const val REQ_MIC = 4712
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
