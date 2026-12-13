package com.mmg.phoneshell

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.BufferedInputStream
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.ServerSocket
import java.net.URL
import java.nio.file.Files
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.zip.GZIPOutputStream

class HomeLoopbackProxyTest {
  @Test
  fun joinHomeUrlKeepsPathAndQueryOnHomeBase() {
    val home = "http://100.64.0.1:47321"
    assertEquals(
      "http://100.64.0.1:47321/index.html",
      HomeLoopbackProxy.joinHomeUrl(home, "/index.html", null),
    )
    assertEquals(
      "http://100.64.0.1:47321/v1/health",
      HomeLoopbackProxy.joinHomeUrl(home, "v1/health", null),
    )
    assertEquals(
      "http://100.64.0.1:47321/v1/invoke?x=1",
      HomeLoopbackProxy.joinHomeUrl(home, "/v1/invoke", "x=1"),
    )
  }

  @Test
  fun splitPathQueryHandlesOriginAndAbsoluteForms() {
    assertEquals("/" to null, HomeLoopbackProxy.splitPathQuery("/"))
    assertEquals("/assets/app.js" to null, HomeLoopbackProxy.splitPathQuery("/assets/app.js"))
    assertEquals("/v1/health" to "a=1", HomeLoopbackProxy.splitPathQuery("/v1/health?a=1"))
    assertEquals(
      "/index.html" to null,
      HomeLoopbackProxy.splitPathQuery("http://127.0.0.1:9/index.html"),
    )
  }

  @Test
  fun hopByHopHeadersAreFiltered() {
    assertTrue(HomeLoopbackProxy.isHopByHop("Host"))
    assertTrue(HomeLoopbackProxy.isHopByHop("Connection"))
    assertTrue(HomeLoopbackProxy.isHopByHop("Transfer-Encoding"))
    assertFalse(HomeLoopbackProxy.isHopByHop("Authorization"))
    assertFalse(HomeLoopbackProxy.isHopByHop("Content-Type"))
    assertFalse(HomeLoopbackProxy.isHopByHop("Accept-Encoding"))
  }

  @Test
  fun identifiesImmutableHashedAssetsUnderAssetsDir() {
    assertTrue(HomeLoopbackProxy.isImmutableHashedAsset("/assets/index-DSHkmbvV.js"))
    assertTrue(HomeLoopbackProxy.isImmutableHashedAsset("/assets/app-a1b2c3d4.css"))
    assertTrue(HomeLoopbackProxy.isImmutableHashedAsset("/assets/chunk-AbCdEf12.mjs"))
    assertTrue(HomeLoopbackProxy.isImmutableHashedAsset("/assets/inter.woff2"))
    assertFalse(HomeLoopbackProxy.isImmutableHashedAsset("/index.html"))
    assertFalse(HomeLoopbackProxy.isImmutableHashedAsset("/"))
    assertFalse(HomeLoopbackProxy.isImmutableHashedAsset("/assets/app.js"))
    assertFalse(HomeLoopbackProxy.isImmutableHashedAsset("/index-DSHkmbvV.js"))
  }

  @Test
  fun rewriteHostHeaderIncludesNonDefaultPort() {
    assertEquals("100.64.0.1:47321", HomeLoopbackProxy.rewriteHostHeader("http://100.64.0.1:47321"))
  }

  @Test
  fun workerExecutorIsBoundedWithKeepAliveAndQueueCap() {
    val exec = HomeLoopbackProxy.createWorkerExecutor()
    try {
      assertTrue("maxPoolSize should be in 16..24", exec.maximumPoolSize in 16..24)
      assertEquals(30L, exec.getKeepAliveTime(TimeUnit.SECONDS))
      assertTrue(exec.allowsCoreThreadTimeOut())
      assertEquals(HomeLoopbackProxy.MAX_QUEUE_SIZE, exec.queue.remainingCapacity())
    } finally {
      exec.shutdownNow()
    }
  }

  @Test
  fun streamHelpersCopyMultiChunkPayloadsExactly() {
    val payload = ByteArray(100_000) { i -> ((i * 31) and 0xFF).toByte() }
    val out1 = ByteArrayOutputStream()
    val copied1 = HomeLoopbackProxy.streamCopy(ByteArrayInputStream(payload), out1, bufferSize = 16 * 1024)
    assertEquals(payload.size.toLong(), copied1)
    assertArrayEquals(payload, out1.toByteArray())

    val out2 = ByteArrayOutputStream()
    val copied2 = HomeLoopbackProxy.streamFixedBytes(ByteArrayInputStream(payload), out2, 50_000L, bufferSize = 16 * 1024)
    assertEquals(50_000L, copied2)
    assertArrayEquals(payload.copyOfRange(0, 50_000), out2.toByteArray())
  }

