package com.mmg.phoneshell

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Persists uncaught Java/Kotlin exceptions and Android `ApplicationExitInfo` (API 30+)
 * process kill diagnostics to a small rolling file in `filesDir` so silent OS kills,
 * LMK/OOM evictions, ANRs, and crashes are immediately diagnosable on the next launch.
 */
object ShellExitDiagnostics {
  internal const val LOG_FILE_NAME = "shell-exit-diagnostics.log"
  internal const val LAST_EXIT_TS_FILE = "shell-last-exit-ts.txt"
  internal const val MAX_LOG_BYTES = 24 * 1024
  internal const val MAX_TRACE_CHARS = 1_600
  internal const val MAX_STACK_CHARS = 2_400

  // Mirror of android.app.ApplicationExitInfo.REASON_* constants for pure JVM testability.
  const val REASON_UNKNOWN = 0
  const val REASON_EXIT_SELF = 1
  const val REASON_SIGNALED = 2
  const val REASON_LOW_MEMORY = 3
  const val REASON_CRASH = 4
  const val REASON_CRASH_NATIVE = 5
  const val REASON_ANR = 6
  const val REASON_INITIALIZATION_FAILURE = 7
  const val REASON_PERMISSION_CHANGE = 8
  const val REASON_EXCESSIVE_RESOURCE_USAGE = 9
  const val REASON_USER_REQUESTED = 10
  const val REASON_USER_STOPPED = 11
  const val REASON_DEPENDENCY_DIED = 12
  const val REASON_OTHER = 13
  const val REASON_FREEZER = 14
  const val REASON_PACKAGE_STATE_CHANGE = 15
  const val REASON_PACKAGE_UPDATED = 16

  data class ExitSnapshot(
    val timestampMs: Long,
    val reason: Int,
    val status: Int,
    val importance: Int,
    val pssKb: Long,
    val rssKb: Long,
    val description: String?,
    val trace: String?,
  )

  private val logLock = Any()

  fun reasonLabel(reason: Int): String = when (reason) {
    REASON_UNKNOWN -> "UNKNOWN"
    REASON_EXIT_SELF -> "EXIT_SELF"
    REASON_SIGNALED -> "SIGNALED"
    REASON_LOW_MEMORY -> "LOW_MEMORY (LMK)"
    REASON_CRASH -> "CRASH"
    REASON_CRASH_NATIVE -> "CRASH_NATIVE"
    REASON_ANR -> "ANR"
    REASON_INITIALIZATION_FAILURE -> "INITIALIZATION_FAILURE"
    REASON_PERMISSION_CHANGE -> "PERMISSION_CHANGE"
    REASON_EXCESSIVE_RESOURCE_USAGE -> "EXCESSIVE_RESOURCE_USAGE"
    REASON_USER_REQUESTED -> "USER_REQUESTED"
    REASON_USER_STOPPED -> "USER_STOPPED"
    REASON_DEPENDENCY_DIED -> "DEPENDENCY_DIED"
    REASON_OTHER -> "OTHER"
    REASON_FREEZER -> "FREEZER"
    REASON_PACKAGE_STATE_CHANGE -> "PACKAGE_STATE_CHANGE"
    REASON_PACKAGE_UPDATED -> "PACKAGE_UPDATED"
    else -> "REASON_$reason"
  }

  fun isNonUserExitReason(reason: Int): Boolean =
    reason != REASON_EXIT_SELF &&
      reason != REASON_USER_REQUESTED &&
      reason != REASON_USER_STOPPED

  fun formatUtcTimestamp(epochMs: Long): String {
    if (epochMs <= 0L) return "unknown-time"
    val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply {
      timeZone = TimeZone.getTimeZone("UTC")
    }
    return fmt.format(Date(epochMs))
  }

  fun formatMbFromKb(kb: Long): String {
    if (kb <= 0L) return "n/a"
    return String.format(Locale.US, "%.1f MB", kb.toDouble() / 1024.0)
  }

  fun truncateText(raw: String?, maxChars: Int): String {
    val trimmed = raw?.trim().orEmpty()
    if (trimmed.isEmpty()) return ""
    if (trimmed.length <= maxChars) return trimmed
    return trimmed.take(maxChars) + "\n… [truncated]"
  }

