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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.OutlinedTextField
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

/** ربح / مصاريف entry, with the seven بند items for مصاريف. */
@Composable
fun EntrySheet(kind: String, onDismiss: () -> Unit, onSave: (amount: Double, cat: String, note: String) -> Unit) {
    val isExpense = kind == "took"
    var amount by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var cat by remember { mutableStateOf(Profit.CATS.first()) }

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
                .verticalScroll(rememberScrollState())
                .padding(18.dp)
        ) {
            Text(
                if (isExpense) "مصاريف" else "ربح",
                fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 19.sp, color = Palette.sky
            )
            Spacer(Modifier.height(10.dp))

            Text("المبلغ", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
            OutlinedTextField(
                value = amount,
                onValueChange = { amount = it },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                textStyle = androidx.compose.ui.text.TextStyle(color = Palette.ink, fontFamily = CairoFigures, fontSize = 18.sp),
                modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp)
            )

            if (isExpense) {
                Text("البند", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
                Profit.CATS.forEach { c ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 4.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (c == cat) Palette.sky.copy(alpha = 0.12f) else Color.Transparent)
                            .border(
                                1.dp,
                                if (c == cat) Palette.sky else Palette.line,
                                RoundedCornerShape(10.dp)
                            )
                            .clickable { cat = c }
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(c, fontFamily = Naskh, fontSize = 15.sp, color = Palette.ink, modifier = Modifier.weight(1f))
                        if (c == cat) Text("✓", fontFamily = CairoFigures, fontSize = 15.sp, color = Palette.sky)
                    }
                }
                Spacer(Modifier.height(8.dp))
            }

            Text("البيان (اختياري)", fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
            OutlinedTextField(
                value = note,
                onValueChange = { note = it },
                singleLine = true,
                textStyle = androidx.compose.ui.text.TextStyle(color = Palette.ink, fontFamily = Naskh, fontSize = 15.sp),
                modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp)
            )

            BigButton("تسجيل", Palette.sky, Color.White, Modifier.fillMaxWidth()) {
                val a = amount.trim().toDoubleOrNull()
                if (a != null && a > 0.0) {
                    onSave(a, if (isExpense) cat else "", note.trim())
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
