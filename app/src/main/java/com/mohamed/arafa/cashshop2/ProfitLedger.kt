package com.mohamed.arafa.cashshop2

import java.util.Calendar
import java.util.Locale

/** One row of شهور / أسابيع / أيام: same shape as the current app's ledgers. */
data class PeriodRow(
    val key: String,        // "2026-12" | week start ms as string | "2026-12-21"
    val label: String,
    val gave: Double,
    val took: Double,
    val count: Int
) {
    val net: Double get() = gave - took
}

/** الإجماليات: the four live figures plus the archive block. */
data class Totals(
    val gave: Double,
    val took: Double,
    val count: Int,
    val archGave: Double,
    val archTook: Double,
    val archCount: Int
) {
    val net: Double get() = gave - took
    val archNet: Double get() = archGave - archTook
}

/**
 * شهور / أسابيع / أيام / الإجماليات — the same grouping and the same numbers the live app
 * computes in pAgg / pWeeks / pDays / pTotals. Archived movements never count.
 */
object ProfitLedger {

    private val MONTHS = listOf(
        "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
        "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"
    )

    private fun cal(t: Long): Calendar = Calendar.getInstance().apply { timeInMillis = t }

    /** "yyyy-MM" for a movement. */
    fun monthKey(t: Long): String {
        val c = cal(t)
        return String.format(Locale.US, "%04d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1)
    }

    fun monthLabel(key: String): String {
        val p = key.split("-")
        if (p.size != 2) return key
        val m = p[1].toIntOrNull() ?: return key
        return (MONTHS.getOrNull(m - 1) ?: p[1]) + " " + p[0]
    }

    /** Same week start as the live app: the week begins on Saturday. */
    fun weekStart(t: Long): Long {
        val c = cal(t)
        c.set(Calendar.HOUR_OF_DAY, 0); c.set(Calendar.MINUTE, 0)
        c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0)
        val dow = c.get(Calendar.DAY_OF_WEEK) - 1          // 0 = Sunday … 6 = Saturday (as JS getDay)
        val diff = (dow + 1) % 7                            // Saturday -> 0
        c.add(Calendar.DAY_OF_MONTH, -diff)
        return c.timeInMillis
    }

    private fun weekEnd(start: Long): Long = start + 6L * 86_400_000L

    private fun rowsOf(entries: List<ProfitEntry>, keyOf: (ProfitEntry) -> String, labelOf: (String) -> String, sortDesc: Boolean): List<PeriodRow> {
        val map = LinkedHashMap<String, Triple<Double, Double, Int>>()
        for (e in entries) {
            val k = keyOf(e)
            val cur = map[k] ?: Triple(0.0, 0.0, 0)
            map[k] = if (e.kind == "gave") Triple(cur.first + e.amount, cur.second, cur.third + 1)
            else Triple(cur.first, cur.second + e.amount, cur.third + 1)
        }
        val rows = map.map { (k, v) -> PeriodRow(k, labelOf(k), v.first, v.second, v.third) }
        return if (sortDesc) rows.sortedByDescending { sortKey(it.key) } else rows.sortedBy { sortKey(it.key) }
    }

    private fun sortKey(key: String): Long =
        key.toLongOrNull() ?: key.replace("-", "").toLongOrNull() ?: 0L

    /** الشهور — newest first, like pAgg + the live months list. */
    fun months(state: State): List<PeriodRow> =
        rowsOf(Profit.live(state), { monthKey(it.time) }, { monthLabel(it) }, true)

    /** الأسابيع — newest week first. */
    fun weeks(state: State): List<PeriodRow> =
        rowsOf(Profit.live(state), { weekStart(it.time).toString() }, { weekLabel(it) }, true)

    /** الأيام — newest day first. */
    fun days(state: State): List<PeriodRow> =
        rowsOf(Profit.live(state), { Profit.dayKey(it.time) }, { Profit.dayLabel(it) }, true)

    fun weekLabel(startKey: String): String {
        val start = startKey.toLongOrNull() ?: return startKey
        return Profit.dayLabel(Profit.dayKey(start)) + " — " + Profit.dayLabel(Profit.dayKey(weekEnd(start)))
    }

    /** Movements inside one month / week / day row. */
    fun inMonth(state: State, monthKey: String): List<ProfitEntry> =
        Profit.live(state).filter { monthKey(it.time) == monthKey }.sortedByDescending { it.time }

    fun inWeek(state: State, startKey: String): List<ProfitEntry> {
        val start = startKey.toLongOrNull() ?: return emptyList()
        val end = weekEnd(start) + 86_400_000L
        return Profit.live(state).filter { it.time >= start && it.time < end }.sortedByDescending { it.time }
    }

    fun inDay(state: State, dayKey: String): List<ProfitEntry> =
        Profit.live(state).filter { Profit.dayKey(it.time) == dayKey }.sortedByDescending { it.time }

    /** الإجماليات — live block and archive block, exactly as pTotals. */
    fun totals(state: State): Totals {
        val live = state.profit.filter { !it.archived }
        val arch = state.profit.filter { it.archived }
        return Totals(
            gave = live.filter { it.kind == "gave" }.sumOf { it.amount },
            took = live.filter { it.kind == "took" }.sumOf { it.amount },
            count = live.size,
            archGave = arch.filter { it.kind == "gave" }.sumOf { it.amount },
            archTook = arch.filter { it.kind == "took" }.sumOf { it.amount },
            archCount = arch.size
        )
    }
}
