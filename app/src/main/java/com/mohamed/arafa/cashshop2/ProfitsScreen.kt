package com.mohamed.arafa.cashshop2

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.util.Calendar

/** الأرباح — the profit screen, matching v53. */
@Composable
fun ProfitsScreen(
    state: State,
    onOpenDay: () -> Unit,
    onAddEntry: (String) -> Unit,   // "gave" | "took"
    onOpenEntry: (ProfitEntry) -> Unit,
    onOpenExpenses: () -> Unit = {},
    startArchived: Boolean = false,
    onArchive: (Set<Long>) -> Unit = {},
    onRestore: (Set<Long>) -> Unit = {},
    onRestoreAll: () -> Unit = {},
    onDelete: (Set<Long>) -> Unit = {},
    onShareReport: ((String) -> Unit)? = null
) {
    var archived by remember { mutableStateOf(startArchived) }
    var selectMode by remember { mutableStateOf(false) }
    var selected by remember { mutableStateOf(emptySet<Long>()) }
    var calOpen by remember { mutableStateOf(false) }
    var dayKey by remember { mutableStateOf<String?>(null) }
    var query by remember { mutableStateOf("") }
    var monthOffset by remember { mutableStateOf(0) }

    val today = Profit.dayKey(System.currentTimeMillis())
    val todayTotal = Profit.dayTotal(state, today)

    val all = state.profit.sortedByDescending { it.time }
    val visible = all.filter { it.archived == archived }
        .filter { dayKey == null || Profit.dayKey(it.time) == dayKey }
        .filter { e ->
            query.isBlank() ||
                e.note.contains(query, true) ||
                e.cat.contains(query, true) ||
                Fmt.num(e.amount).contains(query)
        }

    val gaveAll = Profit.gave(all)
    val tookAll = Profit.took(all)
    val month = remember(monthOffset) {
        val c = Calendar.getInstance()
        c.add(Calendar.MONTH, monthOffset)
        c
    }
    val monthPrefix = String.format(
        java.util.Locale.US, "%04d-%02d",
        month.get(Calendar.YEAR), month.get(Calendar.MONTH) + 1
    )
    val monthEntries = all.filter { Profit.dayKey(it.time).startsWith(monthPrefix) }
    val monthGave = Profit.gave(monthEntries)
    val monthTook = Profit.took(monthEntries)

    Column(modifier = Modifier.fillMaxSize()) {
    Surface(color = Palette.bg, modifier = Modifier.fillMaxWidth().weight(1f)) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = Dimens.screenPad, end = Dimens.screenPad, bottom = 96.dp)
        ) {
            item {
                ScreenTitle(
                    "الأرباح", "تسجيل يدوي", "المصاريف ›", onOpenExpenses,
                    onShare = onShareReport?.let { f -> { f(monthPrefix) } }
                )
            }

            item {
                DayCard(todayTotal) { onOpenDay() }
            }

            item {
                DateBar(
                    label = dayKey?.let { Profit.dayLabel(it) } ?: "كل الأيام",
                    open = calOpen
                ) {
                    calOpen = !calOpen
                }
            }

            if (calOpen) {
                item {
                    MonthCalendar(
                        month = month,
                        selected = dayKey,
                        today = today,
                        onPrev = { monthOffset -= 1 },
                        onNext = { monthOffset += 1 },
                        onPick = { k -> dayKey = if (dayKey == k) null else k }
                    )
                }
            }

            item {
                Tabs(archived) { archived = it }
            }

            item {
                MonthStrip(month, monthEntries.size, monthGave, monthTook)
            }

            item {
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    singleLine = true,
                    placeholder = { Text("بحث بالبند أو البيان أو المبلغ", fontFamily = Naskh, fontSize = 14.sp) },
                    textStyle = androidx.compose.ui.text.TextStyle(color = Palette.ink, fontFamily = Naskh, fontSize = 15.sp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 4.dp, bottom = 8.dp)
                )
            }

            item {
                TotalsCard(Profit.net(all), gaveAll, tookAll)
            }

            item {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 16.dp, bottom = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        if (archived) "الأرشيف (${Fmt.num(visible.size.toDouble())})"
                        else "معاملات (${Fmt.num(visible.size.toDouble())})",
                        fontFamily = Naskh,
                        fontWeight = FontWeight.Bold,
                        fontSize = 17.sp,
                        color = Palette.sky,
                        modifier = Modifier.weight(1f)
                    )
                    if (visible.isNotEmpty()) {
                        Text(
                            if (selectMode) "إلغاء التحديد" else "تحديد",
                            fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = Palette.sky,
                            modifier = Modifier.clickable {
                                selectMode = !selectMode
                                selected = emptySet()
                            }
                        )
                    }
                }
            }

            if (selectMode) {
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        if (archived) {
                            BigButton("استرجاع المحدد (${selected.size})", Palette.sky, Palette.card, Modifier.weight(1f)) {
                                if (selected.isNotEmpty()) {
                                    onRestore(selected)
                                    selected = emptySet()
                                    selectMode = false
                                }
                            }
                        } else {
                            BigButton("أرشفة المحدد (${selected.size})", Palette.sky, Palette.card, Modifier.weight(1f)) {
                                if (selected.isNotEmpty()) {
                                    onArchive(selected)
                                    selected = emptySet()
                                    selectMode = false
                                }
                            }
                        }
                        BigButton("حذف (${selected.size})", Palette.bad, Palette.card, Modifier.weight(0.7f)) {
                            if (selected.isNotEmpty()) {
                                onDelete(selected)
                                selected = emptySet()
                                selectMode = false
                            }
                        }
                    }
                }
                if (archived) {
                    item {
                        Text(
                            "استرجاع الكل",
                            fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = Palette.sky,
                            modifier = Modifier.padding(bottom = 8.dp).clickable {
                                onRestoreAll()
                                selectMode = false
                            }
                        )
                    }
                }
            }

            items(visible, key = { it.id }) { e ->
                ProfitRow(e, selectMode, e.id in selected) {
                    if (selectMode) {
                        selected = if (e.id in selected) selected - e.id else selected + e.id
                    } else {
                        onOpenEntry(e)
                    }
                }
                Box(Modifier.fillMaxWidth().height(1.dp).background(Palette.line))
            }

            if (visible.isEmpty()) {
                item {
                    Text(
                        "مفيش معاملات.",
                        fontFamily = Naskh,
                        fontSize = 15.sp,
                        color = Palette.mute,
                        modifier = Modifier.padding(vertical = 20.dp)
                    )
                }
            }
        }
    }

    // ربح / مصاريف at the bottom
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = Dimens.screenPad, vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        BigButton("ربح", Palette.ok.copy(alpha = 0.15f), Palette.ok, Modifier.weight(1f)) { onAddEntry("gave") }
        BigButton("مصاريف", Palette.bad.copy(alpha = 0.12f), Palette.bad, Modifier.weight(1f)) { onAddEntry("took") }
    }
    }
}

