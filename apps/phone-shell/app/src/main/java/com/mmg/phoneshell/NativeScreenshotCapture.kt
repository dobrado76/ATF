package com.mmg.phoneshell

import java.util.Base64
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Pure JVM-testable helpers and fallback orchestrator for native WebView screenshot
 * capture in BCC Phone shell. Keeps PixelCopy → Canvas fallback logic and JS callback
 * formatting isolated from Android framework classes so unit tests run without Robolectric.
 */
object NativeScreenshotCapture {
  const val DEFAULT_MAX_EDGE = 1920
  const val JS_CALLBACK_NAME = "__bccPhoneScreenshotResult"

  data class Outcome(
    val dataUrl: String?,
    val error: String?,
    val usedFallback: Boolean = false,
  )

  /** Scales dimensions down proportionally when the longest edge exceeds [maxEdge]. */
  fun computeTargetDimensions(
    width: Int,
    height: Int,
    maxEdge: Int = DEFAULT_MAX_EDGE,
  ): Pair<Int, Int>? {
    if (width <= 0 || height <= 0) return null
    val longest = max(width, height)
    if (maxEdge <= 0 || longest <= maxEdge) return width to height
    val scale = maxEdge.toDouble() / longest.toDouble()
    val targetW = max(1, (width * scale).roundToInt())
    val targetH = max(1, (height * scale).roundToInt())
    return targetW to targetH
  }

  /** Encodes raw PNG bytes into a `data:image/png;base64,...` URL. */
  fun encodePngDataUrl(pngBytes: ByteArray): String? {
    if (pngBytes.isEmpty()) return null
    val b64 = Base64.getEncoder().encodeToString(pngBytes)
    return "data:image/png;base64,$b64"
  }

  /** JSON-safe string literal with surrounding double quotes. */
  fun quoteJsString(value: String?): String {
    if (value == null) return "null"
    val sb = StringBuilder(value.length + 16)
    sb.append('"')
    for (ch in value) {
      when (ch) {
        '\\' -> sb.append("\\\\")
        '"' -> sb.append("\\\"")
        '\n' -> sb.append("\\n")
        '\r' -> sb.append("\\r")
        '\t' -> sb.append("\\t")
        '\u2028' -> sb.append("\\u2028")
        '\u2029' -> sb.append("\\u2029")
        else -> {
          if (ch.code < 0x20) {
            sb.append(String.format("\\u%04x", ch.code))
          } else {
            sb.append(ch)
          }
        }
      }
    }
    sb.append('"')
    return sb.toString()
  }

  /**
   * Builds a self-contained JS snippet that invokes
   * `window.__bccPhoneScreenshotResult(requestId, dataUrl, error)` without throwing.
   */
  fun buildResultScript(requestId: String, dataUrl: String?, error: String?): String {
    val reqArg = quoteJsString(requestId)
    val dataArg = quoteJsString(dataUrl)
    val errArg = quoteJsString(error)
    return "(function(){try{if(window.$JS_CALLBACK_NAME)window.$JS_CALLBACK_NAME($reqArg,$dataArg,$errArg);}catch(_e){}})();"
  }

  /**
   * Runs primary capture (PixelCopy) and transparently falls back to [tryCanvasFallback]
   * when primary fails or throws. Catches [Throwable] (including [OutOfMemoryError])
   * so screenshot failures never crash or close the Activity.
   */
  fun captureWithFallback(
    tryPixelCopy: () -> ByteArray?,
    tryCanvasFallback: () -> ByteArray?,
  ): Outcome {
    var primaryError: String? = null
    try {
      val primaryBytes = tryPixelCopy()
      if (primaryBytes != null && primaryBytes.isNotEmpty()) {
        val dataUrl = encodePngDataUrl(primaryBytes)
        if (dataUrl != null) {
          return Outcome(dataUrl = dataUrl, error = null, usedFallback = false)
        }
      }
      primaryError = "PixelCopy returned empty image."
    } catch (oom: OutOfMemoryError) {
      primaryError = "Out of memory during PixelCopy capture."
    } catch (t: Throwable) {
      primaryError = t.message?.takeIf { it.isNotBlank() } ?: "PixelCopy capture failed."
    }

    return try {
      val fallbackBytes = tryCanvasFallback()
      if (fallbackBytes != null && fallbackBytes.isNotEmpty()) {
        val dataUrl = encodePngDataUrl(fallbackBytes)
        if (dataUrl != null) {
          return Outcome(dataUrl = dataUrl, error = null, usedFallback = true)
        }
      }
      Outcome(
        dataUrl = null,
        error = primaryError ?: "Screenshot capture returned empty image.",
        usedFallback = true,
      )
    } catch (oom: OutOfMemoryError) {
      Outcome(
        dataUrl = null,
        error = "Not enough memory to capture screenshot.",
        usedFallback = true,
      )
    } catch (t: Throwable) {
      Outcome(
        dataUrl = null,
        error = t.message?.takeIf { it.isNotBlank() } ?: primaryError ?: "Screenshot capture failed.",
        usedFallback = true,
      )
    }
  }
}
