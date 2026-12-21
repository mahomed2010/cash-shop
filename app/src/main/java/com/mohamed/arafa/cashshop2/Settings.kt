package com.mohamed.arafa.cashshop2

/**
 * إعدادات المحل — same rules as the live app's settings sheet:
 *  - the shop name is saved trimmed and cannot be empty,
 *  - رأس المال only changes when a value is typed; empty means "leave it as it is",
 *  - a capital below zero is refused,
 *  - المظهر is either فاتح or غامق.
 */
object Settings {

    data class Result(val state: State?, val error: String?)

    const val EMPTY_SHOP = "اكتب اسم المحل."
    const val BAD_CAPITAL = "رأس المال لازم يكون رقم."
    const val NEGATIVE_CAPITAL = "رأس المال لازم يكون صفر أو أكبر."

    fun apply(state: State, shop: String, capitalText: String, dark: Boolean): Result {
        val name = shop.trim()
        if (name.isEmpty()) return Result(null, EMPTY_SHOP)

        val typed = capitalText.trim().replace(",", "")
        var capital = state.capital
        if (typed.isNotEmpty()) {
            val value = typed.toDoubleOrNull() ?: return Result(null, BAD_CAPITAL)
            if (value < 0) return Result(null, NEGATIVE_CAPITAL)
            capital = value
        }

        return Result(state.copy(shop = name, capital = capital, dark = dark), null)
    }
}
