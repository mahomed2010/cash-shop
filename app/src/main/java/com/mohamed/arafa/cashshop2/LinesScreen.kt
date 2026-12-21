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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** الخطوط — the list screen, laid out like the current app's lines page. */
@Composable
fun LinesScreen(
    state: State,
    now: Long,
    showArchive: Boolean,
    onOpen: (Line) -> Unit,
    onFlow: (Line, Boolean) -> Unit,
    onMenu: (Line) -> Unit,
    onAdd: () -> Unit,
    onImport: () -> Unit,
    onArchiveToggle: () -> Unit,
    onRestore: (Line) -> Unit,
    onRestoreAll: () -> Unit
) {
    val active = remember(state) { Lines.sortForList(Lines.active(state)) }
    val archived = remember(state) { Lines.archived(state) }
    val warn = remember(state, now) { Lines.warnings(state, now) }

    Surface(color = Palette.bg, modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            LinesHeader(showArchive, onAdd, onImport, onArchiveToggle)
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = Dimens.screenPad, end = Dimens.screenPad, bottom = 24.dp)
            ) {
                if (showArchive) {
                    item { ArchiveSummary(state, now) }
                    if (archived.isEmpty()) {
                        item { EmptyBox("الأرشيف فاضي.") }
                    }
                    items(archived, key = { it.id }) { l ->
                        ArchiveCard(l, now, onRestore = { onRestore(l) })
                    }
                    if (archived.isNotEmpty()) {
                        item {
                            Spacer(Modifier.height(10.dp))
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .border(1.dp, Palette.sky, RoundedCornerShape(12.dp))
                                    .clickable(onClick = onRestoreAll)
                                    .padding(vertical = 12.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Text("استرجاع الكل", fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.sky)
                            }
                        }
                    }
                } else {
                    item { LinesSummary(state, now) }
                    if (warn.isNotEmpty()) item { WarnBanner(warn, now) }
                    if (active.isEmpty()) {
                        item { EmptyBox("مفيش خطوط. اضغط + خط.") }
                    }
                    items(active, key = { it.id }) { l ->
                        LineCard(l, now, onOpen = { onOpen(l) }, onFlow = { isIn -> onFlow(l, isIn) }, onMenu = { onMenu(l) })
                    }
                }
            }
        }
    }
}

@Composable
private fun LinesHeader(showArchive: Boolean, onAdd: () -> Unit, onImport: () -> Unit, onArchiveToggle: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = Dimens.screenPad, end = Dimens.screenPad, top = 18.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                if (showArchive) "أرشيف الخطوط" else "الخطوط",
                fontFamily = Naskh,
                fontWeight = FontWeight.Bold,
                fontSize = 26.sp,
                color = Palette.ink,
                modifier = Modifier.padding(top = 4.dp)
            )
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            HeadAction("استيراد", onImport)
            Spacer(Modifier.width(14.dp))
            HeadAction(if (showArchive) "رجوع" else "الأرشيف", onArchiveToggle)
            if (!showArchive) {
                Spacer(Modifier.width(14.dp))
                HeadAction("+ خط", onAdd, Palette.ok)
            }
        }
    }
}

@Composable
private fun HeadAction(text: String, onClick: () -> Unit, color: Color = Palette.sky) {
    Text(
        text,
        fontFamily = Naskh,
        fontWeight = FontWeight.Bold,
        fontSize = 15.sp,
        color = color,
        modifier = Modifier.clickable(onClick = onClick)
    )
}

