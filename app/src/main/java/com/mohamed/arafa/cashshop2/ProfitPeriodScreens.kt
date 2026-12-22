package com.mohamed.arafa.cashshop2

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * شهور / أسابيع / أيام — one list, same numbers and wording as the live app
 * (label, ربح, خصم, الصافي). Tapping a row opens its movements.
 */
@Composable
fun ProfitPeriodScreen(
    title: String,
    sub: String,
    rows: List<PeriodRow>,
    emptyText: String,
    onBack: () -> Unit,
    onShare: (() -> Unit)? = null,
    onOpenRow: (PeriodRow) -> Unit
) {
    Surface(color = Palette.bg, modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            BackBar(title, sub, onBack, onShare)
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(
                    start = Dimens.screenPad, end = Dimens.screenPad, bottom = 24.dp
                )
            ) {
                if (rows.isEmpty()) {
                    item {
                        Text(
                            emptyText, fontFamily = Naskh, fontSize = 15.sp, color = Palette.mute,
                            modifier = Modifier.padding(vertical = 20.dp)
                        )
                    }
                }
                items(rows, key = { it.key }) { r ->
                    PeriodRowView(r) { onOpenRow(r) }
                }
            }
        }
    }
}

@Composable
private fun PeriodRowView(r: PeriodRow, onClick: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 8.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 12.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                r.label, fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 16.sp,
                color = Palette.ink, modifier = Modifier.weight(1f)
            )
            Text(
                Fmt.money(r.net), fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 17.sp,
                color = if (r.net > 0) Palette.ok else if (r.net < 0) Palette.bad else Palette.ink
            )
        }
        Spacer(Modifier.height(4.dp))
        Row {
            Text(
                "ربح " + Fmt.money(r.gave), fontFamily = Naskh, fontSize = 12.sp, color = Palette.mute,
                modifier = Modifier.weight(1f)
            )
            Text(
                "خصم " + Fmt.money(r.took), fontFamily = Naskh, fontSize = 12.sp, color = Palette.mute,
                modifier = Modifier.weight(1f)
            )
            Text(
                r.count.toString() + " حركة", fontFamily = Naskh, fontSize = 12.sp, color = Palette.mute
            )
        }
    }
}

/** الإجماليات — the same rows as pTotals: the live figures, then the archive block. */
@Composable
fun TotalsScreen(state: State, onBack: () -> Unit, onShare: (() -> Unit)? = null) {
    val t = ProfitLedger.totals(state)
    Surface(color = Palette.bg, modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            BackBar("الإجماليات", "إجمالي الربح والخصم والصافي", onBack, onShare)
            Column(modifier = Modifier.padding(horizontal = Dimens.screenPad)) {
                TotalCard(
                    "الأرباح",
                    listOf(
                        Triple("إجمالي الربح", Fmt.money(t.gave), Palette.ok),
                        Triple("إجمالي الخصم من الربح", Fmt.money(t.took), Palette.bad),
                        Triple("الصافي", Fmt.money(t.net), if (t.net > 0) Palette.ok else if (t.net < 0) Palette.bad else Palette.ink),
                        Triple("عدد الحركات", Fmt.num(t.count.toDouble()), Palette.ink)
                    )
                )
                Spacer(Modifier.height(12.dp))
                TotalCard(
                    "الأرشيف",
                    listOf(
                        Triple("ربح مؤرشف", Fmt.money(t.archGave), Palette.ok),
                        Triple("خصم مؤرشف", Fmt.money(t.archTook), Palette.bad),
                        Triple("رصيد الأرشيف", Fmt.money(Math.abs(t.archNet)), Palette.ink),
                        Triple("معاملات مؤرشفة", Fmt.num(t.archCount.toDouble()), Palette.ink)
                    )
                )
            }
        }
    }
}

@Composable
private fun TotalCard(title: String, rows: List<Triple<String, String, androidx.compose.ui.graphics.Color>>) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(14.dp))
            .padding(horizontal = 14.dp, vertical = 12.dp)
    ) {
        Text(title, fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Palette.sky)
        Spacer(Modifier.height(6.dp))
        rows.forEachIndexed { i, r ->
            if (i > 0) {
                Spacer(Modifier.height(8.dp))
                Column(Modifier.fillMaxWidth().height(1.dp).background(Palette.line)) {}
                Spacer(Modifier.height(8.dp))
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(r.first, fontFamily = Naskh, fontSize = 14.sp, color = Palette.ink, modifier = Modifier.weight(1f))
                Text(r.second, fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = r.third)
            }
        }
    }
}

/** A back bar with a title and a sub line, as the rest of the app. */
@Composable
fun BackBar(title: String, sub: String, onBack: () -> Unit, onShare: (() -> Unit)? = null) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(start = Dimens.screenPad, end = Dimens.screenPad, top = 18.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            "‹ رجوع", fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.sky,
            modifier = Modifier.clickable(onClick = onBack)
        )
        Spacer(Modifier.weight(1f))
        Column(horizontalAlignment = Alignment.End) {
            Text(title, fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 20.sp, color = Palette.ink)
            Text(sub, fontFamily = Naskh, fontSize = 12.sp, color = Palette.mute)
        }
        if (onShare != null) {
            Spacer(Modifier.width(10.dp))
            PdfButton(onShare)
        }
    }
}

/** The small PDF button the report screens share through. */
@Composable
fun PdfButton(onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(10.dp))
            .background(Palette.sky.copy(alpha = 0.12f))
            .clickable(onClick = onClick)
            .padding(horizontal = 11.dp, vertical = 6.dp),
        contentAlignment = Alignment.Center
    ) {
        Text("PDF", fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 13.sp, color = Palette.sky)
    }
}
