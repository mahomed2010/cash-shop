package com.mohamed.arafa.cashshop2

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface

/**
 * كشف حساب العميل — the same statement the live app now prints:
 * a header band with the shop and the generation stamp, the customer and the period,
 * then التاريخ / البيان / أعطيت / أخذت / الرصيد التراكمي / #, the totals on the last page,
 * and a page number with the time in the footer of every page.
 *
 * The drawing is one function so the PDF and the on-screen preview can never drift apart.
 */
class Statement(
    val shop: String,
    val customer: String,
    val phone: String,
    val period: String,
    val stamp: String,
    val rows: List<Row>,
    val gave: Double,
    val took: Double,
    val balance: Double
) {
    class Row(val date: String, val note: String, val gave: Double?, val took: Double?, val running: Double, val index: Int)
}

object StatementBuilder {

    /** How many rows fit on a page: the first carries the big header, the rest a small one. */
    fun rowsOnPage(pageIndex: Int): Int = StatementDraw.rowsOnPage(pageIndex)

    fun build(state: State, c: Customer, now: Long = System.currentTimeMillis()): Statement {
        val live = c.entries.filter { !it.archived }.sortedBy { it.time }
        var run = 0.0
        var gave = 0.0
        var took = 0.0
        val rows = live.mapIndexed { i, x ->
            val g = x.isGave
            run += if (g) x.amount else -x.amount
            if (g) gave += x.amount else took += x.amount
            Statement.Row(
                date = Fmt.date(x.time),
                note = x.note.ifBlank { "—" },
                gave = if (g) x.amount else null,
                took = if (g) null else x.amount,
                running = run,
                index = i + 1
            )
        }
        val period = if (live.isEmpty()) "لا توجد معاملات"
        else Fmt.date(live.first().time) + " — " + Fmt.date(live.last().time)
        return Statement(
            shop = state.shop.ifBlank { "سيتى كاش" },
            customer = c.name,
            phone = c.phone,
            period = period,
            stamp = Fmt.stamp(now),
            rows = rows,
            gave = gave,
            took = took,
            balance = Calc.balance(c)
        )
    }
}

/** Draws one A4 page of the statement at any size, in points or pixels. */
object StatementDraw {

    private const val INK = 0xFF0F2742.toInt()
    private const val MUTE = 0xFF5D7391.toInt()
    private const val SKY = 0xFF1D6FE0.toInt()
    private const val LINE = 0xFFE3E9F2.toInt()
    private const val BAND = 0xFFEAF3FD.toInt()
    private const val BAD = 0xFFB00020.toInt()
    private const val OK = 0xFF0A6640.toInt()
    private const val SOFT = 0xFFF7FAFE.toInt()

    /** A4 at 72dpi, the size the PDF uses. */
    const val PAGE_W = 595f
    const val PAGE_H = 842f

    /** Layout geometry, in points: where the table starts on each kind of page, and row height. */
    private const val FIRST_Y = 186f
    private const val NEXT_Y = 74f
    private const val HEAD_H = 20f
    private const val ROW_H = 17.5f
    private const val FOOT_GAP = 26f
    private const val TOTALS_H = 52f

    /**
     * Rows that fit on a page: the first page gives up room to the big header, every page keeps
     * room for the footer and for the totals row so the last page never runs off the paper.
     */
    fun rowsOnPage(pageIndex: Int, h: Float = PAGE_H): Int {
        val start = if (pageIndex == 0) FIRST_Y else NEXT_Y
        val usable = (h - FOOT_GAP) - start - HEAD_H - TOTALS_H
        return Math.floor((usable / ROW_H).toDouble()).toInt().coerceAtLeast(1)
    }

