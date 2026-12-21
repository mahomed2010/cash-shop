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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material3.Icon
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.util.Calendar

/**
 * الرئيسية — the same five numbers as the current app's home:
 * النقدية المتاحة = capital − (customers + lines + expenses), رأس المال, أرصدة الخطوط,
 * رصيد العملاء, and رأس المال بعد المصاريف, with the eye that hides the numbers.
 */
@Composable
fun HomeScreen(
    state: State,
    now: Long,
    onLines: () -> Unit,
    onCustomers: () -> Unit,
    onProfits: () -> Unit,
    onExpenses: () -> Unit,
    onAddExpense: () -> Unit,
    onReports: () -> Unit
) {
    var showNumbers by remember { mutableStateOf(true) }
    val cash = Lines.cashNow(state)
    val lines = Lines.lineSum(state)
    val customers = Lines.custTotal(state)
    val exp = Lines.expTotal(state)
    val afterExp = state.capital - exp
    val pct = if (state.capital > 0.0) {
        Math.max(0, Math.min(100, Math.round(cash / state.capital * 100.0).toInt()))
    } else 0
    val warn = Lines.warnings(state, now)

    fun money(v: Double): String = if (showNumbers) Fmt.money(v) else "••••"

    Surface(color = Palette.bg, modifier = Modifier.fillMaxSize()) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = Dimens.screenPad, end = Dimens.screenPad, top = 16.dp, bottom = 24.dp)
        ) {
            item { HomeHeader(state.shop) }

            item {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(18.dp))
                        .background(if (Palette.dark) Color(0xFF16273F) else Palette.sky)
                        .padding(18.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("النقدية المتاحة", fontFamily = Naskh, fontSize = 14.sp, color = Color.White.copy(alpha = 0.92f), modifier = Modifier.weight(1f))
                        Text(
                            if (showNumbers) "إخفاء" else "إظهار",
                            fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 13.sp,
                            color = Color.White.copy(alpha = 0.92f),
                            modifier = Modifier.clickable { showNumbers = !showNumbers }
                        )
                    }
                    Text(
                        money(cash),
                        fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 34.sp,
                        color = Color.White, maxLines = 1
                    )
                    Spacer(Modifier.height(8.dp))
                    Box(modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)).background(Color.White.copy(alpha = 0.28f))) {
                        Box(Modifier.fillMaxWidth(pct / 100f).height(8.dp).clip(RoundedCornerShape(4.dp)).background(Color.White))
                    }
                    Spacer(Modifier.height(8.dp))
                    Row(modifier = Modifier.fillMaxWidth()) {
                        Text("نقدية " + money(cash), fontFamily = Naskh, fontSize = 13.sp, color = Color.White.copy(alpha = 0.92f), modifier = Modifier.weight(1f))
                        Text("خطوط " + money(lines), fontFamily = Naskh, fontSize = 13.sp, color = Color.White.copy(alpha = 0.92f), modifier = Modifier.weight(1f))
                        Text("مصروفات " + money(exp), fontFamily = Naskh, fontSize = 13.sp, color = Color.White.copy(alpha = 0.92f))
                    }
                    Spacer(Modifier.height(6.dp))
                    Text(
                        "رأس المال بعد المصاريف: " + money(afterExp),
                        fontFamily = Naskh, fontSize = 13.sp, color = Color.White.copy(alpha = 0.92f)
                    )
                }
            }

            item {
                Row(modifier = Modifier.fillMaxWidth().padding(top = 12.dp)) {
                    Tile("رأس المال", money(state.capital), null, Modifier.weight(1f))
                    Spacer(Modifier.width(8.dp))
                    Tile("أرصدة الخطوط", money(lines), null, Modifier.weight(1f), onLines)
                    Spacer(Modifier.width(8.dp))
                    Tile(
                        "رصيد العملاء",
                        money(Math.abs(customers)),
                        if (customers > 0) "عليهم" else if (customers < 0) "لهم" else null,
                        Modifier.weight(1f),
                        onCustomers
                    )
                }
            }

            if (warn.isNotEmpty()) {
                item {
                    val red = warn.any { Lines.remaining(it, now) <= 15_000.0 }
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 12.dp)
                            .clip(RoundedCornerShape(16.dp))
                            .background(if (red) Palette.bad.copy(alpha = 0.14f) else Palette.warnBg)
                            .clickable(onClick = onLines)
                            .padding(14.dp)
                    ) {
                        Text(
                            if (warn.size > 1) "تنبيه: خطوط قربت من الحد الشهري" else "تنبيه: خط قرب من الحد الشهري",
                            fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp,
                            color = if (red) Palette.bad else Palette.warnInk
                        )
                        warn.forEach { l ->
                            Row(modifier = Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(l.name.ifBlank { l.number }, fontFamily = Naskh, fontSize = 14.sp, color = Palette.ink, modifier = Modifier.weight(1f))
                                val r = Lines.remaining(l, now)
                                Text(
                                    if (r <= 0.0) "وصل للحد" else "باقي " + Fmt.num(r),
                                    fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 14.sp,
                                    color = if (r <= 0.0) Palette.bad else Palette.ink
                                )
                            }
                        }
                    }
                }
            }

            item {
                Text(
                    "إجراءات سريعة",
                    fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 18.sp, color = Palette.sky,
                    modifier = Modifier.padding(top = 16.dp, bottom = 8.dp)
                )
            }

            item {
                Row(modifier = Modifier.fillMaxWidth()) {
                    Quick("عملية عميل", onCustomers, Modifier.weight(1f))
                    Spacer(Modifier.width(8.dp))
                    Quick("مصروف", onAddExpense, Modifier.weight(1f))
                    Spacer(Modifier.width(8.dp))
                    Quick("شحن خط", onLines, Modifier.weight(1f))
                    Spacer(Modifier.width(8.dp))
                    Quick("تقرير", onReports, Modifier.weight(1f))
                }
            }

            item {
                Row(modifier = Modifier.fillMaxWidth().padding(top = 14.dp)) {
                    Circle("أرباح", Icons.Filled.KeyboardArrowUp, onProfits, Modifier.weight(1f))
                    Circle("الخطوط", Icons.Filled.Phone, onLines, Modifier.weight(1f))
                    Circle("المصاريف", Icons.Filled.KeyboardArrowDown, onExpenses, Modifier.weight(1f))
                    Circle("التقارير", Icons.Filled.List, onReports, Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun HomeHeader(shop: String) {
    Column(modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp)) {
        Text(shop, fontFamily = CairoHeader, fontWeight = FontWeight.Bold, fontSize = 24.sp, color = Palette.ink, textAlign = TextAlign.Start)
        val cal = Calendar.getInstance()
        val days = arrayOf("الأحد", "الاتنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت")
        val months = arrayOf("يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر")
        Text(
            "${days[cal.get(Calendar.DAY_OF_WEEK) - 1]}، ${cal.get(Calendar.DAY_OF_MONTH)} ${months[cal.get(Calendar.MONTH)]}",
            fontFamily = Naskh, fontSize = 14.sp, color = Palette.mute
        )
    }
}

@Composable
private fun Tile(label: String, value: String, sub: String?, modifier: Modifier, onClick: (() -> Unit)? = null) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(14.dp))
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(12.dp)
    ) {
        Text(label, fontFamily = Naskh, fontSize = 12.sp, color = Palette.mute)
        Text(value, fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.ink, maxLines = 1)
        if (sub != null) Text(sub, fontFamily = Naskh, fontSize = 11.sp, color = Palette.mute)
    }
}

