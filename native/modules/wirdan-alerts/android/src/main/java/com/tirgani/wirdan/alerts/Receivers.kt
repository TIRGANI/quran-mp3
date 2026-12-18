package com.tirgani.wirdan.alerts

import android.app.ForegroundServiceStartNotAllowedException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log

private const val TAG = "WirdanAlerts"
/** Au-delà de ce retard (téléphone éteint, alarme très retardée…), l'adhan n'est plus joué */
private const val MAX_LATE_MS = 10 * 60_000L

/** Alarmes internes : heure d'un adhan ou d'une bulle de dhikr. */
class AlertReceiver : BroadcastReceiver() {
  override fun onReceive(ctx: Context, intent: Intent) {
    when (intent.action) {
      ACTION_ADHAN -> {
        val id = intent.getStringExtra(EXTRA_ID) ?: return
        val item = (if (id == TEST_ID) Store.test(ctx) else Store.adhans(ctx).firstOrNull { it.id == id }) ?: return
        if (System.currentTimeMillis() - item.at > MAX_LATE_MS) {
          Notifier.postAdhan(ctx, item, sound = false)
          return
        }
        startAdhan(ctx, item)
      }
      ACTION_DHIKR -> {
        Alarms.scheduleDhikr(ctx)
        DhikrBubble.fire(ctx, goAsync())
      }
    }
  }
}

/** Démarre le service qui joue l'adhan ; si Android l'interdit, simple notification sonore. */
fun startAdhan(ctx: Context, item: AdhanItem) {
  try {
    val i = Intent(ctx, AdhanService::class.java).setAction(AdhanService.ACTION_PLAY).putExtra("item", item.toJson().toString())
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(i) else ctx.startService(i)
  } catch (e: Exception) {
    // Android 12+ : démarrage refusé depuis l'arrière-plan (alarme approximative, sans « heure exacte »)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && e is ForegroundServiceStartNotAllowedException) Log.w(TAG, "fgs refused", e)
    else Log.e(TAG, "adhan service", e)
    Notifier.postAdhan(ctx, item, sound = true)
  }
}

/** Redémarrage du téléphone, mise à jour de l'app, changement d'heure : on reprogramme tout. */
class RescheduleReceiver : BroadcastReceiver() {
  override fun onReceive(ctx: Context, intent: Intent) {
    when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED,
      Intent.ACTION_MY_PACKAGE_REPLACED,
      Intent.ACTION_TIME_CHANGED,
      Intent.ACTION_TIMEZONE_CHANGED,
      "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED" -> {
        Alarms.scheduleAdhans(ctx)
        Alarms.scheduleDhikr(ctx)
        TaskWidgets.refreshAll(ctx)
        AdhanWidget.refreshAll(ctx)
        AdhkarWidget.refreshAll(ctx)
      }
    }
  }
}
