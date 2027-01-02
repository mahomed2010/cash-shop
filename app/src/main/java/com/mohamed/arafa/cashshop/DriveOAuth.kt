package com.mohamed.arafa.cashshop

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/**
 * v118: ربط جوجل درايف (drive.file بس) + رفع نسخة احتياطية على مجلد CityCash Backups.
 *
 * المسار: متصفح الجهاز (مش WebView — جوجل بترفض OAuth جوه WebView) ← شاشة الموافقة ←
 * رجوع للتطبيق بالـredirect الخاص بالـClient ID ← تبديل الكود بتوكن بـPKCE ← رفع الملف.
 * كل حالة بتتسجل في prefs، والواجهة بتقرا statusJson() وتعرض الخطوة اللي واقفة.
 */
class DriveOAuth(private val act: Activity) {

    companion object {
        const val CLIENT_ID = "615464384626-65v3ufkhrmqr1f0trveh0u65seh3q70b.apps.googleusercontent.com"
        const val REDIRECT = "com.googleusercontent.apps.615464384626-65v3ufkhrmqr1f0trveh0u65seh3q70b:/oauth2redirect"
        const val SCOPE = "https://www.googleapis.com/auth/drive.file"
        const val FOLDER = "CityCash Backups"
        const val KEEP = 20
        private const val PREFS = "drive_oauth"
        private const val AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
        private const val TOKEN_URL = "https://oauth2.googleapis.com/token"
        private const val DRIVE = "https://www.googleapis.com/drive/v3/files"
        private const val UPLOAD = "https://www.googleapis.com/upload/drive/v3/files"
    }

    private val prefs get() = act.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    // ---------- helpers ----------
    private fun b64(bytes: ByteArray): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

    private fun sha256(s: String): ByteArray =
        MessageDigest.getInstance("SHA-256").digest(s.toByteArray(Charsets.US_ASCII))

    private fun randomToken(n: Int): String {
        val b = ByteArray(n); SecureRandom().nextBytes(b); return b64(b)
    }

    private fun form(params: Map<String, String>): ByteArray =
        params.entries.joinToString("&") { (k, v) -> k + "=" + URLEncoder.encode(v, "UTF-8") }
            .toByteArray(Charsets.UTF_8)

    private fun http(url: String, method: String, body: ByteArray?, contentType: String?, token: String?): Pair<Int, String> {
        val c = URL(url).openConnection() as HttpURLConnection
        c.requestMethod = method
        c.connectTimeout = 20000
        c.readTimeout = 60000
        c.setRequestProperty("Accept", "application/json")
        if (contentType != null) c.setRequestProperty("Content-Type", contentType)
        if (token != null) c.setRequestProperty("Authorization", "Bearer $token")
        if (body != null) {
            c.doOutput = true
            c.setFixedLengthStreamingMode(body.size)
            c.outputStream.use { it.write(body) }
        }
        val code = c.responseCode
        val stream = if (code in 200..299) c.inputStream else (c.errorStream ?: c.inputStream)
        val text = stream?.use { s -> BufferedReader(InputStreamReader(s, Charsets.UTF_8)).readText() } ?: ""
        return code to text
    }

    private fun setState(state: String, err: String = "", detail: String = "") {
        prefs.edit().putString("state", state).putString("err", err)
            .putString("detail", detail).putLong("at", System.currentTimeMillis()).apply()
    }

    // ---------- 1) بدء الدخول ----------
    fun startAuth(): String {
        val verifier = randomToken(48)
        val challenge = b64(sha256(verifier))
        val state = randomToken(16)
        prefs.edit()
            .putString("verifier", verifier)
            .putString("oauth_state", state)
            .remove("code").remove("err")
            .apply()
        val url = AUTH_URL + "?" + listOf(
            "client_id" to CLIENT_ID,
            "redirect_uri" to REDIRECT,
            "response_type" to "code",
            "scope" to SCOPE,
            "code_challenge" to challenge,
            "code_challenge_method" to "S256",
            "state" to state,
            "access_type" to "offline",
            "prompt" to "consent"
        ).joinToString("&") { (k, v) -> k + "=" + URLEncoder.encode(v, "UTF-8") }
        prefs.edit().putString("auth_url", url).apply()
        setState("browser")
        try {
            act.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: Exception) {
            setState("error", "مفيش متصفح على الجهاز")
        }
        return url
    }

