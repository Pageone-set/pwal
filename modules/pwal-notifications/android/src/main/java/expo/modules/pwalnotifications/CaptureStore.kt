package expo.modules.pwalnotifications

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Durable queue between the listener service (which may run while JS is not) and JS.
 * One JSON object per line in the app's private files dir. JS drains it on start,
 * on resume and when notified. Never logs contents.
 */
object CaptureStore {
  private const val FILE = "pwal_captures.jsonl"
  private const val PREFS = "pwal_notifications"
  private const val KEY_ALLOWED = "allowed_packages"
  private const val MAX_LINES = 500
  private val lock = Any()

  fun setAllowedPackages(context: Context, packages: List<String>) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_ALLOWED, JSONArray(packages).toString())
      .apply()
  }

  fun allowedPackages(context: Context): Set<String> {
    val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_ALLOWED, null)
      ?: return emptySet()
    return try {
      val arr = JSONArray(raw)
      (0 until arr.length()).map { arr.getString(it) }.toSet()
    } catch (e: Exception) {
      emptySet()
    }
  }

  fun append(context: Context, item: JSONObject) {
    synchronized(lock) {
      val file = File(context.filesDir, FILE)
      val lines = if (file.exists()) file.readLines().filter { it.isNotBlank() } else emptyList()
      // Keep the newest MAX_LINES if JS has not drained for a long time.
      val kept = (lines + item.toString()).takeLast(MAX_LINES)
      file.writeText(kept.joinToString("\n") + "\n")
    }
  }

  fun drain(context: Context): List<Map<String, Any>> {
    synchronized(lock) {
      val file = File(context.filesDir, FILE)
      if (!file.exists()) return emptyList()
      val out = file.readLines().filter { it.isNotBlank() }.mapNotNull { line ->
        try {
          val o = JSONObject(line)
          mapOf(
            "packageName" to o.optString("packageName"),
            "postTime" to o.optLong("postTime").toDouble(),
            "title" to o.optString("title"),
            "text" to o.optString("text"),
          )
        } catch (e: Exception) {
          null
        }
      }
      file.delete()
      return out
    }
  }
}
