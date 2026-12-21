package com.mohamed.arafa.cashshop2

import java.util.Calendar

/**
 * الخطوط — the maths, ported line for line from the current app:
 *   lineSum()  = sum of the balances of the lines that are not archived
 *   monthInc() = the month's inflow, and it resets by itself when the month changes (mk = "yyyy-M")
 *   cashNow()  = capital − (customer balances + line balances + expenses)
 *
 * Nothing here is new arithmetic: every rule below is what index.html already does,
 * including the monthly-limit refusal and the cash guard.
 */
object Lines {

    /** The default monthly limit — LIM in the current app. */
    const val LIM = 200_000.0

    /** A line warns when what is left of its monthly limit falls to this or below. */
    const val WARN = 20_000.0

    fun limOf(l: Line): Double = if (l.limit > 0.0) l.limit else LIM

    /** "yyyy-M", the exact key the current app keeps in l.mk. */
    fun monthKey(t: Long = System.currentTimeMillis()): String {
        val c = Calendar.getInstance()
        c.timeInMillis = t
        return c.get(Calendar.YEAR).toString() + "-" + c.get(Calendar.MONTH)
    }

    fun monthIn(l: Line, now: Long = System.currentTimeMillis()): Double =
        if (l.monthKey == monthKey(now)) l.monthIn else 0.0

    fun addIn(l: Line, a: Double, now: Long = System.currentTimeMillis()): Line {
        val key = monthKey(now)
        val base = if (l.monthKey == key) l.monthIn else 0.0
        return l.copy(monthKey = key, monthIn = base + a)
    }

    fun remaining(l: Line, now: Long = System.currentTimeMillis()): Double =
        Math.max(0.0, limOf(l) - monthIn(l, now))

    fun percent(l: Line, now: Long = System.currentTimeMillis()): Int {
        val lim = limOf(l)
        if (lim <= 0.0) return 0
        return Math.min(100, Math.round(monthIn(l, now) / lim * 100.0).toInt())
    }

    fun active(state: State): List<Line> = state.lines.filter { !it.archived }

    fun archived(state: State): List<Line> = state.lines.filter { it.archived }

    fun lineSum(state: State): Double = active(state).sumOf { it.balance }

    fun monthTotal(state: State, now: Long = System.currentTimeMillis()): Double =
        active(state).sumOf { monthIn(it, now) }

    fun remainingTotal(state: State, now: Long = System.currentTimeMillis()): Double =
        active(state).sumOf { remaining(it, now) }

    fun custTotal(state: State): Double = state.customers.sumOf { Calc.balance(it) }

    fun expTotal(state: State): Double = state.expenses.sumOf { it.amount }

    fun cashNow(state: State): Double =
        state.capital - (custTotal(state) + lineSum(state) + expTotal(state))

    /** Lines close to their monthly limit, nearest first — the same filter as lineWarn(). */
    fun warnings(state: State, now: Long = System.currentTimeMillis()): List<Line> =
        active(state)
            .filter { it.balance > 0.0 && remaining(it, now) <= WARN }
            .sortedBy { remaining(it, now) }

    /** List order in the current app: biggest balance first, then name, then id. */
    fun sortForList(lines: List<Line>): List<Line> =
        lines.sortedWith(
            compareByDescending<Line> { it.balance }
                .thenBy { it.name.ifBlank { it.number } }
                .thenBy { it.id }
        )

    /** Result of a دخول / خروج: either a new state, or the sentence the current app refuses with. */
    class Flow(val state: State? = null, val error: String? = null)

