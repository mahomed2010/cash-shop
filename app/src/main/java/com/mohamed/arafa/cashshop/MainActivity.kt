package com.mohamed.arafa.cashshop

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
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
    private lateinit var assetLoader: WebViewAssetLoader
    private val ui = Handler(Looper.getMainLooper())
    private val updater = Executors.newSingleThreadExecutor()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        webView = findViewById(R.id.webview)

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

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_MIC && srPending) {
            srPending = false
            val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            if (granted) startListening(srOnDevice) else voiceEmit(JSONObject().put("ok", false).put("error", -2).put("message", "no_permission"))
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
    private val BK_KEEP = 10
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
            null
        } catch (e: Exception) {
            p.edit().putLong("bk_last_fail", System.currentTimeMillis())
                .putString("bk_last_err", e.message ?: "خطأ غير معروف").apply()
            "err"
        }
    }

    /* ===== v111: التسجيل الصوتي ===== */
    private var sr: SpeechRecognizer? = null
    private var srPending: Boolean = false
    private var srOnDevice: Boolean = false
    private var voiceErr: Int = 0
    private var voicePending: Boolean = false
    private var ready: Boolean = false
    private fun errName(e: Int): String = when (e) {
        SpeechRecognizer.ERROR_AUDIO -> "خطأ تسجيل الصوت"
        SpeechRecognizer.ERROR_CLIENT -> "خطأ في العميل"
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "مفيش إذن المايك"
        SpeechRecognizer.ERROR_NETWORK -> "مشكلة نت"
        SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "النت بطيء"
        SpeechRecognizer.ERROR_NO_MATCH -> "مفيش كلام مفهوم"
        SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "المحرك مشغول"
        SpeechRecognizer.ERROR_SERVER -> "خطأ من السيرفر"
        SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "مفيش كلام"
        SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED -> "اللغة مش مدعومة"
        SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> "موديل اللغة مش متنزّل"
        else -> "خطأ $e"
    }
    private fun voiceEvent(ev: String, extra: JSONObject? = null) {
        val o = JSONObject().put("ev", ev)
        extra?.keys()?.forEach { k -> try { o.put(k, extra.get(k)) } catch (e: Exception) { } }
        val js = "window.__voiceEvent&&window.__voiceEvent(" + JSONObject.quote(o.toString()) + ")"
        ui.post { try { webView.evaluateJavascript(js, null) } catch (e: Exception) { } }
    }

    private fun voiceSupportEmit(json: JSONObject) {
        val js = "window.__voiceSupport&&window.__voiceSupport(" + JSONObject.quote(json.toString()) + ")"
        ui.post { try { webView.evaluateJavascript(js, null) } catch (e: Exception) { } }
    }

    private fun voiceEmit(json: JSONObject) {
        val js = "window.__voiceResult&&window.__voiceResult(" + JSONObject.quote(json.toString()) + ")"
        ui.post { try { webView.evaluateJavascript(js, null) } catch (e: Exception) { } }
    }

    private fun startListening(onDevice: Boolean) {
        voicePending = true
        if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            srPending = true; srOnDevice = onDevice
            requestPermissions(arrayOf(android.Manifest.permission.RECORD_AUDIO), REQ_MIC)
            return
        }
        try {
            sr?.destroy()
            sr = SpeechRecognizer.createSpeechRecognizer(this)
            val it2 = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar-EG")
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "ar-EG")
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                // v115: منع القطع المبكر — أقل مدة جلسة ومدد السكوت (توثيق RecognizerIntent)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 1500)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1200)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                if (onDevice) putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            }
            voiceErr = 0
            sr?.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    ready = true
                    voiceEvent("ready", JSONObject().put("onDevice", onDevice))
                }
                override fun onBeginningOfSpeech() { voiceEvent("begin") }
                override fun onRmsChanged(rmsdB: Float) {
                    voiceEvent("rms", JSONObject().put("rms", rmsdB.toDouble()))
                }
                override fun onBufferReceived(buffer: ByteArray?) { }
                override fun onEndOfSpeech() { voiceEvent("end") }
                override fun onError(error: Int) {
                    voicePending = false
                    voiceErr = error
                    voiceEvent("error", JSONObject().put("error", error).put("message", errName(error)).put("onDevice", onDevice))
                    voiceEmit(JSONObject().put("ok", false).put("error", error).put("empty", true)
                        .put("onDevice", onDevice).put("preferOffline", onDevice)
                        .put("android", Build.VERSION.SDK_INT).put("message", errName(error)))
                }
                override fun onResults(results: Bundle?) {
                    voicePending = false
                    val list = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) ?: ArrayList()
                    val txt = list.firstOrNull() ?: ""
                    if (txt.isBlank()) {
                        voiceEmit(JSONObject().put("ok", false).put("error", if (voiceErr != 0) voiceErr else -5)
                            .put("empty", true).put("onDevice", onDevice).put("preferOffline", onDevice)
                            .put("android", Build.VERSION.SDK_INT).put("message", "نتيجة فاضية من المحرك"))
                    } else {
                        voiceEmit(JSONObject().put("ok", true).put("text", txt)
                            .put("alts", JSONArray(list)).put("onDevice", onDevice).put("preferOffline", onDevice)
                            .put("android", Build.VERSION.SDK_INT))
                    }
                }
                override fun onPartialResults(partialResults: Bundle?) {
                    val p = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: ""
                    if (p.isNotBlank()) voiceEvent("partial", JSONObject().put("text", p))
                }
                override fun onEvent(eventType: Int, params: Bundle?) { }
            })
            sr?.startListening(it2)
            // v113: مهلة بدء — لو onReadyForSpeech مجاش في 5 ثواني، فشل بدء حقيقي
            ready = false
            ui.postDelayed({
                if (voicePending && !ready) {
                    voicePending = false
                    voiceEvent("error", JSONObject().put("error", -6).put("message", "المحرك مابدأش يسمع").put("onDevice", onDevice))
                    voiceEmit(JSONObject().put("ok", false).put("error", -6).put("empty", true).put("onDevice", onDevice))
                    try { sr?.cancel() } catch (e: Exception) { }
                }
            }, 5000)
            // v112: مهلة — لو المحرك مارجّعش حاجة خالص، بنبلّغ الصفحة بدل ما تفضل ساكتة
            ui.postDelayed({
                if (voicePending) {
                    voicePending = false
                    voiceEmit(JSONObject().put("ok", false).put("error", -3).put("empty", true)
                        .put("onDevice", onDevice).put("preferOffline", onDevice)
                        .put("android", Build.VERSION.SDK_INT).put("message", "مفيش رد من المحرك"))
                    try { sr?.cancel() } catch (e: Exception) { }
                }
            }, 15000)
        } catch (e: Exception) {
            voiceEmit(JSONObject().put("ok", false).put("error", -1).put("message", e.message ?: ""))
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

        /** v113: بنسأل المحرك: هل ar متنزّل على الجهاز؟ وبنبلّغ الصفحة عبر window.__voiceSupport. */
        @JavascriptInterface
        fun probe() {
            ui.post {
                val out = JSONObject()
                out.put("available", SpeechRecognizer.isRecognitionAvailable(this@MainActivity))
                out.put("onDevice", Build.VERSION.SDK_INT >= 33 && SpeechRecognizer.isOnDeviceRecognitionAvailable(this@MainActivity))
                out.put("android", Build.VERSION.SDK_INT)
                out.put("installed", JSONArray())
                out.put("ar", false)
                if (Build.VERSION.SDK_INT >= 33) {
                    try {
                        val rec = SpeechRecognizer.createSpeechRecognizer(this@MainActivity)
                        val latch = java.util.concurrent.CountDownLatch(1)
                        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar-EG")
                        rec.checkRecognitionSupport(intent, java.util.concurrent.Executor { it.run() },
                            object : android.speech.RecognitionSupportCallback {
                                override fun onSupportResult(support: android.speech.RecognitionSupport) {
                                    try {
                                        val inst = support.installedOnDeviceLanguages
                                        val arr = JSONArray()
                                        var ar = false
                                        for (l in inst) {
                                            arr.put(l)
                                            if (l.lowercase().startsWith("ar")) ar = true
                                        }
                                        out.put("installed", arr).put("ar", ar)
                                    } catch (e: Exception) { }
                                    latch.countDown()
                                }
                                override fun onError(error: Int) {
                                    out.put("probeError", error); latch.countDown()
                                }
                            })
                        latch.await(1200, java.util.concurrent.TimeUnit.MILLISECONDS)
                        rec.destroy()
                    } catch (e: Exception) { out.put("probeError", -1) }
                }
                voiceSupportEmit(out)
            }
        }

        /** v113: فتح إعدادات الكلام عند جوجل عشان ينزّل العربي. */
        @JavascriptInterface
        fun openSpeechSettings() {
            ui.post {
                val tries = listOf(
                    Intent("com.google.android.googlequicksearchbox.VOICE_SEARCH_SETTINGS"),
                    Intent(Settings.ACTION_VOICE_INPUT_SETTINGS),
                    Intent(Settings.ACTION_SETTINGS)
                )
                for (i in tries) {
                    try { i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); return@post } catch (e: Exception) { }
                }
                toast("افتح إعدادات جوجل › البحث والتحدث › التحميل دون اتصال")
            }
        }

        /** v111: كلام — بيبدأ التسجيل ويرجّع النص للصفحة عن طريق window.__voiceResult(json). */
        @JavascriptInterface
        fun listen(onDevice: Boolean) {
            ui.post { startListening(onDevice) }
        }

        /** v111: بيوقف التسجيل من غير نتيجة. */
        @JavascriptInterface
        fun stopListening() {
            ui.post { try { sr?.stopListening() } catch (e: Exception) { } }
        }

        /** v111: محرك الكلام متاح ولا لأ، واللغة اللي هيستخدمها. */
        @JavascriptInterface
        fun speechSupport(): String = try {
            val o = JSONObject()
                .put("available", SpeechRecognizer.isRecognitionAvailable(this@MainActivity))
                .put("onDevice", Build.VERSION.SDK_INT >= 33 && SpeechRecognizer.isOnDeviceRecognitionAvailable(this@MainActivity))
                .put("android", Build.VERSION.SDK_INT)
            o.toString()
        } catch (e: Exception) { "{\"available\":false,\"onDevice\":false,\"android\":0}" }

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
        const val APP_DOMAIN = "appassets.androidplatform.net"
        const val ASSET_VERSION = 70
        const val JS_BRIDGE = "Android"
        const val STATE_FILE = "webapp-state.json"
        const val REQ_IMPORT = 4711
        const val REQ_MIC = 4712
        const val MAX_BACKUP_BYTES = 8 * 1024 * 1024
        const val UPDATE_APK = "cash-shop-update.apk"
        const val BACK_JS =
            "(function(){try{return window.__androidBack?window.__androidBack():false}catch(e){return false}})()"
    }
}
