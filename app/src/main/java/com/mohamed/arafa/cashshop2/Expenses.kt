package com.mohamed.arafa.cashshop2

import java.util.Calendar

/**
 * المصاريف — the expenses screen's numbers and rules, the same ones the current app uses:
 * the total for today, the total for this month, the count in his own words, and the v66 guard
 * (a negative computed cash warns and saves; cash that is zero or positive but short refuses).
 */
object Expenses {

    class Save(val state: State? = null, val error: String? = null, val warning: String? = null)

    fun catOf(e: Expense): String = if (e.cat.isBlank()) "حر" else e.cat

    private fun isSameDay(a: Long, b: Long): Boolean {
        val ca = Calendar.getInstance().apply { timeInMillis = a }
        val cb = Calendar.getInstance().apply { timeInMillis = b }
        return ca.get(Calendar.YEAR) == cb.get(Calendar.YEAR) &&
            ca.get(Calendar.DAY_OF_YEAR) == cb.get(Calendar.DAY_OF_YEAR)
    }

    private fun isSameMonth(a: Long, b: Long): Boolean {
        val ca = Calendar.getInstance().apply { timeInMillis = a }
        val cb = Calendar.getInstance().apply { timeInMillis = b }
        return ca.get(Calendar.YEAR) == cb.get(Calendar.YEAR) &&
            ca.get(Calendar.MONTH) == cb.get(Calendar.MONTH)
    }

    fun today(state: State, now: Long = System.currentTimeMillis()): Double =
        state.expenses.filter { isSameDay(it.time, now) }.sumOf { it.amount }

    fun todayCount(state: State, now: Long = System.currentTimeMillis()): Int =
        state.expenses.count { isSameDay(it.time, now) }

    fun monthTotal(state: State, now: Long = System.currentTimeMillis()): Double =
        state.expenses.filter { isSameMonth(it.time, now) }.sumOf { it.amount }

    fun monthCount(state: State, now: Long = System.currentTimeMillis()): Int =
        state.expenses.count { isSameMonth(it.time, now) }

    /** «مفيش مصاريف النهاردة» / «مصروف واحد» / «مصروفين» / «N مصاريف» / «N مصروف» */
    fun countWord(n: Int): String = when {
        n == 0 -> "مفيش مصاريف النهاردة"
        n == 1 -> "مصروف واحد"
        n == 2 -> "مصروفين"
        n <= 10 -> n.toString() + " مصاريف"
        else -> n.toString() + " مصروف"
    }

    /** Most recent first, as the current app lists them. */
    fun sorted(state: State): List<Expense> = state.expenses.sortedByDescending { it.time }

    fun add(
        state: State,
        name: String,
        amount: Double,
        cat: String,
        now: Long = System.currentTimeMillis()
    ): Save {
        if (name.isBlank() || !(amount > 0.0)) return Save(error = "اكتب البيان والمبلغ.")
        val cash = Lines.cashNow(state)
        val negative = cash < 0.0
        if (!negative && cash < amount) return Save(error = "النقدية المحسوبة مش كفاية.")

        val id = (state.expenses.maxOfOrNull { it.id } ?: 0L) + 1
        val e = Expense(id = id, name = name.trim(), amount = amount, time = now, cat = cat.ifBlank { "حر" })
        val next = state.copy(expenses = (state.expenses + e).sortedByDescending { it.time })
        val warning = if (negative) {
            "النقدية المحسوبة بالسالب (" + Fmt.money(Lines.cashNow(next)) + ") — المصروف اتسجل"
        } else null
        return Save(state = next, warning = warning)
    }

    fun edit(
        state: State,
        id: Long,
        name: String,
        amount: Double,
        cat: String
    ): Save {
        val old = state.expenses.firstOrNull { it.id == id } ?: return Save(error = "المصروف مش موجود.")
        if (name.isBlank() || !(amount > 0.0)) return Save(error = "اكتب البيان والمبلغ.")
        val cash = Lines.cashNow(state)
        val negative = cash < 0.0
        // the old amount is already out of the computed cash, so only the increase is checked
        if (amount > old.amount && !negative && cash - (amount - old.amount) < 0.0) {
            return Save(error = "النقدية المحسوبة مش كفاية.")
        }
        val next = state.copy(
            expenses = state.expenses
                .map { if (it.id == id) it.copy(name = name.trim(), amount = amount, cat = cat.ifBlank { "حر" }) else it }
                .sortedByDescending { it.time }
        )
        val warning = if (negative && amount > old.amount) {
            "النقدية المحسوبة بالسالب (" + Fmt.money(Lines.cashNow(next)) + ") — المصروف اتسجل"
        } else null
        return Save(state = next, warning = warning)
    }

    fun delete(state: State, id: Long): State =
        state.copy(expenses = state.expenses.filter { it.id != id })
}
