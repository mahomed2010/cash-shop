package com.mohamed.arafa.cashshop2

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import java.io.ByteArrayOutputStream
import java.io.OutputStream

/**
 * A generic A4 report: a header with the shop and the period, a summary box, one table,
 * a totals row and a note. Everything is drawn with Canvas and packed into a PDF as page
 * pictures, exactly like the customer statement, so a report can be opened, printed and
 * shared from the phone with nothing but the platform.
 */
data class ReportColumn(val title: String, val weight: Float)

data class ReportRow(
    val cells: List<String>,
    /** One colour per cell; null means the default ink colour. */
    val colors: List<Int?> = emptyList(),
    val bold: Boolean = false,
    /** A full-width band with a section name instead of a normal row. */
    val section: String? = null
)

data class Report(
    val shop: String,
    val kind: String,
    val title: String,
    val sub: String,
    val stamp: Long,
    val columns: List<ReportColumn>,
    val rows: List<ReportRow>,
    /** label to value pairs shown in the box under the title, two per line. */
    val summary: List<Pair<String, String>>,
    val total: List<String>? = null,
    val note: String = ""
)

object ReportDraw {

    private const val INK = 0xFF0F2742.toInt()
    private const val MUTE = 0xFF5D7391.toInt()
    private const val SKY = 0xFF1D6FE0.toInt()
    private const val LINE = 0xFFE3E9F2.toInt()
    private const val BAND = 0xFFEAF3FD.toInt()
    private const val SOFT = 0xFFF7FAFE.toInt()
    private const val BAD = 0xFFB00020.toInt()
    private const val OK = 0xFF0A6640.toInt()

    const val PAGE_W = 595f
    const val PAGE_H = 842f

    private const val FIRST_Y = 196f
    private const val NEXT_Y = 74f
    private const val HEAD_H = 20f
    private const val ROW_H = 17.5f
    private const val FOOT_GAP = 30f
    private const val TOTALS_H = 56f

    /** Rows that fit on a page, keeping room for the footer and the totals row. */
    fun rowsOnPage(pageIndex: Int, h: Float = PAGE_H): Int {
        val start = if (pageIndex == 0) FIRST_Y else NEXT_Y
        val usable = (h - FOOT_GAP) - start - HEAD_H - TOTALS_H
        return Math.floor((usable / ROW_H).toDouble()).toInt().coerceAtLeast(1)
    }

    fun pageCount(r: Report): Int {
        if (r.rows.isEmpty()) return 1
        val first = rowsOnPage(0)
        if (r.rows.size <= first) return 1
        val rest = r.rows.size - first
        val per = rowsOnPage(1)
        return 1 + (rest + per - 1) / per
    }

