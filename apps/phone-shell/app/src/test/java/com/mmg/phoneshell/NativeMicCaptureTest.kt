package com.mmg.phoneshell

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeMicCaptureTest {
  @Test
  fun chunkBase64SplitsOnBoundary() {
    val encoded = "A".repeat(100_000)
    val chunks = NativeMicCapture.chunkBase64(encoded, 48_000)
    assertEquals(3, chunks.size)
    assertEquals(48_000, chunks[0].length)
    assertEquals(48_000, chunks[1].length)
    assertEquals(4_000, chunks[2].length)
    assertEquals(encoded, chunks.joinToString(""))
  }

  @Test
  fun chunkBase64Empty() {
    assertTrue(NativeMicCapture.chunkBase64("").isEmpty())
  }

  @Test
  fun vadStopsAfterSilenceFollowingSpeech() {
    assertFalse(
      NativeMicCapture.vadShouldStop(
        level = 0.01,
        threshold = 0.025,
        nowMs = 2000,
        speechDetectedAt = 0,
        lastVoiceAt = 0,
        silenceMs = 1400,
      ),
    )
    assertFalse(
      NativeMicCapture.vadShouldStop(
        level = 0.05,
        threshold = 0.025,
        nowMs = 2000,
        speechDetectedAt = 1000,
        lastVoiceAt = 1900,
        silenceMs = 1400,
      ),
    )
    assertTrue(
      NativeMicCapture.vadShouldStop(
        level = 0.01,
        threshold = 0.025,
        nowMs = 3000,
        speechDetectedAt = 1000,
        lastVoiceAt = 1500,
        silenceMs = 1400,
      ),
    )
  }
}
