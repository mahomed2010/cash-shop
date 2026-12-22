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
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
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

/** ربح اليوم — one page holding all of today's profit lines. */
@Composable
fun DayScreen(
    state: State,
    initialDay: String,
    onBack: () -> Unit,
    onSetItems: (day: String, items: List<DayItem>) -> Unit,
    onShare: (() -> Unit)? = null
) {
    var dayKey by remember { mutableStateOf(initialDay) }
    var name by remember { mutableStateOf("") }
    var amount by remember { mutableStateOf("") }
    var editingId by remember { mutableStateOf<Long?>(null) }

    val items = state.days[dayKey]?.items ?: emptyList()
    val total = items.sumOf { it.amount }
    val isToday = dayKey == Profit.dayKey(System.currentTimeMillis())

    fun shift(days: Int) {
        val c = java.util.Calendar.getInstance()
        val p = dayKey.split("-")
        c.set(p[0].toInt(), p[1].toInt() - 1, p[2].toInt())
        c.add(java.util.Calendar.DAY_OF_MONTH, days)
        dayKey = Profit.dayKey(c.timeInMillis)
        editingId = null
        name = ""
        amount = ""
    }

    fun commit() {
        val a = amount.trim().toDoubleOrNull() ?: return
        if (name.trim().isEmpty() || a <= 0.0) return
        val id = editingId
        val next = if (id == null) {
            items + DayItem(System.currentTimeMillis(), name.trim(), a)
        } else {
            items.map { if (it.id == id) it.copy(name = name.trim(), amount = a) else it }
        }
        onSetItems(dayKey, next)
        editingId = null
        name = ""
        amount = ""
    }

    Surface(color = Palette.bg, modifier = Modifier.fillMaxSize()) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = Dimens.screenPad, end = Dimens.screenPad, bottom = 28.dp)
        ) {
            item {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(
                        modifier = Modifier.size(40.dp).clickable(onClick = onBack),
                        contentAlignment = Alignment.Center
                    ) { Text("‹", fontFamily = CairoFigures, fontSize = 34.sp, color = Palette.sky) }
                    Column(modifier = Modifier.weight(1f)) {
                        Text("ربح اليوم", fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 19.sp, color = Palette.sky)
                        Text(
                            Profit.dayLabel(dayKey) + (if (isToday) " · النهارده" else ""),
                            fontFamily = CairoFigures, fontSize = 13.sp, color = Palette.mute
                        )
                    }
                    if (onShare != null) PdfButton(onShare)
                }
            }

            item {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    SmallButton("اليوم السابق", Modifier.weight(1f)) { shift(-1) }
                    SmallButton("النهارده", Modifier.weight(1f)) { dayKey = Profit.dayKey(System.currentTimeMillis()); editingId = null; name = ""; amount = "" }
                    SmallButton("اليوم التالي", Modifier.weight(1f)) { shift(1) }
                }
            }

            item {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(Dimens.cardRadius))
                        .background(Palette.card)
                        .border(1.dp, Palette.line, RoundedCornerShape(Dimens.cardRadius))
                        .padding(14.dp)
                ) {
                    Text("الاسم", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
                    OutlinedTextField(
                        value = name,
                        onValueChange = { name = it },
                        singleLine = true,
                        placeholder = { Text("مثال: ابراهيم", fontFamily = Naskh, fontSize = 14.sp) },
                        textStyle = androidx.compose.ui.text.TextStyle(color = Palette.ink, fontFamily = Naskh, fontSize = 16.sp),
                        modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp)
                    )
                    Text("المبلغ", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
                    OutlinedTextField(
                        value = amount,
                        onValueChange = { amount = it },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        placeholder = { Text("مثال: 20", fontFamily = CairoFigures, fontSize = 14.sp) },
                        textStyle = androidx.compose.ui.text.TextStyle(color = Palette.ink, fontFamily = CairoFigures, fontSize = 16.sp),
                        modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp)
                    )
                    BigButton(
                        if (editingId == null) "إضافة سطر" else "حفظ التعديل",
                        Palette.sky, Color.White, Modifier.fillMaxWidth()
                    ) { commit() }
                    if (editingId != null) {
                        Spacer(Modifier.height(8.dp))
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .clickable { editingId = null; name = ""; amount = "" }
                                .padding(vertical = 10.dp),
                            contentAlignment = Alignment.Center
                        ) { Text("إلغاء التعديل", fontFamily = Naskh, fontSize = 15.sp, color = Palette.mute) }
                    }
                }
            }

            item {
                Text(
                    "سطور اليوم (${Fmt.num(items.size.toDouble())})",
                    fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 17.sp, color = Palette.sky,
                    modifier = Modifier.padding(top = 16.dp, bottom = 6.dp)
                )
            }

            itemsIndexed(items, key = { _, x -> x.id }) { i, x ->
                Row(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(
                        modifier = Modifier
                            .size(34.dp)
                            .clip(CircleShape)
                            .background(Palette.sky.copy(alpha = 0.12f)),
                        contentAlignment = Alignment.Center
                    ) {
                        Text("${i + 1}", fontFamily = CairoFigures, fontSize = 14.sp, color = Palette.sky)
                    }
                    Spacer(Modifier.width(10.dp))
                    Text(
                        x.name, fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Palette.ink,
                        modifier = Modifier.weight(1f)
                    )
                    Text(
                        Fmt.money(x.amount), fontFamily = CairoFigures, fontWeight = FontWeight.Bold,
                        fontSize = 17.sp, color = Palette.ok
                    )
                    Spacer(Modifier.width(6.dp))
                    Box(
                        modifier = Modifier.size(34.dp).clickable {
                            editingId = x.id; name = x.name; amount = Fmt.num(x.amount).replace(",", "")
                        },
                        contentAlignment = Alignment.Center
                    ) { Text("✎", fontFamily = CairoFigures, fontSize = 16.sp, color = Palette.sky) }
                    Box(
                        modifier = Modifier.size(34.dp).clickable {
                            onSetItems(dayKey, items.filter { it.id != x.id })
                            if (editingId == x.id) { editingId = null; name = ""; amount = "" }
                        },
                        contentAlignment = Alignment.Center
                    ) { Text("×", fontFamily = CairoFigures, fontSize = 22.sp, color = Palette.bad) }
                }
                Box(Modifier.fillMaxWidth().height(1.dp).background(Palette.line))
            }

            if (items.isEmpty()) {
                item {
                    Text(
                        "لسه مفيش سطور. اكتب الاسم والمبلغ واضغط إضافة.",
                        fontFamily = Naskh, fontSize = 15.sp, color = Palette.mute,
                        modifier = Modifier.padding(vertical = 20.dp)
                    )
                }
            }

            item {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 14.dp)
                        .clip(RoundedCornerShape(Dimens.cardRadius))
                        .background(Palette.card)
                        .border(1.dp, Palette.sky, RoundedCornerShape(Dimens.cardRadius))
                        .padding(18.dp)
                ) {
                    Text("إجمالي اليوم", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
                    Text(
                        Fmt.money(total), fontFamily = CairoFigures, fontWeight = FontWeight.Bold,
                        fontSize = 38.sp, color = Palette.ok
                    )
                    Text(
                        "${Fmt.num(items.size.toDouble())} " + plural(items.size) + " · " + Profit.dayLabel(dayKey),
                        fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute
                    )
                }
            }
        }
    }
}

private fun plural(n: Int): String = when {
    n == 1 -> "سطر"
    n == 2 -> "سطرين"
    n <= 10 -> "سطور"
    else -> "سطر"
}

@Composable
private fun SmallButton(text: String, modifier: Modifier, onClick: () -> Unit) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 12.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(text, fontFamily = Naskh, fontSize = 14.sp, color = Palette.ink)
    }
}
