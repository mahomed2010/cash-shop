package com.mohamed.arafa.cashshop2

import android.content.Context
import java.io.File

/** Loads the working state and writes it back after every change. */
object Vault {

    private const val FILE = "state.json"

    fun load(ctx: Context): State {
        val f = File(ctx.filesDir, FILE)
        return try {
            if (f.exists()) Json.parse(f.readText())
            else Json.parse(ctx.assets.open("seed.json").bufferedReader().use { it.readText() })
        } catch (e: Exception) {
            try {
                Json.parse(ctx.assets.open("seed.json").bufferedReader().use { it.readText() })
            } catch (e2: Exception) {
                State("سيتى كاش - محمد عرفه", 0.0, 0.0, emptyList(), emptyList(), emptyList(), emptyList())
            }
        }
    }

    fun save(ctx: Context, state: State) {
        try {
            File(ctx.filesDir, FILE).writeText(Json.write(state))
        } catch (e: Exception) {
            // never crash a tap because a write failed
        }
    }
}