    fun draw(canvas: Canvas, pageIndex: Int, pageCount: Int, s: Statement, w: Float = PAGE_W, h: Float = PAGE_H) {
        val u = w / PAGE_W                      // scale everything from the A4 design
        val pad = 34f * u
        val right = w - pad
        val per = StatementBuilder.rowsOnPage(pageIndex)
        val start = if (pageIndex == 0) 0 else StatementBuilder.rowsOnPage(0) + (pageIndex - 1) * StatementBuilder.rowsOnPage(1)
        val chunk = s.rows.drop(start).take(per)
        val last = start + chunk.size >= s.rows.size

        val t = Paint(Paint.ANTI_ALIAS_FLAG).apply { typeface = Typeface.create("sans-serif", Typeface.NORMAL) }
        val b = Paint(Paint.ANTI_ALIAS_FLAG).apply { typeface = Typeface.create("sans-serif", Typeface.BOLD) }
        val fill = Paint(Paint.ANTI_ALIAS_FLAG)

        var y: Float
        if (pageIndex == 0) {
            // shop, then the stamp on the other side
            b.textSize = 22f * u; b.color = INK
            canvas.drawText(s.shop, right - b.measureText(s.shop), 46f * u, b)
            t.textSize = 10f * u; t.color = MUTE
            canvas.drawText("سيتى كاش · كشوف الحسابات", right - t.measureText("سيتى كاش · كشوف الحسابات"), 62f * u, t)
            t.textSize = 9.5f * u; t.color = MUTE
            canvas.drawText(iso(s.stamp), pad, 46f * u, t)

            fill.color = SKY
            canvas.drawRect(pad, 70f * u, right, 72.4f * u, fill)

            b.textSize = 17f * u; b.color = SKY
            val title = "سجل معاملات العميل"
            canvas.drawText(title, (w - b.measureText(title)) / 2f, 96f * u, b)
            t.textSize = 9.5f * u; t.color = MUTE
            val sub = "تم إنشاء التقرير في: " + iso(s.stamp)
            canvas.drawText(sub, (w - t.measureText(sub)) / 2f, 110f * u, t)

            // meta box
            val boxTop = 122f * u
            val boxBottom = 168f * u
            fill.color = SOFT
            canvas.drawRoundRect(RectF(pad, boxTop, right, boxBottom), 6f * u, 6f * u, fill)
            fill.color = LINE
            fill.style = Paint.Style.STROKE
            fill.strokeWidth = 0.8f * u
            canvas.drawRoundRect(RectF(pad, boxTop, right, boxBottom), 6f * u, 6f * u, fill)
            fill.style = Paint.Style.FILL

            kv(canvas, t, b, u, right, boxTop + 14f * u, "عميل:", s.customer)
            kv(canvas, t, b, u, right, boxTop + 30f * u, "عدد المعاملات:", s.rows.size.toString())
            if (s.phone.isNotBlank()) kv(canvas, t, b, u, right, boxTop + 46f * u - 4f * u, "الموبايل:", s.phone)
            kv(canvas, t, b, u, w / 2f + 40f * u, boxTop + 14f * u, "الفترة:", s.period)
            kv(canvas, t, b, u, pad + 96f * u, boxTop + 14f * u, "أعطيت:", Fmt.money(s.gave), BAD)
            kv(canvas, t, b, u, pad + 96f * u, boxTop + 30f * u, "أخذت:", Fmt.money(s.took), OK)

            y = FIRST_Y * u
        } else {
            b.textSize = 13f * u; b.color = INK
            val ttl = s.shop + " · سجل معاملات العميل"
            canvas.drawText(ttl, right - b.measureText(ttl), 44f * u, b)
            t.textSize = 9.5f * u; t.color = MUTE
            val cont = s.customer + " · تابع"
            canvas.drawText(cont, pad, 44f * u, t)
            fill.color = SKY
            canvas.drawRect(pad, 54f * u, right, 56f * u, fill)
            y = NEXT_Y * u
        }

        // table header
        val colX = columns(right, pad, u)
        val headH = HEAD_H * u
        fill.color = BAND
        canvas.drawRect(pad, y, right, y + headH, fill)
        t.textSize = 10f * u; t.color = INK; t.typeface = Typeface.create("sans-serif", Typeface.BOLD)
        canvas.cell(t, "التاريخ", colX[0], y + 14f * u)
        canvas.cell(t, "البيان", colX[1], y + 14f * u)
        canvas.cell(t, "أعطيت", colX[2], y + 14f * u)
        canvas.cell(t, "أخذت", colX[3], y + 14f * u)
        canvas.cell(t, "الرصيد التراكمي", colX[4], y + 14f * u)
        t.typeface = Typeface.create("sans-serif", Typeface.NORMAL)
        y += headH

        // rows
        val rowH = ROW_H * u
        chunk.forEachIndexed { i, r ->
            if (i % 2 == 1) { fill.color = 0xFFFAFCFF.toInt(); canvas.drawRect(pad, y, right, y + rowH, fill) }
            fill.color = LINE
            canvas.drawRect(pad, y + rowH - 0.6f * u, right, y + rowH, fill)
            t.textSize = 10f * u; t.color = INK
            canvas.cell(t, r.date, colX[0], y + 12f * u)
            val note = if (t.measureText(r.note) > colX[1] - colX[2] - 6 * u) ellipsize(r.note, t, colX[1] - colX[2] - 6 * u) else r.note
            canvas.cell(t, note, colX[1], y + 12f * u)
            if (r.gave != null) { t.color = BAD; canvas.cell(t, Fmt.money(r.gave), colX[2], y + 12f * u) } else { t.color = MUTE; canvas.cell(t, "—", colX[2], y + 12f * u) }
            if (r.took != null) { t.color = OK; canvas.cell(t, Fmt.money(r.took), colX[3], y + 12f * u) } else { t.color = MUTE; canvas.cell(t, "—", colX[3], y + 12f * u) }
            t.color = when { r.running > 0 -> BAD; r.running < 0 -> OK; else -> INK }
            b.textSize = 10f * u; b.color = t.color
            canvas.cell(b, Fmt.money(Math.abs(r.running)), colX[4], y + 12f * u)
            t.textSize = 9f * u; t.color = MUTE
            canvas.drawText(r.index.toString(), colX[5], y + 12f * u, t)
            y += rowH
        }
        if (chunk.isEmpty()) {
            t.textSize = 10f * u; t.color = MUTE
            val none = "لا توجد معاملات نشطة."
            canvas.drawText(none, (w - t.measureText(none)) / 2f, y + 16f * u, t)
            y += rowH
        }

        // totals on the last page
        if (last) {
            fill.color = BAND
            canvas.drawRect(pad, y, right, y + 22f * u, fill)
            b.textSize = 10.5f * u; b.color = INK
            canvas.cell(b, "إجمالي الدفع", colX[1], y + 15f * u)
            b.color = BAD; canvas.cell(b, Fmt.money(s.gave), colX[2], y + 15f * u)
            b.color = OK; canvas.cell(b, Fmt.money(s.took), colX[3], y + 15f * u)
            b.color = INK; canvas.cell(b, Fmt.money(Math.abs(s.balance)), colX[4], y + 15f * u)
            y += 30f * u
            t.textSize = 9f * u; t.color = MUTE
            canvas.drawText("الكشف يشمل المعاملات النشطة فقط، والمؤرشفة غير محسوبة.", right - t.measureText("الكشف يشمل المعاملات النشطة فقط، والمؤرشفة غير محسوبة."), y, t)
            val bal = "الحساب الحالي: " + (if (s.balance > 0) "عليه " else if (s.balance < 0) "له " else "متسوّي ") +
                (if (s.balance != 0.0) Fmt.money(Math.abs(s.balance)) else "")
            b.textSize = 9.5f * u; b.color = INK
            canvas.drawText(iso(bal), right - b.measureText(iso(bal)), y + 13f * u, b)
        }

        // footer on every page
        t.textSize = 8f * u; t.color = MUTE
        val pn = "${pageIndex + 1} / $pageCount"
        canvas.drawText(pn, (w - t.measureText(pn)) / 2f, h - 18f * u, t)
        canvas.drawText(iso(s.stamp), pad, h - 18f * u, t)
    }

