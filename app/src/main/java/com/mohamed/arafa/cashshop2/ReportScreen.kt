package com.mohamed.arafa.cashshop2

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * تقارير PDF — one page listing the reports that can be exported and shared, so the owner never
 * has to remember which screen each report lives on. Every row builds its report from the same
 * numbers the screens show and hands the PDF to the phone's share sheet.
 */
@Composable
fun ReportScreen(state: State, onBack: () -> Unit) {
    val ctx = LocalContext.current
    val now = System.currentTimeMillis()
    val monthKey = ProfitLedger.monthKey(now)
    val lastMonth = ProfitLedger.monthKey(
        java.util.Calendar.getInstance().apply { add(java.util.Calendar.MONTH, -1) }.timeInMillis
    )
    val weekStart = ProfitLedger.weekStart(now).toString()
    val today = Profit.dayKey(now)

    fun share(report: Report, name: String) {
        ReportShare.share(ctx, report, name)
    }

    Surface(color = Palette.bg, modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            BackBar("تقارير PDF", "تصدير ومشاركة", onBack)
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = Dimens.screenPad, end = Dimens.screenPad, bottom = 24.dp)
            ) {
                item {
                    Text(
                        "كل تقرير بيتجهّز من نفس أرقام الشاشات، وبيطلع ملف A4 ينفع يتطبع أو يتبعت على واتساب.",
                        fontFamily = Naskh, fontSize = 13.sp, color = Palette.mute,
                        modifier = Modifier.padding(bottom = 12.dp)
                    )
                }
                item {
                    ReportPick("تقرير الشهر الحالي", "حركات الشهر والخصم حسب البند", "تقرير أرباح " + ProfitLedger.monthLabel(monthKey)) {
                        share(ProfitReport.month(state, monthKey), "تقرير أرباح " + ProfitLedger.monthLabel(monthKey))
                    }
                }
                item {
                    ReportPick("تقرير الشهر السابق", ProfitLedger.monthLabel(lastMonth), "تقرير أرباح " + ProfitLedger.monthLabel(lastMonth)) {
                        share(ProfitReport.month(state, lastMonth), "تقرير أرباح " + ProfitLedger.monthLabel(lastMonth))
                    }
                }
                item {
                    ReportPick("تقرير الأسبوع الحالي", ProfitLedger.weekLabel(weekStart), "تقرير أسبوع") {
                        share(ProfitReport.week(state, weekStart), "تقرير أسبوع")
                    }
                }
                item {
                    ReportPick("تقرير النهارده", Profit.dayLabel(today), "تقرير يوم " + Profit.dayLabel(today)) {
                        share(ProfitReport.day(state, today), "تقرير يوم " + Profit.dayLabel(today))
                    }
                }
                item {
                    ReportPick("كشف اليوم", "سطور ربح اليوم وإجماليها", "كشف يوم " + Profit.dayLabel(today)) {
                        share(ProfitReport.daySheet(state, today), "كشف يوم " + Profit.dayLabel(today))
                    }
                }
                item {
                    ReportPick("تقرير كل الشهور", "ربح وخصم وصافي كل شهر", "تقرير الأرباح بالشهور") {
                        share(ProfitReport.months(state), "تقرير الأرباح بالشهور")
                    }
                }
                item {
                    ReportPick("تقرير كل الأسابيع", "ربح وخصم وصافي كل أسبوع", "تقرير الأرباح بالأسابيع") {
                        share(ProfitReport.weeks(state), "تقرير الأرباح بالأسابيع")
                    }
                }
                item {
                    ReportPick("تقرير كل الأيام", "ربح وخصم وصافي كل يوم", "تقرير الأرباح بالأيام") {
                        share(ProfitReport.days(state), "تقرير الأرباح بالأيام")
                    }
                }
                item {
                    ReportPick("الإجماليات", "الأرباح والأرشيف في صفحة واحدة", "الإجماليات") {
                        share(ProfitReport.totals(state), "الإجماليات")
                    }
                }
            }
        }
    }
}

@Composable
private fun ReportPick(title: String, sub: String, file: String, onClick: () -> Unit) {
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
                title, fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 16.sp,
                color = Palette.ink, modifier = Modifier.weight(1f)
            )
            Text("PDF ›", fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 13.sp, color = Palette.sky)
        }
        Spacer(Modifier.height(3.dp))
        Text(sub, fontFamily = Naskh, fontSize = 12.sp, color = Palette.mute)
        Text("الملف: " + file + ".pdf", fontFamily = CairoFigures, fontSize = 11.sp, color = Palette.mute)
    }
}
