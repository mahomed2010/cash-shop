package com.mohamed.arafa.cashshop2

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * M1 numeric proof: every balance, total and running balance the new app computes
 * must equal what the current app computes from the same data.
 *
 * expected.json was produced by the current app itself (its own cb / balIndex / rb
 * functions) running over the same seed, so this compares the two implementations,
 * not the new one against itself.
 */
class CalcTest {

    private fun seed(): State {
        val raw = javaClass.classLoader!!.getResourceAsStream("seed.json")!!.bufferedReader().readText()
        return Store.parse(raw)
    }

    private fun expected(): JSONObject {
        val raw = javaClass.classLoader!!.getResourceAsStream("expected.json")!!.bufferedReader().readText()
        return JSONObject(raw)
    }

    @Test
    fun parsesWholeSeed() {
        val s = seed()
        assertEquals(12, s.customers.size)
        assertEquals(6, s.lines.size)
        assertEquals(35, s.ops.size)
        assertEquals(12, s.expenses.size)
    }

    @Test
    fun listOrderMatchesCurrentApp() {
        val s = seed()
        val exp = expected().getJSONArray("list")
        val mine = Calc.sortRecent(s.customers)
        assertEquals("customer count", exp.length(), mine.size)
        for (i in 0 until exp.length()) {
            val e = exp.getJSONObject(i)
            assertEquals("order at $i", e.getLong("id"), mine[i].id)
            assertEquals("name at $i", e.getString("name"), mine[i].name)
        }
    }

    @Test
    fun everyBalanceMatches() {
        val s = seed()
        val exp = expected()
        val list = exp.getJSONArray("list")
        for (i in 0 until list.length()) {
            val e = list.getJSONObject(i)
            val id = e.getLong("id")
            val mine = s.customers.first { it.id == id }
            assertEquals("balance of $id", e.getDouble("bal"), Calc.balance(mine), 0.0001)
            assertEquals("last tx of $id", e.getLong("last"), Calc.lastTime(mine))
        }
    }

    @Test
    fun everyStatementMatches() {
        val s = seed()
        val exp = expected().getJSONObject("cust")
        for (c in s.customers) {
            val e = exp.getJSONObject(c.id.toString())
            val rows = Calc.live(c)
            assertEquals("row count of ${c.id}", e.getInt("count"), rows.size)
            assertEquals("gave total of ${c.id}", e.getDouble("ag"), Calc.gaveTotal(rows), 0.0001)
            assertEquals("took total of ${c.id}", e.getDouble("ak"), Calc.tookTotal(rows), 0.0001)
            assertEquals("balance of ${c.id}", e.getDouble("bal"), Calc.balance(c), 0.0001)

            val expRows = e.getJSONArray("rows")
            val running = Calc.runningBalances(c)
            assertEquals("row count (json) of ${c.id}", expRows.length(), rows.size)
            for (i in 0 until expRows.length()) {
                val r = expRows.getJSONObject(i)
                val tx = rows[i]
                assertEquals("row id ${c.id}#$i", r.getLong("id"), tx.id)
                assertEquals("row amount ${c.id}#$i", r.getDouble("a"), tx.amount, 0.0001)
                assertEquals("row kind ${c.id}#$i", r.getString("k"), tx.kind)
                assertEquals("row time ${c.id}#$i", r.getLong("t"), tx.time)
                assertEquals("running balance ${c.id}#$i", r.getDouble("run"), running[tx.id]!!, 0.0001)
            }
        }
    }

    @Test
    fun totalsAcrossTheBookMatch() {
        val s = seed()
        var gave = 0.0
        var took = 0.0
        for (c in Calc.sortRecent(s.customers)) {
            val b = Calc.balance(c)
            if (b > 0) gave += b else took -= b
        }
        // what the current app's list header shows for the same seed, taken from its own output
        val list = expected().getJSONArray("list")
        var expGave = 0.0
        var expTook = 0.0
        for (i in 0 until list.length()) {
            val b = list.getJSONObject(i).getDouble("bal")
            if (b > 0) expGave += b else expTook -= b
        }
        assertEquals(expGave, gave, 0.0001)
        assertEquals(expTook, took, 0.0001)
        assertEquals(8676.0, gave, 0.0001)
    }

    @Test
    fun moneyFormatUsesLatinDigits() {
        assertEquals("1,241", Fmt.num(1241.0))
        assertEquals("9,676 ج", Fmt.money(9676.0))
        assertEquals("0 ج", Fmt.money(0.0))
        assertEquals("-500 ج", Fmt.money(-500.0))
        assertTrue(Fmt.money(1234.0).none { it in '\u0660'..'\u0669' })
    }
}
