package com.mohamed.arafa.cashshop2

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import org.junit.Rule
import org.junit.Test

class PaparazziTest {

    @get:Rule
    val paparazzi = Paparazzi(
        deviceConfig = DeviceConfig.PIXEL_5.copy(softButtons = false),
        theme = "android:Theme.Material.Light.NoActionBar"
    )

    private fun seed(): State {
        val raw = javaClass.classLoader!!.getResourceAsStream("seed.json")!!.bufferedReader().readText()
        return Json.parse(raw)
    }

    /** The seed with this month's usage filled in, so the bars and the warning are real. */
    private fun linesState(now: Long): State {
        val s = seed()
        val used = listOf(28_000.0, 56_000.0, 84_000.0, 112_000.0, 170_000.0, 185_000.0)
        val key = Lines.monthKey(now)
        return s.copy(lines = s.lines.mapIndexed { i, l -> l.copy(monthKey = key, monthIn = used[i % used.size]) })
    }

    @Test
    fun customers() {
        val state = seed()
        paparazzi.snapshot(name = "m2-customers") { App(state, {}, TAB_CUSTOMERS) }
    }

    @Test
    fun customer() {
        val state = seed()
        val c = state.customers.first { it.id == 3L }
        paparazzi.snapshot(name = "m2-customer") { CustomerScreen(c) {} }
    }

    @Test
    fun profits() {
        val state = seed()
        paparazzi.snapshot(name = "m2-profits") { ProfitsScreen(state, {}, {}, {}) }
    }

    @Test
    fun day() {
        val state = seed()
        paparazzi.snapshot(name = "m2-day") { DayScreen(state, "2026-12-20", {}, { _, _ -> }) }
    }

    @Test
    fun expenseSheet() {
        paparazzi.snapshot(name = "m2-expense") { EntrySheet("took", {}, { _, _, _ -> }) }
    }

    @Test
    fun linesTab() {
        val now = System.currentTimeMillis()
        val state = linesState(now)
        paparazzi.snapshot(name = "m2-lines") { App(state, {}, TAB_LINES) }
    }

    @Test
    fun linesArchive() {
        val now = System.currentTimeMillis()
        val state = Lines.archive(linesState(now), 6L, now)
        paparazzi.snapshot(name = "m2-lines-archive") {
            LinesScreen(state, now, true, {}, { _, _ -> }, {}, {}, {}, {}, {}, {})
        }
    }

    @Test
    fun lineScreen() {
        val now = System.currentTimeMillis()
        val state = linesState(now)
        paparazzi.snapshot(name = "m2-line") { LineScreen(state, 6L, now, {}, {}, {}) }
    }

    @Test
    fun lineInSheet() {
        val now = System.currentTimeMillis()
        val state = linesState(now)
        paparazzi.snapshot(name = "m2-line-in") {
            FlowSheet(state.lines.first { it.id == 6L }, true, now, {}, { _, _ -> })
        }
    }

    @Test
    fun home() {
        val now = System.currentTimeMillis()
        paparazzi.snapshot(name = "m4-home") { App(linesState(now), {}, TAB_HOME) }
    }

    @Test
    fun more() {
        paparazzi.snapshot(name = "m4-more") { App(seed(), {}, TAB_MORE) }
    }

    @Test
    fun expensesScreen() {
        val state = seed()
        val now = System.currentTimeMillis()
        paparazzi.snapshot(name = "m3-expenses") { ExpensesScreen(state, now, {}, {}, {}) }
    }

    @Test
    fun expenseEditSheet() {
        val state = seed()
        val e = state.expenses.first()
        paparazzi.snapshot(name = "m3-expense-edit") { ExpenseSheet(e, {}, { _, _, _ -> }, {}) }
    }

    @Test
    fun profitsTab() {
        val state = seed()
        paparazzi.snapshot(name = "m3-profits") { App(state, {}, TAB_PROFITS) }
    }

    @Test
    fun importSheet() {
        val state = seed()
        paparazzi.snapshot(name = "m2-lines-import") { LineImportSheet(state, {}, {}) }
    }

    /** A statement long enough to spill onto a second page, so both layouts are seen. */
    private fun statementState(): State {
        val s = seed()
        val c = s.customers.first { it.id == 3L }
        val amounts = listOf(40000.0, 12750.0, 15000.0, 48000.0, 47900.0, 25000.0, 30000.0, 59500.0, 6500.0)
        val entries = (0 until 60).map { i ->
            Tx(
                id = 9000L + i,
                kind = if (i % 2 == 0) "gave" else "took",
                amount = amounts[i % amounts.size],
                note = if (i % 2 == 0) listOf("دفعة", "شغل", "تحويل")[i % 3] else "سداد",
                time = 1_790_000_000_000L + i * 3L * 86_400_000L,
                archived = false,
                corr = false
            )
        }
        val customer = c.copy(name = "محمد نادي", phone = "0100 123 4567", entries = entries)
        return s.copy(customers = s.customers.map { if (it.id == c.id) customer else it })
    }

