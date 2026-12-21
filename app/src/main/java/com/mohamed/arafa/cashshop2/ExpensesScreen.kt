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
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** المصاريف — the expenses screen: today, this month, the list, and + مصروف. */
@Composable
fun ExpensesScreen(
    state: State,
    now: Long,
    onBack: () -> Unit,
    onAdd: () -> Unit,
    onOpen: (Expense) -> Unit
) {
    val list = remember(state) { Expenses.sorted(state) }

    Surface(color = Palette.bg, modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = Dimens.screenPad, end = Dimens.screenPad, top = 18.dp, bottom = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    "‹ رجوع",
                    fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.sky,
                    modifier = Modifier.clickable(onClick = onBack)
                )
                Spacer(Modifier.width(14.dp))
                Text(
                    "المصاريف",
                    fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 26.sp,
                    color = Palette.ink, modifier = Modifier.weight(1f)
                )
                Text(
                    "+ مصروف",
                    fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.ok,
                    modifier = Modifier.clickable(onClick = onAdd)
                )
            }

            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = Dimens.screenPad, end = Dimens.screenPad, bottom = 24.dp)
            ) {
                item { ExpensesSummary(state, now) }
                if (list.isEmpty()) {
                    item {
                        Box(modifier = Modifier.fillMaxWidth().padding(vertical = 26.dp), contentAlignment = Alignment.Center) {
                            Text(
                                "مفيش مصاريف. سجّل إيجار أو كهربا أو أي مصروف.",
                                fontFamily = Naskh, fontSize = 15.sp, color = Palette.mute
                            )
                        }
                    }
                }
                items(list) { e ->
                    ExpenseRow(e) { onOpen(e) }
                    Box(Modifier.fillMaxWidth().height(1.dp).background(Palette.line))
                }
            }
        }
    }
}

@Composable
private fun ExpensesSummary(state: State, now: Long) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 12.dp)
            .clip(RoundedCornerShape(Dimens.cardRadius))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(Dimens.cardRadius))
            .padding(18.dp)
    ) {
        Text("مصاريف النهاردة", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
        Text(
            Fmt.money(Expenses.today(state, now)),
            fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 30.sp, color = Palette.bad, maxLines = 1
        )
        Text(Expenses.countWord(Expenses.todayCount(state, now)), fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
        Spacer(Modifier.height(12.dp))
        Row(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.weight(1f)) {
                Text("مصاريف الشهر", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
                Text(
                    Fmt.money(Expenses.monthTotal(state, now)),
                    fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 17.sp, color = Palette.ink
                )
            }
            Column(modifier = Modifier.weight(1f)) {
                Text("العدد", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
                Text(
                    Fmt.num(Expenses.monthCount(state, now).toDouble()),
                    fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 17.sp, color = Palette.ink
                )
            }
        }
    }
}

@Composable
private fun ExpenseRow(e: Expense, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(e.name, fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Palette.ink)
            Text(Fmt.stamp(e.time), fontFamily = Naskh, fontSize = 12.sp, color = Palette.mute)
            Spacer(Modifier.height(4.dp))
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .background(Palette.sky.copy(alpha = 0.12f))
                    .padding(horizontal = 8.dp, vertical = 3.dp)
            ) {
                Text(Expenses.catOf(e), fontFamily = Naskh, fontSize = 11.sp, color = Palette.sky)
            }
        }
        Text(
            "− " + Fmt.money(e.amount),
            fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 17.sp, color = Palette.bad
        )
    }
}

/** + مصروف / تعديل المصروف — name, amount, بند, and حذف when editing. */
@Composable
fun ExpenseSheet(
    existing: Expense?,
    onDismiss: () -> Unit,
    onSave: (String, Double, String) -> Unit,
    onDelete: (() -> Unit)? = null
) {
    var name by remember { mutableStateOf(existing?.name ?: "") }
    var amount by remember { mutableStateOf(existing?.let { Fmt.num(it.amount) } ?: "") }
    var cat by remember { mutableStateOf(existing?.let { Expenses.catOf(it) } ?: "حر") }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0x66000000))
            .clickable(onClick = onDismiss)
    ) {
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .clip(RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp))
                .background(Palette.card)
                .clickable(enabled = false) {}
                .padding(18.dp)
        ) {
            Text(
                if (existing == null) "مصروف جديد" else "تعديل المصروف",
                fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 19.sp, color = Palette.sky
            )
            Spacer(Modifier.height(10.dp))

            Text("البيان", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                singleLine = true,
                textStyle = TextStyle(color = Palette.ink, fontFamily = Naskh, fontSize = 16.sp),
                modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp)
            )

            Text("المبلغ", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
            OutlinedTextField(
                value = amount,
                onValueChange = { amount = it },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                textStyle = TextStyle(color = Palette.ink, fontFamily = CairoFigures, fontSize = 18.sp),
                modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp)
            )

            Text("البند", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
            Profit.CATS.forEach { c ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 3.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (c == cat) Palette.sky.copy(alpha = 0.12f) else Color.Transparent)
                        .border(1.dp, if (c == cat) Palette.sky else Palette.line, RoundedCornerShape(10.dp))
                        .clickable { cat = c }
                        .padding(horizontal = 12.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(c, fontFamily = Naskh, fontSize = 15.sp, color = Palette.ink, modifier = Modifier.weight(1f))
                    if (c == cat) Text("✓", fontFamily = CairoFigures, fontSize = 15.sp, color = Palette.sky)
                }
            }
            Spacer(Modifier.height(10.dp))

            BigButton("حفظ", Palette.sky, Color.White, Modifier.fillMaxWidth()) {
                val a = amount.replace(",", "").trim().toDoubleOrNull()
                if (name.trim().isNotEmpty() && a != null && a > 0.0) onSave(name.trim(), a, cat)
            }

            if (onDelete != null) {
                Spacer(Modifier.height(8.dp))
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .border(1.dp, Palette.bad, RoundedCornerShape(12.dp))
                        .clickable(onClick = onDelete)
                        .padding(vertical = 12.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text("حذف المصروف", fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.bad)
                }
            }

            Spacer(Modifier.height(8.dp))
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .clickable(onClick = onDismiss)
                    .padding(vertical = 10.dp),
                contentAlignment = Alignment.Center
            ) { Text("إلغاء", fontFamily = Naskh, fontSize = 15.sp, color = Palette.mute) }
        }
    }
}
