package com.mohamed.arafa.cashshop2

/**
 * تقرير الأرباح وكشف اليوم as A4 PDFs: the same numbers the screens show, laid out for paper.
 *
 * Nothing here invents a figure. Every total comes from [Profit] / [ProfitLedger], so a printed
 * report and the screen it came from can never disagree.
 */
object ProfitReport {

    private val detailColumns = listOf(
        ReportColumn("التاريخ", 1.45f),
        ReportColumn("البيان", 3.1f),
        ReportColumn("النوع", 1.0f),
        ReportColumn("البند", 1.65f),
        ReportColumn("المبلغ (ج)", 1.35f)
    )

    private val ledgerColumns = listOf(
        ReportColumn("الفترة", 2.5f),
        ReportColumn("حركات", 0.95f),
        ReportColumn("ربح (ج)", 1.3f),
        ReportColumn("خصم (ج)", 1.3f),
        ReportColumn("الصافي (ج)", 1.35f)
    )

    private val sheetColumns = listOf(
        ReportColumn("البيان", 3.4f),
        ReportColumn("المبلغ (ج)", 1.6f)
    )

    private val kindLabel = mapOf("gave" to "ربح", "took" to "خصم")

    // ---------------------------------------------------------------- period detail

    fun month(state: State, key: String): Report =
        detail(state, "تقرير أرباح شهر", ProfitLedger.monthLabel(key), "شهر " + ProfitLedger.monthLabel(key), ProfitLedger.inMonth(state, key))

    fun week(state: State, startKey: String): Report =
        detail(state, "تقرير أرباح أسبوع", ProfitLedger.weekLabel(startKey), "أسبوع " + ProfitLedger.weekLabel(startKey), ProfitLedger.inWeek(state, startKey))

    fun day(state: State, key: String): Report =
        detail(state, "تقرير أرباح يوم", Profit.dayLabel(key), "يوم " + Profit.dayLabel(key), ProfitLedger.inDay(state, key))

    /** Convenience for the profits screen: the month currently on screen. */
    fun monthOf(state: State, monthKey: String): Report = month(state, monthKey)

    private fun detail(state: State, kind: String, title: String, sub: String, entries: List<ProfitEntry>): Report {
        val rows = ArrayList<ReportRow>()
        entries.forEach { e ->
            val isGave = e.kind == "gave"
            rows += ReportRow(
                cells = listOf(
                    Fmt.date(e.time),
                    e.note.ifBlank { if (isGave) "ربح" else "خصم" },
                    kindLabel[e.kind] ?: e.kind,
                    e.cat.ifBlank { "—" },
                    Fmt.num(e.amount)
                ),
                colors = listOf(null, null, if (isGave) 0xFF0A6640.toInt() else 0xFFB00020.toInt(), null, if (isGave) 0xFF0A6640.toInt() else 0xFFB00020.toInt())
            )
        }
        rows += breakdown("الخصم حسب البند", entries.filter { it.kind == "took" })
        rows += breakdown("الربح حسب البند", entries.filter { it.kind == "gave" })

        val gave = Profit.gave(entries)
        val took = Profit.took(entries)
        val net = gave - took
        return Report(
            shop = state.shop.ifBlank { "المحل" },
            kind = kind,
            title = title,
            sub = sub,
            stamp = System.currentTimeMillis(),
            columns = detailColumns,
            rows = rows,
            summary = listOf(
                "ربح" to Fmt.num(gave),
                "خصم" to Fmt.num(took),
                "الصافي (ج)" to Fmt.num(net),
                "عدد الحركات" to Fmt.num(entries.size.toDouble())
            ),
            total = listOf("", "الصافي", "", "", Fmt.num(net)),
            note = "الربح " + Fmt.num(gave) + " ج، الخصم " + Fmt.num(took) + " ج، الصافي " + Fmt.num(net) + " ج. الحركات المؤرشفة مش داخلة في الحساب."
        )
    }

    /** One section row plus one row per بند, in the owner's own order for مصاريف الأرباح. */
    private fun breakdown(heading: String, entries: List<ProfitEntry>): List<ReportRow> {
        if (entries.isEmpty()) return emptyList()
        val byCat = entries.groupBy { it.cat.ifBlank { "بدون بند" } }
        val order = Profit.CATS.filter { byCat.containsKey(it) } +
            byCat.keys.filter { it !in Profit.CATS }.sorted()
        if (order.size < 2) return emptyList()
        val out = ArrayList<ReportRow>()
        out += ReportRow(emptyList(), section = heading + " (" + Fmt.num(entries.size.toDouble()) + " " + countWord(entries.size) + ")")
        order.forEach { cat ->
            val list = byCat[cat] ?: return@forEach
            val sum = list.sumOf { it.amount }
            out += ReportRow(
                cells = listOf("", cat, Fmt.num(list.size.toDouble()) + " " + countWord(list.size), "", Fmt.num(sum)),
                colors = listOf(null, null, 0xFF5D7391.toInt(), null, null)
            )
        }
        return out
    }

    // ---------------------------------------------------------------- ledgers

    fun months(state: State): Report =
        ledger(state, "تقرير الأرباح بالشهور", "كل الشهور", ProfitLedger.months(state))

    fun weeks(state: State): Report =
        ledger(state, "تقرير الأرباح بالأسابيع", "كل الأسابيع", ProfitLedger.weeks(state))

    fun days(state: State): Report =
        ledger(state, "تقرير الأرباح بالأيام", "كل الأيام", ProfitLedger.days(state))