    @Test
    fun statementPageOne() {
        val st = statementState()
        val c = st.customers.first { it.id == 3L }
        val statement = StatementBuilder.build(st, c, 1_790_500_000_000L)
        paparazzi.snapshot(name = "m5-statement-1") {
            androidx.compose.foundation.Canvas(Modifier.fillMaxSize()) {
                val k = size.width / StatementDraw.PAGE_W
                scale(k, k, pivot = androidx.compose.ui.geometry.Offset.Zero) {
                    drawIntoCanvas { cv -> StatementDraw.draw(cv.nativeCanvas, 0, 2, statement) }
                }
            }
        }
    }

    @Test
    fun statementPageTwo() {
        val st = statementState()
        val c = st.customers.first { it.id == 3L }
        val statement = StatementBuilder.build(st, c, 1_790_500_000_000L)
        paparazzi.snapshot(name = "m5-statement-2") {
            androidx.compose.foundation.Canvas(Modifier.fillMaxSize()) {
                val k = size.width / StatementDraw.PAGE_W
                scale(k, k, pivot = androidx.compose.ui.geometry.Offset.Zero) {
                    drawIntoCanvas { cv -> StatementDraw.draw(cv.nativeCanvas, 1, 2, statement) }
                }
            }
        }
    }

    @Test
    fun reportsList() {
        val st = statementState()
        paparazzi.snapshot(name = "m5-reports") { ReportsScreen(st, onBack = {}, onOpen = {}) }
    }

    @Test
    fun statementScreen() {
        val st = statementState()
        paparazzi.snapshot(name = "m5-statement-screen") { StatementScreen(st, 3L, onBack = {}) }
    }

    @Test
    fun monthsM9() {
        val st = seed()
        paparazzi.snapshot(name = "m9-months") {
            ProfitPeriodScreen("شهور", "إجمالي كل شهر وصافي كل شهر", ProfitLedger.months(st), "مفيش بيانات.", {}) {}
        }
    }

    @Test
    fun weeksM9() {
        val st = seed()
        paparazzi.snapshot(name = "m9-weeks") {
            ProfitPeriodScreen("أسابيع", "إجمالي الأسبوع وصافي الأسبوع", ProfitLedger.weeks(st), "مفيش بيانات.", {}) {}
        }
    }

    @Test
    fun daysM9() {
        val st = seed()
        paparazzi.snapshot(name = "m9-days") {
            ProfitPeriodScreen("أيام", "ربح وخصم وصافي كل يوم", ProfitLedger.days(st), "مفيش بيانات.", {}) {}
        }
    }

    @Test
    fun totalsM9() {
        val st = seed()
        val one = st.profit.firstOrNull()
        val withArchive = if (one != null) Profit.setArchived(st, setOf(one.id), true) else st
        paparazzi.snapshot(name = "m9-totals") { TotalsScreen(withArchive, onBack = {}) }
    }

    @Test
    fun totalsWithPdfM10() {
        val st = seed()
        paparazzi.snapshot(name = "m10-totals-pdf") { TotalsScreen(st, onBack = {}, onShare = {}) }
    }

    @Test
    fun profitsWithPdfM10() {
        val st = seed()
        paparazzi.snapshot(name = "m10-profits-pdf") { ProfitsScreen(st, {}, {}, {}, {}, onShareReport = {}) }
    }

    @Test
    fun dayWithPdfM10() {
        val st = seed()
        paparazzi.snapshot(name = "m10-day-pdf") { DayScreen(st, "2026-12-20", {}, { _, _ -> }, onShare = {}) }
    }

    @Test
    fun reportListM10() {
        val st = seed()
        paparazzi.snapshot(name = "m10-reports") { ReportScreen(st) {} }
    }

    @Test
    fun profitsArchiveM8() {
        val st = seed()
        val one = st.profit.firstOrNull()
        val arch = if (one != null) Profit.setArchived(st, setOf(one.id), true) else st
        paparazzi.snapshot(name = "m8-profits-archive") {
            ProfitsScreen(arch, {}, {}, {}, {}, startArchived = true)
        }
    }

    @Test
    fun moreM7() {
        paparazzi.snapshot(name = "m7-more") { App(seed(), {}, TAB_MORE) }
    }

    @Test
    fun homeDark() {
        val now = System.currentTimeMillis()
        Palette.apply(true)
        try {
            paparazzi.snapshot(name = "m7-home-dark") { App(linesState(now).copy(dark = true), {}, TAB_HOME) }
        } finally {
            Palette.apply(false)
        }
    }

    @Test
    fun moreM7Scrolled() {
        paparazzi.snapshot(name = "m7-more-scrolled") {
            MoreScreen("1.0-m7", seed().profit.count { it.archived }, {}, initialScroll = 700)
        }
    }

    @Test
    fun moreM7Dark() {
        Palette.apply(true)
        try {
            paparazzi.snapshot(name = "m7-more-dark") { App(seed().copy(dark = true), {}, TAB_MORE) }
        } finally {
            Palette.apply(false)
        }
    }

    @Test
    fun settingsLight() {
        Palette.apply(false)
        paparazzi.snapshot(name = "m7-settings-light") { SettingsScreen(seed(), "1.0-m7", {}, {}) }
    }

    @Test
    fun settingsDark() {
        Palette.apply(true)
        try {
            paparazzi.snapshot(name = "m7-settings-dark") { SettingsScreen(seed().copy(dark = true), "1.0-m7", {}, {}) }
        } finally {
            Palette.apply(false)
        }
    }
}
