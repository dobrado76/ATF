package com.mmg.phoneshell

import java.nio.file.Files
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ShellDiskMirrorTest {
  private val home = "http://100.64.0.1:47321"

  @Test
  fun normalizesRootAndIndexToSameCacheKey() {
    assertEquals("/index.html", ShellDiskMirror.normalizeCachePath("/"))
    assertEquals("/index.html", ShellDiskMirror.normalizeCachePath(""))
    assertEquals("/index.html", ShellDiskMirror.normalizeCachePath("/index.html"))
    assertEquals(
      ShellDiskMirror.cacheKeyForPath("/"),
      ShellDiskMirror.cacheKeyForPath("/index.html"),
    )
  }

  @Test
  fun excludesApiAndBranchPreviewPaths() {
    assertTrue(ShellDiskMirror.isExcludedPath("/v1"))
    assertTrue(ShellDiskMirror.isExcludedPath("/v1/health"))
    assertTrue(ShellDiskMirror.isExcludedPath("/v1/libraries/abc/invoke"))
    assertTrue(ShellDiskMirror.isExcludedPath("/branch-preview"))
    assertTrue(ShellDiskMirror.isExcludedPath("/branch-preview/task-1/"))
    assertTrue(ShellDiskMirror.isExcludedPath("/branch-preview/task-1/assets/index-12345678.js"))

    assertFalse(ShellDiskMirror.shouldMirror("GET", "$home/v1/health", home))
    assertFalse(ShellDiskMirror.shouldMirror("GET", "$home/branch-preview/task-1/", home))
    assertFalse(ShellDiskMirror.shouldMirror("GET", "$home/branch-preview/task-1/assets/app.js", home))
  }

  @Test
  fun mirrorsOnlyGetStaticShellRequestsOnHomeOrigin() {
    assertTrue(ShellDiskMirror.shouldMirror("GET", "$home/", home))
    assertTrue(ShellDiskMirror.shouldMirror("GET", "$home/index.html", home))
    assertTrue(ShellDiskMirror.shouldMirror("GET", "$home/assets/index-DSHkmbvV.js", home))
    assertTrue(ShellDiskMirror.shouldMirror("GET", "$home/assets/app-deadbeef.css", home))
    assertTrue(ShellDiskMirror.shouldMirror("GET", "$home/assets/inter.woff2", home))

    assertFalse(ShellDiskMirror.shouldMirror("POST", "$home/index.html", home))
    assertFalse(ShellDiskMirror.shouldMirror("GET", "https://example.com/assets/app.js", home))
    assertFalse(ShellDiskMirror.shouldMirror("GET", "http://100.64.0.1:9999/index.html", home))
  }

  @Test
  fun writesReadsAndReportsShellReadyOnlyWithIndexAndEntryAsset() {
    val dir = Files.createTempDirectory("mmg-shell-mirror-test").toFile()
    try {
      val mirror = ShellDiskMirror(dir)
      assertFalse(mirror.isShellReady())
      assertNull(mirror.read("/"))

      val html = "<!doctype html><div id='root'></div>".toByteArray(Charsets.UTF_8)
      mirror.write("/", "text/html", "utf-8", html, "\"abc123\"")
      assertFalse(mirror.isShellReady())

      val readHtml = mirror.read("/index.html")
      assertNotNull(readHtml)
      assertArrayEquals(html, readHtml!!.bytes)
      assertEquals("text/html", readHtml.mimeType)
      assertEquals("\"abc123\"", readHtml.etag)

      val js = "console.log('bcc');".toByteArray(Charsets.UTF_8)
      mirror.write("/assets/index-a1b2c3d4.js", "text/javascript", "utf-8", js)
      assertTrue(mirror.isShellReady())

      mirror.clear()
      assertFalse(mirror.isShellReady())
      assertNull(mirror.read("/"))
    } finally {
      dir.deleteRecursively()
    }
  }
}
