package com.mohamed.arafa.cashshop2

import org.json.JSONArray
import org.json.JSONObject

/** One line in the الأرباح ledger. `day` marks the single aggregate line of a «ربح اليوم» record. */
data class ProfitEntry(
    val id: Long,
    val kind: String,        // "gave" = ربح , "took" = مصاريف
    val amount: Double,
    val note: String,
    val cat: String,
    val time: Long,
    val archived: Boolean,
    val day: String          // "" unless this is a day total line
)

/** One line inside a «ربح اليوم» record. */
data class DayItem(val id: Long, val name: String, val amount: Double)

/** A day's profit lines. */
data class DayRec(val items: List<DayItem>)

object Profit {

    /** البنود for مصاريف — exactly the seven, in the owner's order. */
    val CATS = listOf(
        "تسييل",
        "مصاريف شيبسي",
        "مصاريف كارت أونلاين",
        "شحن باقات",
        "شراء خطوط",
        "مصاريف خدمات فودافون كاش",
        "حر"
    )

    fun dayKey(t: Long): String {
        val c = java.util.Calendar.getInstance()
        c.timeInMillis = t
        val y = c.get(java.util.Calendar.YEAR)
        val m = c.get(java.util.Calendar.MONTH) + 1
        val d = c.get(java.util.Calendar.DAY_OF_MONTH)
        return String.format(java.util.Locale.US, "%04d-%02d-%02d", y, m, d)
    }

    fun dayLabel(key: String): String {
        val p = key.split("-")
        return if (p.size == 3) "${p[2]}/${p[1]}/${p[0]}" else key
    }

    fun dayStamp(key: String): Long {
        val p = key.split("-")
        if (p.size != 3) return 0L
        val c = java.util.Calendar.getInstance()
        c.set(p[0].toInt(), p[1].toInt() - 1, p[2].toInt(), 12, 0, 0)
        c.set(java.util.Calendar.MILLISECOND, 0)
        return c.timeInMillis
    }

    fun dayTotal(state: State, key: String): Double =
        state.days[key]?.items?.sumOf { it.amount } ?: 0.0

    fun live(state: State): List<ProfitEntry> = state.profit.filter { !it.archived }

    fun gave(entries: List<ProfitEntry>): Double =
        entries.filter { !it.archived && it.kind == "gave" }.sumOf { it.amount }

    fun took(entries: List<ProfitEntry>): Double =
        entries.filter { !it.archived && it.kind == "took" }.sumOf { it.amount }

    fun net(entries: List<ProfitEntry>): Double = gave(entries) - took(entries)

    /** Archive / restore / delete movements, exactly like the current app's archive actions. */
    fun setArchived(state: State, ids: Set<Long>, archived: Boolean): State =
        state.copy(profit = state.profit.map { if (it.id in ids) it.copy(archived = archived) else it })

    fun restoreAll(state: State): State =
        state.copy(profit = state.profit.map { if (it.archived) it.copy(archived = false) else it })

    fun delete(state: State, ids: Set<Long>): State =
        state.copy(profit = state.profit.filterNot { it.id in ids })

    /** The single ledger line that carries a day's total, or null. */
    fun dayLine(state: State, key: String): ProfitEntry? = state.profit.firstOrNull { it.day == key }

    /**
     * Writes the day's total into the ledger as exactly one line: updated in place when it exists,
     * removed when the day is empty. Returns the new profit list.
     */
    fun syncDay(state: State, key: String): List<ProfitEntry> {
        val total = dayTotal(state, key)
        val out = state.profit.toMutableList()
        val ix = out.indexOfFirst { it.day == key }
        if (total <= 0.0) {
            if (ix >= 0) out.removeAt(ix)
            return out
        }
        // the owner archived this day's line on purpose: leave it archived
        if (ix >= 0 && out[ix].archived) return out
        val label = "ربح يوم " + dayLabel(key)
        if (ix >= 0) {
            out[ix] = out[ix].copy(amount = total, note = label, time = dayStamp(key))
        } else {
            out.add(
                ProfitEntry(
                    id = System.currentTimeMillis(),
                    kind = "gave",
                    amount = total,
                    note = label,
                    cat = "ربح اليوم",
                    time = dayStamp(key),
                    archived = false,
                    day = key
                )
            )
        }
        return out.sortedByDescending { it.time }
    }
}

/** Reads and writes the whole state as one JSON document (same shape as the current app). */
object Json {

