package com.mohamed.arafa.cashshop2

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val initial = Vault.load(this)
        Palette.apply(initial.dark)
        setContent {
            var state by remember { mutableStateOf(initial) }
            App(state, onChange = { next ->
                state = next
                Vault.save(this, next)
            })
        }
    }
}

const val TAB_HOME = "home"
const val TAB_CUSTOMERS = "cust"
const val TAB_LINES = "lines"
const val TAB_PROFITS = "profit"
const val TAB_MORE = "more"

@Composable
fun App(state: State, onChange: (State) -> Unit, startTab: String = TAB_HOME) {
    val now = System.currentTimeMillis()
    val ctx = LocalContext.current
    LaunchedEffect(state.dark) { Palette.apply(state.dark) }
    var tab by remember { mutableStateOf(startTab) }
    var openCustomer by remember { mutableStateOf<Customer?>(null) }
    var openLine by remember { mutableStateOf<Long?>(null) }
    var dayOpen by remember { mutableStateOf(false) }
    var entryKind by remember { mutableStateOf<String?>(null) }

    // الخطوط sheets
    var flow by remember { mutableStateOf<Pair<Long, Boolean>?>(null) }
    var menuLine by remember { mutableStateOf<Long?>(null) }
    var editLine by remember { mutableStateOf<Long?>(null) }
    var addingLine by remember { mutableStateOf(false) }
    var importing by remember { mutableStateOf(false) }
    var showArchive by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var reportsOpen by remember { mutableStateOf(false) }
    var settingsOpen by remember { mutableStateOf(false) }
    var profitsArchived by remember { mutableStateOf(false) }
    var periodScreen by remember { mutableStateOf<String?>(null) }
    var periodScope by remember { mutableStateOf<Pair<String, String>?>(null) }
    var openDay by remember { mutableStateOf<String?>(null) }
    var statementId by remember { mutableStateOf<Long?>(null) }
    var pdfReportsOpen by remember { mutableStateOf(false) }

    // المصاريف
    var expensesOpen by remember { mutableStateOf(false) }
    var addingExpense by remember { mutableStateOf(false) }
    var editExpense by remember { mutableStateOf<Long?>(null) }

    val anySheet = message != null || flow != null || menuLine != null || editLine != null || addingLine ||
        importing || addingExpense || editExpense != null || settingsOpen

    BackHandler(enabled = anySheet || openLine != null || openCustomer != null || dayOpen || entryKind != null || expensesOpen || reportsOpen || statementId != null || periodScreen != null || pdfReportsOpen) {
        when {
            message != null -> message = null
            flow != null -> flow = null
            menuLine != null -> menuLine = null
            editLine != null -> editLine = null
            addingLine -> addingLine = false
            importing -> importing = false
            addingExpense -> addingExpense = false
            editExpense != null -> editExpense = null
            entryKind != null -> entryKind = null
            statementId != null -> statementId = null
            pdfReportsOpen -> pdfReportsOpen = false
            reportsOpen -> reportsOpen = false
            settingsOpen -> settingsOpen = false
            dayOpen -> { dayOpen = false; openDay = null }
            periodScreen != null -> { if (periodScope != null) periodScope = null else periodScreen = null }
            openLine != null -> openLine = null
            expensesOpen -> expensesOpen = false
            else -> openCustomer = null
        }
    }

    Column(modifier = Modifier.fillMaxSize().background(Palette.bg)) {
        Box(modifier = Modifier.weight(1f)) {
            val c = openCustomer
            val kind = entryKind
            val lineId = openLine
            when {
                statementId != null -> StatementScreen(state, statementId!!) { statementId = null }
                reportsOpen -> ReportsScreen(state, onBack = { reportsOpen = false }, onOpen = { statementId = it.id })
                pdfReportsOpen -> ReportScreen(state) { pdfReportsOpen = false }
                periodScreen == "months" -> ProfitPeriodScreen(
                    title = "شهور",
                    sub = "إجمالي كل شهر وصافي كل شهر",
                    rows = ProfitLedger.months(state),
                    emptyText = "مفيش بيانات.",
                    onBack = { periodScreen = null },
                    onShare = { ReportShare.share(ctx, ProfitReport.months(state), "تقرير الأرباح بالشهور") }
                ) { r -> periodScope = "month" to r.key }
                periodScreen == "weeks" -> ProfitPeriodScreen(
                    title = "أسابيع",
                    sub = "إجمالي الأسبوع وصافي الأسبوع",
                    rows = ProfitLedger.weeks(state),
                    emptyText = "مفيش بيانات.",
                    onBack = { periodScreen = null },
                    onShare = { ReportShare.share(ctx, ProfitReport.weeks(state), "تقرير الأرباح بالأسابيع") }
                ) { r -> periodScope = "week" to r.key }
                periodScreen == "days" -> {
                    val sc = periodScope
                    val allDays = ProfitLedger.days(state)
                    val rows = if (sc == null) allDays else allDays.filter { row ->
                        if (sc.first == "month") {
                            row.key.startsWith(sc.second + "-")
                        } else {
                            val start = sc.second.toLongOrNull() ?: 0L
                            val t = Profit.dayStamp(row.key)
                            t >= start && t < start + 7L * 86_400_000L
                        }
                    }
                    val title = when {
                        sc == null -> "أيام"
                        sc.first == "month" -> ProfitLedger.monthLabel(sc.second)
                        else -> ProfitLedger.weekLabel(sc.second)
                    }
                    ProfitPeriodScreen(
                        title = title,
                        sub = "ربح وخصم وصافي كل يوم",
                        rows = rows,
                        emptyText = "مفيش بيانات.",
                        onBack = { if (periodScope != null) periodScope = null else periodScreen = null },
                        onShare = { ReportShare.share(ctx, ProfitReport.days(state), "تقرير الأرباح بالأيام") }
                    ) { r -> openDay = r.key; dayOpen = true }
                }
                periodScreen == "totals" -> TotalsScreen(
                    state,
                    onBack = { periodScreen = null },
                    onShare = { ReportShare.share(ctx, ProfitReport.totals(state), "الإجماليات") }
                )
                dayOpen -> DayScreen(
                    state = state,
                    initialDay = openDay ?: Profit.dayKey(System.currentTimeMillis()),
                    onBack = { dayOpen = false; openDay = null },
                    onShare = {
                        val key = openDay ?: Profit.dayKey(now)
                        ReportShare.share(ctx, ProfitReport.daySheet(state, key), "كشف يوم " + Profit.dayLabel(key))
                    },
                    onSetItems = { day, items ->
                        val days = state.days.toMutableMap()
                        days[day] = DayRec(items)
                        val withDays = state.copy(days = days)
                        onChange(withDays.copy(profit = Profit.syncDay(withDays, day)))
                    }
                )
                lineId != null -> LineScreen(
                    state = state,
                    lineId = lineId,
                    now = now,
                    onBack = { openLine = null },
                    onFlow = { isIn -> flow = Pair(lineId, isIn) },
                    onMenu = { menuLine = lineId }
                )
                expensesOpen -> ExpensesScreen(
                    state = state,
                    now = now,
                    onBack = { expensesOpen = false },
                    onAdd = { addingExpense = true },
                    onOpen = { e -> editExpense = e.id }
                )
                tab == TAB_HOME -> HomeScreen(
                    state = state,
                    now = now,
                    onLines = { tab = TAB_LINES; showArchive = false },
                    onCustomers = { tab = TAB_CUSTOMERS },
                    onProfits = { tab = TAB_PROFITS },
                    onExpenses = { expensesOpen = true },
                    onAddExpense = { addingExpense = true },
                    onReports = { reportsOpen = true }
                )
                settingsOpen -> SettingsScreen(
                    state = state,
                    version = "1.0-m7",
                    onBack = { settingsOpen = false },
                    onSave = { next -> onChange(next); settingsOpen = false }
                )
                tab == TAB_MORE -> MoreScreen(
                    version = "1.0-m7",
                    archivedCount = state.profit.count { it.archived },
                    onPick = { key ->
                        when (key) {
                            "expcats" -> expensesOpen = true
                            "reports" -> reportsOpen = true
                            "settings" -> settingsOpen = true
                            "arch" -> { profitsArchived = true; tab = TAB_PROFITS }
                            "months" -> { periodScope = null; periodScreen = "months" }
                            "weeks" -> { periodScope = null; periodScreen = "weeks" }
                            "days" -> { periodScope = null; periodScreen = "days" }
                            "totals" -> { periodScope = null; periodScreen = "totals" }
                            "profitrep" -> pdfReportsOpen = true
                        }
                    }
                )
                c != null -> CustomerScreen(c) { openCustomer = null }
                tab == TAB_CUSTOMERS -> CustomersScreen(state) { openCustomer = it }
                tab == TAB_LINES -> LinesScreen(
                    state = state,
                    now = now,
                    showArchive = showArchive,
                    onOpen = { openLine = it.id },
                    onFlow = { l, isIn -> flow = Pair(l.id, isIn) },
                    onMenu = { menuLine = it.id },
                    onAdd = { addingLine = true },
                    onImport = { importing = true },
                    onArchiveToggle = { showArchive = !showArchive },
                    onRestore = { l -> onChange(Lines.restore(state, l.id)) },
                    onRestoreAll = { onChange(Lines.restoreAll(state)) }
                )
                else -> ProfitsScreen(
                    state = state,
                    onOpenDay = { dayOpen = true },
                    onAddEntry = { entryKind = it },
                    onOpenEntry = { },
                    onOpenExpenses = { expensesOpen = true },
                    startArchived = profitsArchived,
                    onArchive = { ids -> onChange(Profit.setArchived(state, ids, true)) },
                    onRestore = { ids -> onChange(Profit.setArchived(state, ids, false)) },
                    onRestoreAll = { onChange(Profit.restoreAll(state)) },
                    onDelete = { ids -> onChange(Profit.delete(state, ids)) },
                    onShareReport = { key ->
                        ReportShare.share(ctx, ProfitReport.month(state, key), "تقرير أرباح " + ProfitLedger.monthLabel(key))
                    }
                )
            }

            if (kind != null) {
                EntrySheet(
                    kind = kind,
                    onDismiss = { entryKind = null },
                    onSave = { amount, cat, note ->
                        val entry = ProfitEntry(
                            id = System.currentTimeMillis(),
                            kind = kind,
                            amount = amount,
                            note = note,
                            cat = cat,
                            time = System.currentTimeMillis(),
                            archived = false,
                            day = ""
                        )
                        onChange(state.copy(profit = (state.profit + entry).sortedByDescending { it.time }))
                        entryKind = null
                    }
                )
            }

            // دخول / خروج
            val f = flow
            if (f != null) {
                val l = state.lines.firstOrNull { it.id == f.first }
                if (l != null) {
                    FlowSheet(l, f.second, now, onDismiss = { flow = null }, onSave = { amount, note ->
                        val res = Lines.flow(state, l.id, f.second, amount, note)
                        val next = res.state
                        if (next == null) message = res.error else {
                            onChange(next)
                            flow = null
                        }
                    })
                }
            }

            // ⚙
            val ml = menuLine
            if (ml != null) {
                val l = state.lines.firstOrNull { it.id == ml }
                if (l != null) {
                    LineMenuSheet(
                        line = l,
                        onDismiss = { menuLine = null },
                        onEdit = { menuLine = null; editLine = l.id },
                        onArchive = {
                            menuLine = null
                            onChange(if (l.archived) Lines.restore(state, l.id) else Lines.archive(state, l.id))
                            if (openLine == l.id) openLine = null
                        },
                        onDelete = {
                            menuLine = null
                            onChange(Lines.deleteLine(state, l.id))
                            if (openLine == l.id) openLine = null
                        }
                    )
                }
            }

            if (addingLine) {
                LineEditSheet(null, onDismiss = { addingLine = false }, onSave = { name, number, limit ->
                    onChange(Lines.addLine(state, name, number, limit))
                    addingLine = false
                })
            }

            val el = editLine
            if (el != null) {
                val l = state.lines.firstOrNull { it.id == el }
                if (l != null) {
                    LineEditSheet(l, onDismiss = { editLine = null }, onSave = { name, number, limit ->
                        onChange(Lines.editLine(state, l.id, name, number, limit))
                        editLine = null
                    })
                }
            }

            if (importing) {
                LineImportSheet(state, onDismiss = { importing = false }, onSave = { text ->
                    onChange(Lines.importLines(state, text))
                    importing = false
                })
            }

            if (addingExpense) {
                ExpenseSheet(
                    existing = null,
                    onDismiss = { addingExpense = false },
                    onSave = { name, amount, cat ->
                        val r = Expenses.add(state, name, amount, cat)
                        val next = r.state
                        if (next == null) {
                            message = r.error
                        } else {
                            onChange(next)
                            addingExpense = false
                            if (r.warning != null) message = r.warning
                        }
                    }
                )
            }

            val ee = editExpense
            if (ee != null) {
                val e = state.expenses.firstOrNull { it.id == ee }
                if (e != null) {
                    ExpenseSheet(
                        existing = e,
                        onDismiss = { editExpense = null },
                        onSave = { name, amount, cat ->
                            val r = Expenses.edit(state, e.id, name, amount, cat)
                            val next = r.state
                            if (next == null) {
                                message = r.error
                            } else {
                                onChange(next)
                                editExpense = null
                                if (r.warning != null) message = r.warning
                            }
                        },
                        onDelete = {
                            onChange(Expenses.delete(state, e.id))
                            editExpense = null
                        }
                    )
                }
            }

            val msg = message
            if (msg != null) MessageDialog(msg) { message = null }
        }

        BottomBar(tab) { tab = it; openCustomer = null; openLine = null; dayOpen = false; showArchive = false; expensesOpen = false; if (it != TAB_PROFITS) profitsArchived = false }
    }
}