@Composable
fun ScreenTitle(
    title: String,
    sub: String,
    action: String? = null,
    onAction: (() -> Unit)? = null,
    onShare: (() -> Unit)? = null
) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(top = 10.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(title, fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 21.sp, color = Palette.sky)
            Text(sub, fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
        }
        if (action != null && onAction != null) {
            Text(
                action,
                fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.sky,
                modifier = Modifier.clickable(onClick = onAction)
            )
        }
        if (onShare != null) {
            Spacer(Modifier.width(10.dp))
            PdfButton(onShare)
        }
    }
}

@Composable
private fun DayCard(total: Double, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(Dimens.cardRadius))
            .background(Palette.card)
            .border(1.dp, Palette.sky, RoundedCornerShape(Dimens.cardRadius))
            .clickable(onClick = onClick)
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text("ربح اليوم", fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 17.sp, color = Palette.sky)
            Text(
                "سجّل سطور اليوم كلها في صفحة واحدة",
                fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute
            )
        }
        Text(
            Fmt.money(total),
            fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 20.sp, color = Palette.ok
        )
        Spacer(Modifier.width(6.dp))
        Text("›", fontFamily = CairoFigures, fontSize = 24.sp, color = Palette.sky)
    }
}

@Composable
private fun DateBar(label: String, open: Boolean, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 10.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text("▦", fontFamily = CairoFigures, fontSize = 16.sp, color = Palette.sky)
        Spacer(Modifier.width(10.dp))
        Text(label, fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.ink)
        Spacer(Modifier.weight(1f))
        Text(
            if (open) "إخفاء التقويم" else "إظهار التقويم",
            fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute
        )
    }
}

@Composable
private fun MonthCalendar(
    month: Calendar,
    selected: String?,
    today: String,
    onPrev: () -> Unit,
    onNext: () -> Unit,
    onPick: (String) -> Unit
) {
    val names = arrayOf(
        "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
        "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"
    )
    val y = month.get(Calendar.YEAR)
    val m = month.get(Calendar.MONTH)
    val days = month.getActualMaximum(Calendar.DAY_OF_MONTH)
    val firstDow = (month.clone() as Calendar).apply { set(Calendar.DAY_OF_MONTH, 1) }.get(Calendar.DAY_OF_WEEK) - 1

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 10.dp)
            .clip(RoundedCornerShape(Dimens.cardRadius))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(Dimens.cardRadius))
            .padding(14.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("‹", fontFamily = CairoFigures, fontSize = 22.sp, color = Palette.sky,
                modifier = Modifier.clickable(onClick = onPrev).padding(horizontal = 10.dp))
            Text(
                "${names[m]} $y",
                fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Palette.ink,
                modifier = Modifier.weight(1f), textAlign = androidx.compose.ui.text.style.TextAlign.Center
            )
            Text("›", fontFamily = CairoFigures, fontSize = 22.sp, color = Palette.sky,
                modifier = Modifier.clickable(onClick = onNext).padding(horizontal = 10.dp))
        }
        Spacer(Modifier.height(8.dp))
        val cells = ArrayList<String?>()
        for (i in 0 until firstDow) cells.add(null)
        for (d in 1..days) cells.add(String.format(java.util.Locale.US, "%04d-%02d-%02d", y, m + 1, d))
        var i = 0
        while (i < cells.size) {
            Row(modifier = Modifier.fillMaxWidth()) {
                for (c in 0 until 7) {
                    val key = if (i + c < cells.size) cells[i + c] else null
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .padding(2.dp)
                            .height(36.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(
                                when {
                                    key != null && key == selected -> Palette.sky
                                    key != null && key == today -> Palette.sky.copy(alpha = 0.10f)
                                    else -> Color.Transparent
                                }
                            )
                            .clickable(enabled = key != null) { key?.let(onPick) },
                        contentAlignment = Alignment.Center
                    ) {
                        if (key != null) {
                            Text(
                                key.substring(8).trimStart('0'),
                                fontFamily = CairoFigures,
                                fontSize = 14.sp,
                                fontWeight = if (key == selected || key == today) FontWeight.Bold else FontWeight.Normal,
                                color = if (key == selected) Color.White else Palette.ink
                            )
                        }
                    }
                }
                i += 7
            }
        }
    }
}

