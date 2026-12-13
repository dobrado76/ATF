package com.mmg.phoneshell

/**
 * System Back inside BCC Phone. The activity never finishes from Back.
 * Force-stop from the Android app list is the only exit.
 */
enum class ShellBackAction {
  GO_BACK,
  STAY_OPEN,
}

object ShellBackPolicy {
  fun action(canGoBack: Boolean): ShellBackAction =
    if (canGoBack) ShellBackAction.GO_BACK else ShellBackAction.STAY_OPEN

  /** Back is never an exit. */
  fun finishesActivity(@Suppress("UNUSED_PARAMETER") action: ShellBackAction): Boolean = false
}
