package com.mohamed.arafa.cashshop

/**
 * v138: منطق الرفع والاحتفاظ على درايف — دوال نقيّة بدون أي اعتماد على أندرويد،
 * عشان بوابة النسخ الاحتياطي تختبرها فعليًا (Kotlin حقيقي) من غير شبكة.
 */
object DrivePolicy {

    const val KEEP = 20

    /** نتيجة قرار الرفع: هل نرفع؟ وإيه الحالة اللي تتكتب في كارت الدرايف؟ */
    data class Plan(val upload: Boolean, val state: String)

    /**
     * - مش متصل → مفيش رفع (idle)
     * - متصل بس مفيش توكن صالح → «محتاج إعادة ربط» ومش بنحاول
     * - نفس اسم النسخة موجود قبل كده → مفيش رفع تاني (skip)
     * - غير كده → ارفع مرة واحدة (uploading)
     */
    fun plan(connected: Boolean, hasToken: Boolean, existingNames: List<String>, name: String): Plan = when {
        !connected -> Plan(false, "idle")
        !hasToken -> Plan(false, "relink")
        existingNames.any { it == name } -> Plan(false, "skip")
        else -> Plan(true, "uploading")
    }

    /** أسماء الملفات اللي لازم تتمسح محليًا: الأقدم فوق، ونسيب آخر [keep]. */
    fun namesToDelete(oldestFirst: List<String>, keep: Int = KEEP): List<String> =
        if (oldestFirst.size <= keep) emptyList() else oldestFirst.take(oldestFirst.size - keep)

    /** ids على الدرايف مرتبة من الأحدث: بنمسح كل اللي بعد أول [keep]. */
    fun idsToPrune(newestFirst: List<String>, keep: Int = KEEP): List<String> =
        if (newestFirst.size <= keep) emptyList() else newestFirst.drop(keep)
}
