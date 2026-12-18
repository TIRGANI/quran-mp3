package com.tirgani.wirdan.alerts

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/** Notifications natives : adhan en cours (avec « Arrêter »), adhan terminé, bulle de secours. */
object Notifier {
  // Canaux versionnés : un canal Android est figé une fois créé
  const val CH_PLAYING = "adhan-live-v1" // adhan joué par le service : bandeau, son joué par le service
  const val CH_FALLBACK = "adhan-fallback-v1" // service refusé : son de notification habituel
  const val CH_DHIKR = "dhikr-v1" // dhikr sans autorisation de bulle : discret, sans son
  const val ID_PLAYING = 7301
  const val ID_ADHAN = 7302
  const val ID_DHIKR = 7303

  fun ensureChannels(ctx: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = ctx.getSystemService(NotificationManager::class.java)
    val adhanName = Store.label(ctx, "channelAdhan", "الأذان")
    nm.createNotificationChannel(
      NotificationChannel(CH_PLAYING, adhanName, NotificationManager.IMPORTANCE_HIGH).apply {
        setSound(null, null)
        enableVibration(true)
        vibrationPattern = longArrayOf(0, 400, 250, 400)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      },
    )
    nm.createNotificationChannel(
      NotificationChannel(CH_FALLBACK, adhanName, NotificationManager.IMPORTANCE_HIGH).apply {
        setSound(
          RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
          AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build(),
        )
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      },
    )
    nm.createNotificationChannel(
      NotificationChannel(CH_DHIKR, Store.label(ctx, "channelDhikr", "الذكر"), NotificationManager.IMPORTANCE_DEFAULT).apply {
        setSound(null, null)
        enableVibration(false)
      },
    )
  }

  /** Icône de notification de l'app (générée par expo-notifications), sinon l'icône de l'app */
  fun smallIcon(ctx: Context): Int {
    val id = ctx.resources.getIdentifier("notification_icon", "drawable", ctx.packageName)
    return if (id != 0) id else ctx.applicationInfo.icon
  }

  fun openApp(ctx: Context, requestCode: Int): PendingIntent? =
    ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.let {
      it.putExtra("wirdanUrl", "/adhan")
      PendingIntent.getActivity(ctx, requestCode, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

  fun stopIntent(ctx: Context): PendingIntent =
    PendingIntent.getService(
      ctx,
      7310,
      Intent(ctx, AdhanService::class.java).setAction(AdhanService.ACTION_STOP),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

  /** Notification affichée pendant que l'adhan joue (service au premier plan). */
  fun playing(ctx: Context, item: AdhanItem): Notification {
    ensureChannels(ctx)
    val stop = stopIntent(ctx)
    return NotificationCompat.Builder(ctx, CH_PLAYING)
      .setSmallIcon(smallIcon(ctx))
      .setContentTitle(item.title)
      .setContentText(item.body)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setContentIntent(stop) // toucher la notification arrête l'adhan, comme avant
      .setDeleteIntent(stop)
      .addAction(0, Store.label(ctx, "stop", "إيقاف"), stop)
      .build()
  }

  /**
   * Notification de la prière qui reste dans le volet (sans son quand l'adhan a déjà été joué),
   * retirée par Android au début de la prière suivante (ttlMin).
   */
  fun postAdhan(ctx: Context, item: AdhanItem, sound: Boolean) {
    ensureChannels(ctx)
    val b = NotificationCompat.Builder(ctx, if (sound) CH_FALLBACK else CH_PLAYING)
      .setSmallIcon(smallIcon(ctx))
      .setContentTitle(item.title)
      .setContentText(item.body)
      .setCategory(NotificationCompat.CATEGORY_REMINDER)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setAutoCancel(true)
      .setContentIntent(openApp(ctx, 7320))
      .setSilent(!sound)
    if (item.ttlMin > 0) b.setTimeoutAfter(item.ttlMin * 60_000L)
    notify(ctx, ID_ADHAN, b.build())
  }

  /** Dhikr en notification discrète (quand la bulle n'est pas autorisée). */
  fun postDhikr(ctx: Context, title: String, text: String) {
    ensureChannels(ctx)
    val n = NotificationCompat.Builder(ctx, CH_DHIKR)
      .setSmallIcon(smallIcon(ctx))
      .setContentTitle(title)
      .setContentText(text)
      .setAutoCancel(true)
      .setSilent(true)
      .setTimeoutAfter(30 * 60_000L)
      .setContentIntent(openApp(ctx, 7330))
      .build()
    notify(ctx, ID_DHIKR, n)
  }

  private fun notify(ctx: Context, id: Int, n: Notification) {
    try {
      NotificationManagerCompat.from(ctx).notify(id, n)
    } catch (_: SecurityException) {
      // Notifications refusées par l'utilisateur
    }
  }
}
