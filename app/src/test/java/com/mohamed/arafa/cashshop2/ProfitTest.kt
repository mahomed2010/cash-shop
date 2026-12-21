package com.mohamed.arafa.cashshop2

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * M2 numeric proof: the الأرباح screen and the ربح اليوم record must produce exactly the
 * numbers the current app (v53) produces from the same state. expected2.json was generated
 * by that app's own functions over the same seed.
 */
class ProfitTest {

    private fun state(): State {
        val raw = javaClass.classLoader!!.getResourceAsStream("seed.json")!!.bufferedReader().readText()
        return Json.parse(raw)
    }

    private fun expected(): JSONObject {
        val raw = javaClass.classLoader!!.getResourceAsStream("expected2.json")!!.bufferedReader().readText()
        return JSONObject(raw)
    }

    @Test
    fun parsesProfitAndDays() {
        val s = state()
        assertEquals(19, s.profit.size)
        assertEquals(1, s.days.size)
        assertEquals(4, s.days["2026-12-20"]!!.items.size)
    }

    @Test
    fun profitTotalsMatch() {
        val s = state()
        val e = expected()
        assertEquals(e.getDouble("profitTotal"), Profit.net(s.profit), 0.0001)
        assertEquals(e.getDouble("gave"), Profit.gave(s.profit), 0.0001)
        assertEquals(e.getDouble("took"), Profit.took(s.profit), 0.0001)
        assertEquals(7287.0, Profit.net(s.profit), 0.0001)
    }

    @Test
    fun dayTotalMatches() {
        val s = state()
        val e = expected()
        assertEquals(e.getDouble("dayTotal"), Profit.dayTotal(s, "2026-12-20"), 0.0001)
        assertEquals(190.0, Profit.dayTotal(s, "2026-12-20"), 0.0001)
        val items = s.days["2026-12-20"]!!.items
        val expItems = e.getJSONArray("dayItems")
        assertEquals(expItems.length(), items.size)
        for (i in 0 until expItems.length()) {
            assertEquals(expItems.getJSONObject(i).getString("n"), items[i].name)
            assertEquals(expItems.getJSONObject(i).getDouble("a"), items[i].amount, 0.0001)
        }
    }

    @Test
    fun theDayIsExactlyOneLedgerLine() {
        val s = state()
        val e = expected()
        assertEquals(e.getJSONArray("dayLines").length(), s.profit.count { it.day == "2026-12-20" })
        val line = Profit.dayLine(s, "2026-12-20")
        assertNotNull(line)
        assertEquals(190.0, line!!.amount, 0.0001)
        assertEquals("ربح اليوم", line.cat)
        assertEquals("ربح يوم 20/12/2026", line.note)
    }

    @Test
    fun addingALineUpdatesTheSameLineNotANewOne() {
        val s = state()
        val items = s.days["2026-12-20"]!!.items + DayItem(999L, "سامي", 30.0)
        val days = s.days.toMutableMap()
        days["2026-12-20"] = DayRec(items)
        val next = s.copy(days = days)
        val synced = next.copy(profit = Profit.syncDay(next, "2026-12-20"))

        assertEquals(220.0, Profit.dayTotal(synced, "2026-12-20"), 0.0001)
        assertEquals(1, synced.profit.count { it.day == "2026-12-20" })
        assertEquals(220.0, Profit.dayLine(synced, "2026-12-20")!!.amount, 0.0001)
        // the ledger grew by zero: the same single line carried the new total
        assertEquals(s.profit.size, synced.profit.size)
    }

    @Test
    fun deletingEveryLineRemovesTheLedgerLine() {
        val s = state()
        val days = s.days.toMutableMap()
        days["2026-12-20"] = DayRec(emptyList())
        val next = s.copy(days = days)
        val synced = next.copy(profit = Profit.syncDay(next, "2026-12-20"))
        assertNull(Profit.dayLine(synced, "2026-12-20"))
        assertEquals(0.0, Profit.dayTotal(synced, "2026-12-20"), 0.0001)
    }

    @Test
    fun monthStripMatches() {
        val s = state()
        val e = expected().getJSONObject("monthStats")
        val month = s.profit.filter { Profit.dayKey(it.time).startsWith("2026-12") }
        assertEquals(e.getDouble("g"), Profit.gave(month), 0.0001)
        assertEquals(e.getDouble("k"), Profit.took(month), 0.0001)
        assertEquals(e.getInt("n"), month.size)
        assertEquals(e.getDouble("net"), Profit.net(month), 0.0001)
    }

    @Test
    fun categoriesAreTheSevenInOrder() {
        assertEquals(
            listOf(
                "تسييل", "مصاريف شيبسي", "مصاريف كارت أونلاين", "شحن باقات",
                "شراء خطوط", "مصاريف خدمات فودافون كاش", "حر"
            ),
            Profit.CATS
        )
    }
}