  @Test
  fun streamsLargeResponseAndPostRequestBodyEndToEnd() {
    val expectedResponse = ByteArray(96 * 1024) { i -> ((i + 17) and 0x7F).toByte() }
    val expectedRequest = ByteArray(48 * 1024) { i -> ((i + 5) and 0x7F).toByte() }
    val receivedOnUpstream = ByteArrayOutputStream()

    val upstream = ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))
    val upstreamThread = Thread {
      try {
        upstream.accept().use { sock ->
          val input = BufferedInputStream(sock.getInputStream())
          // Read HTTP request headers
          val headerBuf = ByteArrayOutputStream()
          var prev = -1
          while (true) {
            val b = input.read()
            if (b < 0) break
            headerBuf.write(b)
            val arr = headerBuf.toByteArray()
            if (prev == '\r'.code && b == '\n'.code && arr.size >= 4 &&
              arr[arr.size - 4] == '\r'.code.toByte() &&
              arr[arr.size - 3] == '\n'.code.toByte()
            ) {
              break
            }
            prev = b
          }
          val headerText = headerBuf.toString("ISO-8859-1")
          val cl = headerText.lines()
            .firstOrNull { it.lowercase().startsWith("content-length:") }
            ?.substringAfter(":")
            ?.trim()
            ?.toIntOrNull()
            ?: 0
          val buf = ByteArray(4096)
          var remaining = cl
          while (remaining > 0) {
            val r = input.read(buf, 0, minOf(buf.size, remaining))
            if (r < 0) break
            receivedOnUpstream.write(buf, 0, r)
            remaining -= r
          }

          val out = sock.getOutputStream()
          val respHeader = "HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Length: ${expectedResponse.size}\r\nConnection: close\r\n\r\n"
          out.write(respHeader.toByteArray(Charsets.ISO_8859_1))
          out.write(expectedResponse)
          out.flush()
        }
      } catch (_: Exception) {
        /* closed */
      }
    }.apply {
      isDaemon = true
      start()
    }

    val tempDir: File = Files.createTempDirectory("bcc-proxy-stream-test").toFile()
    val proxy = HomeLoopbackProxy.startInternal(
      homeBaseUrl = "http://127.0.0.1:${upstream.localPort}",
      diskMirror = ShellDiskMirror(tempDir),
      networkUsable = { true },
      serverSocketFactory = { ServerSocket(0, 50, InetAddress.getByName("127.0.0.1")) },
    )
    assertNotNull(proxy)
    try {
      val conn = (URL("${proxy!!.loopbackBaseUrl}/v1/invoke").openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        doOutput = true
        setFixedLengthStreamingMode(expectedRequest.size)
        setRequestProperty("Content-Type", "application/octet-stream")
      }
      conn.outputStream.use { it.write(expectedRequest) }
      assertEquals(200, conn.responseCode)
      val got = conn.inputStream.use { it.readBytes() }
      conn.disconnect()

      assertArrayEquals(expectedRequest, receivedOnUpstream.toByteArray())
      assertArrayEquals(expectedResponse, got)
    } finally {
      proxy?.stop()
      runCatching { upstream.close() }
      upstreamThread.join(2_000)
      tempDir.deleteRecursively()
    }
  }

  @Test
  fun saturatedBoundedPoolRejectsGracefullyWith503() {
    val releaseGate = CountDownLatch(1)
    val tinyPool = HomeLoopbackProxy.createWorkerExecutor(maxThreads = 1, queueCapacity = 1)
    // Occupy the 1 worker thread and the 1 queue slot so the next request is rejected.
    val started = CountDownLatch(1)
    tinyPool.execute {
      started.countDown()
      releaseGate.await(5, TimeUnit.SECONDS)
    }
    assertTrue(started.await(2, TimeUnit.SECONDS))
    tinyPool.execute {
      releaseGate.await(5, TimeUnit.SECONDS)
    }

    val tempDir: File = Files.createTempDirectory("bcc-proxy-503-test").toFile()
    val proxy = HomeLoopbackProxy.startInternal(
      homeBaseUrl = "http://127.0.0.1:47321",
      diskMirror = ShellDiskMirror(tempDir),
      networkUsable = { true },
      workerExecutor = tinyPool,
      serverSocketFactory = { ServerSocket(0, 50, InetAddress.getByName("127.0.0.1")) },
    )
    assertNotNull(proxy)
    try {
      val conn = (URL("${proxy!!.loopbackBaseUrl}/v1/health").openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        connectTimeout = 2_000
        readTimeout = 2_000
      }
      val status = conn.responseCode
      val body = conn.errorStream?.use { it.readBytes().toString(Charsets.UTF_8) }.orEmpty()
      conn.disconnect()
      assertEquals(503, status)
      assertTrue("Expected busy message, got: $body", body.contains("busy", ignoreCase = true))
    } finally {
      releaseGate.countDown()
      proxy?.stop()
      tempDir.deleteRecursively()
    }
  }

  @Test
  fun servesCachedHashedAssetsImmediatelyFromDiskWithoutUpstreamRequest() {
    val upstreamHits = AtomicInteger(0)
    val upstream = ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))
    val upstreamThread = Thread {
      try {
        while (!upstream.isClosed) {
          val sock = upstream.accept()
          upstreamHits.incrementAndGet()
          sock.close()
        }
      } catch (_: Exception) {
        /* closed */
      }
    }.apply {
      isDaemon = true
      start()
    }

    val tempDir: File = Files.createTempDirectory("bcc-proxy-hashed-disk-test").toFile()
    val mirror = ShellDiskMirror(tempDir)
    val assetPath = "/assets/index-DSHkmbvV.js"
    val assetBytes = "console.log('cached immutable bundle');".toByteArray(Charsets.UTF_8)
    mirror.write(assetPath, "text/javascript", "utf-8", assetBytes, "\"etag123\"")

    val proxy = HomeLoopbackProxy.startInternal(
      homeBaseUrl = "http://127.0.0.1:${upstream.localPort}",
      diskMirror = mirror,
      networkUsable = { true },
      serverSocketFactory = { ServerSocket(0, 50, InetAddress.getByName("127.0.0.1")) },
    )
    assertNotNull(proxy)
    try {
      val conn = (URL("${proxy!!.loopbackBaseUrl}$assetPath").openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        connectTimeout = 2_000
        readTimeout = 2_000
      }
      assertEquals(200, conn.responseCode)
      assertEquals("disk-immutable", conn.getHeaderField("x-bcc-shell-cache"))
      val body = conn.inputStream.use { it.readBytes() }
      conn.disconnect()

      assertArrayEquals(assetBytes, body)
      assertEquals("Upstream home should not be hit for cached hashed /assets/* files", 0, upstreamHits.get())
    } finally {
      proxy?.stop()
      runCatching { upstream.close() }
      upstreamThread.join(2_000)
      tempDir.deleteRecursively()
    }
  }

  @Test
  fun decompressesGzipStaticAssetAndRetriesOnceOnTransientError() {
    val plainPayload = ("export const hello = 'Business Control Centre';\n").repeat(80).toByteArray(Charsets.UTF_8)
    val gzippedBytes = ByteArrayOutputStream().apply {
      GZIPOutputStream(this).use { it.write(plainPayload) }
    }.toByteArray()

    val attempts = AtomicInteger(0)
    val upstream = ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))
    val upstreamThread = Thread {
      try {
        while (!upstream.isClosed) {
          upstream.accept().use { sock ->
            val n = attempts.incrementAndGet()
            if (n == 1) {
              // Simulate a transient socket drop on first attempt
              return@use
            }
            val input = BufferedInputStream(sock.getInputStream())
            val headerBuf = ByteArrayOutputStream()
            var prev = -1
            while (true) {
              val b = input.read()
              if (b < 0) break
              headerBuf.write(b)
              val arr = headerBuf.toByteArray()
              if (prev == '\r'.code && b == '\n'.code && arr.size >= 4 &&
                arr[arr.size - 4] == '\r'.code.toByte() &&
                arr[arr.size - 3] == '\n'.code.toByte()
              ) {
                break
              }
              prev = b
            }
            val out = sock.getOutputStream()
            val respHeader = "HTTP/1.1 200 OK\r\n" +
              "Content-Type: text/javascript; charset=utf-8\r\n" +
              "Content-Encoding: gzip\r\n" +
              "ETag: \"gz1\"\r\n" +
              "Content-Length: ${gzippedBytes.size}\r\n" +
              "Connection: close\r\n\r\n"
            out.write(respHeader.toByteArray(Charsets.ISO_8859_1))
            out.write(gzippedBytes)
            out.flush()
          }
        }
      } catch (_: Exception) {
        /* closed */
      }
    }.apply {
      isDaemon = true
      start()
    }

    val tempDir: File = Files.createTempDirectory("bcc-proxy-gzip-retry-test").toFile()
    val mirror = ShellDiskMirror(tempDir)
    val proxy = HomeLoopbackProxy.startInternal(
      homeBaseUrl = "http://127.0.0.1:${upstream.localPort}",
      diskMirror = mirror,
      networkUsable = { true },
      serverSocketFactory = { ServerSocket(0, 50, InetAddress.getByName("127.0.0.1")) },
    )
    assertNotNull(proxy)
    try {
      val conn = (URL("${proxy!!.loopbackBaseUrl}/assets/fresh-12345678.js").openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        connectTimeout = 2_000
        readTimeout = 4_000
      }
      assertEquals(200, conn.responseCode)
      val body = conn.inputStream.use { it.readBytes() }
      conn.disconnect()

      assertEquals("Should have retried once after transient drop", 2, attempts.get())
      assertArrayEquals(plainPayload, body)
      val mirrored = mirror.read("/assets/fresh-12345678.js")
      assertNotNull(mirrored)
      assertArrayEquals(plainPayload, mirrored!!.bytes)
    } finally {
      proxy?.stop()
      runCatching { upstream.close() }
      upstreamThread.join(2_000)
      tempDir.deleteRecursively()
    }
  }
}
