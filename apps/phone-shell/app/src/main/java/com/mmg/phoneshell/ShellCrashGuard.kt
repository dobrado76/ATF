package com.mmg.phoneshell

/**
 * Uncaught shell errors. Memory and stack exhaustion still go to the platform
 * handler. Everything else is logged and the activity stays up when it can.
 */
object ShellCrashGuard {
  fun shouldSwallowToKeepProcess(error: Throwable): Boolean =
    error !is OutOfMemoryError && error !is StackOverflowError
}
