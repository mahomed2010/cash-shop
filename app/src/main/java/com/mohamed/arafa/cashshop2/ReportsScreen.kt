package com.mohamed.arafa.cashshop2

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream

/** التقارير — pick a customer, look at the statement, share it as a PDF. */
@Composable
fun ReportsScreen(state: State, onBack: () -> Unit, onOpen: (Customer) -> Unit) {
    val customers = remember(state) { Calc.sortRecent(state.customers) }
    Surface(color = Palette.bg, modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            SimpleBar(title = "التقارير", onBack = onBack)
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(
                    start = Dimens.screenPad, end = Dimens.screenPad, bottom = 24.dp
                )
            ) {
                item {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 6.dp, bottom = 12.dp)
                            .clip(RoundedCornerShape(Dimens.cardRadius))
                            .background(Palette.card)
                            .border(1.dp, Palette.line, RoundedCornerShape(Dimens.cardRadius))
                            .padding(14.dp)
                    ) {
                        Text(
                            "كشف حساب العميل: اضغط على العميل تشوف الكشف، وبعدين تبعته PDF.",
                            fontFamily = Naskh, fontSize = 14.sp, color = Palette.mute
                        )
                    }
                }
                item {
                    Text(
                        "العملاء (${customers.size})",
                        fontFamily = CairoHeader, fontWeight = FontWeight.Bold, fontSize = 16.sp,
                        color = Palette.sky, modifier = Modifier.padding(6.dp)
                    )
                }
                items(customers, key = { it.id }) { c ->
                    ReportRow(c, onClick = { onOpen(c) })
                }
            }
        }
    }
}

@Composable
private fun ReportRow(c: Customer, onClick: () -> Unit) {
    val b = Calc.balance(c)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(Palette.card)
            .clickable { onClick() }
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(c.name, fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Palette.ink)
            Text(
                if (c.phone.isBlank()) "بدون رقم" else c.phone,
                fontFamily = CairoFigures, fontSize = 12.sp, color = Palette.mute
            )
        }
        Column(horizontalAlignment = Alignment.End) {
            Text(
                Fmt.money(Math.abs(b)),
                fontFamily = CairoFigures, fontWeight = FontWeight.Bold, fontSize = 16.sp,
                color = if (b > 0) Palette.bad else if (b < 0) Palette.ok else Palette.ink
            )
            Text(
                if (b > 0) "عليه" else if (b < 0) "له" else "متسوّي",
                fontFamily = Naskh, fontSize = 12.sp, color = Palette.mute
            )
        }
    }
}

/** The statement itself: the page as it will print, and one button that shares the real PDF. */
@Composable
fun StatementScreen(state: State, customerId: Long, onBack: () -> Unit) {
    val customer = state.customers.firstOrNull { it.id == customerId }
    if (customer == null) {
        onBack()
        return
    }
    val statement = remember(state, customerId) { StatementBuilder.build(state, customer) }
    val pages = remember(statement) { StatementPdf.pageCount(statement) }
    var page by remember(statement) { mutableStateOf(0) }
    val context = LocalContext.current
    var shareError by remember { mutableStateOf<String?>(null) }

    Surface(color = Palette.bg, modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            SimpleBar(title = "كشف حساب · " + customer.name, onBack = onBack)
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(horizontal = Dimens.screenPad)
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(Palette.card)
                        .border(1.dp, Palette.line, RoundedCornerShape(10.dp))
                ) {
                    Canvas(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(8.dp)
                            .aspectRatio(StatementDraw.PAGE_W / StatementDraw.PAGE_H)
                    ) {
                        drawIntoCanvas { cv ->
                            StatementDraw.draw(cv.nativeCanvas, page, pages, statement, size.width, size.height)
                        }
                    }
                }
                if (pages > 1) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        PagerButton("‹", enabled = page > 0) { page -= 1 }
                        Text(
                            "صفحة ${page + 1} من $pages",
                            fontFamily = CairoFigures, fontSize = 13.sp, color = Palette.mute,
                            modifier = Modifier.padding(horizontal = 14.dp)
                        )
                        PagerButton("›", enabled = page < pages - 1) { page += 1 }
                    }
                }
                shareError?.let {
                    Text(it, fontFamily = Naskh, fontSize = 13.sp, color = Palette.bad, modifier = Modifier.padding(top = 6.dp))
                }
                ShareButton(
                    onShare = {
                        val err = StatementShare.share(context, state, customer)
                        shareError = err
                    },
                    modifier = Modifier.padding(vertical = 12.dp)
                )
            }
        }
    }
}

@Composable
private fun PagerButton(label: String, enabled: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .size(36.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(if (enabled) Palette.card else Palette.line)
            .clickable(enabled = enabled) { onClick() },
        contentAlignment = Alignment.Center
    ) {
        Text(label, fontFamily = CairoFigures, fontSize = 18.sp, color = if (enabled) Palette.sky else Palette.mute)
    }
}

@Composable
private fun ShareButton(onShare: () -> Unit, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(Palette.sky)
            .clickable { onShare() }
            .padding(vertical = 14.dp),
        contentAlignment = Alignment.Center
    ) {
        Text("مشاركة الكشف PDF", fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Palette.card)
    }
}

/** One line header with a back arrow, used by the reports screens. */
@Composable
fun SimpleBar(title: String, onBack: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = Dimens.screenPad, end = Dimens.screenPad, top = 14.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(34.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(Palette.card)
                .clickable { onBack() },
            contentAlignment = Alignment.Center
        ) { Text("›", fontFamily = CairoFigures, fontSize = 18.sp, color = Palette.sky) }
        Spacer(Modifier.size(10.dp))
        Text(title, fontFamily = CairoHeader, fontWeight = FontWeight.Bold, fontSize = 18.sp, color = Palette.ink)
    }
}

/**
 * Writes the statement to a file the share sheet can hand to WhatsApp, and opens the sheet.
 * Returns an error message when it could not, so the screen can say so instead of failing quietly.
 */
object StatementShare {

    fun share(context: Context, state: State, customer: Customer): String? {
        return try {
            val statement = StatementBuilder.build(state, customer)
            val dir = File(context.cacheDir, "statements").apply { mkdirs() }
            val safe = customer.name.replace(Regex("[\\\\/:*?\"<>|]"), "_").ifBlank { "customer" }
            val file = File(dir, "كشف-$safe-${Fmt.date(System.currentTimeMillis()).replace("/", "-")}.pdf")
            FileOutputStream(file).use { StatementPdf.write(statement, it) }

            val uri = FileProvider.getUriForFile(context, context.packageName + ".fileprovider", file)
            val send = Intent(Intent.ACTION_SEND).apply {
                type = "application/pdf"
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, "كشف حساب " + customer.name)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(send, "مشاركة الكشف").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            null
        } catch (e: Exception) {
            "تعذّر تجهيز الكشف: " + (e.message ?: e.javaClass.simpleName)
        }
    }
}
