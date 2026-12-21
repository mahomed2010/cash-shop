package com.mohamed.arafa.cashshop2

import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Numbers and dates as the owner wants them: Latin digits everywhere,
 * dd/mm/yyyy dates, 12-hour clock with ص/م.
 */
object Fmt {

    private val symbols = DecimalFormatSymbols(Locale.US)
    private val withFraction = DecimalFormat("#,##0.###", symbols)
    private val whole = DecimalFormat("#,##0", symbols)

    /** Money without the currency suffix, e.g. 1,241 or 1,241.5 */
    fun num(v: Double): String {
        val d = Math.abs(v)
        val out = if (Math.abs(d - Math.floor(d)) < 1e-9) whole.format(d) else withFraction.format(d)
        return if (v < 0) "-$out" else out
    }

    /** Money with the app's currency suffix, e.g. 1,241 ج */
    fun money(v: Double): String = num(v) + " ج"

    private val dayFmt = SimpleDateFormat("dd/MM/yyyy", Locale.US)
    private val timeFmt = SimpleDateFormat("h:mm", Locale.US)
    private val hourFmt = SimpleDateFormat("H", Locale.US)

    fun date(t: Long): String = dayFmt.format(Date(t))

    fun time(t: Long): String {
        val s = timeFmt.format(Date(t))
        val hour = hourFmt.format(Date(t)).toIntOrNull() ?: 0
        return s + (if (hour < 12) " ص" else " م")
    }

    fun stamp(t: Long): String = date(t) + " " + time(t)

    /** "آخر معاملة: النهارده" / "مضى 3 يوم" / "لا توجد معاملات" — same wording as the current app. */
    fun since(t: Long, now: Long = System.currentTimeMillis()): String {
        if (t <= 0L) return "لا توجد معاملات"
        val days = ((now - t) / 86_400_000L).toInt()
        return if (days < 1) "آخر معاملة: النهارده" else "مضى $days يوم"
    }
}
