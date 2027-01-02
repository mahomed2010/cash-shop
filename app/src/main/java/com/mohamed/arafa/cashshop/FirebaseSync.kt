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
 * v219: مزامنة Firebase بالـREST من غير أي SDK.
 *
 * المسار: متصفح الجهاز (جوجل بترفض OAuth جوه WebView) ← موافقة الحساب ← رجوع على مخطط
 * com.googleusercontent.apps.<رقم-الـclient>:/oauth2redirect ← تبديل الكود بتوكن بـPKCE
 * (من غير secret — مسموح لـAndroid clients) ← signInWithIdp في Identity Toolkit بترجع
 * توكن Firebase + uid ← Firestore REST: مستند واحد لكل تطبيق لكل مستخدم.
 *
 * مفيش مكتبات جديدة ومفيش تغيير في minSdk — كله java.net + org.json.
 */
class FirebaseSync(private val act: Activity, private val notify: (String) -> Unit) {

    companion object {
        // ===== من google-services.json (معرّفات عمومية، مش أسرار) =====
        const val PROJECT_ID = "mohamed-apps-74f29"
        const val PROJECT_NUMBER = "615464384626"
        const val API_KEY = "AIzaSyBlLzgxNQV7bwR_Yrnel8UESv1FWZza5u4"
        const val WEB_CLIENT_ID = "615464384626-vt0c9s3avs39eifu15odvatiqlvgeh5j.apps.googleusercontent.com"
        // مفتاح التطبيق في مستند Firestore (users/<uid>/apps/<APP_KEY>)
        const val APP_KEY = "cash"

        /** Android OAuth client — لسه مستنيينه من الكونسول بعد تسجيل الـSHA-1. */
        const val ANDROID_CLIENT_ID = "615464384626-65v3ufkhrmqr1f0trveh0u65seh3q70b.apps.googleusercontent.com"

        private const val PREFS = "fb_sync"
        private const val AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
        private const val TOKEN_URL = "https://oauth2.googleapis.com/token"
        private const val IDP_URL = "https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp"
        private const val REFRESH_URL = "https://securetoken.googleapis.com/v1/token"
        private const val FIRESTORE = "https://firestore.googleapis.com/v1/projects/"
        private const val SCOPE = "openid email profile https://www.googleapis.com/auth/drive.file"

        fun redirectFor(clientId: String): String =
            if (clientId.isBlank()) "" else
                "com.googleusercontent.apps." + clientId.substringBefore(".") + ":/oauth2redirect"
    }

    private val prefs get() = act.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private val redirect: String get() = redirectFor(ANDROID_CLIENT_ID)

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
        c.readTimeout = 40000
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

    private fun setErr(msg: String) {
        prefs.edit().putString("err", msg).putLong("err_at", System.currentTimeMillis()).apply()
    }

    fun isConfigured(): Boolean = ANDROID_CLIENT_ID.isNotBlank() && PROJECT_ID.isNotBlank() && API_KEY.isNotBlank()

    fun statusJson(): String {
        val signed = prefs.getString("refresh", "").orEmpty().isNotBlank()
        return JSONObject().apply {
            put("configured", isConfigured())
            put("signedIn", signed)
            put("email", prefs.getString("email", "").orEmpty())
            put("uid", prefs.getString("uid", "").orEmpty())
            put("project", PROJECT_ID)
            put("app", APP_KEY)
            put("lastSync", prefs.getLong("last_sync", 0L))
            put("err", prefs.getString("err", "").orEmpty())
            put("errAt", prefs.getLong("err_at", 0L))
            put("clientReady", ANDROID_CLIENT_ID.isNotBlank())
        }.toString()
    }

    // ---------- 1) بدء الدخول بجوجل ----------
    fun startAuth(): String {
        if (!isConfigured()) {
            setErr("الدخول بجوجل مش متظبط لسه — ناقص Android OAuth client")
            return statusJson()
        }
        val verifier = randomToken(48)
        val challenge = b64(sha256(verifier))
        val state = randomToken(16)
        prefs.edit().putString("verifier", verifier).putString("oauth_state", state).remove("err").apply()
        val url = AUTH_URL + "?" + listOf(
            "client_id" to ANDROID_CLIENT_ID,
            "redirect_uri" to redirect,
            "response_type" to "code",
            "scope" to SCOPE,
            "code_challenge" to challenge,
            "code_challenge_method" to "S256",
            "state" to state,
            "access_type" to "offline",
            "prompt" to "consent"
        ).joinToString("&") { (k, v) -> k + "=" + URLEncoder.encode(v, "UTF-8") }
        try {
            act.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: Exception) {
            setErr("مفيش متصفح على الجهاز")
        }
        return statusJson()
    }