    private fun ledger(state: State, title: String, sub: String, rows: List<PeriodRow>): Report {
        val out = rows.map { r ->
            ReportRow(
                cells = listOf(r.label, Fmt.num(r.count.toDouble()), Fmt.num(r.gave), Fmt.num(r.took), Fmt.num(r.net)),
                colors = listOf(null, null, 0xFF0A6640.toInt(), 0xFFB00020.toInt(), if (r.net > 0) 0xFF0A6640.toInt() else if (r.net < 0) 0xFFB00020.toInt() else null)
            )
        }
        val gave = rows.sumOf { it.gave }
        val took = rows.sumOf { it.took }
        val count = rows.sumOf { it.count }
        return Report(
            shop = state.shop.ifBlank { "المحل" },
            kind = "تقرير الأرباح",
            title = title,
            sub = sub,
            stamp = System.currentTimeMillis(),
            columns = ledgerColumns,
            rows = out,
            summary = listOf(
                "ربح" to Fmt.num(gave),
                "خصم" to Fmt.num(took),
                "الصافي (ج)" to Fmt.num(gave - took),
                "عدد الحركات" to Fmt.num(count.toDouble())
            ),
            total = listOf("الإجمالي", Fmt.num(count.toDouble()), Fmt.num(gave), Fmt.num(took), Fmt.num(gave - took)),
            note = "الأرقام دي نفس أرقام شاشة الأرباح. الحركات المؤرشفة مش داخلة في الحساب."
        )
    }

    // ---------------------------------------------------------------- الإجماليات

    fun totals(state: State): Report {
        val t = ProfitLedger.totals(state)
        val live = Profit.live(state)
        val rows = ArrayList<ReportRow>()
        rows += ReportRow(emptyList(), section = "الأرباح")
        rows += kvRow("إجمالي الربح", Fmt.num(t.gave), 0xFF0A6640.toInt())
        rows += kvRow("إجمالي الخصم من الربح", Fmt.num(t.took), 0xFFB00020.toInt())
        rows += kvRow("الصافي", Fmt.num(t.net), if (t.net < 0) 0xFFB00020.toInt() else 0xFF0A6640.toInt())
        rows += kvRow("عدد الحركات", Fmt.num(t.count.toDouble()), null)
        rows += breakdown("الخصم حسب البند", live.filter { it.kind == "took" })
        rows += ReportRow(emptyList(), section = "الأرشيف")
        rows += kvRow("ربح مؤرشف", Fmt.num(t.archGave), null)
        rows += kvRow("خصم مؤرشف", Fmt.num(t.archTook), null)
        rows += kvRow("رصيد الأرشيف", Fmt.num(Math.abs(t.archNet)), null)
        rows += kvRow("معاملات مؤرشفة", Fmt.num(t.archCount.toDouble()), null)
        return Report(
            shop = state.shop.ifBlank { "المحل" },
            kind = "تقرير الأرباح",
            title = "الإجماليات",
            sub = "إجمالي الربح والخصم والصافي",
            stamp = System.currentTimeMillis(),
            columns = detailColumns,
            rows = rows,
            summary = listOf(
                "الصافي (ج)" to Fmt.num(t.net),
                "عدد الحركات" to Fmt.num(t.count.toDouble()),
                "رصيد الأرشيف (ج)" to Fmt.num(Math.abs(t.archNet)),
                "معاملات مؤرشفة" to Fmt.num(t.archCount.toDouble())
            ),
            total = null,
            note = "الأرشيف منفصل عن الأرباح الحالية، وبيتسجل هنا لوحده."
        )
    }

    /** حركة / حركتين / حركات — Arabic counts, not a fixed word. */
    private fun countWord(n: Int): String = when {
        n == 1 -> "حركة واحدة"
        n == 2 -> "حركتين"
        n <= 10 -> "حركات"
        else -> "حركة"
    }

    private fun kvRow(label: String, value: String, color: Int?): ReportRow =
        ReportRow(cells = listOf("", label, "", "", value), colors = listOf(null, null, null, null, color), bold = true)

    // ---------------------------------------------------------------- كشف اليوم

    /** كشف اليوم: the day's own lines with their total, and whether the day posted to الأرباح. */
    fun daySheet(state: State, key: String): Report {
        val items = state.days[key]?.items ?: emptyList()
        val rows = items.map { x ->
            ReportRow(cells = listOf(x.name, Fmt.num(x.amount)))
        }
        val total = items.sumOf { it.amount }
        val line = Profit.dayLine(state, key)
        val note = when {
            line == null -> "اليوم ده لسه ما اتسجلش في الأرباح. لما تسجّله بيتحول لسطر واحد اسمه «ربح يوم " + Profit.dayLabel(key) + "»."
            line.archived -> "سطر اليوم في الأرباح مؤرشف، يعني مش داخل في الأرباح الحالية."
            else -> "مسجّل في الأرباح كسطر واحد: " + line.note + " بمبلغ " + Fmt.num(line.amount) + " ج."
        }
        return Report(
            shop = state.shop.ifBlank { "المحل" },
            kind = "كشف اليوم",
            title = "كشف يوم " + Profit.dayLabel(key),
            sub = "سطور ربح اليوم",
            stamp = System.currentTimeMillis(),
            columns = sheetColumns,
            rows = rows,
            summary = listOf(
                "إجمالي اليوم (ج)" to Fmt.num(total),
                "عدد السطور" to Fmt.num(items.size.toDouble()),
                "الحالة" to if (line == null) "غير مسجّل" else "مسجّل",
                "التاريخ" to Profit.dayLabel(key)
            ),
            total = listOf("الإجمالي", Fmt.num(total)),
            note = note
        )
    }
}