@Composable
private fun LinesSummary(state: State, now: Long) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(Dimens.cardRadius))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(Dimens.cardRadius))
            .padding(18.dp)
    ) {
        Text("أرصدة الخطوط", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
        Text(
            Fmt.money(Lines.lineSum(state)),
            fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 30.sp,
            color = Palette.ok, maxLines = 1
        )
        Spacer(Modifier.height(12.dp))
        Row(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.weight(1f)) {
                Text("الداخل الشهر ده", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
                Text(
                    Fmt.money(Lines.monthTotal(state, now)),
                    fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 17.sp, color = Palette.ink
                )
            }
            Column(modifier = Modifier.weight(1f)) {
                Text("المتبقي من الحد", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
                Text(
                    Fmt.money(Lines.remainingTotal(state, now)),
                    fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 17.sp, color = Palette.ink
                )
            }
        }
    }
    Spacer(Modifier.height(12.dp))
}

@Composable
private fun WarnBanner(warn: List<Line>, now: Long) {
    val red = warn.any { Lines.remaining(it, now) <= 15_000.0 }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(if (red) Palette.bad.copy(alpha = 0.14f) else Color(0xFFFFF4D6))
            .padding(14.dp)
    ) {
        Text(
            if (warn.size > 1) "تنبيه: خطوط قربت من الحد الشهري" else "تنبيه: خط قرب من الحد الشهري",
            fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp,
            color = if (red) Palette.bad else Color(0xFF8A6100)
        )
        warn.forEach { l ->
            Row(modifier = Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    l.name.ifBlank { l.number },
                    fontFamily = Naskh, fontSize = 14.sp, color = Palette.ink, modifier = Modifier.weight(1f)
                )
                val r = Lines.remaining(l, now)
                Text(
                    if (r <= 0.0) "وصل للحد" else "باقي " + Fmt.num(r),
                    fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 14.sp,
                    color = if (r <= 0.0) Palette.bad else Palette.ink
                )
            }
        }
    }
    Spacer(Modifier.height(12.dp))
}

@Composable
private fun LineCard(l: Line, now: Long, onOpen: () -> Unit, onFlow: (Boolean) -> Unit, onMenu: () -> Unit) {
    val mi = Lines.monthIn(l, now)
    val lim = Lines.limOf(l)
    val pct = Lines.percent(l, now)
    val rem = Lines.remaining(l, now)
    val barColor = if (pct >= 100) Palette.bad else if (pct >= 80) Color(0xFFE8A317) else Palette.ok

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 12.dp)
            .clip(RoundedCornerShape(Dimens.cardRadius))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(Dimens.cardRadius))
            .clickable(onClick = onOpen)
            .padding(16.dp)
    ) {
        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
            Column(modifier = Modifier.weight(1f)) {
                Text(l.name.ifBlank { l.number }, fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 18.sp, color = Palette.ink)
                Text("فودافون كاش · " + l.number, fontFamily = CairoFigures, fontSize = 13.sp, color = Palette.mute)
            }
            Text(
                Fmt.num(l.balance),
                fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 28.sp,
                color = Palette.ok, maxLines = 1
            )
        }
        Spacer(Modifier.height(10.dp))
        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                "الداخل الشهر ده " + Fmt.num(mi) + " من " + Fmt.num(lim),
                fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute, modifier = Modifier.weight(1f)
            )
            Text(
                "$pct%",
                fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 13.sp,
                color = if (pct >= 100) Palette.bad else if (pct >= 80) Color(0xFFB7791F) else Palette.ink
            )
        }
        Spacer(Modifier.height(6.dp))
        Box(modifier = Modifier.fillMaxWidth().height(10.dp).clip(RoundedCornerShape(5.dp)).background(Palette.line)) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(pct / 100f)
                    .height(10.dp)
                    .clip(RoundedCornerShape(5.dp))
                    .background(barColor)
            )
        }
        Spacer(Modifier.height(6.dp))
        Text("باقي من الحد: " + Fmt.num(rem), fontFamily = Naskh, fontSize = 13.sp, color = Palette.ink)
        if (pct >= 80) {
            Spacer(Modifier.height(8.dp))
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (pct >= 100) Palette.bad.copy(alpha = 0.12f) else Color(0xFFFFF4D6))
                    .padding(12.dp)
            ) {
                Text(
                    if (pct >= 100) "الخط وصل للحد الشهري" else "الداخل الشهر ده قرّب من الحد: باقي " + Fmt.num(rem),
                    fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 13.sp,
                    color = if (pct >= 100) Palette.bad else Color(0xFF8A6100)
                )
            }
        }
        Spacer(Modifier.height(12.dp))
        Row(modifier = Modifier.fillMaxWidth()) {
            FlowButton("دخول", Palette.ok, Palette.ok.copy(alpha = 0.16f), Modifier.weight(1f)) { onFlow(true) }
            Spacer(Modifier.width(8.dp))
            FlowButton("خروج", Palette.bad, Palette.bad.copy(alpha = 0.14f), Modifier.weight(1f)) { onFlow(false) }
            Spacer(Modifier.width(8.dp))
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(14.dp))
                    .border(1.dp, Palette.line, RoundedCornerShape(14.dp))
                    .clickable(onClick = onMenu)
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                contentAlignment = Alignment.Center
            ) {
                Text("⚙", fontFamily = CairoFigures, fontSize = 16.sp, color = Palette.sky)
            }
        }
    }
}

