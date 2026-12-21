package com.mohamed.arafa.cashshop2

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** M7: إعدادات المحل — same rules the live app applies in its settings sheet. */
class SettingsTest {

    private fun base() = State(
        shop = "عرفه فون",
        capital = 250_000.0,
        cash = 0.0,
        customers = emptyList(),
        lines = emptyList(),
        expenses = emptyList(),
        ops = emptyList()
    )

    @Test
    fun emptyCapitalKeepsTheOldOne() {
        val r = Settings.apply(base(), "عرفه فون", "", false)
        assertNull(r.error)
        assertEquals(250_000.0, r.state!!.capital, 0.0)
    }

    @Test
    fun typedCapitalReplacesIt() {
        val r = Settings.apply(base(), "عرفه فون", "300000", false)
        assertEquals(300_000.0, r.state!!.capital, 0.0)
    }

    @Test
    fun capitalWithSpacesAndCommasIsAccepted() {
        val r = Settings.apply(base(), "عرفه فون", " 300,000 ", false)
        assertEquals(300_000.0, r.state!!.capital, 0.0)
    }

    @Test
    fun negativeCapitalIsRefused() {
        val r = Settings.apply(base(), "عرفه فون", "-5", false)
        assertNull(r.state)
        assertEquals(Settings.NEGATIVE_CAPITAL, r.error)
    }

    @Test
    fun nonNumericCapitalIsRefused() {
        val r = Settings.apply(base(), "عرفه فون", "كلام", false)
        assertNull(r.state)
        assertEquals(Settings.BAD_CAPITAL, r.error)
    }

    @Test
    fun shopNameIsTrimmedAndRequired() {
        val ok = Settings.apply(base(), "  عرفه فون  ", "", false)
        assertEquals("عرفه فون", ok.state!!.shop)
        val bad = Settings.apply(base(), "   ", "", false)
        assertNull(bad.state)
        assertEquals(Settings.EMPTY_SHOP, bad.error)
    }

    @Test
    fun themeIsSavedAndSurvivesTheJsonRoundTrip() {
        val dark = Settings.apply(base(), "عرفه فون", "", true).state!!
        assertTrue(dark.dark)
        val back = Json.parse(Json.write(dark))
        assertTrue("dark flag lost in the saved file", back.dark)
        assertEquals("عرفه فون", back.shop)
        assertEquals(250_000.0, back.capital, 0.0)

        val light = Settings.apply(dark, "عرفه فون", "", false).state!!
        assertTrue(!Json.parse(Json.write(light)).dark)
    }

    @Test
    fun paletteFollowsTheSetting() {
        Palette.apply(true)
        assertTrue(Palette.dark)
        assertEquals(androidx.compose.ui.graphics.Color(0xFF0B1624), Palette.bg)
        Palette.apply(false)
        assertTrue(!Palette.dark)
        assertEquals(androidx.compose.ui.graphics.Color(0xFFEAF3FD), Palette.bg)
        assertNotNull(Palette.card)
    }
}
