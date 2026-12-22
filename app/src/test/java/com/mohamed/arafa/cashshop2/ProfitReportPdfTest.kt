package com.mohamed.arafa.cashshop2

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.io.FileOutputStream

/**
 * تقرير الأرباح وكشف اليوم: the figures in the report are the figures the screens show, and the
 * file that comes out really is a PDF with the pages the reader sees.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [33])
class ProfitReportPdfTest {

    private fun seed(): State {
        val raw = javaClass.classLoader!!.getResourceAsStream("seed.json")!!.bufferedReader().readText()
        return Json.parse(raw)
    }

    private fun pageImage(r: Report, page: Int, pages: Int, name: String): File {
        val bmp = ReportPdf.renderPage(r, page, pages)
        val out = File("build/$name.png")
        out.parentFile?.mkdirs()
        FileOutputStream(out).use { bmp.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
        bmp.recycle()
        return out
    }

    private fun writePdf(r: Report, name: String): File {
        val out = File("build/$name.pdf")
        out.parentFile?.mkdirs()
        FileOutputStream(out).use { ReportPdf.write(r, it) }
        return out
    }

    @Test
    fun monthReportCarriesTheScreensNumbers() {
        val state = seed()
        val key = "2026-12"
        val r = ProfitReport.month(state, key)
        val entries = ProfitLedger.inMonth(state, key)
        val gave = Profit.gave(entries)
        val took = Profit.took(entries)

        assertTrue("the seed has movements this month", entries.isNotEmpty())
        assertEquals("ربح in the summary is the month's ربح", Fmt.num(gave), r.summary[0].second)
        assertEquals("خصم in the summary is the month's خصم", Fmt.num(took), r.summary[1].second)
        assertEquals("الصافي", Fmt.num(gave - took), r.summary[2].second)
        assertEquals("عدد الحركات", Fmt.num(entries.size.toDouble()), r.summary[3].second)
        // one row per movement, plus بند sections when a بند has more than one movement
        assertTrue("a row per movement: ${r.rows.size} vs ${entries.size}", r.rows.count { it.section == null } >= entries.size)
        assertEquals("المحل is the shop name", state.shop, r.shop)
    }

    @Test
    fun ledgerTotalsAreTheSumOfTheirRows() {
        val state = seed()
        listOf(
            "months" to ProfitReport.months(state),
            "weeks" to ProfitReport.weeks(state),
            "days" to ProfitReport.days(state)
        ).forEach { (name, r) ->
            val plain = r.rows.filter { it.section == null }
            val gave = plain.sumOf { it.cells[2].replace(",", "").toDouble() }
            val took = plain.sumOf { it.cells[3].replace(",", "").toDouble() }
            assertEquals("$name total ربح", Fmt.num(gave), r.total!![2])
            assertEquals("$name total خصم", Fmt.num(took), r.total!![3])
            assertEquals("$name total الصافي", Fmt.num(gave - took), r.total!![4])
            assertEquals("$name counts", Fmt.num(plain.sumOf { it.cells[1].replace(",", "").toDouble() }), r.total!![1])
        }
    }

    @Test
    fun daySheetIsTheDayAndSaysWhetherItPosted() {
        val state = seed()
        val key = state.days.keys.first()
        val r = ProfitReport.daySheet(state, key)
        val items = state.days[key]!!.items
        assertEquals("one row per line", items.size, r.rows.size)
        assertEquals("الإجمالي", Fmt.num(items.sumOf { it.amount }), r.total!![1])
        assertEquals("the day's date", Profit.dayLabel(key), r.summary[3].second)
        val posted = Profit.dayLine(state, key) != null
        assertEquals(if (posted) "مسجّل" else "غير مسجّل", r.summary[2].second)
    }

    @Test
    fun totalsReportMatchesProfitLedger() {
        val state = seed()
        val t = ProfitLedger.totals(state)
        val r = ProfitReport.totals(state)
        assertEquals(Fmt.num(t.net), r.summary[0].second)
        assertEquals(Fmt.num(t.count.toDouble()), r.summary[1].second)
        assertEquals(Fmt.num(Math.abs(t.archNet)), r.summary[2].second)
        assertEquals(Fmt.num(t.archCount.toDouble()), r.summary[3].second)
    }

    @Test
    fun writesRealPdfFilesAndPageImages() {
        val state = seed()
        val key = ProfitLedger.monthKey(System.currentTimeMillis())
        val reports = listOf(
            "m10-month" to ProfitReport.month(state, key),
            "m10-totals" to ProfitReport.totals(state),
            "m10-day" to ProfitReport.daySheet(state, state.days.keys.first()),
            "m10-months" to ProfitReport.months(state)
        )
        reports.forEach { (name, r) ->
            val pages = ReportDraw.pageCount(r)
            assertTrue("$name has at least one page", pages >= 1)
            val f = writePdf(r, name)
            val bytes = f.readBytes()
            assertTrue("$name not empty: ${bytes.size}", bytes.size > 8_000)
            assertEquals("$name pdf magic", "%PDF-", String(bytes.copyOf(5), Charsets.ISO_8859_1))
            val tail = String(bytes.copyOfRange(bytes.size - 32, bytes.size), Charsets.ISO_8859_1)
            assertTrue("$name finished pdf: $tail", tail.contains("%%EOF"))
            val img = pageImage(r, 0, pages, name)
            assertTrue("$name page image", img.length() > 5_000)
            println("M10 $name pages=$pages bytes=${bytes.size} image=${img.absolutePath}")
        }
    }

    @Test
    fun aLongReportSplitsIntoPagesWithoutLosingARow() {
        val base = seed()
        val many = (0 until 120).map { i ->
            ProfitEntry(
                id = 90_000L + i,
                kind = if (i % 3 == 0) "took" else "gave",
                amount = 10.0 + i,
                note = "حركة رقم ${i + 1}",
                cat = Profit.CATS[i % Profit.CATS.size],
                time = 1_790_000_000_000L + i * 60_000L,
                archived = false,
                day = ""
            )
        }
        val state = base.copy(profit = many)
        val r = ProfitReport.day(state, Profit.dayKey(many[0].time))
        val pages = ReportDraw.pageCount(r)
        assertTrue("splits into pages: $pages", pages >= 2)
        val perPage = (0 until pages).sumOf { p ->
            val start = if (p == 0) 0 else ReportDraw.rowsOnPage(0) + (p - 1) * ReportDraw.rowsOnPage(1)
            minOf(ReportDraw.rowsOnPage(if (p == 0) 0 else 1), r.rows.size - start).coerceAtLeast(0)
        }
        assertEquals("every row lands on a page", r.rows.size, perPage)
    }

    @Test
    fun latinDigitsOnly() {
        val state = seed()
        val r = ProfitReport.month(state, ProfitLedger.monthKey(System.currentTimeMillis()))
        val arabicIndic = Regex("[\\u0660-\\u0669\\u06F0-\\u06F9]")
        r.rows.forEach { row ->
            row.cells.forEach { c ->
                assertTrue("no Arabic-Indic digits in: $c", !arabicIndic.containsMatchIn(c))
            }
        }
        r.summary.forEach { (_, v) -> assertTrue("summary digits: $v", !arabicIndic.containsMatchIn(v)) }
    }
}
