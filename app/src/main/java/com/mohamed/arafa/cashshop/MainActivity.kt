package com.mohamed.arafa.cashshop

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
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
import org.json.JSONObject
import java.io.File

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
            cacheMode = WebSettings.LOAD_DEFAULT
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

        if (savedInstanceState == null) {
            webView.loadUrl("https://$APP_DOMAIN/assets/index.html")
        } else {
            webView.restoreState(savedInstanceState)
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
        webView.evaluateJavascript(
            "window.__importState && window.__importState(${JSONObject.quote(text)})"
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
        }

        /** حفظ نسخة احتياطية كملف JSON ومشاركتها (واتساب، Drive، أي مكان). */
        @JavascriptInterface
        fun exportBackup(json: String?) {
            if (json.isNullOrBlank()) return
            ui.post {
                val name = "cash-shop-backup-${System.currentTimeMillis()}.json"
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
        const val JS_BRIDGE = "Android"
        const val STATE_FILE = "webapp-state.json"
        const val REQ_IMPORT = 4711
        const val MAX_BACKUP_BYTES = 8 * 1024 * 1024
        const val BACK_JS =
            "(function(){try{return window.__androidBack?window.__androidBack():false}catch(e){return false}})()"
    }
}
