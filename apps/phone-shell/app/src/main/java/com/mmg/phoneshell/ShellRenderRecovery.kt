package com.mmg.phoneshell

/**
 * WebView renderer death. The host must handle it (return true from
 * onRenderProcessGone) and build a new WebView. Returning false kills the app.
 */
data class ShellRenderRecoveryDecision(
  val handled: Boolean,
  val recreate: Boolean,
  val reason: String,
)

object ShellRenderRecovery {
  fun decide(didCrash: Boolean?, rendererPriorityAtExit: Int? = null): ShellRenderRecoveryDecision {
    val why = when (didCrash) {
      true -> "renderer crashed"
      false -> "renderer killed by the system"
      null -> "renderer gone"
    }
    val priority = rendererPriorityAtExit?.let { " priority=$it" }.orEmpty()
    return ShellRenderRecoveryDecision(
      handled = true,
      recreate = true,
      reason = why + priority,
    )
  }
}
