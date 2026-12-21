package com.mohamed.arafa.cashshop2

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.util.Calendar

/** العملاء — the list screen. */
@Composable
fun CustomersScreen(state: State, onOpen: (Customer) -> Unit) {
    val customers = remember(state) { Calc.sortRecent(state.customers) }
    var gave = 0.0
    var took = 0.0
    customers.forEach {
        val b = Calc.balance(it)
        if (b > 0) gave += b else took -= b
    }

    Surface(color = Palette.bg, modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            Header(state.shop)
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(
                    start = Dimens.screenPad, end = Dimens.screenPad, bottom = 24.dp
                )
            ) {
                item { SummaryCard(took, gave) }
                item { SectionTitle("العملاء", customers.size) }
                items(customers, key = { it.id }) { c ->
                    CustomerRow(c, onClick = { onOpen(c) })
                }
            }
        }
    }
}

@Composable
private fun Header(shop: String) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = Dimens.screenPad, end = Dimens.screenPad, top = 18.dp, bottom = 10.dp)
    ) {
        Text(
            text = shop,
            fontFamily = CairoHeader,
            fontWeight = FontWeight.Bold,
            fontSize = 24.sp,
            color = Palette.ink,
            textAlign = TextAlign.Start,
            modifier = Modifier.fillMaxWidth()
        )
        val cal = Calendar.getInstance()
        val days = arrayOf("الأحد", "الاتنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت")
        val months = arrayOf(
            "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
            "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"
        )
        Text(
            text = "${days[cal.get(Calendar.DAY_OF_WEEK) - 1]}، ${cal.get(Calendar.DAY_OF_MONTH)} ${months[cal.get(Calendar.MONTH)]}",
            fontFamily = Naskh,
            fontSize = 14.sp,
            color = Palette.mute
        )
    }
}

@Composable
private fun SummaryCard(took: Double, gave: Double) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(Dimens.cardRadius))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(Dimens.cardRadius))
            .padding(18.dp)
    ) {
        Label("أخذت")
        BigAmount(took, Palette.ok)
        Spacer(Modifier.height(12.dp))
        Label("أعطيت")
        BigAmount(gave, Palette.bad)
    }
}

@Composable
private fun Label(text: String) {
    Text(text, fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
}

@Composable
private fun BigAmount(v: Double, color: Color) {
    Text(
        text = Fmt.num(v) + " ج.م",
        fontFamily = CairoFigures,
        fontWeight = FontWeight.Bold,
        fontSize = 30.sp,
        color = color,
        maxLines = 1,
        softWrap = false,
        modifier = Modifier.fillMaxWidth()
    )
}

@Composable
private fun SectionTitle(title: String, count: Int) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 8.dp, bottom = 6.dp),
        verticalAlignment = Alignment.Bottom
    ) {
        Text(
            title,
            fontFamily = Naskh,
            fontWeight = FontWeight.Bold,
            fontSize = 19.sp,
            color = Palette.sky
        )
        Spacer(Modifier.width(6.dp))
        Text(
            "(${Fmt.num(count.toDouble())}، الكل)",
            fontFamily = Naskh,
            fontSize = 13.sp,
            color = Palette.mute
        )
    }
}

@Composable
private fun CustomerRow(c: Customer, onClick: () -> Unit) {
    val b = Calc.balance(c)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(vertical = Dimens.rowPad),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(44.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(Palette.sky.copy(alpha = 0.14f)),
            contentAlignment = Alignment.Center
        ) {
            Text(
                text = c.name.take(1),
                fontFamily = Naskh,
                fontWeight = FontWeight.Bold,
                fontSize = 18.sp,
                color = Palette.sky
            )
        }
        Spacer(Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                c.name,
                fontFamily = Naskh,
                fontWeight = FontWeight.Bold,
                fontSize = 17.sp,
                color = Palette.ink
            )
            Text(Fmt.since(Calc.lastTime(c)), fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
        }
        Column(horizontalAlignment = Alignment.End) {
            if (b != 0.0) {
                Text(
                    text = Fmt.money(Math.abs(b)),
                    fontFamily = CairoFigures,
                    fontWeight = FontWeight.Bold,
                    fontSize = 19.sp,
                    color = if (b > 0) Palette.bad else Palette.ok
                )
                Text(
                    text = if (b > 0) "أعطيت" else "أخذت",
                    fontFamily = Naskh,
                    fontSize = 13.sp,
                    color = Palette.mute
                )
            } else {
                Text("خالص", fontFamily = Naskh, fontSize = 15.sp, color = Palette.mute)
            }
        }
    }
    Box(Modifier.fillMaxWidth().height(1.dp).background(Palette.line))
}
