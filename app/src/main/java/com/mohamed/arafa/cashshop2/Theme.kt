package com.mohamed.arafa.cashshop2

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * The same palette as the current app: light by default, and the same dark
 * values the live app uses when المظهر is set to غامق.
 */
object Palette {

    private val light = Colors(
        bg = Color(0xFFEAF3FD),
        card = Color(0xFFFFFFFF),
        ink = Color(0xFF0F2742),
        mute = Color(0xFF5D7391),
        line = Color(0xFFD3E2F4),
        sky = Color(0xFF1D6FE0),
        ok = Color(0xFF0A6640),
        bad = Color(0xFFB00020),
        warnBg = Color(0xFFFFF4D6),
        warnInk = Color(0xFF8A6100)
    )

    private val night = Colors(
        bg = Color(0xFF0B1624),
        card = Color(0xFF13243A),
        ink = Color(0xFFE8F1FB),
        mute = Color(0xFF8EA6C4),
        line = Color(0xFF233A57),
        sky = Color(0xFF7DB4FF),
        ok = Color(0xFF3CCF91),
        bad = Color(0xFFFF8B80),
        warnBg = Color(0xFF3A2E12),
        warnInk = Color(0xFFFFCF6B)
    )

    data class Colors(
        val bg: Color,
        val card: Color,
        val ink: Color,
        val mute: Color,
        val line: Color,
        val sky: Color,
        val ok: Color,
        val bad: Color,
        val warnBg: Color,
        val warnInk: Color
    )

    var dark by mutableStateOf(false)
        private set

    var bg by mutableStateOf(light.bg)
        private set
    var card by mutableStateOf(light.card)
        private set
    var ink by mutableStateOf(light.ink)
        private set
    var mute by mutableStateOf(light.mute)
        private set
    var line by mutableStateOf(light.line)
        private set
    var sky by mutableStateOf(light.sky)
        private set
    var ok by mutableStateOf(light.ok)
        private set
    var bad by mutableStateOf(light.bad)
        private set
    var warnBg by mutableStateOf(light.warnBg)
        private set
    var warnInk by mutableStateOf(light.warnInk)
        private set

    /** Switches the whole app between فاتح and غامق. Safe to call every frame. */
    fun apply(isDark: Boolean) {
        if (dark == isDark) return
        val c = if (isDark) night else light
        dark = isDark
        bg = c.bg
        card = c.card
        ink = c.ink
        mute = c.mute
        line = c.line
        sky = c.sky
        ok = c.ok
        bad = c.bad
        warnBg = c.warnBg
        warnInk = c.warnInk
    }
}

/** Naskh for words. */
val Naskh = FontFamily(
    Font(R.font.naskh_regular, FontWeight.Normal),
    Font(R.font.naskh_bold, FontWeight.Bold)
)

/** Cairo for figures (Latin subset: digits only). */
val CairoFigures = FontFamily(
    Font(R.font.cairo_latin, FontWeight.Normal),
    Font(R.font.cairo_latin, FontWeight.Bold)
)

/** Cairo for the header (Arabic subset). */
val CairoHeader = FontFamily(
    Font(R.font.cairo_arabic, FontWeight.Normal),
    Font(R.font.cairo_arabic, FontWeight.Bold)
)

object Dimens {
    val screenPad = 16.dp
    val cardRadius = 16.dp
    val rowPad = 12.dp
}
