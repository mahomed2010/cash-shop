package com.mohamed.arafa.cashshop2

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream

/**
 * Writes a [Report] to a real PDF file and opens the phone's share sheet, the same way the
 * customer statement does. Returns an error message when it could not, so a caller can say so.
 */
object ReportShare {

    fun share(context: Context, report: Report, name: String): String? {
        return try {
            val dir = File(context.cacheDir, "statements").apply { mkdirs() }
            val safe = name.replace(Regex("[\\\\/:*?\"<>|]"), "_").ifBlank { "report" }
            val file = File(dir, "$safe-${Fmt.date(System.currentTimeMillis()).replace("/", "-")}.pdf")
            FileOutputStream(file).use { ReportPdf.write(report, it) }

            val uri: Uri = FileProvider.getUriForFile(context, context.packageName + ".fileprovider", file)
            val send = Intent(Intent.ACTION_SEND).apply {
                type = "application/pdf"
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, report.title + " — " + report.sub)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(send, "مشاركة PDF").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            null
        } catch (e: Exception) {
            val msg = "تعذّر تجهيز الـ PDF: " + (e.message ?: e.javaClass.simpleName)
            Toast.makeText(context, msg, Toast.LENGTH_LONG).show()
            msg
        }
    }

    /** File name stem for a report, so a shared file is recognisable in WhatsApp. */
    fun fileName(report: Report): String = report.title + " " + report.sub
}
