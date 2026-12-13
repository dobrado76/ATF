package com.mmg.phoneshell

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.file.Files

class ShellExitDiagnosticsTest {
  @Test
  fun classifiesReasonCodesAndNonUserExits() {
    assertEquals("LOW_MEMORY (LMK)", ShellExitDiagnostics.reasonLabel(ShellExitDiagnostics.REASON_LOW_MEMORY))
    assertEquals("CRASH", ShellExitDiagnostics.reasonLabel(ShellExitDiagnostics.REASON_CRASH))
    assertEquals("CRASH_NATIVE", ShellExitDiagnostics.reasonLabel(ShellExitDiagnostics.REASON_CRASH_NATIVE))
    assertEquals("ANR", ShellExitDiagnostics.reasonLabel(ShellExitDiagnostics.REASON_ANR))
    assertEquals("EXCESSIVE_RESOURCE_USAGE", ShellExitDiagnostics.reasonLabel(ShellExitDiagnostics.REASON_EXCESSIVE_RESOURCE_USAGE))
    assertEquals("SIGNALED", ShellExitDiagnostics.reasonLabel(ShellExitDiagnostics.REASON_SIGNALED))

    assertTrue(ShellExitDiagnostics.isNonUserExitReason(ShellExitDiagnostics.REASON_LOW_MEMORY))
    assertTrue(ShellExitDiagnostics.isNonUserExitReason(ShellExitDiagnostics.REASON_CRASH))
    assertTrue(ShellExitDiagnostics.isNonUserExitReason(ShellExitDiagnostics.REASON_ANR))
    assertFalse(ShellExitDiagnostics.isNonUserExitReason(ShellExitDiagnostics.REASON_EXIT_SELF))
    assertFalse(ShellExitDiagnostics.isNonUserExitReason(ShellExitDiagnostics.REASON_USER_REQUESTED))
    assertFalse(ShellExitDiagnostics.isNonUserExitReason(ShellExitDiagnostics.REASON_USER_STOPPED))
  }

  @Test
  fun formatsExitEntryWithMemoryMbAndTruncatedTrace() {
    val longTrace = "frame\n".repeat(600)
    val snapshot = ShellExitDiagnostics.ExitSnapshot(
      timestampMs = 1_700_000_000_000L,
      reason = ShellExitDiagnostics.REASON_LOW_MEMORY,
      status = 9,
      importance = 100,
      pssKb = 256 * 1024L,
      rssKb = 512 * 1024L,
      description = "Killed by lmkd under memory pressure",
      trace = longTrace,
    )
    val formatted = ShellExitDiagnostics.formatExitEntry(snapshot)
    assertTrue(formatted.contains("LOW_MEMORY (LMK)"))
    assertTrue(formatted.contains("PSS=256.0 MB"))
    assertTrue(formatted.contains("RSS=512.0 MB"))
    assertTrue(formatted.contains("Killed by lmkd"))
    assertTrue(formatted.contains("[truncated]"))
  }

  @Test
  fun persistsUncaughtExceptionsToRollingLogWithSizeCap() {
    val dir = Files.createTempDirectory("bcc-exit-diag-test").toFile()
    try {
      ShellExitDiagnostics.recordUncaughtException(
        filesDir = dir,
        threadName = "main",
        error = IllegalStateException("boom-one"),
        timestampMs = 1_700_000_001_000L,
      )
      val log = ShellExitDiagnostics.readRollingLog(dir)
      assertTrue(log.contains("[UNCAUGHT]"))
      assertTrue(log.contains("thread=main"))
      assertTrue(log.contains("IllegalStateException: boom-one"))

      // Append many entries with a tight byte cap and verify log stays bounded & keeps newest.
      for (i in 1..25) {
        ShellExitDiagnostics.appendRollingEntry(
          filesDir = dir,
          entry = "[UNCAUGHT] entry-$i " + "x".repeat(200),
          maxBytes = 1024,
        )
      }
      val capped = ShellExitDiagnostics.readRollingLog(dir)
      assertTrue("Expected log to stay bounded, size=${capped.length}", capped.toByteArray(Charsets.UTF_8).size <= 1100)
      assertTrue(capped.contains("entry-25"))
      assertFalse(capped.contains("entry-1 "))
    } finally {
      dir.deleteRecursively()
    }
  }

  @Test
  fun recordsLatestNonUserExitOnceAndFormatsFullReport() {
    val dir = Files.createTempDirectory("bcc-exit-report-test").toFile()
    try {
      val exits = listOf(
        ShellExitDiagnostics.ExitSnapshot(
          timestampMs = 1_700_000_050_000L,
          reason = ShellExitDiagnostics.REASON_USER_REQUESTED,
          status = 0,
          importance = 100,
          pssKb = 64 * 1024L,
          rssKb = 96 * 1024L,
          description = "User swiped task",
          trace = null,
        ),
        ShellExitDiagnostics.ExitSnapshot(
          timestampMs = 1_700_000_010_000L,
          reason = ShellExitDiagnostics.REASON_EXCESSIVE_RESOURCE_USAGE,
          status = 9,
          importance = 100,
          pssKb = 300 * 1024L,
          rssKb = 420 * 1024L,
          description = "excessive cpu/memory",
          trace = "trace-line-1",
        ),
      )

      val recorded = ShellExitDiagnostics.recordLatestNonUserExit(dir, exits)
      assertNotNull(recorded)
      assertEquals(ShellExitDiagnostics.REASON_EXCESSIVE_RESOURCE_USAGE, recorded!!.reason)
      val logAfterFirst = ShellExitDiagnostics.readRollingLog(dir)

      // Calling again with the same timestamp must not duplicate the entry.
      ShellExitDiagnostics.recordLatestNonUserExit(dir, exits)
      val logAfterSecond = ShellExitDiagnostics.readRollingLog(dir)
      assertEquals(logAfterFirst, logAfterSecond)

      val report = ShellExitDiagnostics.formatReport(
        recentExits = exits,
        persistedLog = logAfterSecond,
        sdkInt = 34,
      )
      assertTrue(report.contains("Latest non-user kill: EXCESSIVE_RESOURCE_USAGE"))
      assertTrue(report.contains("PSS=300.0 MB"))
      assertTrue(report.contains("Persisted Shell Crash / Exit Log"))
    } finally {
      dir.deleteRecursively()
    }
  }
}
