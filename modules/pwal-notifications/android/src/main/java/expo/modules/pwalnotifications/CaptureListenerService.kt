package expo.modules.pwalnotifications

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONObject

/**
 * Receives every posted notification from Android, but keeps only those whose package is
 * in the allowlist. Others return immediately: their text is never read or stored.
 */
class CaptureListenerService : NotificationListenerService() {
  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null) return
    val allowed = CaptureStore.allowedPackages(applicationContext)
    if (sbn.packageName !in allowed) return

    val notification = sbn.notification ?: return
    // Group summaries repeat a child notification; skip them to avoid double captures.
    if (notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
    // Ongoing / progress notifications are not transactions.
    if (notification.flags and Notification.FLAG_ONGOING_EVENT != 0) return

    val extras = notification.extras ?: return
    val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
    val text = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT)
      ?: extras.getCharSequence(Notification.EXTRA_TEXT))?.toString().orEmpty()
    if (title.isBlank() && text.isBlank()) return

    val item = JSONObject()
      .put("packageName", sbn.packageName)
      .put("postTime", sbn.postTime)
      .put("title", title.take(300))
      .put("text", text.take(2000))
    CaptureStore.append(applicationContext, item)
    PwalNotificationsModule.notifyNewCapture()
  }
}
