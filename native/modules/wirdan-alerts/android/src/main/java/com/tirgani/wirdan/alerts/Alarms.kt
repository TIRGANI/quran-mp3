package com.tirgani.wirdan.alerts

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log

const val ACTION_ADHAN = "com.tirgani.wirdan.alerts.ADHAN"
const val ACTION_DHIKR = "com.tirgani.wirdan.alerts.DHIKR"
const val EXTRA_ID = "id"
const val TEST_ID = "__test__"
/** Écoute d'une voix depuis l'app (« استماع ») : volume des médias, même en silencieux */
const val PREVIEW_ID = "__preview__"
private const val TAG = "WirdanAlerts"

/** Programmation des alarmes système (adhan à l'heure exacte, bulle de dhikr). */
object Alarms {
  private fun am(ctx: Context) = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager

  fun canExact(ctx: Context): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am(ctx).canScheduleExactAlarms()

  private fun adhanIntent(ctx: Context, id: String, flags: Int): PendingIntent? =
    PendingIntent.getBroadcast(
      ctx,
      id.hashCode(),
      Intent(ctx, AlertReceiver::class.java).setAction(ACTION_ADHAN).putExtra(EXTRA_ID, id),
      flags or PendingIntent.FLAG_IMMUTABLE,
    )

  private fun launchIntent(ctx: Context): PendingIntent? =
    ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.let {
      PendingIntent.getActivity(ctx, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

  private fun setAt(ctx: Context, at: Long, alarm: Boolean, pi: PendingIntent) {
    val am = am(ctx)
    try {
      when {
        alarm && canExact(ctx) -> am.setAlarmClock(AlarmManager.AlarmClockInfo(at, launchIntent(ctx)), pi)
        canExact(ctx) -> am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
        else -> am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
      }
    } catch (e: SecurityException) {
      // Autorisation « heure exacte » retirée entre-temps : alarme approximative
      Log.w(TAG, "exact alarm refused", e)
      am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
    }
  }

  /** Remplace tous les adhans programmés par la liste enregistrée (seulement ceux à venir). */
  fun scheduleAdhans(ctx: Context) {
    val now = System.currentTimeMillis()
    val items = Store.adhans(ctx).filter { it.at > now }
    val wanted = items.map { it.id }.toSet()
    for (id in Store.scheduledIds(ctx) - wanted) {
      adhanIntent(ctx, id, PendingIntent.FLAG_NO_CREATE)?.let { am(ctx).cancel(it); it.cancel() }
    }
    for (item in items) {
      adhanIntent(ctx, item.id, PendingIntent.FLAG_UPDATE_CURRENT)?.let { setAt(ctx, item.at, item.alarm, it) }
    }
    Store.setScheduledIds(ctx, wanted)
  }

  /** Essai : un adhan dans quelques secondes, par le même chemin qu'à l'heure de la prière. */
  fun scheduleTest(ctx: Context, item: AdhanItem) {
    Store.setTest(ctx, item)
    adhanIntent(ctx, TEST_ID, PendingIntent.FLAG_UPDATE_CURRENT)?.let { setAt(ctx, item.at, false, it) }
  }

  private fun dhikrIntent(ctx: Context, flags: Int): PendingIntent? =
    PendingIntent.getBroadcast(ctx, 7400, Intent(ctx, AlertReceiver::class.java).setAction(ACTION_DHIKR), flags or PendingIntent.FLAG_IMMUTABLE)

  /**
   * Prochaine bulle de dhikr : intervalle moyen = plage horaire / nombre par jour, avec ±25 %
   * de hasard pour ne pas tomber toujours aux mêmes minutes. Hors de la plage : début du lendemain.
   */
  fun scheduleDhikr(ctx: Context) {
    val cfg = Store.dhikr(ctx)
    if (!cfg.on || cfg.perDay <= 0 || cfg.texts.isEmpty()) {
      dhikrIntent(ctx, PendingIntent.FLAG_NO_CREATE)?.let { am(ctx).cancel(it); it.cancel() }
      return
    }
    val span = (cfg.endMin - cfg.startMin).coerceAtLeast(60)
    val intervalMs = span * 60_000L / cfg.perDay
    val jitter = ((Math.random() - 0.5) * 0.5 * intervalMs).toLong()
    var next = System.currentTimeMillis() + intervalMs + jitter
    val cal = java.util.Calendar.getInstance().apply { timeInMillis = next }
    val minute = cal.get(java.util.Calendar.HOUR_OF_DAY) * 60 + cal.get(java.util.Calendar.MINUTE)
    if (minute < cfg.startMin || minute >= cfg.endMin) {
      if (minute >= cfg.endMin) cal.add(java.util.Calendar.DAY_OF_YEAR, 1)
      cal.set(java.util.Calendar.HOUR_OF_DAY, cfg.startMin / 60)
      cal.set(java.util.Calendar.MINUTE, cfg.startMin % 60)
      cal.set(java.util.Calendar.SECOND, 0)
      next = cal.timeInMillis + (Math.random() * intervalMs / 2).toLong()
    }
    dhikrIntent(ctx, PendingIntent.FLAG_UPDATE_CURRENT)?.let {
      am(ctx).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, it)
    }
  }
}
