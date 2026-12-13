package com.mmg.phoneshell

import android.content.Context
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Base64
import java.io.File
import org.json.JSONObject

/**
 * Native microphone capture for BCC Phone WebView when cleartext HTTP is not a secure context
 * (no `navigator.mediaDevices` / MediaRecorder in JS). Records AAC/M4A and delivers chunked
 * base64 plus optional amplitude-based Hands-Free VAD via [onEventJson].
 */
class NativeMicCapture(
  private val context: Context,
  private val onEventJson: (String) -> Unit,
) {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var recorder: MediaRecorder? = null
  private var outputFile: File? = null
  private var amplitudeRunnable: Runnable? = null
  private var capturing = false
  private var vadEnabled = false
  private var silenceMs = 1400L
  private var vadThreshold = 0.025
  private var speechDetectedAt = 0L
  private var lastVoiceAt = 0L

  fun isCapturing(): Boolean = capturing

  fun start(optionsJson: String) {
    if (capturing) {
      stop(submit = false)
    }
    val opts = runCatching { JSONObject(optionsJson.ifBlank { "{}" }) }.getOrElse { JSONObject() }
    vadEnabled = opts.optBoolean("vadEnabled", false)
    silenceMs = opts.optLong("silenceMs", 1400L).coerceIn(400L, 5000L)
    vadThreshold = opts.optDouble("vadThreshold", 0.025).coerceIn(0.005, 0.25)
    speechDetectedAt = 0L
    lastVoiceAt = 0L

    val file = File(context.cacheDir, "bcc-native-mic-${System.currentTimeMillis()}.m4a")
    val mediaRecorder = createRecorder()
    try {
      mediaRecorder.setAudioSource(MediaRecorder.AudioSource.VOICE_COMMUNICATION)
      mediaRecorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
      mediaRecorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
      mediaRecorder.setAudioSamplingRate(16_000)
      mediaRecorder.setAudioEncodingBitRate(64_000)
      mediaRecorder.setAudioChannels(1)
      mediaRecorder.setOutputFile(file.absolutePath)
      mediaRecorder.prepare()
      mediaRecorder.start()
    } catch (err: Exception) {
      runCatching { mediaRecorder.release() }
      file.delete()
      emitError(err.message ?: "Could not start native microphone capture.")
      return
    }

    recorder = mediaRecorder
    outputFile = file
    capturing = true
    emit(
      JSONObject()
        .put("type", "started")
        .put("mimeType", MIME_TYPE),
    )
    startAmplitudeLoop()
  }

  fun stop(submit: Boolean) {
    if (!capturing && recorder == null) {
      if (!submit) {
        emit(JSONObject().put("type", "cancelled"))
      }
      return
    }
    stopAmplitudeLoop()
    capturing = false
    val mediaRecorder = recorder
    recorder = null
    val file = outputFile
    outputFile = null

    try {
      mediaRecorder?.stop()
    } catch (_: Exception) {
      // stop() can throw if start never produced a valid session
    }
    runCatching { mediaRecorder?.release() }

    if (!submit) {
      file?.delete()
      emit(JSONObject().put("type", "cancelled"))
      return
    }

    if (file == null || !file.exists()) {
      emitError("No audio was captured. Try speaking a bit longer.")
      return
    }

    try {
      val bytes = file.readBytes()
      file.delete()
      if (bytes.size < MIN_BYTES) {
        emit(
          JSONObject()
            .put("type", "complete")
            .put("mimeType", MIME_TYPE)
            .put("audioBase64", "")
            .put("empty", true),
        )
        return
      }
      deliverBase64(bytes)
    } catch (err: Exception) {
      file.delete()
      emitError(err.message ?: "Could not read recorded audio.")
    }
  }

  fun release() {
    if (capturing || recorder != null) {
      stop(submit = false)
    }
    stopAmplitudeLoop()
  }

  private fun createRecorder(): MediaRecorder =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      MediaRecorder(context)
    } else {
      @Suppress("DEPRECATION")
      MediaRecorder()
    }

  private fun startAmplitudeLoop() {
    stopAmplitudeLoop()
    val runnable = object : Runnable {
      override fun run() {
        if (!capturing) return
        val amp = try {
          recorder?.maxAmplitude ?: 0
        } catch (_: Exception) {
          0
        }
        val level = (amp / 32767.0).coerceIn(0.0, 1.0)
        emit(
          JSONObject()
            .put("type", "level")
            .put("level", level),
        )
        if (vadEnabled) {
          val now = System.currentTimeMillis()
          if (level >= vadThreshold) {
            if (speechDetectedAt == 0L) speechDetectedAt = now
            lastVoiceAt = now
          } else if (
            speechDetectedAt > 0L &&
            now - speechDetectedAt > 350L &&
            now - lastVoiceAt >= silenceMs
          ) {
            stop(submit = true)
            return
          }
        }
        mainHandler.postDelayed(this, AMPLITUDE_POLL_MS)
      }
    }
    amplitudeRunnable = runnable
    mainHandler.postDelayed(runnable, AMPLITUDE_POLL_MS)
  }

  private fun stopAmplitudeLoop() {
    amplitudeRunnable?.let { mainHandler.removeCallbacks(it) }
    amplitudeRunnable = null
  }

  private fun deliverBase64(bytes: ByteArray) {
    val encoded = Base64.encodeToString(bytes, Base64.NO_WRAP)
    emit(
      JSONObject()
        .put("type", "audio-start")
        .put("mimeType", MIME_TYPE)
        .put("byteLength", bytes.size),
    )
    var offset = 0
    while (offset < encoded.length) {
      val end = (offset + CHUNK_CHARS).coerceAtMost(encoded.length)
      emit(
        JSONObject()
          .put("type", "audio-chunk")
          .put("data", encoded.substring(offset, end)),
      )
      offset = end
    }
    emit(
      JSONObject()
        .put("type", "audio-end")
        .put("mimeType", MIME_TYPE),
    )
  }

  private fun emitError(message: String) {
    emit(
      JSONObject()
        .put("type", "error")
        .put("message", message),
    )
  }

  private fun emit(payload: JSONObject) {
    onEventJson(payload.toString())
  }

  companion object {
    const val MIME_TYPE = "audio/mp4"
    private const val MIN_BYTES = 400
    private const val CHUNK_CHARS = 48_000
    private const val AMPLITUDE_POLL_MS = 100L

    /** Split a base64 payload into WebView-safe chunks (pure helper for tests). */
    fun chunkBase64(encoded: String, chunkChars: Int = CHUNK_CHARS): List<String> {
      if (encoded.isEmpty()) return emptyList()
      val out = ArrayList<String>()
      var offset = 0
      while (offset < encoded.length) {
        val end = (offset + chunkChars).coerceAtMost(encoded.length)
        out.add(encoded.substring(offset, end))
        offset = end
      }
      return out
    }

    /** Hands-Free VAD decision for a single amplitude sample (pure helper for tests). */
    fun vadShouldStop(
      level: Double,
      threshold: Double,
      nowMs: Long,
      speechDetectedAt: Long,
      lastVoiceAt: Long,
      silenceMs: Long,
    ): Boolean {
      if (speechDetectedAt <= 0L) return false
      if (level >= threshold) return false
      return nowMs - speechDetectedAt > 350L && nowMs - lastVoiceAt >= silenceMs
    }
  }
}
