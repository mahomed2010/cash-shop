package com.mohamed.arafa.cashshop2

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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

/** One line on its own: balance, monthly limit, and everything that moved on it. */
@Composable
fun LineScreen(
    state: State,
    lineId: Long,
    now: Long,
    onBack: () -> Unit,
    onFlow: (Boolean) -> Unit,
    onMenu: () -> Unit
) {
    val line = state.lines.firstOrNull { it.id == lineId }
    if (line == null) {
        Box(modifier = Modifier.fillMaxSize().background(Palette.bg), contentAlignment = Alignment.Center) {
            Text("الخط مش موجود.", fontFamily = Naskh, fontSize = 15.sp, color = Palette.mute)
        }
        return
    }
    val entries = remember(line) { line.entries.sortedByDescending { it.time } }
    val ops = remember(state.ops, lineId) { state.ops.filter { it.lineId == lineId }.sortedByDescending { it.time } }

    Surface(color = Palette.bg, modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = Dimens.screenPad, end = Dimens.screenPad, top = 16.dp, bottom = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    "‹ رجوع",
                    fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.sky,
                    modifier = Modifier.clickable(onClick = onBack)
                )
                Spacer(Modifier.weight(1f))
                Text(
                    "⚙",
                    fontFamily = CairoFigures, fontSize = 18.sp, color = Palette.sky,
                    modifier = Modifier.clickable(onClick = onMenu)
                )
            }
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = Dimens.screenPad, end = Dimens.screenPad, bottom = 24.dp)
            ) {
                item {
                    Text(line.name.ifBlank { line.number }, fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 26.sp, color = Palette.ink)
                    Text("فودافون كاش · " + line.number, fontFamily = CairoFigures, fontSize = 13.sp, color = Palette.mute)
                    Spacer(Modifier.height(12.dp))
                }
                item { LineBalanceCard(line, now) }
                item {
                    Row(modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp)) {
                        FlowPill("دخول", Palette.ok, Palette.ok.copy(alpha = 0.16f), Modifier.weight(1f)) { onFlow(true) }
                        Spacer(Modifier.width(8.dp))
                        FlowPill("خروج", Palette.bad, Palette.bad.copy(alpha = 0.14f), Modifier.weight(1f)) { onFlow(false) }
                    }
                }
                item {
                    Text(
                        "حركة الخط",
                        fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 18.sp, color = Palette.sky,
                        modifier = Modifier.padding(top = 4.dp, bottom = 6.dp)
                    )
                }
                if (entries.isEmpty()) {
                    item {
                        Box(modifier = Modifier.fillMaxWidth().padding(vertical = 18.dp), contentAlignment = Alignment.Center) {
                            Text("مفيش حركة على الخط.", fontFamily = Naskh, fontSize = 15.sp, color = Palette.mute)
                        }
                    }
                }
                items(entries) { x ->
                    val isIn = !x.isGave
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                if (isIn) "دخول" else "خروج",
                                fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.ink
                            )
                            Text(
                                (if (x.note.isBlank()) Fmt.stamp(x.time) else x.note + " · " + Fmt.stamp(x.time)),
                                fontFamily = Naskh, fontSize = 12.sp, color = Palette.mute
                            )
                        }
                        Text(
                            (if (isIn) "+ " else "− ") + Fmt.money(x.amount),
                            fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 16.sp,
                            color = if (isIn) Palette.ok else Palette.bad
                        )
                    }
                    Box(Modifier.fillMaxWidth().height(1.dp).background(Palette.line))
                }
                if (ops.isNotEmpty()) {
                    item {
                        Text(
                            "عمليات مرتبطة بالخط",
                            fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 18.sp, color = Palette.sky,
                            modifier = Modifier.padding(top = 16.dp, bottom = 6.dp)
                        )
                    }
                    items(ops) { o ->
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    when (o.kind) {
                                        "recv" -> "استلام على الخط"
                                        "send" -> "تحويل من الخط"
                                        "topup" -> "شحن خطوط"
                                        else -> "عملية"
                                    },
                                    fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.ink
                                )
                                Text(Fmt.stamp(o.time), fontFamily = Naskh, fontSize = 12.sp, color = Palette.mute)
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                Text(
                                    Fmt.money(o.amount),
                                    fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Palette.ink
                                )
                                if (o.fee != 0.0) {
                                    Text(
                                        "عمولة " + Fmt.money(o.fee),
                                        fontFamily = CairoFigures, fontSize = 12.sp, color = Palette.ok
                                    )
                                }
                            }
                        }
                        Box(Modifier.fillMaxWidth().height(1.dp).background(Palette.line))
                    }
                }
            }
        }
    }
}

@Composable
private fun LineBalanceCard(l: Line, now: Long) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(Dimens.cardRadius))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(Dimens.cardRadius))
            .padding(18.dp)
    ) {
        Text("رصيد الخط", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
        Text(
            Fmt.money(l.balance),
            fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 30.sp, color = Palette.ok, maxLines = 1
        )
        Spacer(Modifier.height(8.dp))
        Text(
            "المتبقي من الحد الشهري " + Fmt.num(Lines.remaining(l, now)) + " من " + Fmt.num(Lines.limOf(l)),
            fontFamily = Naskh, fontSize = 13.sp, color = Palette.ink
        )
        Text(
            "الداخل الشهر ده " + Fmt.money(Lines.monthIn(l, now)),
            fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute
        )
    }
}

@Composable
private fun FlowPill(text: String, fg: Color, bg: Color, modifier: Modifier, onClick: () -> Unit) {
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