    fun parse(raw: String): State {
        val root = JSONObject(raw)
        val s = if (root.has("data")) root.getJSONObject("data") else root
        val base = Store.parse(raw)

        val profit = ArrayList<ProfitEntry>()
        s.optJSONArray("profitEntries")?.let { arr ->
            for (i in 0 until arr.length()) addProfit(arr.optJSONObject(i), profit)
        }
        s.optJSONObject("profit")?.optJSONArray("e")?.let { arr ->
            for (i in 0 until arr.length()) addProfit(arr.optJSONObject(i), profit)
        }

        val days = LinkedHashMap<String, DayRec>()
        s.optJSONObject("days")?.let { d ->
            val keys = d.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                val items = ArrayList<DayItem>()
                d.optJSONObject(k)?.optJSONArray("items")?.let { arr ->
                    for (i in 0 until arr.length()) {
                        val x = arr.optJSONObject(i) ?: continue
                        items.add(DayItem(x.optLong("id"), x.optString("n", ""), x.optDouble("a", 0.0)))
                    }
                }
                days[k] = DayRec(items)
            }
        }

        return base.copy(profit = profit, days = days, dark = s.optBoolean("dark", false))
    }

    private fun addProfit(o: JSONObject?, into: MutableList<ProfitEntry>) {
        if (o == null) return
        into.add(
            ProfitEntry(
                id = o.optLong("id"),
                kind = o.optString("k", "gave"),
                amount = o.optDouble("a", 0.0),
                note = o.optString("d", ""),
                cat = o.optString("cat", ""),
                time = o.optLong("t"),
                archived = o.optBoolean("arch", false),
                day = o.optString("day", "")
            )
        )
    }

    fun write(state: State): String {
        val root = JSONObject()
        root.put("capital", state.capital)
        root.put("cash", state.cash)
        root.put("shop", state.shop)
        root.put("dark", state.dark)

        val cust = JSONArray()
        state.customers.forEach { c ->
            val o = JSONObject()
            o.put("id", c.id); o.put("n", c.name); o.put("p", c.phone); o.put("note", c.note)
            val es = JSONArray()
            c.entries.forEach { x ->
                val e = JSONObject()
                e.put("id", x.id); e.put("k", x.kind); e.put("a", x.amount)
                e.put("d", x.note); e.put("t", x.time)
                if (x.archived) e.put("arch", true)
                es.put(e)
            }
            o.put("e", es)
            cust.put(o)
        }
        root.put("cust", cust)

        val lines = JSONArray()
        state.lines.forEach { l ->
            val o = JSONObject()
            o.put("id", l.id); o.put("n", l.number); o.put("nm", l.name)
            o.put("b", l.balance); o.put("lim", l.limit)
            if (l.monthKey.isNotEmpty()) o.put("mk", l.monthKey)
            if (l.monthIn != 0.0) o.put("mi", l.monthIn)
            if (l.archived) {
                o.put("arch", true)
                l.archUsed?.let { o.put("archUsed", it) }
                l.archBal?.let { o.put("archBal", it) }
                if (l.archAt > 0L) o.put("archAt", l.archAt)
            }
            val es = JSONArray()
            l.entries.forEach { x ->
                val e = JSONObject()
                e.put("id", x.id); e.put("k", x.kind); e.put("a", x.amount)
                e.put("d", x.note); e.put("t", x.time)
                if (x.archived) e.put("arch", true)
                es.put(e)
            }
            if (es.length() > 0) o.put("e", es)
            lines.put(o)
        }
        root.put("lines", lines)

        val ops = JSONArray()
        state.ops.forEach { x ->
            val o = JSONObject()
            o.put("id", x.id); o.put("k", x.kind); o.put("a", x.amount)
            if (x.fee != 0.0) o.put("fee", x.fee)
            o.put("l", x.lineId); o.put("c", x.customerId); o.put("t", x.time)
            ops.put(o)
        }
        root.put("ops", ops)

        val exp = JSONArray()
        state.expenses.forEach { x ->
            val o = JSONObject()
            o.put("id", x.id); o.put("n", x.name); o.put("a", x.amount)
            o.put("t", x.time); o.put("cat", x.cat)
            exp.put(o)
        }
        root.put("exp", exp)

        val profit = JSONObject()
        val pe = JSONArray()
        state.profit.forEach { x ->
            val o = JSONObject()
            o.put("id", x.id); o.put("k", x.kind); o.put("a", x.amount)
            o.put("d", x.note); o.put("cat", x.cat); o.put("t", x.time)
            if (x.archived) o.put("arch", true)
            if (x.day.isNotEmpty()) o.put("day", x.day)
            pe.put(o)
        }
        profit.put("e", pe)
        root.put("profit", profit)

        val days = JSONObject()
        state.days.forEach { (k, rec) ->
            val d = JSONObject()
            val items = JSONArray()
            rec.items.forEach { x ->
                val o = JSONObject()
                o.put("id", x.id); o.put("n", x.name); o.put("a", x.amount)
                items.put(o)
            }
            d.put("items", items)
            days.put(k, d)
        }
        root.put("days", days)

        return root.toString()
    }
}
