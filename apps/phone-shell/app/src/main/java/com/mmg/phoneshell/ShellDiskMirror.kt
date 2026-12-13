package com.mmg.phoneshell

import java.io.File
import java.net.URI
import java.security.MessageDigest

/**
 * On-device disk mirror (`filesDir/phone-shell-cache/`) for BCC Phone static shell assets.
 *
 * Plain `http://100.x.y.z:47321` over Tailscale is not a secure context, so browsers/WebView
 * cannot register a Service Worker. This mirror intercepts GET static shell requests on the
 * home origin (HTML, `/assets/` files, JS/CSS/fonts) — never `/v1/` and never `/branch-preview/` —
 * stores bytes + MIME atomically on disk when online, and serves `200 OK` on the same home
 * origin when home is unreachable so `localStorage` (`phoneCache` + outbox) boots intact.
 */
class ShellDiskMirror(private val cacheDir: File) {

  data class CachedEntry(
    val normalizedPath: String,
    val mimeType: String,
    val charset: String,
    val etag: String?,
    val bytes: ByteArray,
  )

  fun read(rawPath: String): CachedEntry? {
    val normalized = normalizeCachePath(rawPath)
    val key = cacheKeyForPath(normalized)
    val binFile = File(cacheDir, "$key.bin")
    val metaFile = File(cacheDir, "$key.meta")
    if (!binFile.isFile || !metaFile.isFile) return null
    return try {
      val lines = metaFile.readLines(Charsets.UTF_8)
      if (lines.size < 3) return null
      val storedPath = lines[0].trim()
      val mimeType = lines[1].trim().ifEmpty { guessMimeType(normalized) }
      val charset = lines[2].trim().ifEmpty { "utf-8" }
      val etag = lines.getOrNull(3)?.trim()?.ifEmpty { null }
      val bytes = binFile.readBytes()
      if (bytes.isEmpty()) return null
      CachedEntry(storedPath, mimeType, charset, etag, bytes)
    } catch (_: Exception) {
      null
    }
  }

  fun write(rawPath: String, mimeType: String, charset: String, bytes: ByteArray, etag: String? = null) {
    if (bytes.isEmpty()) return
    val normalized = normalizeCachePath(rawPath)
    val key = cacheKeyForPath(normalized)
    if (!cacheDir.exists()) cacheDir.mkdirs()

    val binTmp = File(cacheDir, "$key.bin.tmp")
    val binFile = File(cacheDir, "$key.bin")
    val metaTmp = File(cacheDir, "$key.meta.tmp")
    val metaFile = File(cacheDir, "$key.meta")

    try {
      binTmp.writeBytes(bytes)
      if (!binTmp.renameTo(binFile)) {
        binFile.writeBytes(bytes)
        binTmp.delete()
      }
      val metaText = buildString {
        append(normalized).append('\n')
        append(mimeType.ifEmpty { guessMimeType(normalized) }).append('\n')
        append(charset.ifEmpty { "utf-8" }).append('\n')
        append(etag.orEmpty()).append('\n')
      }
      metaTmp.writeText(metaText, Charsets.UTF_8)
      if (!metaTmp.renameTo(metaFile)) {
        metaFile.writeText(metaText, Charsets.UTF_8)
        metaTmp.delete()
      }
    } catch (_: Exception) {
      binTmp.delete()
      metaTmp.delete()
    }
  }

  /**
   * True when the mirror has `/index.html` and at least one JS entry asset on disk.
   */
  fun isShellReady(): Boolean {
    if (!cacheDir.isDirectory) return false
    val indexKey = cacheKeyForPath("/index.html")
    val hasIndex = File(cacheDir, "$indexKey.bin").isFile && File(cacheDir, "$indexKey.meta").isFile
    if (!hasIndex) return false

    val metaFiles = cacheDir.listFiles { file -> file.isFile && file.name.endsWith(".meta") } ?: return false
    for (meta in metaFiles) {
      val firstLine = try {
        meta.bufferedReader(Charsets.UTF_8).use { it.readLine() }?.trim().orEmpty()
      } catch (_: Exception) {
        ""
      }
      if (isEntryAssetPath(firstLine)) {
        val bin = File(cacheDir, meta.name.removeSuffix(".meta") + ".bin")
        if (bin.isFile && bin.length() > 0) return true
      }
    }
    return false
  }

  fun clear() {
    if (!cacheDir.exists()) return
    cacheDir.listFiles()?.forEach { it.delete() }
  }