    // ---------- 2) الرجوع من جوجل ----------
    fun handleRedirect(uri: Uri): Boolean {
        if (redirect.isBlank() || uri.toString().indexOf("oauth2redirect") < 0) return false
        val err = uri.getQueryParameter("error")
        if (err != null) {
            val desc = uri.getQueryParameter("error_description") ?: ""
            setErr(if (err == "access_denied") "الدخول اترفض — اتأكد إن الحساب مضاف Test user في الكونسول" else "$err: $desc")
            notify("window.onFbSync&&window.onFbSync(${JSONObject.quote(statusJson())})")
            return true
        }
        val state = uri.getQueryParameter("state") ?: ""
        if (state.isBlank() || state != prefs.getString("oauth_state", "")) {
            setErr("رجوع غير متطابق (state) — جرّب تدخل تاني")
            notify("window.onFbSync&&window.onFbSync(${JSONObject.quote(statusJson())})")
            return true
        }
        val code = uri.getQueryParameter("code") ?: ""
        if (code.isBlank()) return true
        Thread {
            try { exchange(code) } catch (t: Throwable) { setErr("فشل الدخول: " + (t.message ?: "")) }
            notify("window.onFbSync&&window.onFbSync(${JSONObject.quote(statusJson())})")
        }.start()
        return true
    }

    /** code → Google id_token → Firebase idToken/refreshToken/uid */
    private fun exchange(code: String) {
        val verifier = prefs.getString("verifier", "").orEmpty()
        val (c1, t1) = http(
            TOKEN_URL, "POST",
            form(mapOf(
                "client_id" to ANDROID_CLIENT_ID,
                "code" to code,
                "code_verifier" to verifier,
                "grant_type" to "authorization_code",
                "redirect_uri" to redirect
            )), "application/x-www-form-urlencoded", null
        )
        if (c1 !in 200..299) { setErr("تبديل الكود فشل ($c1)"); return }
        val googleId = JSONObject(t1).optString("id_token", "")
        if (googleId.isBlank()) { setErr("مفيش id_token من جوجل"); return }
        val email = emailFromJwt(googleId)

        val body = JSONObject().apply {
            put("postBody", "id_token=$googleId&providerId=google.com")
            put("requestUri", "http://localhost")
            put("returnIdpCredential", true)
            put("returnSecureToken", true)
        }.toString().toByteArray(Charsets.UTF_8)
        val (c2, t2) = http("$IDP_URL?key=$API_KEY", "POST", body, "application/json", null)
        if (c2 !in 200..299) { setErr("تسجيل الدخول في Firebase فشل ($c2)"); return }
        val o = JSONObject(t2)
        prefs.edit()
            .putString("refresh", o.optString("refreshToken", ""))
            .putString("uid", o.optString("localId", ""))
            .putString("email", o.optString("email", email))
            .putString("id_token", o.optString("idToken", ""))
            .putLong("id_exp", System.currentTimeMillis() + (o.optString("expiresIn", "3600").toLongOrNull() ?: 3600L) * 1000L - 60000L)
            .remove("err")
            .apply()
    }

    /** اقرأ email من جسم الـJWT (للعرض بس، مش للتحقق) */
    private fun emailFromJwt(jwt: String): String = try {
        val p = jwt.split(".")
        if (p.size < 2) "" else JSONObject(String(Base64.getUrlDecoder().decode(p[1]), Charsets.UTF_8)).optString("email", "")
    } catch (e: Throwable) { "" }

