package com.mohamed.arafa.cashshop2

import org.json.JSONArray
import org.json.JSONObject

/** One transaction inside a customer's statement. */
data class Tx(
    val id: Long,
    val kind: String,       // "gave" | "took"
    val amount: Double,
    val note: String,
    val time: Long,
    val archived: Boolean,
    val corr: Boolean
) {
    val isGave: Boolean get() = kind == "gave"
}

/** A customer (or supplier) — cash only, never tied to a line. */
data class Customer(
    val id: Long,
    val name: String,
    val phone: String,
    val note: String,
    val entries: List<Tx>
)

data class Line(
    val id: Long,
    val number: String,
    val name: String,
    val balance: Double,
    val limit: Double,
    val entries: List<Tx> = emptyList(),
    val monthIn: Double = 0.0,
    val monthKey: String = "",
    val archived: Boolean = false,
    val archUsed: Double? = null,
    val archBal: Double? = null,
    val archAt: Long = 0L
)

data class Expense(val id: Long, val name: String, val amount: Double, val time: Long, val cat: String)

data class Op(
    val id: Long,
    val kind: String,
    val amount: Double,
    val fee: Double,
    val lineId: Long,
    val customerId: Long,
    val time: Long
)

data class State(
    val shop: String,
    val capital: Double,
    val cash: Double,
    val customers: List<Customer>,
    val lines: List<Line>,
    val expenses: List<Expense>,
    val ops: List<Op>,
    val profit: List<ProfitEntry> = emptyList(),
    val days: Map<String, DayRec> = emptyMap(),
    val dark: Boolean = false
)

object Store {

    /** Reads the seed JSON (same shape as the current app's saved state). */
    fun parse(raw: String): State {
        val root = JSONObject(raw)
        // accept either the bare state or a wrapper that carries it under "data"
        val s = if (root.has("data")) root.getJSONObject("data") else root

        val customers = ArrayList<Customer>()
        s.optJSONArray("cust")?.let { arr ->
            for (i in 0 until arr.length()) {
                val c = arr.optJSONObject(i) ?: continue
                val name = c.optString("n", "").trim()
                if (name.isEmpty()) continue
                customers.add(
                    Customer(
                        id = c.optLong("id"),
                        name = name,
                        phone = c.optString("p", ""),
                        note = c.optString("note", ""),
                        entries = entries(c.optJSONArray("e"))
                    )
                )
            }
        }

        val lines = ArrayList<Line>()
        s.optJSONArray("lines")?.let { arr ->
            for (i in 0 until arr.length()) {
                val l = arr.optJSONObject(i) ?: continue
                lines.add(
                    Line(
                        id = l.optLong("id"),
                        number = l.optString("n", ""),
                        name = l.optString("nm", ""),
                        balance = l.optDouble("b", 0.0),
                        limit = l.optDouble("lim", 0.0),
                        entries = entries(l.optJSONArray("e")),
                        monthIn = l.optDouble("mi", 0.0),
                        monthKey = l.optString("mk", ""),
                        archived = l.optBoolean("arch", false),
                        archUsed = if (l.has("archUsed")) l.optDouble("archUsed") else null,
                        archBal = if (l.has("archBal")) l.optDouble("archBal") else null,
                        archAt = l.optLong("archAt")
                    )
                )
            }
        }

        val expenses = ArrayList<Expense>()
        s.optJSONArray("exp")?.let { arr ->
            for (i in 0 until arr.length()) {
                val x = arr.optJSONObject(i) ?: continue
                expenses.add(
                    Expense(
                        id = x.optLong("id"),
                        name = x.optString("n", ""),
                        amount = x.optDouble("a", 0.0),
                        time = x.optLong("t"),
                        cat = x.optString("cat", "")
                    )
                )
            }
        }

        val ops = ArrayList<Op>()
        s.optJSONArray("ops")?.let { arr ->
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                ops.add(
                    Op(
                        id = o.optLong("id"),
                        kind = o.optString("k", ""),
                        amount = o.optDouble("a", 0.0),
                        fee = o.optDouble("fee", 0.0),
                        lineId = o.optLong("l"),
                        customerId = o.optLong("c"),
                        time = o.optLong("t")
                    )
                )
            }
        }

        return State(
            shop = s.optString("shop", "").ifBlank { "سيتى كاش - محمد عرفه" },
            capital = s.optDouble("capital", 0.0),
            cash = s.optDouble("cash", 0.0),
            customers = customers,
            lines = lines,
            expenses = expenses,
            ops = ops
        )
    }

    private fun entries(arr: JSONArray?): List<Tx> {
        if (arr == null) return emptyList()
        val out = ArrayList<Tx>(arr.length())
        for (i in 0 until arr.length()) {
            val x = arr.optJSONObject(i) ?: continue
            out.add(
                Tx(
                    id = x.optLong("id"),
                    kind = x.optString("k", "gave"),
                    amount = x.optDouble("a", 0.0),
                    note = x.optString("d", ""),
                    time = x.optLong("t"),
                    archived = x.optBoolean("arch", false),
                    corr = x.has("corr")
                )
            )
        }
        return out
    }
}

object Calc {

    /** Balance exactly as the current app computes it: live entries only, gave +, took -. */
    fun balance(c: Customer): Double {
        var sum = 0.0
        for (x in c.entries) if (!x.archived) sum += if (x.isGave) x.amount else -x.amount
        return sum
    }

    fun lastTime(c: Customer): Long {
        var t = 0L
        for (x in c.entries) if (x.time > t) t = x.time
        return t
    }

    /** Running balance per entry id, computed over live entries oldest first (inclusive). */
    fun runningBalances(c: Customer): Map<Long, Double> {
        val sorted = c.entries.filter { !it.archived }.sortedBy { it.time }
        val map = HashMap<Long, Double>(sorted.size * 2)
        var sum = 0.0
        for (x in sorted) {
            sum += if (x.isGave) x.amount else -x.amount
            map[x.id] = sum
        }
        return map
    }

    fun live(c: Customer): List<Tx> = c.entries.filter { !it.archived }

    fun gaveTotal(rows: List<Tx>): Double = rows.filter { !it.corr && it.isGave }.sumOf { it.amount }

    fun tookTotal(rows: List<Tx>): Double = rows.filter { !it.corr && !it.isGave }.sumOf { it.amount }

    /** Default list order in the current app: most recent transaction first. */
    fun sortRecent(customers: List<Customer>): List<Customer> =
        customers.sortedWith(compareByDescending { lastTime(it) })
}
