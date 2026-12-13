package com.mmg.phoneshell

import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URI
import java.net.URL
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.zip.GZIPInputStream

/**
 * Loopback HTTP reverse proxy so the Phone WebView loads a **secure context**.
 *
 * Cleartext Tailscale `http://100.x:47321` is not a secure context (`getUserMedia` /
 * `RTCPeerConnection` missing). Serving the same home UI at `http://127.0.0.1:<port>`
 * restores WebRTC so OpenAI Live can use the shared JarvisLiveSession path.
 *
 * Static GET responses are mirrored to [ShellDiskMirror] while home is answering (ETag /
 * write-through). Non-static API/media requests and responses are streamed directly in
 * fixed 16 KB chunks using a bounded worker pool so slow Tailscale traffic cannot exhaust
 * threads or heap. Phone is online-only — unreachable home returns 503, never a commute shell.
 */
class HomeLoopbackProxy private constructor(
  private val serverSocket: ServerSocket,
  private val homeBaseUrl: String,
  private val diskMirror: ShellDiskMirror,
  private val networkUsable: () -> Boolean,
  private val apiNetworkUsable: () -> Boolean,
  private val onShellReady: () -> Unit,
  private val onHomeReachable: () -> Unit,
  private val onHomeUnreachable: () -> Unit,
  internal val workerExecutor: ThreadPoolExecutor = createWorkerExecutor(),
) {
  private val running = AtomicBoolean(true)

  val port: Int = serverSocket.localPort

  val loopbackBaseUrl: String = "http://127.0.0.1:$port"

  fun phoneUrl(): String = Prefs.phoneUrl(loopbackBaseUrl)

  fun stop() {
    if (!running.getAndSet(false)) return
    try {
      serverSocket.close()
    } catch (_: Exception) {
      /* ignore */
    }
    workerExecutor.shutdownNow()
  }

  private fun acceptLoop() {
    while (running.get()) {
      val client = try {
        serverSocket.accept()
      } catch (_: Exception) {
        if (!running.get()) break
        continue
      }
      try {
        workerExecutor.execute {
          try {
            handleClient(client)
          } catch (_: Throwable) {
            /* per-request failure must not kill the proxy */
          } finally {
            runCatching { client.close() }
          }
        }
      } catch (_: RejectedExecutionException) {
        runCatching {
          client.soTimeout = REJECT_TIMEOUT_MS
          writeBusy503(BufferedOutputStream(client.getOutputStream()))
        }
        runCatching { client.close() }
      }
    }
  }

  private fun handleClient(client: Socket) {
    client.soTimeout = CLIENT_TIMEOUT_MS
    val input = BufferedInputStream(client.getInputStream())
    val output = BufferedOutputStream(client.getOutputStream())
    val request = readHttpRequestHead(input) ?: run {
      writeSimpleError(output, 400, "Bad Request")
      return
    }

    val path = request.path.ifEmpty { "/" }
    val targetUrl = joinHomeUrl(homeBaseUrl, path, request.query)

    if (
      request.method.equals("GET", ignoreCase = true) &&
      ShellDiskMirror.isStaticShellPath(path)
    ) {
      val staticResponse = serveStatic(path, targetUrl, request.headers)
      writeResponse(output, staticResponse)
      return
    }

    proxyToHomeStreaming(request, targetUrl, input, output)
  }

  private fun serveStatic(
    path: String,
    targetUrl: String,
    requestHeaders: Map<String, String>,
  ): ProxyResponse {
    val cached = diskMirror.read(path)
    // Content-hashed immutable assets under /assets/ never change for a given filename:
    // serve directly from disk (0 ms network round-trip) without hitting home.
    if (cached != null && isImmutableHashedAsset(path)) {
      return ProxyResponse(
        200,
        "OK",
        defaultHeaders(path, cached.mimeType, cached.charset, "disk-immutable"),
        cached.bytes,
      )
    }

    val unreachable = {
      ProxyResponse(
        503,
        "Service Unavailable",
        mapOf("content-type" to "text/plain; charset=utf-8"),
        "Home unreachable. Phone is online-only — leave BCC awake on Tailscale.".toByteArray(Charsets.UTF_8),
      )
    }

    // Online-only: never serve disk/bundled shell when home is down (no commute cold open).
    if (!networkUsable()) {
      return unreachable()
    }

    // 1 quick retry on transient socket/connect error so a brief Wi-Fi/Tailscale wake blip
    // does not fail the entire page load.
    for (attempt in 0..1) {
      try {
        val conn = (URL(targetUrl).openConnection() as HttpURLConnection).apply {
          requestMethod = "GET"
          connectTimeout = MIRROR_CONNECT_TIMEOUT_MS
          readTimeout = MIRROR_READ_TIMEOUT_MS
          instanceFollowRedirects = true
          copyForwardHeaders(requestHeaders, this)
          setRequestProperty("Accept-Encoding", "gzip")
          if (!cached?.etag.isNullOrBlank()) {
            setRequestProperty("If-None-Match", cached!!.etag)
          }
        }
        try {
          val status = conn.responseCode
          if (status == HttpURLConnection.HTTP_NOT_MODIFIED && cached != null) {
            onHomeReachable()
            return ProxyResponse(200, "OK", defaultHeaders(path, cached.mimeType, cached.charset, "disk"), cached.bytes)
          }
          val rawStream = if (status in 200..299) conn.inputStream else conn.errorStream
          val bytes = rawStream?.use { stream ->
            if ("gzip".equals(conn.contentEncoding?.trim(), ignoreCase = true)) {
              GZIPInputStream(stream).use { it.readBytes() }
            } else {
              stream.readBytes()
            }
          } ?: ByteArray(0)
          if (status in 200..299 && bytes.isNotEmpty()) {
            onHomeReachable()
            val (mimeType, charset) = ShellDiskMirror.parseContentType(conn.contentType, path)
            val etag = conn.getHeaderField("ETag")
            diskMirror.write(path, mimeType, charset, bytes, etag)
            if (diskMirror.isShellReady()) onShellReady()
            return ProxyResponse(200, "OK", defaultHeaders(path, mimeType, charset, "live"), bytes)
          } else {
            return unreachable()
          }
        } finally {
          conn.disconnect()
        }
      } catch (_: IOException) {
        if (attempt == 0 && running.get() && networkUsable()) {
          try {
            Thread.sleep(STATIC_RETRY_DELAY_MS)
          } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            break
          }
          continue
        }
        onHomeUnreachable()
        return unreachable()
      } catch (_: Exception) {
        onHomeUnreachable()
        return unreachable()
      }
    }
    onHomeUnreachable()
    return unreachable()
  }

  private fun proxyToHomeStreaming(
    request: ParsedRequestHead,
    targetUrl: String,
    clientInput: InputStream,
    clientOutput: OutputStream,
  ) {
    if (!apiNetworkUsable()) {
      writeResponse(
        clientOutput,
        ProxyResponse(
          503,
          "Service Unavailable",
          mapOf("content-type" to "application/json; charset=utf-8"),
          """{"ok":false,"error":"Home unreachable."}""".toByteArray(Charsets.UTF_8),
        ),
      )
      return
    }

    var headersWritten = false
    try {
      val method = request.method
      val allowsRequestBody =
        !method.equals("GET", ignoreCase = true) && !method.equals("HEAD", ignoreCase = true)
      val conn = (URL(targetUrl).openConnection() as HttpURLConnection).apply {
        requestMethod = method
        connectTimeout = API_CONNECT_TIMEOUT_MS
        readTimeout = API_READ_TIMEOUT_MS
        instanceFollowRedirects = true
        doInput = true
        copyForwardHeaders(request.headers, this)
        if (allowsRequestBody) {
          when {
            request.isChunked -> {
              doOutput = true
              setChunkedStreamingMode(STREAM_BUFFER_BYTES)
            }
            request.contentLength > 0L -> {
              doOutput = true
              setFixedLengthStreamingMode(request.contentLength)
            }
          }
        }
      }
      try {
        if (conn.doOutput) {
          conn.outputStream.use { upstreamOut ->
            if (request.isChunked) {
              streamChunkedRequestBody(clientInput, upstreamOut, MAX_BODY_BYTES)
            } else if (request.contentLength > 0L) {
              val copied = streamFixedBytes(clientInput, upstreamOut, request.contentLength)
              if (copied < request.contentLength) {
                throw java.io.EOFException("Truncated request body ($copied/${request.contentLength})")
              }
            }
            upstreamOut.flush()
          }
        }

        val status = conn.responseCode
        val message = conn.responseMessage ?: "OK"
        val headers = linkedMapOf<String, String>()
        conn.headerFields?.forEach { (key, values) ->
          if (key == null) return@forEach
          val lower = key.lowercase()
          if (lower == "transfer-encoding" || lower == "content-length" || lower == "connection") {
            return@forEach
          }
          val value = values?.lastOrNull() ?: return@forEach
          headers[key] = value
        }
        if (!headers.keys.any { it.equals("content-type", ignoreCase = true) }) {
          headers["content-type"] = conn.contentType ?: "application/octet-stream"
        }
        val upstreamLength = conn.contentLengthLong
        if (upstreamLength >= 0L) {
          headers["content-length"] = upstreamLength.toString()
        }
        headers["connection"] = "close"

        writeHeaderBlock(clientOutput, status, message, headers)
        clientOutput.flush()
        headersWritten = true

        val hasResponseBody =
          !method.equals("HEAD", ignoreCase = true) &&
            status !in 100..199 &&
            status != 204 &&
            status != 304
        if (hasResponseBody) {
          val stream: InputStream? =
            if (status in 200..299) conn.inputStream else conn.errorStream
          stream?.use { upstreamIn ->
            streamCopy(upstreamIn, clientOutput)
          }
          clientOutput.flush()
        }
      } finally {
        conn.disconnect()
      }
    } catch (err: Exception) {
      if (!headersWritten) {
        onHomeUnreachable()
        val message = (err.message ?: "Proxy error").take(200)
        writeResponse(
          clientOutput,
          ProxyResponse(
            502,
            "Bad Gateway",
            mapOf("content-type" to "application/json; charset=utf-8"),
            """{"ok":false,"error":${jsonString(message)}}""".toByteArray(Charsets.UTF_8),
          ),
        )
      }
    }
  }

  companion object {
    private const val MIRROR_CONNECT_TIMEOUT_MS = 8_000
    private const val MIRROR_READ_TIMEOUT_MS = 12_000
    private const val STATIC_RETRY_DELAY_MS = 250L
    private const val API_CONNECT_TIMEOUT_MS = 15_000
    private const val API_READ_TIMEOUT_MS = 120_000
    private const val CLIENT_TIMEOUT_MS = 120_000
    private const val REJECT_TIMEOUT_MS = 1_500
    private const val MAX_HEADER_BYTES = 64 * 1024
    private const val MAX_BODY_BYTES = 80L * 1024L * 1024L

    internal const val CORE_POOL_SIZE = 4
    internal const val MAX_POOL_SIZE = 20
    internal const val KEEP_ALIVE_SECONDS = 30L
    internal const val MAX_QUEUE_SIZE = 32
    internal const val STREAM_BUFFER_BYTES = 16 * 1024

    internal const val PREFERRED_PORT_START = 47322
    internal const val PREFERRED_PORT_END = 47330
    private const val PRIMARY_PORT_RETRIES = 5
    private const val PRIMARY_PORT_RETRY_DELAY_MS = 60L

    internal fun createWorkerExecutor(
      maxThreads: Int = MAX_POOL_SIZE,
      queueCapacity: Int = MAX_QUEUE_SIZE,
    ): ThreadPoolExecutor {
      val threadCounter = AtomicInteger(1)
      val coreThreads = minOf(CORE_POOL_SIZE, maxThreads).coerceAtLeast(1)
      return ThreadPoolExecutor(
        coreThreads,
        maxThreads.coerceAtLeast(1),
        KEEP_ALIVE_SECONDS,
        TimeUnit.SECONDS,
        LinkedBlockingQueue(queueCapacity.coerceAtLeast(1)),
        { runnable ->
          Thread(runnable, "bcc-home-loopback-${threadCounter.getAndIncrement()}").apply {
            isDaemon = true
          }
        },
        ThreadPoolExecutor.AbortPolicy(),
      ).apply {
        allowCoreThreadTimeOut(true)
      }
    }

    private fun bindLoopbackSocket(): ServerSocket {
      val loopback = InetAddress.getByName("127.0.0.1")
      for (attempt in 0 until PRIMARY_PORT_RETRIES) {
        try {
          return ServerSocket().apply {
            reuseAddress = true
            bind(InetSocketAddress(loopback, PREFERRED_PORT_START), 50)
          }
        } catch (_: Exception) {
          if (attempt + 1 < PRIMARY_PORT_RETRIES) {
            try {
              Thread.sleep(PRIMARY_PORT_RETRY_DELAY_MS)
            } catch (_: InterruptedException) {
              Thread.currentThread().interrupt()
              break
            }
          }
        }
      }
      for (candidate in (PREFERRED_PORT_START + 1)..PREFERRED_PORT_END) {
        try {
          return ServerSocket().apply {
            reuseAddress = true
            bind(InetSocketAddress(loopback, candidate), 50)
          }
        } catch (_: Exception) {
          /* try next preferred port */
        }
      }
      return ServerSocket(0, 50, loopback)
    }

    fun start(
      homeBaseUrl: String,
      diskMirror: ShellDiskMirror,
      networkUsable: () -> Boolean,
      apiNetworkUsable: () -> Boolean = networkUsable,
      onShellReady: () -> Unit,
      onHomeReachable: () -> Unit = {},
      onHomeUnreachable: () -> Unit = {},
    ): HomeLoopbackProxy? = startInternal(
      homeBaseUrl = homeBaseUrl,
      diskMirror = diskMirror,
      networkUsable = networkUsable,
      apiNetworkUsable = apiNetworkUsable,
      onShellReady = onShellReady,
      onHomeReachable = onHomeReachable,
      onHomeUnreachable = onHomeUnreachable,
      workerExecutor = createWorkerExecutor(),
      serverSocketFactory = ::bindLoopbackSocket,
    )

    internal fun startInternal(
      homeBaseUrl: String,
      diskMirror: ShellDiskMirror,
      networkUsable: () -> Boolean,
      apiNetworkUsable: () -> Boolean = networkUsable,
      onShellReady: () -> Unit = {},
      onHomeReachable: () -> Unit = {},
      onHomeUnreachable: () -> Unit = {},
      workerExecutor: ThreadPoolExecutor = createWorkerExecutor(),
      serverSocketFactory: () -> ServerSocket = ::bindLoopbackSocket,
    ): HomeLoopbackProxy? {
      val normalizedHome = Prefs.normalizeBaseUrl(homeBaseUrl)
      if (normalizedHome.isEmpty()) return null
      return try {
        val server = serverSocketFactory()
        val proxy = HomeLoopbackProxy(
          serverSocket = server,
          homeBaseUrl = normalizedHome,
          diskMirror = diskMirror,
          networkUsable = networkUsable,
          apiNetworkUsable = apiNetworkUsable,
          onShellReady = onShellReady,
          onHomeReachable = onHomeReachable,
          onHomeUnreachable = onHomeUnreachable,
          workerExecutor = workerExecutor,
        )
        Thread({ proxy.acceptLoop() }, "bcc-home-loopback-accept").apply {
          isDaemon = true
          start()
        }
        proxy
      } catch (_: Exception) {
        runCatching { workerExecutor.shutdownNow() }
        null
      }
    }

    fun joinHomeUrl(homeBaseUrl: String, path: String, query: String?): String {
      val base = Prefs.normalizeBaseUrl(homeBaseUrl).trimEnd('/')
      val normalizedPath = if (path.startsWith("/")) path else "/$path"
      val q = query?.takeIf { it.isNotEmpty() }
      return if (q == null) "$base$normalizedPath" else "$base$normalizedPath?$q"
    }

    fun rewriteHostHeader(homeBaseUrl: String): String {
      val uri = URI(Prefs.normalizeBaseUrl(homeBaseUrl))
      val host = uri.host ?: return "localhost"
      val port = uri.port
      return if (port > 0) "$host:$port" else host
    }

    private val VITE_HASHED_ASSET_REGEX = Regex("""-[A-Za-z0-9_-]{8,}\.(js|css|mjs)$""")
    private val DOTTED_HASHED_ASSET_REGEX = Regex("""\.[a-fA-F0-9]{8,}\.(js|css|mjs)$""")

    internal fun isImmutableHashedAsset(path: String): Boolean {
      val normalized = ShellDiskMirror.normalizeCachePath(path)
      if (!normalized.startsWith("/assets/")) return false
      val fileName = normalized.substringAfterLast('/')
      if (fileName.endsWith(".woff2", ignoreCase = true) || fileName.endsWith(".woff", ignoreCase = true)) {
        return true
      }
      return VITE_HASHED_ASSET_REGEX.containsMatchIn(fileName) ||
        DOTTED_HASHED_ASSET_REGEX.containsMatchIn(fileName)
    }

    internal fun isHopByHop(header: String): Boolean {
      val lower = header.lowercase()
      return lower == "connection" ||
        lower == "keep-alive" ||
        lower == "proxy-authenticate" ||
        lower == "proxy-authorization" ||
        lower == "te" ||
        lower == "trailers" ||
        lower == "transfer-encoding" ||
        lower == "upgrade" ||
        lower == "host" ||
        lower == "content-length"
    }

    private fun copyForwardHeaders(from: Map<String, String>, conn: HttpURLConnection) {
      from.forEach { (key, value) ->
        if (isHopByHop(key)) return@forEach
        conn.setRequestProperty(key, value)
      }
      // Ensure Host matches the real home origin (not 127.0.0.1).
      val home = conn.url
      val host = if (home.port > 0 && home.port != home.defaultPort) {
        "${home.host}:${home.port}"
      } else {
        home.host
      }
      conn.setRequestProperty("Host", host)
    }

    private fun defaultHeaders(path: String, mimeType: String, charset: String, cacheSource: String): Map<String, String> {
      val contentType =
        if (mimeType.startsWith("text/") || mimeType.contains("javascript") || mimeType.contains("json")) {
          "$mimeType; charset=$charset"
        } else {
          mimeType
        }
      val cacheControl =
        if (path.startsWith("/assets/")) {
          "public, max-age=31536000, immutable"
        } else {
          "no-store, no-cache, must-revalidate"
        }
      return mapOf(
        "content-type" to contentType,
        "cache-control" to cacheControl,
        "access-control-allow-origin" to "*",
        "x-bcc-shell-cache" to cacheSource,
        "connection" to "close",
      )
    }

    private fun jsonString(value: String): String =
      "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\""

    private data class ParsedRequestHead(
      val method: String,
      val path: String,
      val query: String?,
      val headers: Map<String, String>,
      val contentLength: Long,
      val isChunked: Boolean,
    )

    private data class ProxyResponse(
      val status: Int,
      val reason: String,
      val headers: Map<String, String>,
      val body: ByteArray,
    )

    private fun readHttpRequestHead(input: InputStream): ParsedRequestHead? {
      val headerBytes = ByteArrayOutputStream()
      var prev = -1
      var headerSize = 0
      while (true) {
        val b = input.read()
        if (b < 0) return null
        headerBytes.write(b)
        headerSize++
        if (headerSize > MAX_HEADER_BYTES) return null
        if (prev == '\r'.code && b == '\n'.code) {
          val bytes = headerBytes.toByteArray()
          if (bytes.size >= 4 &&
            bytes[bytes.size - 4] == '\r'.code.toByte() &&
            bytes[bytes.size - 3] == '\n'.code.toByte() &&
            bytes[bytes.size - 2] == '\r'.code.toByte() &&
            bytes[bytes.size - 1] == '\n'.code.toByte()
          ) {
            break
          }
        }
        prev = b
      }

      val headerText = headerBytes.toByteArray().toString(Charsets.ISO_8859_1)
      val lines = headerText.split("\r\n")
      if (lines.isEmpty()) return null
      val requestLine = lines[0].split(' ')
      if (requestLine.size < 2) return null
      val method = requestLine[0]
      val target = requestLine[1]
      val (path, query) = splitPathQuery(target)

      val headers = linkedMapOf<String, String>()
      for (i in 1 until lines.size) {
        val line = lines[i]
        if (line.isEmpty()) break
        val idx = line.indexOf(':')
        if (idx <= 0) continue
        val name = line.substring(0, idx).trim()
        val value = line.substring(idx + 1).trim()
        headers[name] = value
      }

      val transferEncoding = headers.entries
        .firstOrNull { it.key.equals("transfer-encoding", ignoreCase = true) }
        ?.value
        .orEmpty()
      val isChunked = transferEncoding.lowercase().contains("chunked")

      val contentLength = if (isChunked) {
        0L
      } else {
        headers.entries
          .firstOrNull { it.key.equals("content-length", ignoreCase = true) }
          ?.value
          ?.toLongOrNull()
          ?: 0L
      }
      if (contentLength < 0L || contentLength > MAX_BODY_BYTES) return null
      return ParsedRequestHead(method, path, query, headers, contentLength, isChunked)
    }

    internal fun streamCopy(
      input: InputStream,
      output: OutputStream,
      bufferSize: Int = STREAM_BUFFER_BYTES,
    ): Long {
      val buffer = ByteArray(bufferSize)
      var total = 0L
      while (true) {
        val read = input.read(buffer)
        if (read < 0) break
        if (read > 0) {
          output.write(buffer, 0, read)
          total += read
        }
      }
      return total
    }

    internal fun streamFixedBytes(
      input: InputStream,
      output: OutputStream,
      byteCount: Long,
      bufferSize: Int = STREAM_BUFFER_BYTES,
    ): Long {
      val buffer = ByteArray(bufferSize)
      var remaining = byteCount
      var total = 0L
      while (remaining > 0L) {
        val toRead = minOf(buffer.size.toLong(), remaining).toInt()
        val read = input.read(buffer, 0, toRead)
        if (read < 0) break
        if (read > 0) {
          output.write(buffer, 0, read)
          remaining -= read
          total += read
        }
      }
      return total
    }

    private fun readAsciiLine(input: InputStream, maxLen: Int = 1024): String? {
      val out = ByteArrayOutputStream()
      var prev = -1
      while (out.size() < maxLen) {
        val b = input.read()
        if (b < 0) return null
        if (prev == '\r'.code && b == '\n'.code) {
          val bytes = out.toByteArray()
          return String(bytes, 0, (bytes.size - 1).coerceAtLeast(0), Charsets.ISO_8859_1)
        }
        out.write(b)
        prev = b
      }
      return null
    }

    private fun streamChunkedRequestBody(
      input: InputStream,
      output: OutputStream,
      maxTotalBytes: Long,
    ): Long {
      var total = 0L
      while (true) {
        val sizeLine = readAsciiLine(input) ?: throw java.io.EOFException("Missing chunk size")
        val hexPart = sizeLine.substringBefore(';').trim()
        val chunkSize = hexPart.toLongOrNull(16)
          ?: throw java.io.IOException("Invalid chunk size: $hexPart")
        if (chunkSize < 0L) throw java.io.IOException("Negative chunk size")
        if (chunkSize == 0L) {
          // Consume trailing headers until blank line.
          while (true) {
            val trailer = readAsciiLine(input) ?: break
            if (trailer.isEmpty()) break
          }
          return total
        }
        if (total + chunkSize > maxTotalBytes) {
          throw java.io.IOException("Chunked request exceeds max body size")
        }
        val copied = streamFixedBytes(input, output, chunkSize)
        if (copied < chunkSize) {
          throw java.io.EOFException("Truncated chunk ($copied/$chunkSize)")
        }
        total += copied
        // Consume CRLF after chunk payload.
        readAsciiLine(input) ?: throw java.io.EOFException("Missing chunk CRLF")
      }
    }

    internal fun splitPathQuery(target: String): Pair<String, String?> {
      val withoutHost = when {
        target.startsWith("http://") || target.startsWith("https://") -> {
          try {
            val uri = URI(target)
            val p = uri.rawPath?.ifEmpty { "/" } ?: "/"
            val q = uri.rawQuery
            return p to q
          } catch (_: Exception) {
            return "/" to null
          }
        }
        else -> target
      }
      val qIdx = withoutHost.indexOf('?')
      return if (qIdx < 0) {
        (withoutHost.ifEmpty { "/" }) to null
      } else {
        withoutHost.substring(0, qIdx).ifEmpty { "/" } to withoutHost.substring(qIdx + 1)
      }
    }

    private fun writeBusy503(output: OutputStream) {
      writeResponse(
        output,
        ProxyResponse(
          503,
          "Service Unavailable",
          mapOf("content-type" to "application/json; charset=utf-8"),
          """{"ok":false,"error":"Phone proxy busy — retry shortly."}""".toByteArray(Charsets.UTF_8),
        ),
      )
    }

    private fun writeSimpleError(output: OutputStream, status: Int, reason: String) {
      writeResponse(
        output,
        ProxyResponse(
          status,
          reason,
          mapOf("content-type" to "text/plain; charset=utf-8"),
          reason.toByteArray(Charsets.UTF_8),
        ),
      )
    }

    private fun writeHeaderBlock(
      output: OutputStream,
      status: Int,
      reason: String,
      headers: Map<String, String>,
    ) {
      val headerBlock = buildString {
        append("HTTP/1.1 ").append(status).append(' ').append(reason).append("\r\n")
        headers.forEach { (key, value) ->
          append(key).append(": ").append(value).append("\r\n")
        }
        append("\r\n")
      }
      output.write(headerBlock.toByteArray(Charsets.ISO_8859_1))
    }

    private fun writeResponse(output: OutputStream, response: ProxyResponse) {
      val headers = response.headers.toMutableMap()
      if (!headers.keys.any { it.equals("content-length", ignoreCase = true) }) {
        headers["content-length"] = response.body.size.toString()
      }
      if (!headers.keys.any { it.equals("connection", ignoreCase = true) }) {
        headers["connection"] = "close"
      }
      writeHeaderBlock(output, response.status, response.reason, headers)
      if (response.body.isNotEmpty()) {
        output.write(response.body)
      }
      output.flush()
    }
  }
}
