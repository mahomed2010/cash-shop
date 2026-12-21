package com.mohamed.arafa.cashshop2

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar

/**
 * M9: شهور / أسابيع / أيام / الإجماليات.
 *
 * The four views read the same movements, so the proof is that they reconcile with each other
 * and with the totals the live app computes (Profit.gave / Profit.took), and that archived
 * movements never show up in any of them.
 */
class ProfitLedgerTest {

    private fun seed(): State {
        val raw = javaClass.classLoader!!.getResourceAsStream("seed.json")!!.bufferedReader().readText()
        return Json.parse(raw)
    }

    private fun sum(rows: List<PeriodRow>): Pair<Double, Double> =
        rows.fold(0.0 to 0.0) { acc, r -> (acc.first + r.gave) to (acc.second + r.took) }

    @Test
    fun monthsWeeksAndDaysAllReconcileWithTheTotals() {
        val s = seed()
        val t = ProfitLedger.totals(s)
        assertTrue("the seed must have live movements", t.count > 0)

        for ((name, rows) in listOf(
            "months" to ProfitLedger.months(s),
            "weeks" to ProfitLedger.weeks(s),
            "days" to ProfitLedger.days(s)
        )) {
            val (gave, took) = sum(rows)
            assertEquals("$name gave total", t.gave, gave, 0.001)
            assertEquals("$name took total", t.took, took, 0.001)
            assertEquals("$name row count", t.count, rows.sumOf { it.count })
        }
    }

    @Test
    fun everyWeekStartsOnASaturday() {
        val s = seed()
        for (r in ProfitLedger.weeks(s)) {
            val c = Calendar.getInstance()
            c.timeInMillis = r.key.toLong()
            assertEquals("week ${r.key} must start on Saturday", Calendar.SATURDAY, c.get(Calendar.DAY_OF_WEEK))
            assertEquals(0, c.get(Calendar.HOUR_OF_DAY))
        }
    }

    @Test
    fun aMonthsDaysAddUpToThatMonth() {
        val s = seed()
        val days = ProfitLedger.days(s)
        for (m in ProfitLedger.months(s)) {
            val inMonth = days.filter { it.key.startsWith(m.key + "-") }
            assertEquals("days of ${m.key} gave", m.gave, inMonth.sumOf { it.gave }, 0.001)
            assertEquals("days of ${m.key} took", m.took, inMonth.sumOf { it.took }, 0.001)
            assertEquals("days of ${m.key} count", m.count, inMonth.sumOf { it.count })
        }
    }

    @Test
    fun archivedMovementsLeaveEveryViewAndLandInTheArchiveBlock() {
        val s = seed()
        val victim = s.profit.first { !it.archived && it.amount > 0 }
        val before = ProfitLedger.totals(s)
        val after = Profit.setArchived(s, setOf(victim.id), true)
        val t = ProfitLedger.totals(after)

        assertEquals(before.count - 1, t.count)
        assertEquals(before.archCount + 1, t.archCount)
        assertEquals(
            "archiving must move the amount out of the live side",
            if (victim.kind == "gave") before.gave - victim.amount else before.gave,
            t.gave, 0.001
        )

        val (gave, took) = sum(ProfitLedger.months(after))
        assertEquals("months follow the live side", t.gave, gave, 0.001)
        assertEquals("months follow the live side", t.took, took, 0.001)

        val days = ProfitLedger.days(after)
        assertTrue(
            "the archived movement must not appear in any day row",
            days.sumOf { it.count } == t.count
        )
        assertEquals(victim.amount, t.archGave + t.archTook - ProfitLedger.totals(s).archGave - ProfitLedger.totals(s).archTook, 0.001)
    }

    @Test
    fun labelsReadLikeTheLiveApp() {
        assertEquals("ديسمبر 2026", ProfitLedger.monthLabel("2026-12"))
        assertEquals("يناير 2027", ProfitLedger.monthLabel("2027-01"))
        val s = seed()
        val day = ProfitLedger.days(s).first()
        assertEquals(Profit.dayLabel(day.key), day.label)
        val week = ProfitLedger.weeks(s).first()
        assertTrue("week label is a range", week.label.contains("—"))
    }
}
