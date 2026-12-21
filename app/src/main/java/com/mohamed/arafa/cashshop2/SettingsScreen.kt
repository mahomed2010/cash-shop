package com.mohamed.arafa.cashshop2

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * الإعدادات — the same settings the live app has in its إعدادات المحل sheet:
 * اسم المحل، رأس المال، المظهر (فاتح/غامق).
 */
@Composable
fun SettingsScreen(
    state: State,
    version: String,
    onBack: () -> Unit,
    onSave: (State) -> Unit
) {
    var shop by remember(state) { mutableStateOf(state.shop) }
    var capital by remember(state) { mutableStateOf("") }
    var dark by remember(state) { mutableStateOf(state.dark) }
    var error by remember { mutableStateOf<String?>(null) }

    Surface(color = Palette.bg, modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = Dimens.screenPad, end = Dimens.screenPad, top = 18.dp, bottom = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    "‹ رجوع",
                    fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.sky,
                    modifier = Modifier.clickable(onClick = onBack)
                )
                Spacer(Modifier.weight(1f))
                Text("الإعدادات", fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 22.sp, color = Palette.ink)
            }

            Column(
                modifier = Modifier
                    .padding(horizontal = Dimens.screenPad)
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(Dimens.cardRadius))
                    .background(Palette.card)
                    .border(1.dp, Palette.line, RoundedCornerShape(Dimens.cardRadius))
                    .padding(16.dp)
            ) {
                Text("اسم المحل", fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.ink)
                Spacer(Modifier.height(6.dp))
                OutlinedTextField(
                    value = shop,
                    onValueChange = { shop = it; error = null },
                    singleLine = true,
                    textStyle = androidx.compose.ui.text.TextStyle(color = Palette.ink, fontFamily = Naskh, fontSize = 16.sp),
                    modifier = Modifier.fillMaxWidth()
                )

                Spacer(Modifier.height(16.dp))
                Text("رأس المال", fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.ink)
                Spacer(Modifier.height(2.dp))
                Text(
                    "الحالي " + Fmt.money(state.capital) + " · اتركه فاضي لو مش هتغيره",
                    fontFamily = Naskh, fontSize = 12.sp, color = Palette.mute
                )
                Spacer(Modifier.height(6.dp))
                OutlinedTextField(
                    value = capital,
                    onValueChange = { capital = it; error = null },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    textStyle = androidx.compose.ui.text.TextStyle(color = Palette.ink, fontFamily = CairoFigures, fontSize = 17.sp),
                    modifier = Modifier.fillMaxWidth()
                )

                Spacer(Modifier.height(16.dp))
                Text("المظهر", fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Palette.ink)
                Spacer(Modifier.height(6.dp))
                Row(modifier = Modifier.fillMaxWidth()) {
                    ThemeTile("فاتح", !dark, Modifier.weight(1f)) { dark = false }
                    Spacer(Modifier.height(0.dp))
                    ThemeTile("غامق", dark, Modifier.weight(1f)) { dark = true }
                }
            }

            error?.let {
                Text(
                    it,
                    fontFamily = Naskh, fontSize = 13.sp, color = Palette.bad,
                    modifier = Modifier.padding(horizontal = Dimens.screenPad, vertical = 10.dp)
                )
            }

            Text(
                "حفظ",
                fontFamily = Naskh, fontWeight = FontWeight.Bold, fontSize = 17.sp, color = androidx.compose.ui.graphics.Color.White,
                modifier = Modifier
                    .padding(horizontal = Dimens.screenPad, vertical = 14.dp)
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(Palette.sky)
                    .clickable {
                        val r = Settings.apply(state, shop, capital, dark)
                        if (r.state == null) error = r.error else onSave(r.state)
                    }
                    .padding(vertical = 14.dp),
                textAlign = androidx.compose.ui.text.style.TextAlign.Center
            )

            Text(
                "سيتى كاش 2 2027 · " + "\u202A" + version + "\u202C",
                fontFamily = CairoFigures, fontSize = 12.sp, color = Palette.mute,
                modifier = Modifier.padding(horizontal = Dimens.screenPad, vertical = 8.dp)
            )
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun ThemeTile(label: String, on: Boolean, modifier: Modifier, onClick: () -> Unit) {
    Column(
        modifier = modifier
            .padding(end = 6.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (on) Palette.sky.copy(alpha = 0.12f) else Palette.bg)
            .border(1.dp, if (on) Palette.sky else Palette.line, RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 14.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            label,
            fontFamily = Naskh,
            fontWeight = if (on) FontWeight.Bold else FontWeight.Normal,
            fontSize = 15.sp,
            color = if (on) Palette.sky else Palette.ink
        )
    }
}
