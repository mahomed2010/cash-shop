package com.mohamed.arafa.cashshop2

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar

/**
 * الخطوط — every number here is the current app's own number on the same data.
 * The fixture is the same seed.json the app ships with (6 lines, 12 customers, 35 ops).
 */
class LinesTest {

    private fun seed(): State {
        val raw = javaClass.classLoader!!.getResourceAsStream("seed.json")!!.bufferedReader().readText()
        return Json.parse(raw)
    }

    /** 20/12/2026 12:00 — the day the seed's data belongs to. */
    private fun now(): Long = Calendar.getInstance().apply {
        set(2026, Calendar.DECEMBER, 20, 12, 0, 0)
        set(Calendar.MILLISECOND, 0)
    }.timeInMillis

    private fun dec(): Long = Calendar.getInstance().apply {
        set(2026, Calendar.DECEMBER, 1, 9, 0, 0)
        set(Calendar.MILLISECOND, 0)
    }.timeInMillis

    /** 15/1/2027 — a month the seed has no usage in, so the reset can be seen. */
    private fun jan(): Long = Calendar.getInstance().apply {
        set(2027, Calendar.JANUARY, 15, 9, 0, 0)
        set(Calendar.MILLISECOND, 0)
    }.timeInMillis

    @Test
    fun linesParseWithTheirMonthAndStatement() {
        val s = seed()
        assertEquals(6, s.lines.size)
        val l = s.lines.first { it.id == 6L }
        assertEquals("010 1234 566", l.number)
        assertEquals("خط 6", l.name)
        assertEquals(60000.0, l.balance, 0.0001)
        assertEquals(200000.0, l.limit, 0.0001)
        assertEquals(120000.0, l.monthIn, 0.0001)
        assertEquals("2026-11", l.monthKey)
        assertEquals(false, l.archived)
    }

    @Test
    fun monthUsageResetsWhenTheMonthChanges() {
        val s = seed()
        val l = s.lines.first { it.id == 6L }
        // the seed's "2026-11" is December (the current app's month is 0-based), so December sees it
        assertEquals("2026-11", Lines.monthKey(dec()))
        assertEquals(120000.0, Lines.monthIn(l, dec()), 0.0001)
        // and a new month starts from zero without touching the stored number
        assertEquals(0.0, Lines.monthIn(l, jan()), 0.0001)
        assertEquals(120000.0, l.monthIn, 0.0001)
    }

    @Test
    fun addingInflowResetsTheMonthAndAccumulatesInsideIt() {
        val s = seed()
        var l = s.lines.first { it.id == 6L }

        // same month: it adds to what is already there
        l = Lines.addIn(l, 5000.0, dec())
        assertEquals("2026-11", l.monthKey)
        assertEquals(125000.0, l.monthIn, 0.0001)
        l = Lines.addIn(l, 7000.0, dec())
        assertEquals(132000.0, l.monthIn, 0.0001)

        // new month: it starts again from the new amount
        val janLine = Lines.addIn(s.lines.first { it.id == 6L }, 5000.0, jan())
        assertEquals("2027-0", janLine.monthKey)
        assertEquals(5000.0, janLine.monthIn, 0.0001)
    }

    @Test
    fun theFourNumbersAreTheCurrentAppsNumbers() {
        val s = seed()
        assertEquals(210000.0, Lines.lineSum(s), 0.0001)   // 10+20+30+40+50+60 thousand
        assertEquals(8676.0, Lines.custTotal(s), 0.0001)
        assertEquals(4734.0, Lines.expTotal(s), 0.0001)
        // capital 50,000 − (customers 8,676 + lines 210,000 + expenses 4,734)
        assertEquals(-173410.0, Lines.cashNow(s), 0.0001)
    }

    @Test
    fun remainingAndPercentFollowTheLimit() {
        val s = seed()
        val l = s.lines.first { it.id == 6L }.copy(monthKey = Lines.monthKey(dec()), monthIn = 150000.0)
        assertEquals(200000.0, Lines.limOf(l), 0.0001)
        assertEquals(50000.0, Lines.remaining(l, dec()), 0.0001)
        assertEquals(75, Lines.percent(l, dec()))
        val full = l.copy(monthIn = 210000.0)
        assertEquals(0.0, Lines.remaining(full, dec()), 0.0001)
        assertEquals(100, Lines.percent(full, dec()))
    }