    // ---------- 2) الرجوع من جوجل ----------
    fun handleRedirect(uri: Uri): Boolean {
        if (uri.toString().indexOf("oauth2redirect") < 0) return false
        val err = uri.getQueryParameter("error")
        if (err != null) {
            val desc = uri.getQueryParameter("error_description") ?: ""
            setState(
                "error",
                if (err == "access_denied") "الدخول اترفض — اتأكد إن الحساب اللي داخل بيه مضاف Test user" else "$err: $desc",
                "error=$err | desc=$desc | redirect=$REDIRECT"
            )
            return true
        }
        val code = uri.getQueryParameter("code")
        val state = uri.getQueryParameter("state")
        if (code == null) { setState("error", "مفيش كود رجوع من جوجل"); return true }
        if (state != null && state != prefs.getString("oauth_state", "")) {
            setState("error", "state مش مطابق — اتعاد الربط للأمان")
            return true
        }
        prefs.edit().putString("code", code).apply()
        setState("code")
        Thread { exchange() }.start()
        return true
    }

    // ---------- 3) تبديل الكود بتوكن ----------
    private fun exchange() {
        val code = prefs.getString("code", null) ?: return
        val verifier = prefs.getString("verifier", null) ?: return
        setState("token")
        val (status, text) = http(
            TOKEN_URL, "POST",
            form(mapOf(
                "client_id" to CLIENT_ID,
                "code" to code,
                "code_verifier" to verifier,
                "grant_type" to "authorization_code",
                "redirect_uri" to REDIRECT
            )), "application/x-www-form-urlencoded", null
        )
        if (status !in 200..299) { setState("error", "فشل تبديل الكود ($status): " + errOf(text)); return }
        try {
            val o = JSONObject(text)
            val at = o.optString("access_token")
            val rt = o.optString("refresh_token", "")
            val exp = System.currentTimeMillis() + (o.optLong("expires_in", 3600) * 1000)
            prefs.edit().putString("access", at).putLong("exp", exp).putString("state", "connected")
                .putString("err", "").remove("code").apply()
            if (rt.isNotEmpty()) prefs.edit().putString("refresh", rt).apply()
        } catch (e: Exception) { setState("error", "رد التوكن مش مقروء") }
    }

    private fun refresh(): Boolean {
        val rt = prefs.getString("refresh", null) ?: return false
        val (status, text) = http(
            TOKEN_URL, "POST",
            form(mapOf("client_id" to CLIENT_ID, "refresh_token" to rt, "grant_type" to "refresh_token")),
            "application/x-www-form-urlencoded", null
        )
        if (status !in 200..299) { setState("error", "التوكن انتهى ومش عارفين نجدده ($status)"); return false }
        return try {
            val o = JSONObject(text)
            prefs.edit().putString("access", o.optString("access_token"))
                .putLong("exp", System.currentTimeMillis() + o.optLong("expires_in", 3600) * 1000).apply()
            true
        } catch (e: Exception) { false }
    }

    private fun token(): String? {
        val at = prefs.getString("access", null)
        val exp = prefs.getLong("exp", 0)
        if (at != null && System.currentTimeMillis() < exp - 60000) return at
        return if (refresh()) prefs.getString("access", null) else null
    }

    private fun errOf(text: String): String = try {
        val o = JSONObject(text)
        val e = o.optJSONObject("error")
        if (e != null) (e.optString("message")) else o.optString("error_description", text.take(120))
    } catch (ex: Exception) { text.take(120) }

    // ---------- 4) مجلد + رفع ----------
    private fun folderId(tk: String): String? {
        prefs.getString("folder", null)?.let { return it }
        val q = URLEncoder.encode("name='$FOLDER' and mimeType='application/vnd.google-apps.folder' and trashed=false", "UTF-8")
        val (s1, t1) = http("$DRIVE?q=$q&fields=files(id,name)&spaces=drive", "GET", null, null, tk)
        if (s1 in 200..299) {
            try {
                val files = JSONObject(t1).optJSONArray("files")
                if (files != null && files.length() > 0) {
                    val id = files.getJSONObject(0).optString("id")
                    if (id.isNotEmpty()) { prefs.edit().putString("folder", id).apply(); return id }
                }
            } catch (e: Exception) {}
        }
        val meta = JSONObject().put("name", FOLDER).put("mimeType", "application/vnd.google-apps.folder").toString()
        val (s2, t2) = http(DRIVE, "POST", meta.toByteArray(Charsets.UTF_8), "application/json", tk)
        if (s2 !in 200..299) { setState("error", "مش قادرين نعمل مجلد ($s2): " + errOf(t2)); return null }
        return try {
            val id = JSONObject(t2).optString("id")
            prefs.edit().putString("folder", id).apply(); id
        } catch (e: Exception) { null }
    }

