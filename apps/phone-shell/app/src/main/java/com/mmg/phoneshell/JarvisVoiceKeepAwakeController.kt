package com.mmg.phoneshell

/**
 * Holds screen + CPU awake while Phone Jarvis Hands-Free / Live is active so Android
 * display timeout (~30s) does not suspend the WebView mid-conversation.
 *
 * Side effects (window flag / wake lock) are injected so unit tests can verify apply/release
 * without Android instrumentation.
 */
class JarvisVoiceKeepAwakeController(
  private val setKeepScreenOn: (Boolean) -> Unit,
  private val acquirePartialWake: () -> Unit,
  private val releasePartialWake: () -> Unit,
) {
  private var active = false

  fun isActive(): Boolean = active

  fun setActive(next: Boolean) {
    if (active == next) return
    active = next
    setKeepScreenOn(next)
    if (next) {
      acquirePartialWake()
    } else {
      releasePartialWake()
    }
  }

  /** Idempotent release for Activity destroy / stop. */
  fun release() {
    setActive(false)
  }
}