    @Test
    fun warningsListOnlyLinesWithABalanceCloseToTheLimit() {
        val s = seed()
        val key = Lines.monthKey(dec())
        val st = s.copy(
            lines = s.lines.map {
                when (it.id) {
                    5L -> it.copy(monthKey = key, monthIn = 190000.0) // 10,000 left — warns
                    6L -> it.copy(monthKey = key, monthIn = 150000.0) // 50,000 left — quiet
                    else -> it.copy(monthKey = key, monthIn = 0.0)
                }
            }
        )
        val w = Lines.warnings(st, dec())
        assertEquals(1, w.size)
        assertEquals(5L, w.first().id)
        assertEquals(10000.0, Lines.remaining(w.first(), dec()), 0.0001)
    }

    @Test
    fun aLineWithNoBalanceNeverWarns() {
        val s = seed()
        val key = Lines.monthKey(dec())
        val st = s.copy(lines = s.lines.map { it.copy(monthKey = key, monthIn = 199000.0, balance = 0.0) })
        assertTrue(Lines.warnings(st, dec()).isEmpty())
    }

    @Test
    fun inflowGrowsTheBalanceAndTheMonthAndWritesTheSameTwoRecords() {
        val s = seed()
        val before = s.lines.first { it.id == 3L }
        val r = Lines.flow(s, 3L, isIn = true, amount = 5000.0, note = "شحن", time = dec())
        assertNull(r.error)
        val st = r.state!!
        val after = st.lines.first { it.id == 3L }
        assertEquals(before.balance + 5000.0, after.balance, 0.0001)
        assertEquals(before.monthIn + 5000.0, after.monthIn, 0.0001) // same month: it adds to the 60,000 already used
        assertEquals("2026-11", after.monthKey)
        assertEquals(1, after.entries.size)
        assertEquals("took", after.entries.first().kind)      // دخول = took, exactly as the current app
        assertEquals(5000.0, after.entries.first().amount, 0.0001)
        assertEquals(s.ops.size + 1, st.ops.size)
        assertEquals("recv", st.ops.first().kind)
        assertEquals(3L, st.ops.first().lineId)
    }

    @Test
    fun outflowShrinksTheBalanceAndLeavesTheMonthAlone() {
        val s = seed()
        val before = s.lines.first { it.id == 3L }
        val r = Lines.flow(s, 3L, isIn = false, amount = 12000.0, note = "", time = dec())
        assertNull(r.error)
        val st = r.state!!
        val after = st.lines.first { it.id == 3L }
        assertEquals(before.balance - 12000.0, after.balance, 0.0001)
        assertEquals(before.monthIn, after.monthIn, 0.0001)
        assertEquals("gave", after.entries.first().kind)
        assertEquals("send", st.ops.first().kind)
    }

    @Test
    fun inflowIsRefusedAtTheMonthlyLimit() {
        val s = seed()
        val key = Lines.monthKey(dec())
        val st = s.copy(lines = s.lines.map { if (it.id == 4L) it.copy(monthKey = key, monthIn = 199000.0) else it })
        val r = Lines.flow(st, 4L, isIn = true, amount = 2000.0, note = "", time = dec())
        assertNull(r.state)
        assertTrue(r.error!!.contains("الحد الشهري"))
        assertTrue(r.error!!.contains("1,000"))
    }

    @Test
    fun outflowIsRefusedAboveTheBalance() {
        val s = seed()
        val r = Lines.flow(s, 1L, isIn = false, amount = 10001.0, note = "", time = dec())
        assertNull(r.state)
        assertTrue(r.error!!.contains("أقل من المبلغ"))
        val ok = Lines.flow(s, 1L, isIn = false, amount = 10000.0, note = "", time = dec())
        assertNotNull(ok.state)
        assertEquals(0.0, ok.state!!.lines.first { it.id == 1L }.balance, 0.0001)
    }