@Composable
private fun FlowButton(text: String, fg: Color, bg: Color, modifier: Modifier, onClick: () -> Unit) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(bg)
            .clickable(onClick = onClick)
            .padding(vertical = 14.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(text, fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = fg)
    }
}

@Composable
private fun ArchiveSummary(state: State, now: Long) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(Dimens.cardRadius))
            .background(Palette.card)
            .border(1.dp, Palette.sky, RoundedCornerShape(Dimens.cardRadius))
            .padding(18.dp)
    ) {
        Text("رصيد الأرشيف", fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.sky)
        Text(
            Fmt.num(Lines.archiveUsed(state, now)),
            fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 30.sp, color = Palette.ink
        )
        Text(
            Lines.archived(state).size.toString() + " خط · الأرصدة وقت الأرشفة " + Fmt.num(Lines.archiveBal(state)),
            fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute
        )
    }
    Spacer(Modifier.height(12.dp))
}

@Composable
private fun ArchiveCard(l: Line, now: Long, onRestore: () -> Unit) {
    val used = l.archUsed ?: Lines.monthIn(l, now)
    val bal = l.archBal ?: l.balance
    val lim = Lines.limOf(l)
    val pct = if (lim > 0) Math.min(100, Math.round(used / lim * 100.0).toInt()) else 0

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 12.dp)
            .clip(RoundedCornerShape(Dimens.cardRadius))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(Dimens.cardRadius))
            .padding(16.dp)
    ) {
        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
            Column(modifier = Modifier.weight(1f)) {
                Text(l.name.ifBlank { l.number }, fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 18.sp, color = Palette.ink)
                Text("فودافون كاش · " + l.number, fontFamily = CairoFigures, fontSize = 13.sp, color = Palette.mute)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text("الرصيد وقت الأرشفة", fontFamily = Naskh, fontSize = 12.sp, color = Palette.mute)
                Text(Fmt.num(bal), fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 18.sp, color = Palette.ink)
            }
        }
        Spacer(Modifier.height(10.dp))
        Text("المستخدم " + Fmt.num(used) + " من " + Fmt.num(lim), fontFamily = Naskh, fontSize = 13.sp, color = Palette.ink)
        Spacer(Modifier.height(6.dp))
        Box(modifier = Modifier.fillMaxWidth().height(10.dp).clip(RoundedCornerShape(5.dp)).background(Palette.line)) {
            Box(Modifier.fillMaxWidth(pct / 100f).height(10.dp).clip(RoundedCornerShape(5.dp)).background(Palette.sky))
        }
        Spacer(Modifier.height(12.dp))
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .border(1.dp, Palette.sky, RoundedCornerShape(12.dp))
                .clickable(onClick = onRestore)
                .padding(vertical = 11.dp),
            contentAlignment = Alignment.Center
        ) {
            Text("استرجاع", fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.sky)
        }
    }
}

@Composable
private fun EmptyBox(text: String) {
    Box(
        modifier = Modifier.fillMaxWidth().padding(vertical = 30.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(text, fontFamily = Naskh, fontSize = 15.sp, color = Palette.mute)
    }
}