@Composable
private fun BottomBar(tab: String, onPick: (String) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(Palette.card)
            .padding(vertical = 6.dp)
    ) {
        BarItem("الرئيسية", tab == TAB_HOME, Modifier.weight(1f), Icons.Filled.Home) { onPick(TAB_HOME) }
        BarItem("عملاء", tab == TAB_CUSTOMERS, Modifier.weight(1f), Icons.Filled.Person) { onPick(TAB_CUSTOMERS) }
        BarItem("الخطوط", tab == TAB_LINES, Modifier.weight(1f), Icons.Filled.Phone) { onPick(TAB_LINES) }
        BarItem("المزيد", tab == TAB_MORE, Modifier.weight(1f), Icons.Filled.MoreVert) { onPick(TAB_MORE) }
    }
}

@Composable
private fun BarItem(
    text: String,
    on: Boolean,
    modifier: Modifier,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    onClick: () -> Unit
) {
    val tint = if (on) Palette.sky else Palette.mute
    Column(
        modifier = modifier.clickable(onClick = onClick).padding(vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Icon(icon, contentDescription = text, tint = tint, modifier = Modifier.size(22.dp))
        Spacer(Modifier.height(3.dp))
        Text(
            text,
            fontFamily = Naskh,
            fontWeight = if (on) FontWeight.Bold else FontWeight.Normal,
            fontSize = 12.sp,
            color = tint
        )
    }
}
