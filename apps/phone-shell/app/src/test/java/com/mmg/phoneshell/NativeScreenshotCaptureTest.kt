package com.mmg.phoneshell

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeScreenshotCaptureTest {
  @Test
  fun encodePngDataUrlProducesBase64DataUrlAndRejectsEmpty() {
    assertNull(NativeScreenshotCapture.encodePngDataUrl(ByteArray(0)))

    val sample = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47)
    val encoded = NativeScreenshotCapture.encodePngDataUrl(sample)
    assertEquals("data:image/png;base64,iVBORw==", encoded)
  }

  @Test
  fun computeTargetDimensionsPreservesSmallAndScalesLargeProportionally() {
    assertNull(NativeScreenshotCapture.computeTargetDimensions(0, 800))
    assertNull(NativeScreenshotCapture.computeTargetDimensions(400, -1))

    assertEquals(1080 to 1920, NativeScreenshotCapture.computeTargetDimensions(1080, 1920))
    assertEquals(864 to 1920, NativeScreenshotCapture.computeTargetDimensions(1440, 3200))
    assertEquals(1920 to 960, NativeScreenshotCapture.computeTargetDimensions(3840, 1920))
  }

  @Test
  fun buildResultScriptEscapesPayloadAndTargetsCallback() {
    val script = NativeScreenshotCapture.buildResultScript(
      requestId = "req-1",
      dataUrl = "data:image/png;base64,AAAA",
      error = null,
    )
    assertTrue(script.contains("window.__bccPhoneScreenshotResult(\"req-1\",\"data:image/png;base64,AAAA\",null)"))

    val errScript = NativeScreenshotCapture.buildResultScript(
      requestId = "req-2",
      dataUrl = null,
      error = "Line 1\n\"quoted\"",
    )
    assertTrue(errScript.contains("window.__bccPhoneScreenshotResult(\"req-2\",null,\"Line 1\\n\\\"quoted\\\"\")"))
  }

  @Test
  fun captureWithFallbackUsesPixelCopyFirstAndSkipsCanvasOnSuccess() {
    var fallbackCalled = false
    val outcome = NativeScreenshotCapture.captureWithFallback(
      tryPixelCopy = { byteArrayOf(1, 2, 3, 4) },
      tryCanvasFallback = {
        fallbackCalled = true
        byteArrayOf(5, 6)
      },
    )

    assertFalse(fallbackCalled)
    assertFalse(outcome.usedFallback)
    assertNull(outcome.error)
    assertNotNull(outcome.dataUrl)
    assertTrue(outcome.dataUrl!!.startsWith("data:image/png;base64,"))
  }

  @Test
  fun captureWithFallbackFallsBackToCanvasWhenPixelCopyFailsOrThrows() {
    val outcome = NativeScreenshotCapture.captureWithFallback(
      tryPixelCopy = { throw IllegalStateException("surface unavailable") },
      tryCanvasFallback = { byteArrayOf(9, 8, 7) },
    )

    assertTrue(outcome.usedFallback)
    assertNull(outcome.error)
    assertNotNull(outcome.dataUrl)
    assertTrue(outcome.dataUrl!!.startsWith("data:image/png;base64,"))
  }

  @Test
  fun captureWithFallbackHandlesOutOfMemoryGracefullyWithoutThrowing() {
    val outcome = NativeScreenshotCapture.captureWithFallback(
      tryPixelCopy = { throw OutOfMemoryError("heap exhausted") },
      tryCanvasFallback = { throw OutOfMemoryError("heap exhausted") },
    )

    assertTrue(outcome.usedFallback)
    assertNull(outcome.dataUrl)
    assertNotNull(outcome.error)
    assertTrue(outcome.error!!.contains("memory", ignoreCase = true))
  }
}