    private fun token(): String {
        val id = prefs.getString("id_token", "").orEmpty()
        val exp = prefs.getLong("id_exp", 0L)
        if (id.isNotBlank() && System.currentTimeMillis() < exp) return id
        val refresh = prefs.getString("refresh", "").orEmpty()
        if (refresh.isBlank()) return ""
        val (c, t) = http(
            "$REFRESH_URL?key=$API_KEY", "POST",
            form(mapOf("grant_type" to "refresh_token", "refresh_token" to refresh)),
            "application/x-www-form-urlencoded", null
        )
        if (c !in 200..299) { setErr("انتهت الجلسة — سجّل دخول تاني"); return "" }
        val o = JSONObject(t)
        val fresh = o.optString("id_token", "")
        prefs.edit().putString("id_token", fresh)
            .putLong("id_exp", System.currentTimeMillis() + (o.optString("expires_in", "3600").toLongOrNull() ?: 3600L) * 1000L - 60000L)
            .apply()
        return fresh
    }

    private fun docUrl(): String {
        val uid = prefs.getString("uid", "").orEmpty()
        return FIRESTORE + PROJECT_ID + "/databases/(default)/documents/users/" + uid + "/apps/" + APP_KEY
    }

    // ---------- 3) رفع الحالة للسحابة ----------
    fun push(json: String) {
        if (!isConfigured()) { setErr("المزامنة مش متظبطة لسه"); return }
        Thread {
            try {
                val tk = token()
                if (tk.isBlank()) { notify("window.onFbSync&&window.onFbSync(${JSONObject.quote(statusJson())})"); return@Thread }
                val body = JSONObject().apply {
                    put("fields", JSONObject().apply {
                        put("json", JSONObject().put("stringValue", json))
                        put("app", JSONObject().put("stringValue", APP_KEY))
                        put("updatedAt", JSONObject().put("integerValue", System.currentTimeMillis().toString()))
                        put("email", JSONObject().put("stringValue", prefs.getString("email", "").orEmpty()))
                    })
                }.toString().toByteArray(Charsets.UTF_8)
                val url = docUrl() + "?updateMask.fieldPaths=json&updateMask.fieldPaths=updatedAt&updateMask.fieldPaths=app&updateMask.fieldPaths=email"
                val (c, t) = http(url, "PATCH", body, "application/json", tk)
                if (c in 200..299) prefs.edit().putLong("last_sync", System.currentTimeMillis()).putString("err", "").apply()
                else setErr("الرفع فشل ($c) " + t.take(120))
            } catch (t: Throwable) { setErr("الرفع فشل: " + (t.message ?: "")) }
            notify("window.onFbSync&&window.onFbSync(${JSONObject.quote(statusJson())})")
        }.start()
    }

    // ---------- 4) تنزيل الحالة من السحابة ----------
    fun pull() {
        if (!isConfigured()) { setErr("المزامنة مش متظبطة لسه"); return }
        Thread {
            var payload = ""
            try {
                val tk = token()
                if (tk.isNotBlank()) {
                    val (c, t) = http(docUrl(), "GET", null, null, tk)
                    if (c in 200..299) {
                        val o = JSONObject(t)
                        payload = o.optJSONObject("fields")?.optJSONObject("json")?.optString("stringValue", "").orEmpty()
                        if (payload.isNotBlank()) prefs.edit().putLong("last_sync", System.currentTimeMillis()).putString("err", "").apply()
                    } else if (c == 404) {
                        payload = ""   // مستند جديد — مفيش حاجة في السحابة
                    } else setErr("التنزيل فشل ($c) " + t.take(120))
                }
            } catch (t: Throwable) { setErr("التنزيل فشل: " + (t.message ?: "")) }
            notify("window.onFbPull&&window.onFbPull(" + JSONObject.quote(payload) + "," + JSONObject.quote(statusJson()) + ")")
        }.start()
    }

    fun signOut(): String {
        prefs.edit().remove("refresh").remove("id_token").remove("id_exp").remove("uid").remove("email").apply()
        return statusJson()
    }

    /** لما نجيب الـAndroid client: بنحدّث الثابت + المخطط في المنافيست */
    fun configJson(): String = JSONObject().apply {
        put("project", PROJECT_ID)
        put("app", APP_KEY)
        put("webClient", WEB_CLIENT_ID)
        put("clientReady", ANDROID_CLIENT_ID.isNotBlank())
        put("redirect", redirect)
    }.toString()
}
