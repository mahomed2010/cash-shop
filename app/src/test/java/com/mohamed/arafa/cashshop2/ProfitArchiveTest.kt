package com.mohamed.arafa.cashshop2

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** M8: أرشفة/استرجاع/حذف حركات الأرباح — نفس سلوك التطبيق الحالي. */
class ProfitArchiveTest {

    private fun entry(id: Long, amount: Double, kind: String = "took") = ProfitEntry(
        id = id, kind = kind, amount = amount, note = "حركة $id", cat = "حر",
        time = 1_790_000_000_000L + id * 1000, archived = false, day = ""
    )

    private fun base() = State(
        shop = "عرفه فون", capital = 100_000.0, cash = 0.0,
        customers = emptyList(), lines = emptyList(), expenses = emptyList(), ops = emptyList(),
        profit = listOf(entry(1, 100.0, "gave"), entry(2, 40.0), entry(3, 60.0))
    )

    @Test
    fun archivingMovesTheAmountOutOfTheTotals() {
        val s = base()
        assertEquals(100.0, Profit.gave(s.profit), 0.0)
        assertEquals(100.0, Profit.took(s.profit), 0.0)

        val after = Profit.setArchived(s, setOf(2L), true)
        assertEquals("archived row must leave the deduct side", 60.0, Profit.took(after.profit), 0.0)
        assertEquals("the other row must not move", 100.0, Profit.gave(after.profit), 0.0)
        assertEquals(1, after.profit.count { it.archived })
        assertEquals("archiving must not delete anything", 3, after.profit.size)
    }

    @Test
    fun restoringBringsItBackExactly() {
        val s = Profit.setArchived(base(), setOf(2L, 3L), true)
        val back = Profit.setArchived(s, setOf(2L), false)
        assertEquals(1, back.profit.count { it.archived })
        assertEquals("only the restored row is back on the deduct side", 40.0, Profit.took(back.profit), 0.0)

        val all = Profit.restoreAll(back)
        assertEquals(0, all.profit.count { it.archived })
        assertEquals(100.0, Profit.took(all.profit), 0.0)
        assertEquals(3, all.profit.size)
    }

    @Test
    fun deletingRemovesOnlyTheChosenRows() {
        val after = Profit.delete(base(), setOf(2L))
        assertEquals(2, after.profit.size)
        assertTrue(after.profit.none { it.id == 2L })
        assertEquals(60.0, Profit.took(after.profit), 0.0)
    }

    @Test
    fun archivingADayLineIsRespectedBySyncDay() {
        val day = "2026-12-21"
        val dayLine = ProfitEntry(
            id = 9, kind = "gave", amount = 500.0, note = "ربح يوم 21/12/2026",
            cat = "ربح اليوم", time = Profit.dayStamp(day), archived = true, day = day
        )
        val s = base().copy(
            profit = base().profit + dayLine,
            days = mapOf(day to DayRec(listOf(DayItem(1, "إبراهيم", 500.0))))
        )
        val after = Profit.syncDay(s, day)
        val kept = after.first { it.day == day }
        assertTrue("syncDay must not un-archive the day line", kept.archived)
        assertEquals(500.0, kept.amount, 0.0)
        assertEquals("no duplicate day line", 1, after.count { it.day == day })
    }
}
