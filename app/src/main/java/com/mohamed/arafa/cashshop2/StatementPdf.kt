package com.mohamed.arafa.cashshop2

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import java.io.ByteArrayOutputStream
import java.io.OutputStream

/**
 * Turns a statement into a real A4 PDF file.
 *
 * Each page is drawn with the same StatementDraw call the on-screen preview uses, captured as a
 * picture, and placed on a 595x842 pt page. That is the same shape the live app produces (picture
 * pages, not selectable text), so both apps behave the same way and a statement can be opened,
 * printed and shared from the phone.
 */
object StatementPdf {

    /** A4 in points: the page size every printer and viewer expects. */
    const val A4_W = 595f
    const val A4_H = 842f

    /** 150 dpi: sharp on screen and on paper, small enough to send on WhatsApp. */
    private const val DPI_SCALE = 150f / 72f

    private const val JPEG_QUALITY = 88

    fun pageCount(s: Statement): Int {
        if (s.rows.isEmpty()) return 1
        val first = StatementBuilder.rowsOnPage(0)
        if (s.rows.size <= first) return 1
        val rest = s.rows.size - first
        val per = StatementBuilder.rowsOnPage(1)
        return 1 + (rest + per - 1) / per
    }

    /** One page of the statement as a picture, exactly as the PDF will carry it. */
    fun renderPage(s: Statement, pageIndex: Int, pages: Int): Bitmap {
        val w = Math.round(A4_W * DPI_SCALE)
        val h = Math.round(A4_H * DPI_SCALE)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        canvas.drawColor(Color.WHITE)
        StatementDraw.draw(canvas, pageIndex, pages, s, w.toFloat(), h.toFloat())
        return bmp
    }

    private fun jpeg(bmp: Bitmap): ByteArray {
        val out = ByteArrayOutputStream(512 * 1024)
        bmp.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, out)
        bmp.recycle()
        return out.toByteArray()
    }

    /** Writes the whole statement to [out]; the caller owns closing the stream. */
    fun write(s: Statement, out: OutputStream) {
        val pages = pageCount(s)
        val images = (0 until pages).map { jpeg(renderPage(s, it, pages)) }
        PdfImageFile.write(A4_W, A4_H, images, out)
    }
}

/**
 * A minimal PDF writer: one full-page JPEG per page. Enough for a statement, and it needs nothing
 * from the platform beyond JPEG bytes, so the file can be produced and checked anywhere.
 */
internal object PdfImageFile {

    fun write(pageW: Float, pageH: Float, jpegs: List<ByteArray>, out: OutputStream) {
        val objects = ArrayList<ByteArray>()
        val pageCount = jpegs.size

        // 1 catalog, 2 pages tree, then per page: page, contents, image
        fun pageObj(i: Int) = 3 + i * 3
        fun contentObj(i: Int) = 4 + i * 3
        fun imageObj(i: Int) = 5 + i * 3

        objects += ascii("<< /Type /Catalog /Pages 2 0 R >>")
        objects += ascii(
            "<< /Type /Pages /Count $pageCount /Kids [" +
                (0 until pageCount).joinToString(" ") { "${pageObj(it)} 0 R" } + "] >>"
        )

        for (i in 0 until pageCount) {
            val box = "[0 0 ${fmt(pageW)} ${fmt(pageH)}]"
            objects += ascii(
                "<< /Type /Page /Parent 2 0 R /MediaBox $box " +
                    "/Resources << /XObject << /Im0 ${imageObj(i)} 0 R >> >> " +
                    "/Contents ${contentObj(i)} 0 R >>"
            )
            val content = ascii("q ${fmt(pageW)} 0 0 ${fmt(pageH)} 0 0 cm /Im0 Do Q")
            objects += stream(ascii("<< /Length ${content.size} >>"), content)

            val jpg = jpegs[i]
            val w = jpegWidth(jpg)
            val h = jpegHeight(jpg)
            val dict = ascii(
                "<< /Type /XObject /Subtype /Image /Width $w /Height $h " +
                    "/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.size} >>"
            )
            objects += stream(dict, jpg)
        }

        val buf = ByteArrayOutputStream(1 shl 20)
        fun emit(bytes: ByteArray) = buf.write(bytes)
        emit(ascii("%PDF-1.4\n"))
        // a binary comment marks the file as binary for tools that sniff it
        emit(byteArrayOf(0x25, 0xE2.toByte(), 0xE3.toByte(), 0xCF.toByte(), 0xD3.toByte(), 0x0A))

        val offsets = IntArray(objects.size + 1)
        objects.forEachIndexed { idx, body ->
            val num = idx + 1
            offsets[num] = buf.size()
            emit(ascii("$num 0 obj\n"))
            emit(body)
            emit(ascii("\nendobj\n"))
        }

        val xrefAt = buf.size()
        emit(ascii("xref\n0 ${objects.size + 1}\n"))
        emit(ascii("0000000000 65535 f \n"))
        for (num in 1..objects.size) emit(ascii(String.format("%010d 00000 n \n", offsets[num])))
        emit(
            ascii(
                "trailer\n<< /Size ${objects.size + 1} /Root 1 0 R >>\nstartxref\n$xrefAt\n%%EOF\n"
            )
        )
        buf.writeTo(out)
    }

    private fun stream(dict: ByteArray, body: ByteArray): ByteArray {
        val out = ByteArrayOutputStream(dict.size + body.size + 32)
        out.write(dict)
        out.write(ascii("\nstream\n"))
        out.write(body)
        out.write(ascii("\nendstream"))
        return out.toByteArray()
    }

    private fun ascii(v: String): ByteArray = v.toByteArray(Charsets.ISO_8859_1)

    private fun fmt(v: Float): String =
        if (v == Math.floor(v.toDouble()).toFloat()) v.toInt().toString() else String.format("%.2f", v)

    /** Reads the pixel size out of a JPEG's frame header, so the page matches the picture exactly. */
    private fun jpegWidth(jpg: ByteArray): Int = jpegSize(jpg).first

    private fun jpegHeight(jpg: ByteArray): Int = jpegSize(jpg).second

    private fun jpegSize(jpg: ByteArray): Pair<Int, Int> {
        var i = 2
        while (i + 9 < jpg.size) {
            if (jpg[i].toInt() and 0xFF != 0xFF) { i++; continue }
            val marker = jpg[i + 1].toInt() and 0xFF
            if (marker in 0xC0..0xCF && marker != 0xC4 && marker != 0xC8 && marker != 0xCC) {
                val h = ((jpg[i + 5].toInt() and 0xFF) shl 8) or (jpg[i + 6].toInt() and 0xFF)
                val w = ((jpg[i + 7].toInt() and 0xFF) shl 8) or (jpg[i + 8].toInt() and 0xFF)
                return w to h
            }
            val len = ((jpg[i + 2].toInt() and 0xFF) shl 8) or (jpg[i + 3].toInt() and 0xFF)
            i += 2 + len
        }
        return 0 to 0
    }
}
