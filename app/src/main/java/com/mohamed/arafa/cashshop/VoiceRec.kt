package com.mohamed.arafa.cashshop

import android.app.Activity
import android.content.Context
import android.media.MediaRecorder
import java.io.File

/**
 * v124: تسجيل جلسة الأوامر بـMediaRecorder الأصلي (مش WebView) — بيتجنب كل مشاكل
 * getUserMedia جوه الـWebView. بيوفر مستوى الصوت للواجهة عشان تقرر السكوت.
 */
class VoiceRec(private val act: Activity) {

    private var mr: MediaRecorder? = null
    private var file: File? = null
    private var startedAt = 0L

    private fun hasMic(): Boolean =
        act.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == android.content.pm.PackageManager.PERMISSION_GRANTED

    fun start(): String {
        if (!hasMic()) {
            act.runOnUiThread { act.requestPermissions(arrayOf(android.Manifest.permission.RECORD_AUDIO), 4712) }
            return "perm"
        }
        try {
            cancel()
            val f = File(act.cacheDir, "voice-" + System.currentTimeMillis() + ".m4a")
            val r = if (android.os.Build.VERSION.SDK_INT >= 31)
                MediaRecorder(act) else @Suppress("DEPRECATION") MediaRecorder()
            r.setAudioSource(MediaRecorder.AudioSource.MIC)
            r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            r.setAudioSamplingRate(16000)
            r.setAudioChannels(1)
            r.setAudioEncodingBitRate(32000)
            r.setOutputFile(f.absolutePath)
            r.prepare()
            r.start()
            mr = r; file = f; startedAt = System.currentTimeMillis()
            return "ok"
        } catch (e: Exception) {
            cancel()
            return "err:" + (e.message ?: "فشل التسجيل")
        }
    }

    fun amp(): Int = try { mr?.maxAmplitude ?: 0 } catch (e: Exception) { 0 }

    fun durationMs(): Long = if (startedAt == 0L) 0 else System.currentTimeMillis() - startedAt

    fun stop(): Long {
        val d = durationMs()
        try { mr?.stop() } catch (e: Exception) { }
        try { mr?.release() } catch (e: Exception) { }
        mr = null
        return d
    }

    fun cancel() {
        try { mr?.stop() } catch (e: Exception) { }
        try { mr?.release() } catch (e: Exception) { }
        mr = null
        try { file?.delete() } catch (e: Exception) { }
        file = null
        startedAt = 0L
    }

    fun bytes(): ByteArray? = try { file?.readBytes() } catch (e: Exception) { null }
}