    private val arabic = Regex("[\\u0600-\\u06FF]")

    /** Keeps each numeric run in its own LTR island so a stamp never reorders inside Arabic text. */
    private fun iso(v: String): String = v.split(" ").joinToString(" ") { w ->
        if (arabic.containsMatchIn(w)) w else "\u202A" + w + "\u202C"
    }

    /** Every table cell is right-aligned to its column's right edge, the way an RTL table reads. */
    private fun Canvas.cell(p: Paint, s: String, xRight: Float, y: Float) = drawText(s, xRight - p.measureText(s), y, p)

    private fun kv(canvas: Canvas, t: Paint, b: Paint, u: Float, x: Float, y: Float, label: String, value: String, color: Int = 0xFF0F2742.toInt()) {
        t.textSize = 9f * u; t.color = MUTE
        val lw = t.measureText(label)
        canvas.drawText(label, x - lw, y, t)
        b.textSize = 10f * u; b.color = color
        canvas.drawText(value, x - lw - 4f * u - b.measureText(value), y, b)
    }

    /** Column right-edges, from the right side of the page leftwards. */
    private fun columns(right: Float, left: Float, u: Float): FloatArray {
        val w = right - left
        return floatArrayOf(
            right - 4f * u,                 // التاريخ
            right - w * 0.20f,              // البيان
            right - w * 0.50f,              // أعطيت
            right - w * 0.68f,              // أخذت
            right - w * 0.86f,              // الرصيد التراكمي
            left + 6f * u                   // #
        )
    }

    private fun ellipsize(text: String, p: Paint, max: Float): String {
        var s = text
        while (s.length > 1 && p.measureText(s + "…") > max) s = s.dropLast(1)
        return s + "…"
    }
}