    /**
     * دخول — money onto the line: kind "took" on the line's statement, op "recv" in العمليات.
     * The balance grows and this month's usage grows, refused by the monthly limit and by the
     * cash guard exactly as the current app refuses it.
     *
     * خروج — money off the line: kind "gave", op "send". The balance shrinks, usage does not move.
     */
    fun flow(
        state: State,
        lineId: Long,
        isIn: Boolean,
        amount: Double,
        note: String,
        time: Long = System.currentTimeMillis()
    ): Flow {
        if (!(amount > 0.0)) return Flow(error = "اكتب مبلغ أكبر من صفر.")
        val line = state.lines.firstOrNull { it.id == lineId } ?: return Flow(error = "الخط مش موجود.")
        if (line.archived) return Flow(error = "الخط في الأرشيف. رجّعه الأول.")

        var next: Line
        if (isIn) {
            if (monthIn(line, time) + amount > limOf(line)) {
                return Flow(
                    error = "الحد الشهري للخط: المتبقي " + Fmt.num(remaining(line, time)) + " فقط."
                )
            }
            val cash = cashNow(state)
            if (cash >= 0.0 && cash < amount) return Flow(error = "النقدية المحسوبة مش كفاية.")
            next = addIn(line, amount, time)
            next = next.copy(balance = line.balance + amount)
        } else {
            if (amount > line.balance) {
                return Flow(error = "رصيد الخط " + Fmt.num(line.balance) + " أقل من المبلغ.")
            }
            next = line.copy(balance = line.balance - amount)
        }

        val tx = Tx(
            id = time,
            kind = if (isIn) "took" else "gave",
            amount = amount,
            note = note,
            time = time,
            archived = false,
            corr = false
        )
        next = next.copy(entries = (listOf(tx) + next.entries).sortedByDescending { it.time })

        val op = Op(
            id = time,
            kind = if (isIn) "recv" else "send",
            amount = amount,
            fee = 0.0,
            lineId = line.id,
            customerId = 0L,
            time = time
        )

        val lines = state.lines.map { if (it.id == line.id) next else it }
        return Flow(state = state.copy(lines = lines, ops = listOf(op) + state.ops))
    }

    /** أرشفة: keeps the month's usage and the balance as they were at that moment. */
    fun archive(state: State, lineId: Long, now: Long = System.currentTimeMillis()): State =
        state.copy(
            lines = state.lines.map {
                if (it.id == lineId && !it.archived)
                    it.copy(
                        archived = true,
                        archUsed = monthIn(it, now),
                        archBal = it.balance,
                        archAt = now
                    )
                else it
            }
        )

    fun restore(state: State, lineId: Long): State =
        state.copy(
            lines = state.lines.map {
                if (it.id == lineId && it.archived)
                    it.copy(archived = false, archUsed = null, archBal = null, archAt = 0L)
                else it
            }
        )

    fun restoreAll(state: State): State =
        state.copy(
            lines = state.lines.map {
                if (it.archived) it.copy(archived = false, archUsed = null, archBal = null, archAt = 0L)
                else it
            }
        )

    /** أرشيف الخطوط total, the same two numbers the current app shows on that page. */
    fun archiveUsed(state: State, now: Long = System.currentTimeMillis()): Double =
        archived(state).sumOf { it.archUsed ?: monthIn(it, now) }

    fun archiveBal(state: State): Double = archived(state).sumOf { it.archBal ?: it.balance }

    fun addLine(state: State, name: String, number: String, limit: Double = LIM): State {
        val id = (state.lines.maxOfOrNull { it.id } ?: 0L) + 1
        val l = Line(
            id = id,
            number = number.trim(),
            name = name.trim(),
            balance = 0.0,
            limit = if (limit > 0.0) limit else LIM
        )
        return state.copy(lines = state.lines + l)
    }

    fun editLine(state: State, lineId: Long, name: String, number: String, limit: Double): State =
        state.copy(
            lines = state.lines.map {
                if (it.id == lineId)
                    it.copy(
                        name = name.trim(),
                        number = number.trim(),
                        limit = if (limit > 0.0) limit else LIM
                    )
                else it
            }
        )

    fun deleteLine(state: State, lineId: Long): State =
        state.copy(lines = state.lines.filter { it.id != lineId })

    private fun digits(s: String): String = s.filter { it.isDigit() }

    /** One row of a pasted list, after the same reading the current app does. */
    class Row(val name: String, val number: String)