@Composable
private fun Quick(label: String, onClick: () -> Unit, modifier: Modifier) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 14.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(label, fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = Palette.ink, textAlign = TextAlign.Center)
    }
}

@Composable
private fun Circle(label: String, icon: androidx.compose.ui.graphics.vector.ImageVector, onClick: () -> Unit, modifier: Modifier) {
    Column(modifier = modifier.clickable(onClick = onClick), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(
            modifier = Modifier.clip(CircleShape).background(Palette.sky.copy(alpha = 0.12f)).padding(18.dp),
            contentAlignment = Alignment.Center
        ) {
            Icon(icon, contentDescription = label, tint = Palette.sky, modifier = Modifier.size(20.dp))
        }
        Spacer(Modifier.height(6.dp))
        Text(label, fontFamily = Naskh, fontSize = 12.sp, color = Palette.mute)
    }
}

/** المزيد — نفس صفوف شاشة «الأرباح · المزيد» في التطبيق الحالي، وبعدهم صفوف التطبيق. */
@Composable
fun MoreScreen(version: String, archivedCount: Int, onPick: (String) -> Unit, initialScroll: Int = 0) {
    Surface(color = Palette.bg, modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState(initialScroll))
                .padding(horizontal = Dimens.screenPad)
        ) {
            Text(
                "المزيد",
                fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 24.sp, color = Palette.ink,
                modifier = Modifier.padding(top = 14.dp, bottom = 2.dp)
            )
            Text(
                "من هنا كل حاجة غير ملخص اليوم",
                fontFamily = Naskh, fontSize = 12.sp, color = Palette.mute,
                modifier = Modifier.padding(bottom = 12.dp)
            )

            SectionLabel("الأرباح")
            MoreRow("الأرشيف", if (archivedCount > 0) archivedCount.toString() + " حركة مؤرشفة" else "مفيش أرشيف") { onPick("arch") }
            MoreRow("المصروفات", "كل مصروف بصنفه وفترة") { onPick("expcats") }
            MoreRow("شهور", "إجمالي كل شهر وصافي كل شهر") { onPick("months") }
            MoreRow("أسابيع", "إجمالي الأسبوع وصافي الأسبوع") { onPick("weeks") }
            MoreRow("أيام", "ربح وخصم وصافي كل يوم") { onPick("days") }
            MoreRow("الإجماليات", "إجمالي الربح والخصم والصافي") { onPick("totals") }
            MoreRow("تقرير الأرباح", "تصدير التقرير PDF ومشاركته") { onPick("profitrep") }

            SectionLabel("التطبيق")
            MoreRow("التقارير", "كشوف العملاء PDF") { onPick("reports") }
            MoreRow("الإعدادات", "اسم المحل ورأس المال والمظهر") { onPick("settings") }

            Spacer(Modifier.height(12.dp))
            Text("سيتى كاش 2 2027 · " + "\u202A" + version + "\u202C", fontFamily = CairoFigures, fontSize = 12.sp, color = Palette.mute)
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun SectionLabel(text: String) {
    Text(
        text,
        fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = Palette.sky,
        modifier = Modifier.padding(top = 4.dp, bottom = 6.dp)
    )
}

@Composable
private fun MoreRow(title: String, sub: String, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 8.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(Palette.card)
            .border(1.dp, Palette.line, RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(title, fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Palette.ink)
            Text(sub, fontFamily = Naskh, fontSize = 11.sp, color = Palette.mute)
        }
        Text("›", fontFamily = CairoFigures, fontSize = 18.sp, color = Palette.sky)
    }
}