  companion object {
    const val CACHE_DIR_NAME = "phone-shell-cache"

    private val STATIC_EXTENSIONS = setOf(
      ".html",
      ".js",
      ".mjs",
      ".css",
      ".woff",
      ".woff2",
      ".svg",
      ".png",
      ".ico",
      ".webp",
      ".gif",
      ".jpg",
      ".jpeg",
      ".json",
      ".webmanifest",
    )

    fun normalizeCachePath(rawPath: String?): String {
      val trimmed = rawPath?.trim().orEmpty()
      if (trimmed.isEmpty() || trimmed == "/") return "/index.html"
      return if (trimmed.startsWith("/")) trimmed else "/$trimmed"
    }

    fun cacheKeyForPath(rawPath: String?): String {
      val normalized = normalizeCachePath(rawPath)
      val digest = MessageDigest.getInstance("SHA-256").digest(normalized.toByteArray(Charsets.UTF_8))
      return digest.joinToString("") { "%02x".format(it) }
    }

    fun isExcludedPath(rawPath: String?): Boolean {
      val path = rawPath?.trim().orEmpty()
      return path == "/v1" ||
        path.startsWith("/v1/") ||
        path == "/branch-preview" ||
        path.startsWith("/branch-preview/")
    }

    fun isEntryAssetPath(rawPath: String?): Boolean {
      val path = rawPath?.trim().orEmpty().lowercase()
      if (path.isEmpty() || path == "/phone-sw.js") return false
      return path.endsWith(".js") || path.endsWith(".mjs")
    }

    fun isHtmlDocumentPath(rawPath: String?): Boolean {
      val normalized = normalizeCachePath(rawPath)
      return normalized == "/index.html" || normalized.endsWith(".html")
    }

    fun isStaticShellPath(rawPath: String?): Boolean {
      val path = rawPath?.trim().orEmpty()
      if (isExcludedPath(path)) return false
      if (path.isEmpty() || path == "/" || path == "/index.html") return true
      if (path.startsWith("/assets/")) return true
      val lower = path.lowercase()
      return STATIC_EXTENSIONS.any { lower.endsWith(it) }
    }

    fun sameOrigin(requestUrl: String, homeBaseUrl: String): Boolean {
      return try {
        val req = URI(requestUrl)
        val home = URI(homeBaseUrl)
        val reqScheme = req.scheme?.lowercase() ?: return false
        val homeScheme = home.scheme?.lowercase() ?: return false
        val reqHost = req.host?.lowercase() ?: return false
        val homeHost = home.host?.lowercase() ?: return false
        val reqPort = effectivePort(reqScheme, req.port)
        val homePort = effectivePort(homeScheme, home.port)
        reqScheme == homeScheme && reqHost == homeHost && reqPort == homePort
      } catch (_: Exception) {
        false
      }
    }

    fun shouldMirror(method: String?, requestUrl: String?, homeBaseUrl: String?): Boolean {
      if (!method.equals("GET", ignoreCase = true)) return false
      if (requestUrl.isNullOrBlank() || homeBaseUrl.isNullOrBlank()) return false
      if (!sameOrigin(requestUrl, homeBaseUrl)) return false
      val path = try {
        URI(requestUrl).path
      } catch (_: Exception) {
        return false
      }
      return isStaticShellPath(path)
    }

    fun parseContentType(header: String?, fallbackPath: String): Pair<String, String> {
      if (header.isNullOrBlank()) return guessMimeType(fallbackPath) to "utf-8"
      val parts = header.split(";").map { it.trim() }
      val mime = parts.firstOrNull()?.lowercase()?.ifEmpty { guessMimeType(fallbackPath) }
        ?: guessMimeType(fallbackPath)
      val charset = parts.drop(1)
        .firstOrNull { it.lowercase().startsWith("charset=") }
        ?.substringAfter("=")
        ?.trim()
        ?.trim('"')
        ?.ifEmpty { "utf-8" }
        ?: "utf-8"
      return mime to charset
    }

    fun guessMimeType(path: String): String {
      val lower = path.lowercase()
      return when {
        lower == "/" || lower.endsWith(".html") -> "text/html"
        lower.endsWith(".js") || lower.endsWith(".mjs") -> "text/javascript"
        lower.endsWith(".css") -> "text/css"
        lower.endsWith(".json") -> "application/json"
        lower.endsWith(".svg") -> "image/svg+xml"
        lower.endsWith(".png") -> "image/png"
        lower.endsWith(".ico") -> "image/x-icon"
        lower.endsWith(".webp") -> "image/webp"
        lower.endsWith(".gif") -> "image/gif"
        lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg"
        lower.endsWith(".woff") -> "font/woff"
        lower.endsWith(".woff2") -> "font/woff2"
        lower.endsWith(".webmanifest") -> "application/manifest+json"
        else -> "application/octet-stream"
      }
    }

    private fun effectivePort(scheme: String, port: Int): Int {
      if (port > 0) return port
      return if (scheme == "https") 443 else 80
    }
  }
}