    /** "هيتضاف" / "رقم غير مقروء" / "مكرر في القائمة" / "موجود بالفعل · اتخطى" */
    class Plan(val name: String, val number: String, val status: String)

    private val arabicIndic = '\u0660'..'\u0669'
    private val persian = '\u06F0'..'\u06F9'

    /** Arabic-Indic and Persian digits read as Latin, as arDigits() does. */
    fun arDigits(t: String): String = t.map { c ->
        when (c) {
            in arabicIndic -> ('0' + (c - '\u0660'))
            in persian -> ('0' + (c - '\u06F0'))
            else -> c
        }
    }.joinToString("")

    /** The current app's number normaliser: +20 / 0020 / 20xxxxxxxxxx all become 01xxxxxxxxx. */
    fun numNorm(v: String): String {
        var d = v.filter { it.isDigit() || it == '+' }
        if (d.isEmpty()) return ""
        d = when {
            d.startsWith("0020") -> "0" + d.substring(4)
            d.startsWith("+20") -> "0" + d.substring(3)
            d.startsWith("20") && d.length == 12 -> "0" + d.substring(2)
            else -> d
        }
        if (!d.startsWith("0") && d.length == 10) d = "0" + d
        return d
    }

    private val glue = Regex("(\\d)[\\s\\-](\\d)")
    private val sep = Regex("[\\s,:\\t]+")

    /**
     * Reads a pasted list exactly like parseLineRows(): digits are glued back together, the token
     * carrying the longest run of 7+ digits is the number, the rest is the name, and a name row
     * followed by a number-only row are paired.
     */
    fun parseRows(text: String): List<Row> {
        val rows = ArrayList<Row>()
        arDigits(text).split("\n").forEach { raw ->
            var line = raw.replace("\r", "")
            repeat(3) { line = glue.replace(line, "$1$2") }
            line = line.trim()
            if (line.isEmpty()) return@forEach
            val toks = line.split(sep).filter { it.isNotEmpty() }
            if (toks.isEmpty()) return@forEach
            var best = -1
            var bestLen = -1
            toks.forEachIndexed { i, t ->
                val d = t.filter { it.isDigit() || it == '+' }
                if (d.length > bestLen) {
                    bestLen = d.length
                    best = i
                }
            }
            if (bestLen < 7) best = -1
            val num = if (best > -1) numNorm(toks[best]) else ""
            val name = (if (best > -1) toks.filterIndexed { i, _ -> i != best } else toks)
                .joinToString(" ")
                .trim(' ', ',', '-', ':')
            rows.add(Row(name, num))
        }
        // a name on one row, the number alone on the next
        val out = ArrayList<Row>(rows.size)
        var i = 0
        while (i < rows.size) {
            val r = rows[i]
            if (r.number.isEmpty() && r.name.isNotEmpty() && i + 1 < rows.size &&
                rows[i + 1].number.isNotEmpty() && rows[i + 1].name.isEmpty()
            ) {
                out.add(Row(r.name, rows[i + 1].number))
                i += 2
            } else {
                out.add(r)
                i++
            }
        }
        return out
    }

    /** What the import would do, row by row — the same four labels the current app shows. */
    fun importPlan(state: State, text: String): List<Plan> {
        val seen = HashSet<String>()
        val exist = state.lines.map { numNorm(it.number) }.toSet()
        return parseRows(text).map { r ->
            val st = when {
                r.number.filter { it.isDigit() }.length < 7 -> "bad"
                seen.contains(r.number) -> "dup"
                exist.contains(r.number) -> "skip"
                else -> "new"
            }
            if (st == "new" || st == "dup") seen.add(r.number)
            Plan(if (r.name.isNotEmpty()) r.name else r.number, r.number, st)
        }
    }

    /**
     * استيراد خطوط: every new row becomes a line with the 200,000 limit, a 0 balance and no usage;
     * a number he already has is skipped, as the current app skips it.
     */
    fun importLines(state: State, text: String): State {
        var out = state
        importPlan(state, text).filter { it.status == "new" }.forEach { r ->
            out = addLine(out, r.name, r.number)
        }
        return out
    }
}
