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
 * Proves the statement really becomes a PDF file: the bytes are a PDF, the page count is the one
 * the reader would see, and the file lands on disk ready to share.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [33])
class StatementPdfTest {

    private fun seed(): State {
        val raw = javaClass.classLoader!!.getResourceAsStream("seed.json")!!.bufferedReader().readText()
        return Json.parse(raw)
    }

    private fun statement(): Statement {
        val s = seed()
        val c = s.customers.first { it.id == 3L }
        val amounts = listOf(40000.0, 12750.0, 15000.0, 48000.0, 47900.0, 25000.0, 30000.0, 59500.0, 6500.0)
        val entries = (0 until 60).map { i ->
            Tx(
                id = 9000L + i,
                kind = if (i % 2 == 0) "gave" else "took",
                amount = amounts[i % amounts.size],
                note = if (i % 2 == 0) listOf("دفعة", "شغل", "تحويل")[i % 3] else "سداد",
                time = 1_790_000_000_000L + i * 3L * 86_400_000L,
                archived = false,
                corr = false
            )
        }
        val customer = c.copy(name = "محمد نادي", phone = "0100 123 4567", entries = entries)
        val state = s.copy(customers = s.customers.map { if (it.id == c.id) customer else it })
        return StatementBuilder.build(state, customer, 1_790_500_000_000L)
    }

    @Test
    fun writesARealPdf() {
        val st = statement()
        assertEquals("two pages of rows", 2, StatementPdf.pageCount(st))

        val out = File("build/m5-statement.pdf")
        out.parentFile?.mkdirs()
        FileOutputStream(out).use { StatementPdf.write(st, it) }

        assertTrue("file exists", out.exists())
        val bytes = out.readBytes()
        assertTrue("not empty: ${bytes.size}", bytes.size > 20_000)
        assertEquals("pdf magic", "%PDF-", String(bytes.copyOf(5), Charsets.ISO_8859_1))
        val tail = String(bytes.copyOfRange(bytes.size - 32, bytes.size), Charsets.ISO_8859_1)
        assertTrue("finished pdf: $tail", tail.contains("%%EOF"))
        println("M5-PDF " + out.absolutePath + " " + bytes.size + " bytes")
    }
}