    fun upload(name: String, bytes: ByteArray): String {
        setState("uploading")
        val tk = token() ?: run { setState("error", "مفيش توكن — اربط جوجل تاني"); return "err" }
        val fid = folderId(tk) ?: return "err"
        val boundary = "citycash" + System.currentTimeMillis()
        val meta = JSONObject().put("name", name).put("mimeType", "application/json")
            .put("parents", org.json.JSONArray().put(fid)).toString()
        val head = ("--$boundary\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n$meta\r\n" +
                "--$boundary\r\nContent-Type: application/json\r\n\r\n").toByteArray(Charsets.UTF_8)
        val tail = "\r\n--$boundary--\r\n".toByteArray(Charsets.UTF_8)
        val body = head + bytes + tail
        val (status, text) = http("$UPLOAD?uploadType=multipart&fields=id,name", "POST", body, "multipart/related; boundary=$boundary", tk)
        if (status !in 200..299) {
            setState("error", "الرفع فشل ($status): " + errOf(text))
            return "err"
        }
        return try {
            val id = JSONObject(text).optString("id")
            val nowMs = System.currentTimeMillis()
            val e = prefs.edit().putString("state", "done").putString("err", "").putString("last", name)
                .putLong("last_at", nowMs).putString("last_id", id)
            if (name.startsWith("citycash12-")) e.putString("last12", name).putLong("last12_at", nowMs)
            else e.putString("last15", name).putLong("last15_at", nowMs)
            e.apply()
            "ok"
        } catch (e: Exception) { setState("error", "رد الرفع مش مقروء"); "err" }
    }

    fun isConnected(): Boolean = prefs.getString("access", null) != null

    /** رفع تلقائي بعد النسخة المحلية: محاولة واحدة بس، مفيش إعادة محاولة، وبيحتفظ بآخر KEEP. */
    fun uploadAuto(name: String, bytes: ByteArray, keep: Int = KEEP) {
        // v138: القرار كله من DrivePolicy (مختبر في بوابة النسخ)
        val tk = if (isConnected()) token() else null
        val existing = try {
            if (tk == null) emptyList() else {
                val fid0 = folderId(tk)
                if (fid0 == null) emptyList() else {
                    val q = URLEncoder.encode("name='$name' and '$fid0' in parents and trashed=false", "UTF-8")
                    val (s0, t0) = http("$DRIVE?q=$q&fields=files(id,name)", "GET", null, null, tk)
                    if (s0 in 200..299) {
                        val files = JSONObject(t0).optJSONArray("files")
                        (0 until (files?.length() ?: 0)).map { files!!.getJSONObject(it).optString("name") }
                    } else emptyList()
                }
            }
        } catch (e: Exception) { emptyList() }
        val plan = DrivePolicy.plan(isConnected(), tk != null, existing, name)
        if (!plan.upload) {
            if (plan.state == "relink") setState("relink", "", "محتاج تعيد الربط")
            return
        }
        val fid = tk?.let { folderId(it) } ?: return
        val res = upload(name, bytes)
        if (res == "ok") prune(tk, fid, keep, if (name.startsWith("citycash12-")) "citycash12-" else "citycash-")
    }

    /** بيمسح الأقدم على الدرايف لحد ما يفضل KEEP. */
    private fun prune(tk: String, fid: String, keep: Int = KEEP, prefix: String? = null) {
        try {
            val q = URLEncoder.encode("'$fid' in parents and trashed=false", "UTF-8")
            val (s, body) = http("$DRIVE?q=$q&orderBy=createdTime desc&fields=files(id,name,createdTime)&pageSize=100", "GET", null, null, tk)
            if (s !in 200..299) return
            val files = JSONObject(body).optJSONArray("files") ?: return
            val pairs = (0 until files.length()).map { files.getJSONObject(it).optString("id") to files.getJSONObject(it).optString("name") }
            val mine = if (prefix == null) pairs else pairs.filter { it.second.startsWith(prefix) }
            for (id in DrivePolicy.idsToPrune(mine.map { it.first }, keep)) {
                if (id.isNotEmpty()) http("$DRIVE/$id", "DELETE", null, null, tk)
            }
        } catch (e: Exception) { }
    }

    fun statusJson(): String {
        val o = JSONObject()
        o.put("state", prefs.getString("state", "idle"))
        o.put("err", prefs.getString("err", ""))
        o.put("connected", prefs.getString("access", null) != null)
        o.put("last", prefs.getString("last", ""))
        o.put("last_at", prefs.getLong("last_at", 0))
        o.put("last15", prefs.getString("last15", ""))
        o.put("last15_at", prefs.getLong("last15_at", 0))
        o.put("last12", prefs.getString("last12", ""))
        o.put("last12_at", prefs.getLong("last12_at", 0))
        o.put("client_id", CLIENT_ID)
        o.put("redirect", REDIRECT)
        o.put("detail", prefs.getString("detail", ""))
        o.put("auth_url", prefs.getString("auth_url", ""))
        o.put("at", prefs.getLong("at", 0))
        o.put("keep", KEEP)
        o.put("auto", true)
        return o.toString()
    }
}
