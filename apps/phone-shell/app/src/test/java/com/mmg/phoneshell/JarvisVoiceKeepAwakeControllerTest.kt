package com.mmg.phoneshell

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class JarvisVoiceKeepAwakeControllerTest {
  @Test
  fun setActiveTrueAppliesScreenAndWakeOnce() {
    var screenOnCalls = 0
    var screenOnValue: Boolean? = null
    var acquireCount = 0
    var releaseCount = 0
    val controller = JarvisVoiceKeepAwakeController(
      setKeepScreenOn = { next ->
        screenOnCalls += 1
        screenOnValue = next
      },
      acquirePartialWake = { acquireCount += 1 },
      releasePartialWake = { releaseCount += 1 },
    )

    controller.setActive(true)
    controller.setActive(true) // idempotent

    assertTrue(controller.isActive())
    assertEquals(1, screenOnCalls)
    assertEquals(true, screenOnValue)
    assertEquals(1, acquireCount)
    assertEquals(0, releaseCount)
  }

  @Test
  fun setActiveFalseAndReleaseClearWake() {
    var screenOnValue: Boolean? = null
    var acquireCount = 0
    var releaseCount = 0
    val controller = JarvisVoiceKeepAwakeController(
      setKeepScreenOn = { next -> screenOnValue = next },
      acquirePartialWake = { acquireCount += 1 },
      releasePartialWake = { releaseCount += 1 },
    )

    controller.setActive(true)
    controller.setActive(false)
    assertFalse(controller.isActive())
    assertEquals(false, screenOnValue)
    assertEquals(1, acquireCount)
    assertEquals(1, releaseCount)

    controller.release() // already clear
    assertEquals(1, releaseCount)
  }
}
