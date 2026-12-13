package com.mmg.phoneshell

import android.content.Context

object Prefs {
  private const val FILE = "mmg_phone_shell"
  private const val DRAFTS_FILE = "mmg_phone_composer_drafts"
  private const val KEY_HOME = "home_base_url"
  private const val KEY_SHELL_CACHE = "shell_cache_ready"

  fun saveComposerDraft(context: Context, scope: String?, text: String?) {
    val id = scope?.trim().orEmpty()
    if (id.isEmpty()) return
    val prefs = context.getSharedPreferences(DRAFTS_FILE, Context.MODE_PRIVATE)
    val value = text.orEmpty()
    if (value.isEmpty()) {
      prefs.edit().remove(id).apply()
    } else {
      prefs.edit().putString(id, value).apply()
    }
  }

  fun loadComposerDraft(context: Context, scope: String?): String {
    val id = scope?.trim().orEmpty()
    if (id.isEmpty()) return ""
    return context.getSharedPreferences(DRAFTS_FILE, Context.MODE_PRIVATE)
      .getString(id, "")
      .orEmpty()
  }

  fun loadAllComposerDraftsJson(context: Context): String {
    val all = context.getSharedPreferences(DRAFTS_FILE, Context.MODE_PRIVATE).all
    val json = org.json.JSONObject()
    for ((key, value) in all) {
      if (key.isNotBlank() && value is String && value.isNotEmpty()) {
        json.put(key, value)
      }
    }
    return json.toString()
  }

  fun homeBaseUrl(context: Context): String =
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString(KEY_HOME, "")?.trim().orEmpty()

  fun setHomeBaseUrl(context: Context, url: String) {
    val normalized = normalizeBaseUrl(url)
    val previous = homeBaseUrl(context)
    val editor = context.getSharedPreferences(FILE, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_HOME, normalized)
    if (previous.isNotEmpty() && previous != normalized) {
      editor.putBoolean(KEY_SHELL_CACHE, false)
      ShellDiskMirror(java.io.File(context.filesDir, ShellDiskMirror.CACHE_DIR_NAME)).clear()
    }
    editor.apply()
  }

  fun shellCacheReady(context: Context): Boolean =
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getBoolean(KEY_SHELL_CACHE, false)

  fun setShellCacheReady(context: Context, ready: Boolean) {
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE)
      .edit()
      .putBoolean(KEY_SHELL_CACHE, ready)
      .apply()
  }

  fun normalizeBaseUrl(raw: String): String {
    var value = raw.trim()
    if (value.isEmpty()) return value
    if (!value.contains("://")) value = "http://$value"
    while (value.endsWith("/")) value = value.dropLast(1)
    return value
  }

  fun phoneUrl(base: String): String {
    val normalized = normalizeBaseUrl(base)
    if (normalized.isEmpty()) return normalized
    return if (normalized.contains("#")) normalized else "$normalized/#/phone"
  }

  fun isValidHttpUrl(raw: String): Boolean {
    val normalized = normalizeBaseUrl(raw)
    return normalized.startsWith("http://") || normalized.startsWith("https://")
  }
}