    @Test
    fun inflowIsRefusedWhenTheComputedCashIsShortButAllowedWhenItIsAlreadyNegative() {
        // cash 100 and nothing else: asking for 500 on a line is refused
        val tiny = State("سيتى كاش", capital = 100.0, cash = 0.0, customers = emptyList(), lines = emptyList(), expenses = emptyList(), ops = emptyList())
        val withLine = Lines.addLine(tiny, "خط أ", "0100")
        assertEquals(100.0, Lines.cashNow(withLine), 0.0001)
        val refused = Lines.flow(withLine, withLine.lines.first().id, isIn = true, amount = 500.0, note = "", time = dec())
        assertNull(refused.state)
        assertTrue(refused.error!!.contains("النقدية"))

        // and when the computed cash is already negative the same inflow is recorded, as in v66
        val broke = withLine.copy(capital = -1000.0)
        assertTrue(Lines.cashNow(broke) < 0.0)
        val allowed = Lines.flow(broke, broke.lines.first().id, isIn = true, amount = 500.0, note = "", time = dec())
        assertNotNull(allowed.state)
        assertEquals(500.0, allowed.state!!.lines.first().balance, 0.0001)
    }

    @Test
    fun archivingKeepsTheNumbersAndTakesTheLineOutOfTheTotals() {
        val s = seed()
        val st = Lines.archive(s, 2L, dec())
        val l = st.lines.first { it.id == 2L }
        assertEquals(true, l.archived)
        assertEquals(20000.0, l.archBal!!, 0.0001)
        assertEquals(40000.0, l.archUsed!!, 0.0001)      // this month's usage, kept as it was at that moment
        assertEquals(190000.0, Lines.lineSum(st), 0.0001) // 210,000 − 20,000
        assertEquals(1, Lines.archived(st).size)

        val back = Lines.restore(st, 2L)
        assertEquals(false, back.lines.first { it.id == 2L }.archived)
        assertNull(back.lines.first { it.id == 2L }.archUsed)
        assertEquals(210000.0, Lines.lineSum(back), 0.0001)
    }

    @Test
    fun aNewLineStartsAtZeroWithTheTwoHundredThousandLimit() {
        val s = seed()
        val st = Lines.addLine(s, "خط 7", "010 1234 567")
        assertEquals(7, st.lines.size)
        val l = st.lines.last()
        assertEquals("خط 7", l.name)
        assertEquals("010 1234 567", l.number)
        assertEquals(0.0, l.balance, 0.0001)
        assertEquals(200000.0, Lines.limOf(l), 0.0001)
        assertEquals(210000.0, Lines.lineSum(st), 0.0001) // an empty line adds nothing to the balances
    }

    @Test
    fun importReadsRowsAndSkipsANumberHeAlreadyHas() {
        val s = seed()
        val text = """
            خط 7, 010 1234 567
            خط 8 - 0101234568
            خط 9: 0101234569
            خط 6, 010 1234 566
        """.trimIndent()
        val st = Lines.importLines(s, text)
        assertEquals(9, st.lines.size) // three new; خط 6 was already there
        assertEquals(listOf("خط 7", "خط 8", "خط 9"), st.lines.drop(6).map { it.name })
        // numbers are stored normalised, exactly as numNorm() stores them in the current app
        assertEquals(listOf("0101234567", "0101234568", "0101234569"), st.lines.drop(6).map { it.number })
        assertTrue(st.lines.drop(6).all { it.balance == 0.0 && Lines.limOf(it) == 200000.0 })
    }

    @Test
    fun theWholeStateSurvivesASaveAndReload() {
        val s = seed()
        val moved = Lines.flow(s, 3L, isIn = true, amount = 5000.0, note = "شحن", time = dec()).state!!
        val again = Json.parse(Json.write(moved))

        assertEquals(moved.lines.size, again.lines.size)
        assertEquals(moved.expenses.size, again.expenses.size)
        assertEquals(moved.ops.size, again.ops.size)
        val a = moved.lines.first { it.id == 3L }
        val b = again.lines.first { it.id == 3L }
        assertEquals(a.balance, b.balance, 0.0001)
        assertEquals(a.monthIn, b.monthIn, 0.0001)
        assertEquals(a.monthKey, b.monthKey)
        assertEquals(a.entries.size, b.entries.size)
        assertEquals(a.entries.first().kind, b.entries.first().kind)
        assertEquals(Lines.lineSum(moved), Lines.lineSum(again), 0.0001)
        assertEquals(Lines.cashNow(moved), Lines.cashNow(again), 0.0001)
    }
}
