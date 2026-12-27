package com.mohamed.arafa.cashshop

/**
 * v141: تجهيز صورة الخط للمشاركة.
 * منطق خالص (بدون أندرويد) عشان البوابة تختبره فعليًا على الـJVM.
 */
object ShareImage {

    private val PNG = byteArrayOf(
        0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A
    )

    /** يشيل أي «data:image/png;base64,» وأي مسافات/أسطر، وبيرجع null لو مفيش بيانات. */
    fun payload(raw: String?): String? {
        var s = (raw ?: "").trim()
        if (s.isEmpty()) return null
        if (s.startsWith("data:")) {
            val comma = s.indexOf(',')
            if (comma < 0) return null
            s = s.substring(comma + 1)
        }
        val sb = StringBuilder(s.length)
        for (ch in s) if (!ch.isWhitespace()) sb.append(ch)
        return if (sb.isEmpty()) null else sb.toString()
    }

    /** هل البايتات دي صورة PNG حقيقية؟ (بيمنع إننا نبعت ملف تالف أو فاضي) */
    fun isPng(bytes: ByteArray?): Boolean {
        if (bytes == null || bytes.size < PNG.size) return false
        for (i in PNG.indices) if (bytes[i] != PNG[i]) return false
        return true
    }

    /** اسم ملف آمن جوه مجلد واحد، وبينتهي بـ.png. */
    fun fileName(raw: String?, fallback: String): String {
        var s = (raw ?: "").substringAfterLast('/').substringAfterLast('\\').trim()
        s = s.filter { it.isLetterOrDigit() || it == '.' || it == '-' || it == '_' }
        if (s.isEmpty() || s == "." || s == "..") s = fallback
        if (!s.lowercase().endsWith(".png")) s = s + ".png"
        return s
    }
}
