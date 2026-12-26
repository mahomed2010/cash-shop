package com.mohamed.arafa.cashshop

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * v120: تحويل صوت الجلسة لنص عند Groq (whisper-large-v3-turbo، لغة عربية).
 * المفتاح بيتخزن مشفّر بمفتاح AES-GCM جوه Android Keystore — مش بيتكتب في أي لوج،
 * والواجهة بتشوف آخر 4 حروف بس.
 */
class GroqStt(private val ctx: Context) {

    companion object {
        private const val ENDPOINT = "https://api.groq.com/openai/v1/audio/transcriptions"
        private const val MODEL = "whisper-large-v3-turbo"
        private const val PREFS = "groq_stt"
        private const val ALIAS = "citycash_groq_key"
    }

    private val prefs get() = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    // ---------- المفتاح ----------
    private fun secretKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
        val kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        kg.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build()
        )
        return kg.generateKey()
    }

    fun setKey(raw: String) {
        val k = raw.trim()
        if (k.isEmpty()) return
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, secretKey())
        val enc = c.iv + c.doFinal(k.toByteArray(Charsets.UTF_8))
        prefs.edit().putString("key", Base64.encodeToString(enc, Base64.NO_WRAP)).apply()
    }

    private fun key(): String? {
        val b = prefs.getString("key", null) ?: return null
        return try {
            val all = Base64.decode(b, Base64.NO_WRAP)
            val iv = all.copyOfRange(0, 12)
            val body = all.copyOfRange(12, all.size)
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(128, iv))
            String(c.doFinal(body), Charsets.UTF_8)
        } catch (e: Exception) { null }
    }

    fun keyMask(): String {
        val k = key() ?: return ""
        return if (k.length <= 4) "••••" else "••••" + k.substring(k.length - 4)
    }

    private fun setState(state: String, text: String = "", err: String = "") {
        prefs.edit().putString("state", state).putString("text", text).putString("err", err).apply()
    }

    /** v131: كل فشل بيتسجل بكوده واسمه في مكان واحد تقراه شاشة الإعدادات. */
    private fun fail(code: Int, name: String, msg: String) {
        setState("error", "", msg)
        ctx.getSharedPreferences("cashshop", Context.MODE_PRIVATE).edit()
            .putString("v_last_err", name).putInt("v_last_code", code)
            .putString("v_last_msg", msg).putLong("v_last_err_at", System.currentTimeMillis()).apply()
    }

    fun lastCode(): Int = prefs.getInt("err_code", 0)

    fun markOk() {
        ctx.getSharedPreferences("cashshop", Context.MODE_PRIVATE).edit()
            .putString("v_last_err", "").putInt("v_last_code", 0).apply()
    }

    fun statusJson(): String = JSONObject()
        .put("state", prefs.getString("state", "idle"))
        .put("text", prefs.getString("text", ""))
        .put("err", prefs.getString("err", ""))
        .put("mask", keyMask())
        .toString()

    // ---------- تشخيص ----------
    fun diagStatusJson(): String = JSONObject()
        .put("state", prefs.getString("d_state", "idle"))
        .put("code", prefs.getInt("d_code", 0))
        .put("text", prefs.getString("d_text", ""))
        .put("err", prefs.getString("d_err", ""))
        .toString()

    fun diagTranscribe(bytes: ByteArray, mime: String) {
        prefs.edit().putString("d_state", "running").putInt("d_code", 0)
            .putString("d_text", "").putString("d_err", "").apply()
        val k = key() ?: run {
            prefs.edit().putString("d_state", "error").putString("d_err", "مفيش مفتاح Groq").apply()
            return
        }
        val boundary = "----diag" + System.currentTimeMillis()
        val head = ("--$boundary\r\nContent-Disposition: form-data; name=\"model\"\r\n\r\n" + MODEL + "\r\n" +
                "--$boundary\r\nContent-Disposition: form-data; name=\"language\"\r\n\r\nar\r\n" +
                "--$boundary\r\nContent-Disposition: form-data; name=\"response_format\"\r\n\r\njson\r\n" +
                "--$boundary\r\nContent-Disposition: form-data; name=\"file\"; filename=\"audio.m4a\"\r\n" +
                "Content-Type: audio/mp4\r\n\r\n").toByteArray(Charsets.UTF_8)
        val tail = "\r\n--$boundary--\r\n".toByteArray(Charsets.UTF_8)
        val body = head + bytes + tail
        var conn: HttpURLConnection? = null
        try {
            conn = (URL(ENDPOINT).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"; connectTimeout = 20000; readTimeout = 120000; doOutput = true
                setRequestProperty("Authorization", "Bearer $k")
                setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
                setFixedLengthStreamingMode(body.size)
            }
            conn.outputStream.use { it.write(body) }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else (conn.errorStream ?: conn.inputStream)
            val txt = stream?.use { s -> BufferedReader(InputStreamReader(s, Charsets.UTF_8)).readText() } ?: ""
            val out = try { JSONObject(txt).optString("text", "") } catch (e: Exception) { "" }
            prefs.edit().putString("d_state", if (code in 200..299) "done" else "error")
                .putInt("d_code", code).putString("d_text", out)
                .putString("d_err", if (code in 200..299) "" else txt.take(200)).apply()
        } catch (e: Exception) {
            prefs.edit().putString("d_state", "error").putInt("d_code", -1)
                .putString("d_err", e.message ?: "شبكة").apply()
        } finally { conn?.disconnect() }
    }

    // ---------- التحويل ----------
    fun transcribe(bytes: ByteArray, mime: String, prompt: String = "") {
        val k = key()
        if (k == null) { fail(-20, "NO_KEY", "مفيش مفتاح Groq — الصقه من الإعدادات"); return }
        if (bytes.isEmpty()) { fail(-3, "EMPTY_RECORDING", "مفيش صوت في التسجيل (0 بايت)"); return }
        setState("uploading")
        val boundary = "----citycash" + System.currentTimeMillis()
        val ext = when {
            mime.contains("webm") -> "webm"; mime.contains("ogg") -> "ogg"
            mime.contains("wav") -> "wav"; else -> "m4a"
        }
        val ctype = if (mime.isNotEmpty()) mime else "audio/mp4"
        val head = StringBuilder()
        fun part(name: String, value: String) {
            head.append("--$boundary\r\nContent-Disposition: form-data; name=\"$name\"\r\n\r\n$value\r\n")
        }
        part("model", MODEL)
        part("language", "ar")
        part("response_format", "json")
        part("temperature", "0")
        if (prompt.isNotEmpty()) part("prompt", prompt.take(900))
        val fileHead = ("--$boundary\r\nContent-Disposition: form-data; name=\"file\"; filename=\"audio.$ext\"\r\n" +
                "Content-Type: $ctype\r\n\r\n").toByteArray(Charsets.UTF_8)
        val tail = "\r\n--$boundary--\r\n".toByteArray(Charsets.UTF_8)
        val body = head.toString().toByteArray(Charsets.UTF_8) + fileHead + bytes + tail

        var conn: HttpURLConnection? = null
        try {
            conn = (URL(ENDPOINT).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 20000
                readTimeout = 120000
                doOutput = true
                setRequestProperty("Authorization", "Bearer $k")
                setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
                setFixedLengthStreamingMode(body.size)
            }
            conn.outputStream.use { it.write(body) }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else (conn.errorStream ?: conn.inputStream)
            val text = stream?.use { s -> BufferedReader(InputStreamReader(s, Charsets.UTF_8)).readText() } ?: ""
            when {
                code in 200..299 -> {
                    val out = try { JSONObject(text).optString("text", "") } catch (e: Exception) { "" }
                    if (out.trim().isEmpty()) fail(-21, "EMPTY_TEXT", "التحويل رجع فاضي — اتكلم أقرب وأوضح")
                    else { setState("done", out, ""); markOk() }
                }
                code == 401 -> fail(401, "UNAUTHORIZED", "المفتاح غلط أو اتلغى (401) — راجع مفتاح Groq")
                code == 429 -> fail(429, "RATE_LIMIT", "تعديت حد Groq (429) — استنى شوية وجرّب تاني")
                code == 413 -> fail(413, "TOO_LARGE", "التسجيل طويل على الرفع (413)")
                code >= 500 -> fail(code, "SERVER", "مشكلة عند Groq ($code) — جرّب تاني بعد شوية")
                else -> fail(code, "HTTP", "التحويل فشل ($code): " + text.take(120))
            }
        } catch (e: Exception) {
            fail(-2, "NETWORK", "مشكلة شبكة — اتأكد من النت وجرّب تاني (" + (e.message ?: "?") + ")")
        } finally {
            conn?.disconnect()
        }
    }
}
