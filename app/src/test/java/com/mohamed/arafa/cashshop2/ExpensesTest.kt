package com.mohamed.arafa.cashshop2

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar

/** المصاريف — the same totals, the same wording, and the v66 guard on save and on edit. */
class ExpensesTest {

    private fun at(y: Int, m: Int, d: Int, h: Int = 10): Long = Calendar.getInstance().apply {
        set(y, m, d, h, 0, 0)
        set(Calendar.MILLISECOND, 0)
    }.timeInMillis

    private fun exp(id: Long, name: String, amount: Double, time: Long, cat: String = "حر") =
        Expense(id = id, name = name, amount = amount, time = time, cat = cat)

    private fun state(expenses: List<Expense>, capital: Double = 1000.0): State =
        State("سيتى كاش", capital = capital, cash = 0.0, customers = emptyList(),
            lines = emptyList(), expenses = expenses, ops = emptyList())

    private val dec20 = at(2026, Calendar.DECEMBER, 20)

    @Test
    fun todayAndMonthTotals() {
        val s = state(
            listOf(
                exp(1, "إيجار", 100.0, at(2026, Calendar.DECEMBER, 20, 9)),
                exp(2, "كهربا", 150.0, at(2026, Calendar.DECEMBER, 20, 18)),
                exp(3, "بقالة", 150.0, at(2026, Calendar.DECEMBER, 19, 12))
            )
        )
        assertEquals(250.0, Expenses.today(s, dec20), 0.0001)
        assertEquals(2, Expenses.todayCount(s, dec20))
        assertEquals(400.0, Expenses.monthTotal(s, dec20), 0.0001)
        assertEquals(3, Expenses.monthCount(s, dec20))
        // another month sees none of it
        assertEquals(0.0, Expenses.monthTotal(s, at(2027, Calendar.JANUARY, 5)), 0.0001)
    }

    @Test
    fun theCountIsSaidTheOwnersWay() {
        assertEquals("مفيش مصاريف النهاردة", Expenses.countWord(0))
        assertEquals("مصروف واحد", Expenses.countWord(1))
        assertEquals("مصروفين", Expenses.countWord(2))
        assertEquals("3 مصاريف", Expenses.countWord(3))
        assertEquals("10 مصاريف", Expenses.countWord(10))
        assertEquals("11 مصروف", Expenses.countWord(11))
    }

    @Test
    fun aCategoryThatIsMissingReadsAsHar() {
        assertEquals("حر", Expenses.catOf(exp(1, "حاجة", 10.0, dec20, "")))
        assertEquals("شحن باقات", Expenses.catOf(exp(1, "حاجة", 10.0, dec20, "شحن باقات")))
    }

    @Test
    fun savingAnExpenseAddsItNewestFirst() {
        val s = state(listOf(exp(1, "قديم", 10.0, at(2026, Calendar.DECEMBER, 19))))
        val r = Expenses.add(s, "كهربا", 200.0, "حر", dec20)
        assertNull(r.error)
        assertNull(r.warning)
        val st = r.state!!
        assertEquals(2, st.expenses.size)
        assertEquals("كهربا", Expenses.sorted(st).first().name)
        assertEquals(200.0, Expenses.today(st, dec20), 0.0001)
        assertEquals(2L, st.expenses.first { it.name == "كهربا" }.id)
    }

    @Test
    fun anEmptyNameOrAmountIsRefused() {
        val s = state(emptyList())
        assertEquals("اكتب البيان والمبلغ.", Expenses.add(s, "", 100.0, "حر", dec20).error)
        assertEquals("اكتب البيان والمبلغ.", Expenses.add(s, "إيجار", 0.0, "حر", dec20).error)
    }

    @Test
    fun shortPositiveCashRefusesAndNegativeCashOnlyWarns() {
        // cash 100, an expense of 150 is refused
        val short = state(emptyList(), capital = 100.0)
        val refused = Expenses.add(short, "إيجار", 150.0, "حر", dec20)
        assertNull(refused.state)
        assertEquals("النقدية المحسوبة مش كفاية.", refused.error)

        // exactly the cash is allowed
        val exact = Expenses.add(short, "إيجار", 100.0, "حر", dec20)
        assertNotNull(exact.state)

        // and when the computed cash is already negative it saves, with the warning of v66
        val broke = state(emptyList(), capital = -500.0)
        val warned = Expenses.add(broke, "إيجار", 150.0, "حر", dec20)
        assertNotNull(warned.state)
        assertNull(warned.error)
        assertTrue(warned.warning!!.contains("بالسالب"))
        assertTrue(warned.warning!!.contains("المصروف اتسجل"))
        assertEquals(150.0, Expenses.today(warned.state!!, dec20), 0.0001)
    }

    @Test
    fun editingChecksOnlyTheIncrease() {
        val e = exp(1, "كهربا", 100.0, dec20)
        val s = state(listOf(e), capital = 150.0)   // cash = 150 − 100 = 50
        assertEquals(50.0, Lines.cashNow(s), 0.0001)

        // raising it by 60 needs 60 of cash it does not have
        val refused = Expenses.edit(s, 1L, "كهربا", 160.0, "حر")
        assertNull(refused.state)
        assertEquals("النقدية المحسوبة مش كفاية.", refused.error)

        // raising it by 50 is exactly the cash it has
        val ok = Expenses.edit(s, 1L, "كهربا", 150.0, "حر")
        assertNotNull(ok.state)
        assertEquals(150.0, ok.state!!.expenses.first().amount, 0.0001)

        // lowering it is never refused, and the name and بند change with it
        val lower = Expenses.edit(s, 1L, "كهربا البيت", 20.0, "شحن باقات")
        assertNotNull(lower.state)
        val changed = lower.state!!.expenses.first()
        assertEquals("كهربا البيت", changed.name)
        assertEquals("شحن باقات", changed.cat)
        assertEquals(20.0, changed.amount, 0.0001)
    }

    @Test
    fun deletingRemovesItFromTheTotals() {
        val s = state(listOf(exp(1, "أ", 10.0, dec20), exp(2, "ب", 20.0, dec20)))
        val st = Expenses.delete(s, 1L)
        assertEquals(1, st.expenses.size)
        assertEquals(20.0, Expenses.today(st, dec20), 0.0001)
    }

    @Test
    fun expensesSurviveASaveAndReload() {
        val s = state(listOf(exp(1, "كهربا", 150.0, dec20, "شحن باقات")))
        val again = Json.parse(Json.write(s))
        assertEquals(1, again.expenses.size)
        val e = again.expenses.first()
        assertEquals("كهربا", e.name)
        assertEquals(150.0, e.amount, 0.0001)
        assertEquals("شحن باقات", e.cat)
        assertEquals(dec20, e.time)
        assertEquals(150.0, Expenses.today(again, dec20), 0.0001)
    }

    @Test
    fun theSeedIsUnchangedByReadingIt() {
        val raw = javaClass.classLoader!!.getResourceAsStream("seed.json")!!.bufferedReader().readText()
        val s = Json.parse(raw)
        assertEquals(12, s.expenses.size)
        assertEquals(4734.0, s.expenses.sumOf { it.amount }, 0.0001)
        assertEquals(4734.0, Lines.expTotal(s), 0.0001)
    }
}
