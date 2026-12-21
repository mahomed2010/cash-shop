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
import androidx.compose.foundation.layout.size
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** العميل — one customer's statement. */
@Composable
fun CustomerScreen(c: Customer, onBack: () -> Unit) {
    val rows = remember(c) { Calc.live(c) }
    val running = remember(c) { Calc.runningBalances(c) }
    val balance = remember(c) { Calc.balance(c) }

    Surface(color = Palette.bg, modifier = Modifier.fillMaxSize()) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = Dimens.screenPad, end = Dimens.screenPad, bottom = 28.dp)
        ) {
            item { CustomerTopBar(c, onBack) }
            item { BalanceCard(balance) }
            item { TransactionsTitle(rows.size) }
            items(rows, key = { it.id }) { tx ->
                TxRow(tx, running[tx.id] ?: 0.0)
                Box(Modifier.fillMaxWidth().height(1.dp).background(Palette.line))
            }
            if (rows.isEmpty()) {
                item {
                    Text(
                        "مفيش معاملات.",
                        fontFamily = Naskh,
                        fontSize = 15.sp,
                        color = Palette.mute,
                        modifier = Modifier.padding(vertical = 24.dp)
                    )
                }
            }
        }
    }
}

@Composable
private fun CustomerTopBar(c: Customer, onBack: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 12.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clickable(onClick = onBack),
            contentAlignment = Alignment.Center
        ) {
            Text("‹", fontFamily = CairoFigures, fontSize = 34.sp, color = Palette.sky)
        }
        Spacer(Modifier.width(4.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                c.name,
                fontFamily = Naskh,
                fontWeight = FontWeight.Bold,
                fontSize = 19.sp,
                color = Palette.sky
            )
            if (c.phone.isNotBlank()) {
                Text(
                    c.phone,
                    fontFamily = CairoFigures,
                    fontSize = 13.sp,
                    color = Palette.mute
                )
            }
        }
    }
}

@Composable
private fun BalanceCard(balance: Double) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(Dimens.cardRadius))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(Dimens.cardRadius))
            .padding(18.dp)
    ) {
        Text("الرصيد", fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.sky)
        Text(
            text = Fmt.money(balance),
            fontFamily = CairoFigures,
            fontWeight = FontWeight.Bold,
            fontSize = 36.sp,
            color = if (balance > 0) Palette.bad else if (balance < 0) Palette.ok else Palette.ink
        )
        Text(
            text = when {
                balance > 0 -> "عليه"
                balance < 0 -> "له"
                else -> "الحساب متسوّي"
            },
            fontFamily = Naskh,
            fontSize = 14.sp,
            color = Palette.mute
        )
    }
}

@Composable
private fun TransactionsTitle(count: Int) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 18.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            "معاملات (${Fmt.num(count.toDouble())})",
            fontFamily = Naskh,
            fontWeight = FontWeight.Bold,
            fontSize = 17.sp,
            color = Palette.sky
        )
    }
}

@Composable
private fun TxRow(tx: Tx, running: Double) {
    val gave = tx.isGave
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(48.dp)
                .clip(RoundedCornerShape(50))
                .background(if (gave) Palette.bad.copy(alpha = 0.10f) else Palette.ok.copy(alpha = 0.10f)),
            contentAlignment = Alignment.Center
        ) {
            Text(
                text = if (gave) "↑" else "↓",
                fontFamily = CairoFigures,
                fontSize = 20.sp,
                color = if (gave) Palette.bad else Palette.ok
            )
        }
        Spacer(Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                Fmt.stamp(tx.time),
                fontFamily = CairoFigures,
                fontWeight = FontWeight.Bold,
                fontSize = 15.sp,
                color = Palette.ink
            )
            Text(
                "الرصيد ${Fmt.money(Math.abs(running))}",
                fontFamily = CairoFigures,
                fontSize = 13.sp,
                color = if (running > 0) Palette.bad else if (running < 0) Palette.ok else Palette.mute
            )
            if (tx.note.isNotBlank()) {
                Text(tx.note, fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
            }
        }
        Column(horizontalAlignment = Alignment.End) {
            Text(
                Fmt.money(tx.amount),
                fontFamily = CairoFigures,
                fontWeight = FontWeight.Bold,
                fontSize = 17.sp,
                color = if (gave) Palette.bad else Palette.ok
            )
            Text(
                if (gave) "أعطيت" else "أخذت",
                fontFamily = Naskh,
                fontSize = 13.sp,
                color = Palette.mute
            )
        }
    }
}
