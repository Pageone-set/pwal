package expo.modules.pwalnotifications

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.service.notification.NotificationListenerService
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference

private const val EVENT_CAPTURE = "onCapture"

class PwalNotificationsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val component: ComponentName
    get() = ComponentName(context, CaptureListenerService::class.java)

  private fun isEnabled(): Boolean {
    val flat = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
      ?: return false
    return flat.split(":").any { ComponentName.unflattenFromString(it) == component }
  }

  override fun definition() = ModuleDefinition {
    Name("PwalNotifications")

    Events(EVENT_CAPTURE)

    OnCreate {
      instance = WeakReference(this@PwalNotificationsModule)
      // Re-bind the listener after an app update/kill so captures keep flowing.
      try {
        if (isEnabled()) NotificationListenerService.requestRebind(component)
      } catch (e: Exception) {
        // Ignore: only an optimisation.
      }
    }

    OnDestroy {
      if (instance?.get() === this@PwalNotificationsModule) instance = null
    }

    Function("isEnabled") { isEnabled() }

    Function("setAllowedPackages") { packages: List<String> ->
      CaptureStore.setAllowedPackages(context, packages)
    }

    Function("drain") { CaptureStore.drain(context) }

    Function("openSettings") {
      val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }

    /** App info page: on Android 13+ sideloaded apps must "Allow restricted settings" here first. */
    Function("openAppInfo") {
      val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
        .setData(android.net.Uri.fromParts("package", context.packageName, null))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }
  }

  companion object {
    @Volatile
    private var instance: WeakReference<PwalNotificationsModule>? = null

    /** Called by the service; JS then drains the queue. No payload crosses here. */
    fun notifyNewCapture() {
      try {
        instance?.get()?.sendEvent(EVENT_CAPTURE, mapOf<String, Any>())
      } catch (e: Exception) {
        // JS not ready; the queue is drained on next start/resume.
      }
    }
  }
}
