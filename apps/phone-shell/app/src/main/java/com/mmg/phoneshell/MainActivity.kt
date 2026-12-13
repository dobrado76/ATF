package com.mmg.phoneshell

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentCallbacks2
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Rect
import android.graphics.Typeface
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import android.view.PixelCopy
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.PopupMenu
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import com.mmg.phoneshell.databinding.ActivityMainBinding
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {
  private lateinit var binding: ActivityMainBinding
  /** Replaced in place when the renderer dies. Binding still points at the first WebView. */
  private var liveWebView: WebView? = null
  private var lastRecoverAtMs: Long = 0L
  private lateinit var diskMirror: ShellDiskMirror
  private var homeBaseUrl: String = ""
  /** Loopback reverse proxy — secure context for WebRTC Live. Null = direct home load. */
  private var loopbackProxy: HomeLoopbackProxy? = null
  private var filePathCallback: ValueCallback<Array<Uri>>? = null
  private var pendingWebPermission: PermissionRequest? = null
  private var pendingNativeMicOptions: String? = null
  private var nativeMicCapture: NativeMicCapture? = null
  private var offlineReloadAttempted = false
  @Volatile private var homeOfflineUntilMs: Long = 0L
  private var partialWakeLock: PowerManager.WakeLock? = null
  private val screenshotExecutor = Executors.newSingleThreadExecutor { runnable ->
    Thread(runnable, "bcc-phone-screenshot").apply { isDaemon = true }
  }
  private val diagnosticsExecutor = Executors.newSingleThreadExecutor { runnable ->
    Thread(runnable, "bcc-phone-diagnostics").apply { isDaemon = true }
  }
  private val jarvisVoiceKeepAwake = JarvisVoiceKeepAwakeController(
    setKeepScreenOn = { keep ->
      runOnUiThread {
        runCatching {
          if (keep) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
          } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
          }
        }
      }
    },
    acquirePartialWake = { runCatching { acquireJarvisPartialWakeLock() } },
    releasePartialWake = { runCatching { releaseJarvisPartialWakeLock() } },
  )

  private val fileChooser = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
    runCatching {
      val callback = filePathCallback
      filePathCallback = null
      if (callback == null) return@runCatching
      val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
      callback.onReceiveValue(uris)
    }.onFailure { err ->
      Log.w(TAG, "File chooser callback failed: ${err.message}", err)
    }
  }

  private val micPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
    runCatching {
      val request = pendingWebPermission
      pendingWebPermission = null
      if (request != null) {
        if (granted) request.grant(request.resources) else request.deny()
      }
      val nativeOpts = pendingNativeMicOptions
      pendingNativeMicOptions = null
      if (nativeOpts != null) {
        if (granted) {
          beginNativeMicCapture(nativeOpts)
        } else {
          dispatchNativeMicEvent(
            """{"type":"error","message":"Microphone is blocked. On the phone: Settings → Apps → BCC Phone → Permissions → Microphone → Allow. If Microphone is missing from that list, rebuild/sideload a newer BCC Phone shell APK, then try again."}""",
          )
        }
      }
    }.onFailure { err ->
      Log.w(TAG, "Mic permission callback failed: ${err.message}", err)
    }
  }

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    installCrashGuard()
    captureStartupDiagnosticsAsync()

    val home = Prefs.homeBaseUrl(this)
    // Setup handoff only when no home URL is saved. Not a quit during Chat.
    // There is no Exit control. Force-stop from the Android app list leaves the app.
    if (home.isEmpty()) {
      startActivity(Intent(this, SetupActivity::class.java))
      finish()
      return
    }
    homeBaseUrl = home
    diskMirror = ShellDiskMirror(File(filesDir, ShellDiskMirror.CACHE_DIR_NAME))
    if (diskMirror.isShellReady() && !Prefs.shellCacheReady(this)) {
      Prefs.setShellCacheReady(this, true)
    }

    binding = ActivityMainBinding.inflate(layoutInflater)
    setContentView(binding.root)
    liveWebView = binding.webView

    configureWebView(page())
    applyCacheModeForNetwork()
    binding.menuButton.setOnClickListener { runCatching { showMenu(it) } }

    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        runCatching {
          when (ShellBackPolicy.action(page().canGoBack())) {
            ShellBackAction.GO_BACK -> page().goBack()
            ShellBackAction.STAY_OPEN -> {
              Toast.makeText(this@MainActivity, R.string.back_stays_open, Toast.LENGTH_SHORT).show()
            }
          }
        }
      }
    })

    // Prefer loopback proxy so the WebView is a secure context (getUserMedia + WebRTC Live).
    // Falls back to direct Tailscale HTTP when the proxy cannot bind (Hands-Free mic bridge only).
    startLoopbackOrLoadDirect(home)
  }

  override fun onTrimMemory(level: Int) {
    super.onTrimMemory(level)
    if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_MODERATE) {
      runCatching {
        if (::binding.isInitialized && !isDestroyed) {
          // includeDiskFiles = false trims in-memory WebView caches without touching localStorage or session state.
          page().clearCache(false)
        }
      }.onFailure { err ->
        Log.w(TAG, "onTrimMemory cache trim failed (level=$level): ${err.message}")
      }
    }
  }

  private fun captureStartupDiagnosticsAsync() {
    runCatching {
      diagnosticsExecutor.execute {
        runCatching {
          val exits = ShellExitDiagnostics.captureStartupExitReasons(applicationContext)
          val latestNonUser = exits.firstOrNull { ShellExitDiagnostics.isNonUserExitReason(it.reason) }
          if (latestNonUser != null) {
            Log.w(
              TAG,
              "Previous non-user process exit detected: ${ShellExitDiagnostics.formatExitEntry(latestNonUser)}",
            )
          }
        }.onFailure { err ->
          Log.w(TAG, "Startup exit diagnostics capture failed: ${err.message}")
        }
      }
    }
  }

  private fun startLoopbackOrLoadDirect(home: String) {
    runCatching { loopbackProxy?.stop() }
    loopbackProxy = HomeLoopbackProxy.start(
      homeBaseUrl = home,
      diskMirror = diskMirror,
      networkUsable = { networkUsable() },
      apiNetworkUsable = { networkUsable() },
      onShellReady = {
        runCatching {
          if (!Prefs.shellCacheReady(this)) {
            Prefs.setShellCacheReady(this, true)
          }
        }
      },
      onHomeReachable = {
        homeOfflineUntilMs = 0L
      },
      onHomeUnreachable = {
        // Online-only: do not arm a sticky offline-bypass window.
        homeOfflineUntilMs = 0L
      },
    )
    val proxy = loopbackProxy
    if (proxy != null) {
      page().loadUrl(proxy.phoneUrl())
    } else {
      page().loadUrl(Prefs.phoneUrl(home))
    }
  }

  /** Bundled APK asset bytes for offline cold open through the loopback proxy. */
  private fun networkUsable(): Boolean = runCatching {
    val cm = getSystemService(ConnectivityManager::class.java) ?: return true
    val network = cm.activeNetwork ?: return false
    val caps = cm.getNetworkCapabilities(network) ?: return false
    caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
  }.getOrDefault(true)

  private fun applyCacheModeForNetwork() {
    // Online-only: always prefer the live home link (never commute from HTTP/SW cache).
    runCatching { page().settings.cacheMode = WebSettings.LOAD_DEFAULT }
  }

  private fun ensureMicrophonePermission() {
    runCatching {
      if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
        PackageManager.PERMISSION_GRANTED
      ) {
        return
      }
      micPermission.launch(Manifest.permission.RECORD_AUDIO)
    }
  }

  private fun hasMicrophonePermission(): Boolean = runCatching {
    ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
      PackageManager.PERMISSION_GRANTED
  }.getOrDefault(false)

  private fun ensureNativeMic(): NativeMicCapture {
    val existing = nativeMicCapture
    if (existing != null) return existing
    val created = NativeMicCapture(this) { json -> dispatchNativeMicEvent(json) }
    nativeMicCapture = created
    return created
  }

  private fun beginNativeMicCapture(optionsJson: String) {
    runCatching { ensureNativeMic().start(optionsJson) }
  }

  private fun requestNativeMicCapture(optionsJson: String) {
    if (hasMicrophonePermission()) {
      beginNativeMicCapture(optionsJson)
      return
    }
    pendingNativeMicOptions = optionsJson
    runCatching { micPermission.launch(Manifest.permission.RECORD_AUDIO) }
  }

  private fun dispatchNativeMicEvent(json: String) {
    if (!::binding.isInitialized || isDestroyed) return
    // Pass a JS object literal (json is produced by org.json.JSONObject).
    val script =
      "(function(){try{var e=$json;if(window.__bccNativeMicDispatch)window.__bccNativeMicDispatch(e);}catch(_e){}})();"
    runOnUiThread {
      if (!isDestroyed) {
        runCatching { page().evaluateJavascript(script, null) }
      }
    }
  }

  private fun openAppSettings() {
    runCatching {
      val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
        data = Uri.fromParts("package", packageName, null)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      startActivity(intent)
    }
  }

  private fun acquireJarvisPartialWakeLock() {
    if (partialWakeLock?.isHeld == true) return
    val pm = getSystemService(PowerManager::class.java) ?: return
    val lock = partialWakeLock
      ?: pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "BccPhoneShell:JarvisVoice").also {
        it.setReferenceCounted(false)
        partialWakeLock = it
      }
    if (!lock.isHeld) {
      runCatching { lock.acquire(JARVIS_WAKE_LOCK_MAX_MS) }
    }
  }

  private fun releaseJarvisPartialWakeLock() {
    val lock = partialWakeLock ?: return
    if (lock.isHeld) {
      runCatching { lock.release() }
    }
  }

  @SuppressLint("SetJavaScriptEnabled")
  private fun configureWebView(webView: WebView) {
    with(webView.settings) {
      javaScriptEnabled = true
      domStorageEnabled = true
      databaseEnabled = true
      mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
      loadWithOverviewMode = true
      useWideViewPort = true
      builtInZoomControls = false
      displayZoomControls = false
      mediaPlaybackRequiresUserGesture = false
      mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
      cacheMode = WebSettings.LOAD_DEFAULT
      allowFileAccess = true
      allowContentAccess = true
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      runCatching {
        webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
      }
    }
    webView.setBackgroundColor(getColor(R.color.shell_bg))
    webView.addJavascriptInterface(ShellBridge(), "BccPhoneShell")
    webView.webViewClient = object : WebViewClient() {
      override fun shouldInterceptRequest(
        view: WebView?,
        request: WebResourceRequest?,
      ): WebResourceResponse? = runCatching {
        // Loopback proxy owns fetch + disk mirror when active (secure-context path).
        if (loopbackProxy != null) return null
        if (request == null) return null
        val urlStr = request.url?.toString() ?: return null
        if (!ShellDiskMirror.shouldMirror(request.method, urlStr, homeBaseUrl)) return null
        val path = request.url?.path.orEmpty()
        interceptStaticShellRequest(urlStr, path)
      }.onFailure { err ->
        Log.w(TAG, "shouldInterceptRequest failed: ${err.message}")
      }.getOrNull()

      override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean =
        runCatching {
          val url = request?.url?.toString().orEmpty()
          if (url.startsWith("http://") || url.startsWith("https://")) return false
          try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            true
          } catch (_: ActivityNotFoundException) {
            true
          }
        }.onFailure { err ->
          Log.w(TAG, "shouldOverrideUrlLoading failed: ${err.message}")
        }.getOrDefault(false)

      override fun onPageFinished(view: WebView?, url: String?) {
        runCatching {
          binding.loading.visibility = View.GONE
          offlineReloadAttempted = false
          // After first paint, request mic so it appears under App permissions.
          ensureMicrophonePermission()
        }.onFailure { err ->
          Log.w(TAG, "onPageFinished failed: ${err.message}")
        }
      }

      override fun onRenderProcessGone(view: WebView?, detail: RenderProcessGoneDetail?): Boolean =
        runCatching {
          val decision = ShellRenderRecovery.decide(
            didCrash = detail?.didCrash(),
            rendererPriorityAtExit = detail?.rendererPriorityAtExit(),
          )
          Log.e(TAG, "WebView render process gone: ${decision.reason}")
          ShellExitDiagnostics.recordRendererGone(filesDir, decision.reason)
          if (decision.recreate && !isDestroyed) {
            val now = SystemClock.elapsedRealtime()
            if (now - lastRecoverAtMs >= RECOVER_COOLDOWN_MS) {
              lastRecoverAtMs = now
              Toast.makeText(this@MainActivity, R.string.renderer_recovered, Toast.LENGTH_SHORT).show()
              // Destroy after this callback returns. The dead WebView cannot be reused.
              binding.root.post {
                runCatching {
                  if (!isDestroyed) recreateWebView(view)
                }
              }
            }
          }
          decision.handled
        }.onFailure { err ->
          Log.e(TAG, "onRenderProcessGone handler failed: ${err.message}", err)
        }.getOrDefault(true)

      override fun onReceivedError(
        view: WebView?,
        request: WebResourceRequest?,
        error: android.webkit.WebResourceError?,
      ) {
        runCatching {
          if (request?.isForMainFrame != true) return
          binding.loading.visibility = View.GONE
          // Online-only: one live Retry, never fall back to on-device shell cache.
          if (!offlineReloadAttempted) {
            offlineReloadAttempted = true
            homeOfflineUntilMs = 0L
            view?.settings?.cacheMode = WebSettings.LOAD_NO_CACHE
            view?.reload()
            Toast.makeText(
              this@MainActivity,
              getString(R.string.trying_device_cache),
              Toast.LENGTH_SHORT,
            ).show()
            return
          }
          Toast.makeText(
            this@MainActivity,
            getString(R.string.home_unreachable_first_setup),
            Toast.LENGTH_LONG,
          ).show()
        }.onFailure { err ->
          Log.w(TAG, "onReceivedError failed: ${err.message}")
        }
      }
    }
    webView.webChromeClient = object : WebChromeClient() {
      override fun onPermissionRequest(request: PermissionRequest?) {
        runCatching {
          if (request == null) return
          val wantsAudio = request.resources.any {
            it == PermissionRequest.RESOURCE_AUDIO_CAPTURE
          }
          if (!wantsAudio) {
            request.deny()
            return
          }
          when {
            ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) ==
              PackageManager.PERMISSION_GRANTED -> request.grant(request.resources)
            else -> {
              pendingWebPermission = request
              micPermission.launch(Manifest.permission.RECORD_AUDIO)
            }
          }
        }.onFailure { err ->
          Log.w(TAG, "onPermissionRequest failed: ${err.message}")
          runCatching { request?.deny() }
        }
      }

      override fun onShowFileChooser(
        webView: WebView?,
        filePathCallback: ValueCallback<Array<Uri>>?,
        fileChooserParams: FileChooserParams?,
      ): Boolean = runCatching {
        this@MainActivity.filePathCallback?.onReceiveValue(null)
        this@MainActivity.filePathCallback = filePathCallback
        val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
          addCategory(Intent.CATEGORY_OPENABLE)
          type = "*/*"
          putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        }
        try {
          fileChooser.launch(intent)
          true
        } catch (_: ActivityNotFoundException) {
          this@MainActivity.filePathCallback = null
          Toast.makeText(this@MainActivity, "No file picker available.", Toast.LENGTH_SHORT).show()
          false
        }
      }.onFailure { err ->
        Log.w(TAG, "onShowFileChooser failed: ${err.message}")
        this@MainActivity.filePathCallback = null
      }.getOrDefault(false)
    }
  }

  private fun toDiskWebResponse(entry: ShellDiskMirror.CachedEntry): WebResourceResponse =
    WebResourceResponse(
      entry.mimeType,
      entry.charset,
      200,
      "OK",
      mapOf(
        "X-Bcc-Shell-Cache" to "disk",
        "Access-Control-Allow-Origin" to "*",
      ),
      ByteArrayInputStream(entry.bytes),
    )

  /**
   * Fetches static shell assets from home (online-only). May reuse a fresh ETag hit while
   * home is answering; never serves disk/bundled shell as an offline commute boot.
   */
  private fun interceptStaticShellRequest(urlStr: String, path: String): WebResourceResponse? {
    val cached = diskMirror.read(path)
    if (!networkUsable()) {
      return null
    }

    var conn: HttpURLConnection? = null
    return try {
      conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        connectTimeout = MIRROR_CONNECT_TIMEOUT_MS
        readTimeout = MIRROR_READ_TIMEOUT_MS
        instanceFollowRedirects = true
        if (!cached?.etag.isNullOrBlank()) {
          setRequestProperty("If-None-Match", cached!!.etag)
        }
      }
      val status = conn.responseCode
      if (status == HttpURLConnection.HTTP_NOT_MODIFIED && cached != null) {
        homeOfflineUntilMs = 0L
        return toDiskWebResponse(cached)
      }
      if (status in 200..299) {
        homeOfflineUntilMs = 0L
        val bytes = conn.inputStream.use { it.readBytes() }
        val (mimeType, charset) = ShellDiskMirror.parseContentType(conn.contentType, path)
        val etag = conn.getHeaderField("ETag")
        if (bytes.isNotEmpty()) {
          diskMirror.write(path, mimeType, charset, bytes, etag)
          if (!Prefs.shellCacheReady(this@MainActivity) && diskMirror.isShellReady()) {
            Prefs.setShellCacheReady(this@MainActivity, true)
          }
        }
        WebResourceResponse(
          mimeType,
          charset,
          200,
          "OK",
          mapOf(
            "X-Bcc-Shell-Cache" to "live",
            "Access-Control-Allow-Origin" to "*",
          ),
          ByteArrayInputStream(bytes),
        )
      } else {
        null
      }
    } catch (_: Exception) {
      // Do not arm offline-bypass or serve sticky shell HTML/JS.
      homeOfflineUntilMs = 0L
      null
    } finally {
      conn?.disconnect()
    }
  }

  private inner class ShellBridge {
    @JavascriptInterface
    fun requestMicrophone() {
      runCatching { runOnUiThread { ensureMicrophonePermission() } }
    }

    @JavascriptInterface
    fun openAppSettings() {
      runCatching { runOnUiThread { this@MainActivity.openAppSettings() } }
    }

    /** Called from the phone page after the service-worker shell cache is warmed. */
    @JavascriptInterface
    fun shellCacheReady() {
      runCatching { Prefs.setShellCacheReady(this@MainActivity, true) }
    }

    /**
     * Purge on-device static shell caches so a sticky HTML/JS generation cannot keep
     * `#root` empty after home already answered. Invoked by home-served fail-fast
     * auto-recover and **Reload phone shell** (menu ⋮ → Reload still does the same).
     */
    @JavascriptInterface
    fun clearShellCaches() {
      runCatching {
        homeOfflineUntilMs = 0L
        runCatching { diskMirror.clear() }
        runOnUiThread {
          runCatching { page().clearCache(true) }
        }
      }
    }

    /**
     * Real Tailscale/home base URL from shell setup (not the loopback secure-context origin).
     * Phone Connect / pairing should use this address for `/v1` calls.
     */
    @JavascriptInterface
    fun getHomeBaseUrl(): String = runCatching { homeBaseUrl }.getOrDefault("")

    /** True when the WebView is loaded through the loopback proxy (secure context for WebRTC). */
    @JavascriptInterface
    fun hasSecureLoopbackProxy(): Boolean = runCatching { loopbackProxy != null }.getOrDefault(false)

    /**
     * Origin-independent composer draft persistence backed by SharedPreferences so typed
     * prompts survive process kills, WebView recreates, and loopback port changes.
     */
    @JavascriptInterface
    fun saveComposerDraft(scope: String?, text: String?) {
      runCatching { Prefs.saveComposerDraft(this@MainActivity, scope, text) }
        .onFailure { err -> Log.w(TAG, "saveComposerDraft failed: ${err.message}") }
    }

    @JavascriptInterface
    fun loadComposerDraft(scope: String?): String =
      runCatching { Prefs.loadComposerDraft(this@MainActivity, scope) }
        .onFailure { err -> Log.w(TAG, "loadComposerDraft failed: ${err.message}") }
        .getOrDefault("")

    @JavascriptInterface
    fun loadAllComposerDraftsJson(): String =
      runCatching { Prefs.loadAllComposerDraftsJson(this@MainActivity) }
        .onFailure { err -> Log.w(TAG, "loadAllComposerDraftsJson failed: ${err.message}") }
        .getOrDefault("{}")

    /** Returns the formatted Android ApplicationExitInfo + persisted crash report. */
    @JavascriptInterface
    fun getLastExitReport(): String =
      runCatching { ShellExitDiagnostics.buildFullReport(this@MainActivity) }
        .onFailure { err -> Log.w(TAG, "getLastExitReport failed: ${err.message}") }
        .getOrDefault("Unable to read exit report.")

    /**
     * True when this APK can capture mic audio natively for Jarvis on cleartext HTTP
     * (where Web getUserMedia / MediaRecorder are unavailable).
     */
    @JavascriptInterface
    fun hasNativeMicCapture(): Boolean = true

    @JavascriptInterface
    fun startNativeMicCapture(optionsJson: String?) {
      runCatching {
        val opts = optionsJson ?: "{}"
        runOnUiThread { requestNativeMicCapture(opts) }
      }
    }

    @JavascriptInterface
    fun stopNativeMicCapture(submit: Boolean) {
      runCatching {
        runOnUiThread {
          runCatching { nativeMicCapture?.stop(submit = submit) }
        }
      }
    }

    @JavascriptInterface
    fun isNativeMicCapturing(): Boolean =
      runCatching { nativeMicCapture?.isCapturing() == true }.getOrDefault(false)

    /**
     * True when this APK can keep the screen/CPU awake during Jarvis voice
     * (FLAG_KEEP_SCREEN_ON + partial wake lock). Older APKs lack this bridge.
     */
    @JavascriptInterface
    fun hasJarvisVoiceKeepAwake(): Boolean = true

    /**
     * Phone Jarvis calls this while Hands-Free / Live is active so Android display
     * timeout does not suspend the WebView mid-conversation. Cleared when voice stops.
     */
    @JavascriptInterface
    fun setJarvisVoiceKeepAwake(active: Boolean) {
      runCatching { runOnUiThread { runCatching { jarvisVoiceKeepAwake.setActive(active) } } }
    }

    @JavascriptInterface
    fun isJarvisVoiceKeepAwake(): Boolean =
      runCatching { jarvisVoiceKeepAwake.isActive() }.getOrDefault(false)

    /** True when this APK supports native PixelCopy / Canvas screenshot capture. */
    @JavascriptInterface
    fun hasNativeScreenshot(): Boolean = true

    /**
     * Captures the visible WebView via PixelCopy (API 26+) with View.draw(Canvas) fallback
     * and delivers the PNG data URL to `window.__bccPhoneScreenshotResult(requestId, dataUrl, error)`.
     */
    @JavascriptInterface
    fun captureScreenshot(requestId: String?) {
      runCatching {
        val reqId = requestId?.trim().orEmpty()
        if (reqId.isEmpty()) return
        runOnUiThread { runCatching { captureWebViewScreenshot(reqId) } }
      }
    }
  }

  private fun dispatchScreenshotResult(requestId: String, dataUrl: String?, error: String?) {
    if (!::binding.isInitialized || isDestroyed) return
    val script = NativeScreenshotCapture.buildResultScript(requestId, dataUrl, error)
    runOnUiThread {
      if (!isDestroyed) {
        runCatching { page().evaluateJavascript(script, null) }
      }
    }
  }

  private fun encodeAndDeliverBitmap(requestId: String, source: Bitmap) {
    runCatching {
      screenshotExecutor.execute {
        var scaled: Bitmap? = null
        try {
          val target = NativeScreenshotCapture.computeTargetDimensions(source.width, source.height)
          if (target == null) {
            dispatchScreenshotResult(requestId, null, "Screenshot had invalid dimensions.")
            return@execute
          }
          val toEncode = if (target.first != source.width || target.second != source.height) {
            Bitmap.createScaledBitmap(source, target.first, target.second, true).also { scaled = it }
          } else {
            source
          }
          val out = ByteArrayOutputStream()
          val ok = toEncode.compress(Bitmap.CompressFormat.PNG, 100, out)
          val dataUrl = if (ok) NativeScreenshotCapture.encodePngDataUrl(out.toByteArray()) else null
          if (dataUrl != null) {
            dispatchScreenshotResult(requestId, dataUrl, null)
          } else {
            dispatchScreenshotResult(requestId, null, "Could not encode screenshot as PNG.")
          }
        } catch (_: OutOfMemoryError) {
          dispatchScreenshotResult(requestId, null, "Not enough memory to encode screenshot.")
        } catch (t: Throwable) {
          dispatchScreenshotResult(requestId, null, t.message ?: "Screenshot encoding failed.")
        } finally {
          runCatching { scaled?.recycle() }
          runCatching { source.recycle() }
        }
      }
    }.onFailure { err ->
      runCatching { source.recycle() }
      dispatchScreenshotResult(requestId, null, err.message ?: "Screenshot executor unavailable.")
    }
  }

  private fun captureViaCanvasFallback(webView: WebView, requestId: String, priorError: String?) {
    if (isDestroyed || isFinishing) {
      dispatchScreenshotResult(requestId, null, priorError ?: "Activity is closing.")
      return
    }
    val w = webView.width
    val h = webView.height
    val target = NativeScreenshotCapture.computeTargetDimensions(w, h)
    if (target == null) {
      dispatchScreenshotResult(requestId, null, priorError ?: "Screen is not ready to capture.")
      return
    }
    try {
      val bitmap = Bitmap.createBitmap(target.first, target.second, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bitmap)
      if (target.first != w || target.second != h) {
        canvas.scale(target.first.toFloat() / w.toFloat(), target.second.toFloat() / h.toFloat())
      }
      webView.draw(canvas)
      encodeAndDeliverBitmap(requestId, bitmap)
    } catch (_: OutOfMemoryError) {
      dispatchScreenshotResult(requestId, null, "Not enough memory to capture screenshot.")
    } catch (t: Throwable) {
      dispatchScreenshotResult(requestId, null, t.message ?: priorError ?: "Screenshot capture failed.")
    }
  }

  private fun captureWebViewScreenshot(requestId: String) {
    if (!::binding.isInitialized || isDestroyed || isFinishing) {
      dispatchScreenshotResult(requestId, null, "Phone shell is not ready.")
      return
    }
    val webView = page()
    val w = webView.width
    val h = webView.height
    if (w <= 0 || h <= 0) {
      dispatchScreenshotResult(requestId, null, "Screen is not laid out yet.")
      return
    }
    val loc = IntArray(2)
    webView.getLocationInWindow(loc)
    val rect = Rect(loc[0], loc[1], loc[0] + w, loc[1] + h)
    var bitmap: Bitmap? = null
    try {
      bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
      val captureBitmap = bitmap
      PixelCopy.request(
        window,
        rect,
        captureBitmap,
        { copyResult ->
          runCatching {
            if (copyResult == PixelCopy.SUCCESS) {
              encodeAndDeliverBitmap(requestId, captureBitmap)
            } else {
              runCatching { captureBitmap.recycle() }
              captureViaCanvasFallback(webView, requestId, "PixelCopy status $copyResult")
            }
          }
        },
        Handler(Looper.getMainLooper()),
      )
    } catch (_: OutOfMemoryError) {
      runCatching { bitmap?.recycle() }
      captureViaCanvasFallback(webView, requestId, "Out of memory during PixelCopy.")
    } catch (t: Throwable) {
      runCatching { bitmap?.recycle() }
      captureViaCanvasFallback(webView, requestId, t.message)
    }
  }

  private fun showLastExitReportDialog() {
    runCatching {
      diagnosticsExecutor.execute {
        val report = runCatching {
          ShellExitDiagnostics.buildFullReport(applicationContext)
        }.getOrElse { err ->
          "Failed to build exit report: ${err.message}"
        }
        Log.i(TAG, "Last exit / crash report:\n$report")
        runOnUiThread {
          if (isDestroyed || isFinishing) return@runOnUiThread
          // Also log cleanly to connected WebView diagnostics console when available.
          if (::binding.isInitialized && networkUsable()) {
            val quoted = JSONObject.quote(report)
            val script =
              "(function(){try{window.__bccPhoneLastExitReport=$quoted;if(console&&console.info)console.info('[BccPhoneShell] Last exit report:\\n'+$quoted);}catch(_e){}})();"
            runCatching { page().evaluateJavascript(script, null) }
          }
          val pad = (16 * resources.displayMetrics.density).toInt()
          val textView = TextView(this@MainActivity).apply {
            text = report
            textSize = 12f
            typeface = Typeface.MONOSPACE
            setTextIsSelectable(true)
            setPadding(pad, pad, pad, pad)
          }
          val scroll = ScrollView(this@MainActivity).apply {
            addView(textView)
          }
          AlertDialog.Builder(this@MainActivity)
            .setTitle(R.string.last_exit_report)
            .setView(scroll)
            .setPositiveButton(R.string.copy_report) { _, _ ->
              runCatching {
                val cm = getSystemService(ClipboardManager::class.java)
                cm?.setPrimaryClip(ClipData.newPlainText("BCC Phone Exit Report", report))
                Toast.makeText(this@MainActivity, R.string.report_copied, Toast.LENGTH_SHORT).show()
              }
            }
            .setNegativeButton(R.string.close, null)
            .show()
        }
      }
    }
  }

  private fun showMenu(anchor: View) {
    PopupMenu(this, anchor).apply {
      menu.add(0, 1, 0, R.string.reload)
      menu.add(0, 2, 1, R.string.change_home)
      menu.add(0, 3, 2, R.string.app_permissions)
      menu.add(0, 4, 3, R.string.last_exit_report)
      setOnMenuItemClickListener { item ->
        when (item.itemId) {
          1 -> {
            runCatching {
              binding.loading.visibility = View.VISIBLE
              offlineReloadAttempted = false
              homeOfflineUntilMs = 0L
              applyCacheModeForNetwork()
              val online = networkUsable()
              if (online) {
                // Clear WebView HTTP cache and on-device static mirror (localStorage pairing stays intact).
                diskMirror.clear()
                page().clearCache(true)
              }
              val proxy = loopbackProxy
              val reloadTarget = proxy?.phoneUrl()
              val triggerReload = {
                runCatching {
                  if (reloadTarget != null) {
                    // Force a fresh navigation even if the current URL matches reloadTarget.
                    page().loadUrl("about:blank")
                    page().post { runCatching { page().loadUrl(reloadTarget) } }
                  } else {
                    page().reload()
                  }
                }
              }
              if (online) {
                // Also purge any Service Worker Cache Storage before reloading so stale HTML/JS cannot stick.
                page().evaluateJavascript(
                  "(function(){try{var p=[];if(navigator.serviceWorker&&navigator.serviceWorker.getRegistrations){p.push(navigator.serviceWorker.getRegistrations().then(function(rs){return Promise.all(rs.map(function(r){return r.unregister();}));}));}if(window.caches&&caches.keys){p.push(caches.keys().then(function(ks){return Promise.all(ks.map(function(k){return caches.delete(k);}));}));}Promise.all(p).catch(function(){});}catch(_e){}})();",
                ) {
                  triggerReload()
                }
              } else {
                triggerReload()
              }
            }
            true
          }
          2 -> {
            runCatching { startActivity(Intent(this@MainActivity, SetupActivity::class.java)) }
            true
          }
          3 -> {
            openAppSettings()
            true
          }
          4 -> {
            showLastExitReportDialog()
            true
          }
          else -> false
        }
      }
      show()
    }
  }

  private fun page(): WebView = liveWebView ?: binding.webView

  private fun installCrashGuard() {
    if (!systemHandlerCaptured) {
      systemHandler = Thread.getDefaultUncaughtExceptionHandler()
      systemHandlerCaptured = true
    }
    Thread.setDefaultUncaughtExceptionHandler { thread, error ->
      Log.e(TAG, "Uncaught on ${thread.name}: ${error.javaClass.simpleName}: ${error.message}", error)
      ShellExitDiagnostics.recordUncaughtException(filesDir, thread.name, error)
      if (!ShellCrashGuard.shouldSwallowToKeepProcess(error)) {
        systemHandler?.uncaughtException(thread, error)
        return@setDefaultUncaughtExceptionHandler
      }
      if (isDestroyed) return@setDefaultUncaughtExceptionHandler
      runOnUiThread {
        runCatching {
          if (!isDestroyed) recoverFromCrash(error)
        }
      }
    }
  }

  private fun recoverFromCrash(error: Throwable) {
    val now = SystemClock.elapsedRealtime()
    if (now - lastRecoverAtMs < RECOVER_COOLDOWN_MS) return
    lastRecoverAtMs = now
    Log.e(TAG, "Keeping BCC Phone open after ${error.javaClass.simpleName}")
    Toast.makeText(this, R.string.shell_recovered, Toast.LENGTH_LONG).show()
    recreateWebView(null)
  }

  /**
   * The crashed WebView cannot be reused. Remove it and load the phone URL again
   * so a renderer death does not finish the activity.
   */
  private fun recreateWebView(dead: WebView?) {
    if (!::binding.isInitialized || isDestroyed) return
    val parent = binding.root as? ViewGroup ?: return
    val old = dead ?: liveWebView ?: binding.webView
    val params = old.layoutParams
    val index = parent.indexOfChild(old).let { if (it >= 0) it else 0 }
    runCatching {
      old.stopLoading()
      old.webChromeClient = null
      old.webViewClient = WebViewClient()
      if (old.parent === parent) parent.removeView(old)
      old.destroy()
    }.onFailure { error ->
      Log.e(TAG, "WebView destroy during recovery failed: ${error.message}", error)
    }
    val next = WebView(this).apply {
      id = R.id.webView
      layoutParams = params ?: FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT,
      )
    }
    parent.addView(next, index)
    liveWebView = next
    configureWebView(next)
    binding.loading.visibility = View.VISIBLE
    offlineReloadAttempted = false
    val url = loopbackProxy?.phoneUrl() ?: Prefs.phoneUrl(homeBaseUrl)
    next.loadUrl(url)
  }

  override fun onDestroy() {
    runCatching { jarvisVoiceKeepAwake.release() }
    runCatching { releaseJarvisPartialWakeLock() }
    partialWakeLock = null
    runCatching { nativeMicCapture?.release() }
    nativeMicCapture = null
    pendingNativeMicOptions = null
    runCatching { loopbackProxy?.stop() }
    loopbackProxy = null
    runCatching { screenshotExecutor.shutdownNow() }
    runCatching { diagnosticsExecutor.shutdownNow() }
    if (::binding.isInitialized) {
      val current = page()
      runCatching {
        current.loadUrl("about:blank")
        current.stopLoading()
        current.webChromeClient = null
        current.destroy()
      }
      if (binding.webView !== current) {
        runCatching { binding.webView.destroy() }
      }
      liveWebView = null
    }
    super.onDestroy()
  }

  companion object {
    private const val TAG = "BccPhoneShell"
    private const val RECOVER_COOLDOWN_MS = 2_000L
    private var systemHandler: Thread.UncaughtExceptionHandler? = null
    private var systemHandlerCaptured = false
    /** Cold Tailscale wake often needs longer than 2.5s before the first TCP connect succeeds. */
    private const val MIRROR_CONNECT_TIMEOUT_MS = 8_000
    private const val MIRROR_READ_TIMEOUT_MS = 12_000
    /** Safety cap so a crashed WebView cannot hold the wake forever. */
    private const val JARVIS_WAKE_LOCK_MAX_MS = 60L * 60L * 1000L
  }
}