  fun formatExitEntry(exit: ExitSnapshot): String = buildString {
    append("[OS_EXIT] ").append(formatUtcTimestamp(exit.timestampMs))
    append(" | reason=").append(reasonLabel(exit.reason))
    append(" (code=").append(exit.reason).append(", status=").append(exit.status).append(")")
    append(" | PSS=").append(formatMbFromKb(exit.pssKb))
    append(" RSS=").append(formatMbFromKb(exit.rssKb))
    val desc = exit.description?.trim().orEmpty()
    if (desc.isNotEmpty()) {
      append("\ndescription: ").append(truncateText(desc, 400))
    }
    val trace = truncateText(exit.trace, MAX_TRACE_CHARS)
    if (trace.isNotEmpty()) {
      append("\ntrace:\n").append(trace)
    }
  }

  fun formatUncaughtEntry(
    threadName: String,
    error: Throwable,
    timestampMs: Long = System.currentTimeMillis(),
  ): String {
    val sw = StringWriter()
    error.printStackTrace(PrintWriter(sw))
    val stack = truncateText(sw.toString(), MAX_STACK_CHARS)
    return buildString {
      append("[UNCAUGHT] ").append(formatUtcTimestamp(timestampMs))
      append(" | thread=").append(threadName.ifBlank { "unknown" })
      append(" | ").append(error.javaClass.name)
      val msg = error.message?.trim().orEmpty()
      if (msg.isNotEmpty()) {
        append(": ").append(truncateText(msg, 300))
      }
      if (stack.isNotEmpty()) {
        append("\n").append(stack)
      }
    }
  }

  fun formatRendererGoneEntry(
    reason: String,
    timestampMs: Long = System.currentTimeMillis(),
  ): String = "[WEBVIEW_RENDERER] ${formatUtcTimestamp(timestampMs)} | $reason"

  fun recordUncaughtException(
    filesDir: File,
    threadName: String,
    error: Throwable,
    timestampMs: Long = System.currentTimeMillis(),
  ) {
    runCatching {
      appendRollingEntry(filesDir, formatUncaughtEntry(threadName, error, timestampMs))
    }
  }

  fun recordRendererGone(
    filesDir: File,
    reason: String,
    timestampMs: Long = System.currentTimeMillis(),
  ) {
    runCatching {
      appendRollingEntry(filesDir, formatRendererGoneEntry(reason, timestampMs))
    }
  }

  fun recordLatestNonUserExit(filesDir: File, exits: List<ExitSnapshot>): ExitSnapshot? {
    val latestNonUser = exits.firstOrNull { isNonUserExitReason(it.reason) } ?: return null
    val markerFile = File(filesDir, LAST_EXIT_TS_FILE)
    val lastRecordedTs = runCatching {
      if (markerFile.isFile) markerFile.readText(Charsets.UTF_8).trim().toLongOrNull() ?: 0L else 0L
    }.getOrDefault(0L)
    if (latestNonUser.timestampMs > 0L && latestNonUser.timestampMs <= lastRecordedTs) {
      return latestNonUser
    }
    runCatching {
      appendRollingEntry(filesDir, formatExitEntry(latestNonUser))
      if (!filesDir.exists()) filesDir.mkdirs()
      markerFile.writeText(latestNonUser.timestampMs.toString(), Charsets.UTF_8)
    }
    return latestNonUser
  }

  /**
   * Reads `ActivityManager.getHistoricalProcessExitReasons` (API 30+) and persists
   * the latest non-user OS exit into the rolling diagnostics log. Safe to call on startup.
   */
  fun captureStartupExitReasons(context: Context): List<ExitSnapshot> {
    val snapshots = readHistoricalExitSnapshots(context)
    if (snapshots.isNotEmpty()) {
      recordLatestNonUserExit(context.filesDir, snapshots)
    }
    return snapshots
  }