@Composable
private fun Tabs(archived: Boolean, onPick: (Boolean) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 10.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(12.dp))
            .padding(4.dp)
    ) {
        TabButton("الأرباح", !archived, Modifier.weight(1f)) { onPick(false) }
        TabButton("الأرشيف", archived, Modifier.weight(1f)) { onPick(true) }
    }
}

@Composable
private fun TabButton(text: String, on: Boolean, modifier: Modifier, onClick: () -> Unit) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(if (on) Palette.sky else Color.Transparent)
            .clickable(onClick = onClick)
            .padding(vertical = 11.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text, fontFamily = Naskh, fontSize = 15.sp,
            fontWeight = if (on) FontWeight.Bold else FontWeight.Normal,
            color = if (on) Color.White else Palette.ink
        )
    }
}

@Composable
private fun MonthStrip(month: Calendar, count: Int, gave: Double, took: Double) {
    val names = arrayOf(
        "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
        "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"
    )
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 10.dp)
            .clip(RoundedCornerShape(Dimens.cardRadius))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(Dimens.cardRadius))
            .padding(14.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                "الشهر ده · ${names[month.get(Calendar.MONTH)]} ${month.get(Calendar.YEAR)}",
                fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.sky,
                modifier = Modifier.weight(1f)
            )
            Text("$count معاملة", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
        }
        Spacer(Modifier.height(8.dp))
        Row(modifier = Modifier.fillMaxWidth()) {
            Stat("إجمالي الربح", gave, Palette.ok, Modifier.weight(1f))
            Stat("المصاريف", took, Palette.bad, Modifier.weight(1f))
            Stat("الصافي", gave - took, if (gave - took >= 0) Palette.ok else Palette.bad, Modifier.weight(1f))
        }
    }
}

@Composable
private fun Stat(label: String, value: Double, color: Color, modifier: Modifier) {
    Column(modifier = modifier) {
        Text(label, fontFamily = Naskh, fontSize = 12.sp, color = Palette.mute)
        Text(Fmt.money(value), fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = color)
    }
}

@Composable
private fun TotalsCard(net: Double, gave: Double, took: Double) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 8.dp)
            .clip(RoundedCornerShape(Dimens.cardRadius))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(Dimens.cardRadius))
            .padding(18.dp)
    ) {
        Text("إجمالي الأرباح", fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.sky)
        Text(
            Fmt.money(net),
            fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 34.sp,
            color = if (net >= 0) Palette.ok else Palette.bad
        )
        Spacer(Modifier.height(8.dp))
        Row(modifier = Modifier.fillMaxWidth()) {
            Row(modifier = Modifier.weight(1f)) {
                Text("ربح ", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
                Text(Fmt.money(gave), fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = Palette.ok)
            }
            Row(modifier = Modifier.weight(1f), horizontalArrangement = Arrangement.End) {
                Text("مصاريف ", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
                Text(Fmt.money(took), fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = Palette.bad)
            }
        }
    }
}

@Composable
private fun ProfitRow(e: ProfitEntry, selectMode: Boolean = false, checked: Boolean = false, onClick: () -> Unit) {
    val gave = e.kind == "gave"
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (selectMode) {
            Text(
                if (checked) "\u2611" else "\u2610",
                fontFamily = CairoFigures, fontSize = 20.sp, color = Palette.sky,
                modifier = Modifier.padding(end = 10.dp)
            )
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(Fmt.stamp(e.time), fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.ink)
            Text(
                (if (gave) "ربح" else "مصاريف") + (if (e.cat.isNotBlank()) " · " + e.cat else "") +
                    (if (e.note.isNotBlank()) " · " + e.note else ""),
                fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute
            )
        }
        Text(
            Fmt.money(e.amount),
            fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 17.sp,
            color = if (gave) Palette.ok else Palette.bad
        )
    }
}

@Composable
fun BigButton(text: String, bg: Color, fg: Color, modifier: Modifier, onClick: () -> Unit) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(bg)
            .clickable(onClick = onClick)
            .padding(vertical = 15.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(text, fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 17.sp, color = fg)
    }
}