    fun draw(canvas: Canvas, pageIndex: Int, pageCount: Int, r: Report, w: Float = PAGE_W, h: Float = PAGE_H) {
        val u = w / PAGE_W
        val pad = 34f * u
        val right = w - pad
        val per = rowsOnPage(pageIndex)
        val start = if (pageIndex == 0) 0 else rowsOnPage(0) + (pageIndex - 1) * rowsOnPage(1)
        val chunk = r.rows.drop(start).take(per)
        val last = start + chunk.size >= r.rows.size

        val t = Paint(Paint.ANTI_ALIAS_FLAG).apply { typeface = Typeface.create("sans-serif", Typeface.NORMAL) }
        val b = Paint(Paint.ANTI_ALIAS_FLAG).apply { typeface = Typeface.create("sans-serif", Typeface.BOLD) }
        val fill = Paint(Paint.ANTI_ALIAS_FLAG)

        var y: Float
        if (pageIndex == 0) {
            b.textSize = 22f * u; b.color = INK
            canvas.drawText(r.shop, right - b.measureText(r.shop), 46f * u, b)
            val kicker = "سيتى كاش · " + r.kind
            t.textSize = 10f * u; t.color = MUTE
            canvas.drawText(kicker, right - t.measureText(kicker), 62f * u, t)
            t.textSize = 9.5f * u; t.color = MUTE
            canvas.drawText(iso(Fmt.stamp(r.stamp)), pad, 46f * u, t)

            fill.color = SKY
            canvas.drawRect(pad, 70f * u, right, 72.4f * u, fill)

            b.textSize = 17f * u; b.color = SKY
            canvas.drawText(r.title, (w - b.measureText(r.title)) / 2f, 96f * u, b)
            t.textSize = 9.5f * u; t.color = MUTE
            val sub = iso(r.sub) + " · تم إنشاء التقرير في: " + iso(Fmt.stamp(r.stamp))
            canvas.drawText(sub, (w - t.measureText(sub)) / 2f, 111f * u, t)

            // summary box: two pairs per line, label right of its value
            val pairs = r.summary.take(8)
            val lines = (pairs.size + 1) / 2
            val boxTop = 122f * u
            val boxBottom = (134f + lines * 17f) * u
            fill.color = SOFT
            canvas.drawRoundRect(RectF(pad, boxTop, right, boxBottom), 6f * u, 6f * u, fill)
            fill.color = LINE; fill.style = Paint.Style.STROKE; fill.strokeWidth = 0.8f * u
            canvas.drawRoundRect(RectF(pad, boxTop, right, boxBottom), 6f * u, 6f * u, fill)
            fill.style = Paint.Style.FILL
            pairs.forEachIndexed { i, p ->
                val col = i % 2
                val row = i / 2
                val x = if (col == 0) right - 12f * u else w / 2f + 10f * u
                kv(canvas, t, b, u, x, boxTop + (16f + row * 17f) * u, p.first + ":", p.second)
            }
            y = FIRST_Y * u
        } else {
            b.textSize = 13f * u; b.color = INK
            val ttl = r.shop + " · " + r.title
            canvas.drawText(ttl, right - b.measureText(ttl), 44f * u, b)
            t.textSize = 9.5f * u; t.color = MUTE
            canvas.drawText(iso(r.sub) + " · تابع", pad, 44f * u, t)
            fill.color = SKY
            canvas.drawRect(pad, 54f * u, right, 56f * u, fill)
            y = NEXT_Y * u
        }

        val colX = columns(r.columns, right, pad, u)
        val headH = HEAD_H * u
        fill.color = BAND
        canvas.drawRect(pad, y, right, y + headH, fill)
        b.textSize = 10f * u; b.color = INK
        r.columns.forEachIndexed { i, c -> canvas.cell(b, c.title, colX[i], y + 14f * u) }
        y += headH

        val rowH = ROW_H * u
        chunk.forEachIndexed { i, row ->
            if (row.section != null) {
                fill.color = SOFT
                canvas.drawRect(pad, y, right, y + rowH, fill)
                b.textSize = 10f * u; b.color = SKY
                canvas.cell(b, row.section, colX[0], y + 12f * u)
                y += rowH
                return@forEachIndexed
            }
            if (i % 2 == 1) {
                fill.color = 0xFFFAFCFF.toInt()
                canvas.drawRect(pad, y, right, y + rowH, fill)
            }
            fill.color = LINE
            canvas.drawRect(pad, y + rowH - 0.6f * u, right, y + rowH, fill)
            row.cells.forEachIndexed { c, text ->
                val p = if (row.bold) b else t
                p.textSize = 10f * u
                p.color = row.colors.getOrNull(c) ?: INK
                val avail = colX[c] - (if (c + 1 < colX.size) colX[c + 1] else pad) - 6 * u
                val shown = if (p.measureText(text) > avail) ellipsize(text, p, avail) else text
                canvas.cell(p, shown, colX[c], y + 12f * u)
            }
            y += rowH
        }
        if (chunk.isEmpty()) {
            t.textSize = 10f * u; t.color = MUTE
            val none = "لا توجد حركات في الفترة دي."
            canvas.drawText(none, (w - t.measureText(none)) / 2f, y + 16f * u, t)
            y += rowH
        }

        if (last && r.total != null) {
            fill.color = BAND
            canvas.drawRect(pad, y, right, y + 22f * u, fill)
            b.textSize = 10.5f * u
            r.total.forEachIndexed { i, text ->
                if (i < colX.size) {
                    b.color = INK
                    canvas.cell(b, text, colX[i], y + 15f * u)
                }
            }
            y += 30f * u
        }
        if (last && r.note.isNotBlank()) {
            t.textSize = 9f * u; t.color = MUTE
            val note = iso(r.note)
            canvas.drawText(note, right - t.measureText(note), y + 6f * u, t)
        }

        t.textSize = 8f * u; t.color = MUTE
        val pn = "${pageIndex + 1} / $pageCount"
        canvas.drawText(pn, (w - t.measureText(pn)) / 2f, h - 18f * u, t)
        canvas.drawText(iso(Fmt.stamp(r.stamp)), pad, h - 18f * u, t)
    }