  fun readHistoricalExitSnapshots(context: Context, maxNum: Int = 5): List<ExitSnapshot> {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return emptyList()
    return runCatching {
      val am = context.getSystemService(ActivityManager::class.java) ?: return emptyList()
      val reasons = am.getHistoricalProcessExitReasons(context.packageName, 0, maxNum)
      reasons.map { info ->
        val traceText = runCatching {
          info.traceInputStream?.use { stream ->
            val buf = ByteArray(MAX_TRACE_CHARS * 2)
            val n = stream.read(buf)
            if (n > 0) String(buf, 0, n, Charsets.UTF_8) else null
          }
        }.getOrNull()
        ExitSnapshot(
          timestampMs = info.timestamp,
          reason = info.reason,
          status = info.status,
          importance = info.importance,
          pssKb = info.pss,
          rssKb = info.rss,
          description = info.description,
          trace = traceText,
        )
      }
    }.getOrDefault(emptyList())
  }

  fun buildFullReport(context: Context): String {
    val recentExits = readHistoricalExitSnapshots(context, maxNum = 5)
    val persistedLog = readRollingLog(context.filesDir)
    return formatReport(
      recentExits = recentExits,
      persistedLog = persistedLog,
      sdkInt = Build.VERSION.SDK_INT,
    )
  }

  fun formatReport(
    recentExits: List<ExitSnapshot>,
    persistedLog: String,
    sdkInt: Int = 30,
  ): String = buildString {
    append("BCC Phone Shell — Exit & Crash Diagnostics\n")
    append("Android API: ").append(sdkInt).append('\n')
    append('\n')
    append("=== Recent OS Process Exits ===\n")
    if (sdkInt < 30) {
      append("ApplicationExitInfo requires Android 11+ (API 30).\n")
    } else if (recentExits.isEmpty()) {
      append("No historical process exits reported by Android yet.\n")
    } else {
      val latestNonUser = recentExits.firstOrNull { isNonUserExitReason(it.reason) }
      if (latestNonUser != null) {
        append("Latest non-user kill: ")
          .append(reasonLabel(latestNonUser.reason))
          .append(" at ")
          .append(formatUtcTimestamp(latestNonUser.timestampMs))
          .append(" (PSS=").append(formatMbFromKb(latestNonUser.pssKb))
          .append(", RSS=").append(formatMbFromKb(latestNonUser.rssKb)).append(")\n\n")
      }
      recentExits.forEachIndexed { idx, exit ->
        append('#').append(idx + 1).append(' ').append(formatExitEntry(exit)).append("\n\n")
      }
    }

    append("=== Persisted Shell Crash / Exit Log ===\n")
    if (persistedLog.isBlank()) {
      append("No crashes or unexpected exits recorded yet.\n")
    } else {
      append(persistedLog.trim()).append('\n')
    }
  }

  fun readRollingLog(filesDir: File): String = synchronized(logLock) {
    val file = File(filesDir, LOG_FILE_NAME)
    if (!file.isFile) return ""
    runCatching { file.readText(Charsets.UTF_8) }.getOrDefault("")
  }

  internal fun appendRollingEntry(filesDir: File, entry: String, maxBytes: Int = MAX_LOG_BYTES) {
    synchronized(logLock) {
      if (!filesDir.exists()) filesDir.mkdirs()
      val file = File(filesDir, LOG_FILE_NAME)
      val existing = if (file.isFile) runCatching { file.readText(Charsets.UTF_8) }.getOrDefault("") else ""
      val separator = if (existing.isBlank()) "" else "\n---\n"
      var combined = existing.trimEnd() + separator + entry.trim()
      val utf8 = combined.toByteArray(Charsets.UTF_8)
      if (utf8.size > maxBytes) {
        // Keep the newest tail up to maxBytes, aligned to an entry boundary when possible.
        val tailStr = String(utf8, utf8.size - maxBytes, maxBytes, Charsets.UTF_8)
        val boundary = tailStr.indexOf("\n---\n")
        combined = if (boundary >= 0 && boundary + 5 < tailStr.length) {
          tailStr.substring(boundary + 5)
        } else {
          tailStr
        }
      }
      val tmp = File(filesDir, "$LOG_FILE_NAME.tmp")
      tmp.writeText(combined + "\n", Charsets.UTF_8)
      if (!tmp.renameTo(file)) {
        file.writeText(combined + "\n", Charsets.UTF_8)
        tmp.delete()
      }
    }
  }
}
