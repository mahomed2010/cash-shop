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
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** The bottom sheet every line action uses: dim background, rounded panel, one job. */
@Composable
private fun SheetFrame(title: String, onDismiss: () -> Unit, content: @Composable () -> Unit) {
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
            Text(title, fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 19.sp, color = Palette.sky)
            Spacer(Modifier.height(10.dp))
            content()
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

@Composable
private fun FieldLabel(text: String) {
    Text(text, fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute)
}

/** دخول / خروج: amount and note, with the line's own numbers on screen while he types. */
@Composable
fun FlowSheet(line: Line, isIn: Boolean, now: Long, onDismiss: () -> Unit, onSave: (Double, String) -> Unit) {
    var amount by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }

    SheetFrame(if (isIn) "دخول على الخط" else "خروج من الخط", onDismiss) {
        Text(line.name.ifBlank { line.number } + " · " + line.number, fontFamily = Naskh, fontSize = 14.sp, color = Palette.ink)
        Text(
            "الرصيد " + Fmt.money(line.balance) + " · المتبقي من الحد " + Fmt.money(Lines.remaining(line, now)),
            fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute
        )
        Spacer(Modifier.height(10.dp))

        FieldLabel("المبلغ")
        OutlinedTextField(
            value = amount,
            onValueChange = { amount = it },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            textStyle = TextStyle(color = Palette.ink, fontFamily = CairoFigures, fontSize = 18.sp),
            modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp)
        )

        FieldLabel("البيان (اختياري)")
        OutlinedTextField(
            value = note,
            onValueChange = { note = it },
            singleLine = true,
            textStyle = TextStyle(color = Palette.ink, fontFamily = Naskh, fontSize = 15.sp),
            modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp)
        )

        BigButton(if (isIn) "تسجيل الدخول" else "تسجيل الخروج", if (isIn) Palette.ok else Palette.bad, Color.White, Modifier.fillMaxWidth()) {
            val a = amount.trim().toDoubleOrNull()
            if (a != null && a > 0.0) onSave(a, note.trim())
        }
    }
}

/** + خط / تعديل خط. */
@Composable
fun LineEditSheet(existing: Line?, onDismiss: () -> Unit, onSave: (String, String, Double) -> Unit) {
    var name by remember { mutableStateOf(existing?.name ?: "") }
    var number by remember { mutableStateOf(existing?.number ?: "") }
    var limit by remember { mutableStateOf(if (existing != null) Fmt.num(Lines.limOf(existing)) else Fmt.num(Lines.LIM)) }

    SheetFrame(if (existing == null) "خط جديد" else "تعديل الخط", onDismiss) {
        FieldLabel("اسم الخط")
        OutlinedTextField(
            value = name,
            onValueChange = { name = it },
            singleLine = true,
            textStyle = TextStyle(color = Palette.ink, fontFamily = Naskh, fontSize = 16.sp),
            modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp)
        )
        FieldLabel("الرقم")
        OutlinedTextField(
            value = number,
            onValueChange = { number = it },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
            textStyle = TextStyle(color = Palette.ink, fontFamily = CairoFigures, fontSize = 16.sp),
            modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp)
        )
        FieldLabel("الحد الشهري")
        OutlinedTextField(
            value = limit,
            onValueChange = { limit = it },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            textStyle = TextStyle(color = Palette.ink, fontFamily = CairoFigures, fontSize = 16.sp),
            modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp)
        )
        BigButton("حفظ", Palette.sky, Color.White, Modifier.fillMaxWidth()) {
            if (name.trim().isNotEmpty()) {
                val lim = limit.replace(",", "").trim().toDoubleOrNull() ?: Lines.LIM
                onSave(name.trim(), number.trim(), lim)
            }
        }
    }
}

/** استيراد خطوط: one line per row, exactly the wording of the current app's import sheet. */
@Composable
fun LineImportSheet(state: State, onDismiss: () -> Unit, onSave: (String) -> Unit) {
    var text by remember { mutableStateOf("") }
    val plan = remember(text) { if (text.isBlank()) emptyList() else Lines.importPlan(state, text) }
    val added = plan.count { it.status == "new" }
    val skipped = plan.count { it.status == "skip" }
    val bad = plan.count { it.status == "bad" }

    SheetFrame("استيراد خطوط", onDismiss) {
        Text(
            "الصق قائمة الخطوط، سطر لكل خط: الاسم والرقم بأي فاصل (فاصلة، شرطة، نقطتين، مسافة).",
            fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute
        )
        Spacer(Modifier.height(8.dp))
        OutlinedTextField(
            value = text,
            onValueChange = { text = it },
            textStyle = TextStyle(color = Palette.ink, fontFamily = Naskh, fontSize = 15.sp),
            modifier = Modifier.fillMaxWidth().height(170.dp).padding(bottom = 8.dp)
        )
        Text(
            "كل خط جديد: الحد الشهري " + Fmt.num(Lines.LIM) + "، الرصيد 0، مفيش استخدام. أي رقم موجود عندك بيتخطى.",
            fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute
        )
        if (plan.isNotEmpty()) {
            Spacer(Modifier.height(8.dp))
            Text(
                plan.size.toString() + " سطر · " + added + " هيتضاف" +
                    (if (skipped > 0) " · " + skipped + " موجود بالفعل" else "") +
                    (if (bad > 0) " · " + bad + " رقم غير مقروء" else ""),
                fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = Palette.sky
            )
        }
        Spacer(Modifier.height(10.dp))
        BigButton("إضافة (" + added + ")", Palette.sky, Color.White, Modifier.fillMaxWidth()) {
            if (text.trim().isNotEmpty() && added > 0) onSave(text)
        }
    }
}

/** ⚙ on a line: تعديل / أرشفة / حذف. */
@Composable
fun LineMenuSheet(
    line: Line,
    onDismiss: () -> Unit,
    onEdit: () -> Unit,
    onArchive: () -> Unit,
    onDelete: () -> Unit
) {
    SheetFrame(line.name.ifBlank { line.number }, onDismiss) {
        MenuRow("تعديل الخط", Palette.ink, onEdit)
        if (!line.archived) MenuRow("أرشفة الخط", Palette.sky, onArchive) else MenuRow("استرجاع من الأرشيف", Palette.sky, onArchive)
        MenuRow("حذف الخط", Palette.bad, onDelete)
    }
}

@Composable
private fun MenuRow(text: String, color: Color, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp)
            .clip(RoundedCornerShape(10.dp))
            .border(1.dp, Palette.line, RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 14.dp)
    ) {
        Text(text, fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = color)
    }
}

/** The sentence the app refuses with, shown instead of silently doing nothing. */
@Composable
fun MessageDialog(text: String, onClose: () -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0x66000000))
            .clickable(onClick = onClose),
        contentAlignment = Alignment.Center
    ) {
        Column(
            modifier = Modifier
                .padding(24.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(Palette.card)
                .clickable(enabled = false) {}
                .padding(20.dp)
        ) {
            Text(text, fontFamily = Naskh, fontSize = 16.sp, color = Palette.ink)
            Spacer(Modifier.height(14.dp))
            Row(modifier = Modifier.fillMaxWidth()) {
                Spacer(Modifier.weight(1f))
                Text(
                    "تمام",
                    fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Palette.sky,
                    modifier = Modifier.clickable(onClick = onClose)
                )
            }
        }
    }
}