    private val arabic = Regex("[\\u0600-\\u06FF]")

    /** Keeps each numeric run in its own LTR island so a stamp never reorders inside Arabic text. */
    fun iso(v: String): String = v.split(" ").joinToString(" ") { word ->
        if (arabic.containsMatchIn(word)) word else "\u202A" + word + "\u202C"
    }

    private fun Canvas.cell(p: Paint, s: String, xRight: Float, y: Float) =
        drawText(s, xRight - p.measureText(s), y, p)

    private fun kv(canvas: Canvas, t: Paint, b: Paint, u: Float, x: Float, y: Float, label: String, value: String, color: Int = INK) {
        t.textSize = 9f * u; t.color = MUTE
        val lw = t.measureText(label)
        canvas.drawText(label, x - lw, y, t)
        b.textSize = 10f * u; b.color = color
        canvas.drawText(value, x - lw - 4f * u - b.measureText(value), y, b)
    }

    /** Column right edges, from the right side of the page leftwards, by weight. */
    private fun columns(cols: List<ReportColumn>, right: Float, left: Float, u: Float): FloatArray {
        val total = cols.sumOf { it.weight.toDouble() }.toFloat().coerceAtLeast(0.01f)
        val w = right - left
        var acc = 0f
        return FloatArray(cols.size) { i ->
            val x = right - w * (acc / total)
            acc += cols[i].weight
            x - if (i == 0) 0f else 2f * u
        }
    }

    private fun ellipsize(text: String, p: Paint, max: Float): String {
        var s = text
        while (s.length > 1 && p.measureText(s + "…") > max) s = s.dropLast(1)
        return s + "…"
    }
}

/** Writes a [Report] as a PDF: one full-page JPEG per page, the same shape as the statement. */
object ReportPdf {

    private const val DPI_SCALE = 150f / 72f
    private const val JPEG_QUALITY = 88

    fun renderPage(r: Report, pageIndex: Int, pages: Int): Bitmap {
        val w = Math.round(ReportDraw.PAGE_W * DPI_SCALE)
        val h = Math.round(ReportDraw.PAGE_H * DPI_SCALE)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        canvas.drawColor(Color.WHITE)
        ReportDraw.draw(canvas, pageIndex, pages, r, w.toFloat(), h.toFloat())
        return bmp
    }

    fun write(r: Report, out: OutputStream) {
        val pages = ReportDraw.pageCount(r)
        val images = (0 until pages).map { i ->
            val bmp = renderPage(r, i, pages)
            val bytes = ByteArrayOutputStream(512 * 1024)
            bmp.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, bytes)
            bmp.recycle()
            bytes.toByteArray()
        }
        PdfImageFile.write(ReportDraw.PAGE_W, ReportDraw.PAGE_H, images, out)
    }
}
