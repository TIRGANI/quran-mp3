package com.tirgani.wirdan.alerts

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.net.Uri
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

// Widget « Adhan » : prochaine prière avec compte à rebours (Chronometer, avance seul sans réveiller
// l'app), les 5 horaires du jour, sur un ciel qui suit l'heure (SkyPainter.kt). Se réduit jusqu'à 2 × 1. JS envoie les horaires de plusieurs jours à l'avance : le widget
// reste juste même si l'app n'est pas ouverte pendant une semaine.

const val ACTION_PRAYER_REFRESH = "com.tirgani.wirdan.alerts.PRAYER_REFRESH"

private val SALAT = listOf("fajr", "dhuhr", "asr", "maghrib", "isha")
private val GOLD = Color.parseColor("#D4AF5F")
private val WIDGET_BG = Color.parseColor("#0E2A1E")

data class PrayerAt(val id: String, val at: Long)

/** Un jour : clé « 2026-12-18 », date hégirienne, les 5 prières, lever du soleil */
data class PrayerDay(val key: String, val hijri: String, val times: List<PrayerAt>, val sunrise: Long)

object PrayerModel {
  private fun prefs(ctx: Context) = ctx.getSharedPreferences("wirdan_prayer", Context.MODE_PRIVATE)

  fun setPayload(ctx: Context, json: String) {
    prefs(ctx).edit().putString("payload", json).apply()
  }

  fun payload(ctx: Context): JSONObject? = prefs(ctx).getString("payload", null)?.let { runCatching { JSONObject(it) }.getOrNull() }

  /** Jours envoyés par JS */
  fun days(p: JSONObject): List<PrayerDay> {
    val arr = p.optJSONArray("days") ?: return emptyList()
    return (0 until arr.length()).map { i ->
      val d = arr.getJSONObject(i)
      val t = d.getJSONObject("times")
      // Lever du soleil absent des données enregistrées avant la 2.7.4
      val sunrise = t.optLong("sunrise", 0L).takeIf { it > 0 } ?: (t.getLong("fajr") + 85 * 60_000)
      PrayerDay(d.getString("key"), d.optString("hijri"), SALAT.map { PrayerAt(it, t.getLong(it)) }, sunrise)
    }
  }
}

class AdhanWidget : AppWidgetProvider() {
  companion object {
    fun refreshAll(ctx: Context) {
      val wm = AppWidgetManager.getInstance(ctx)
      val ids = wm.getAppWidgetIds(ComponentName(ctx, AdhanWidget::class.java))
      AdhanWidget().onUpdate(ctx, wm, ids)
    }

    private fun refreshIntent(ctx: Context) = PendingIntent.getBroadcast(
      ctx, 7600, Intent(ctx, AdhanWidget::class.java).setAction(ACTION_PRAYER_REFRESH),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private fun openAdhan(ctx: Context): PendingIntent = PendingIntent.getActivity(
      ctx, 7610,
      Intent(Intent.ACTION_VIEW, Uri.parse("wirdan://adhan")).setPackage(ctx.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private fun clock(ms: Long) = java.text.SimpleDateFormat("HH:mm", java.util.Locale.ROOT).format(java.util.Date(ms))

    private val COLS = listOf(R.id.p0, R.id.p1, R.id.p2, R.id.p3, R.id.p4)
    private val ICONS = listOf(R.id.i0, R.id.i1, R.id.i2, R.id.i3, R.id.i4)
    private val NAMES = listOf(R.id.n0, R.id.n1, R.id.n2, R.id.n3, R.id.n4)
    private val TIMES = listOf(R.id.t0, R.id.t1, R.id.t2, R.id.t3, R.id.t4)
    private val MARKS = listOf(R.id.s0, R.id.s1, R.id.s2, R.id.s3, R.id.s4)
  }

  override fun onReceive(ctx: Context, intent: Intent) {
    if (intent.action == ACTION_PRAYER_REFRESH) refreshAll(ctx) else super.onReceive(ctx, intent)
  }

  override fun onUpdate(ctx: Context, wm: AppWidgetManager, ids: IntArray) {
    val now = System.currentTimeMillis()
    var next: Long? = null
    for (id in ids) {
      val v = render(ctx, now, wm.getAppWidgetOptions(id))
      next = v.first
      wm.updateAppWidget(id, v.second)
    }
    // Prochain passage : à l'heure de la prochaine prière (le compte à rebours repart alors), et au
    // moins tous les quarts d'heure pour faire avancer le soleil ou la lune et la lumière (alarme non réveillante)
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    if (ids.isEmpty() || next == null) am.cancel(refreshIntent(ctx))
    else am.setWindow(AlarmManager.RTC, minOf(next + 1_000, now + 15 * 60_000), 10_000, refreshIntent(ctx))
  }

  override fun onAppWidgetOptionsChanged(ctx: Context, wm: AppWidgetManager, id: Int, options: Bundle) {
    wm.updateAppWidget(id, render(ctx, System.currentTimeMillis(), options).second)
  }

  override fun onDisabled(ctx: Context) {
    (ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(refreshIntent(ctx))
  }

  /** Vue du widget et heure de la prochaine prière (null si l'app n'a rien envoyé d'utile) */
  private fun render(ctx: Context, now: Long, options: Bundle?): Pair<Long?, RemoteViews> {
    // Taille réelle en mode portrait (dp) : elle décide de ce qui tient dans le widget
    val w = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)?.takeIf { it > 0 } ?: 324
    val h = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)?.takeIf { it > 0 } ?: 180
    val wide = w >= 220
    val full = wide && h >= 130
    val v = RemoteViews(
      ctx.packageName,
      when {
        full -> R.layout.wirdan_widget_adhan
        wide -> R.layout.wirdan_widget_adhan_strip
        h >= 95 -> R.layout.wirdan_widget_adhan_small
        else -> R.layout.wirdan_widget_adhan_mini
      },
    )
    v.setOnClickPendingIntent(R.id.root, openAdhan(ctx))
    val p = PrayerModel.payload(ctx)
    val labels = p?.optJSONObject("labels") ?: JSONObject()
    v.setInt(R.id.root, "setLayoutDirection", if (labels.optBoolean("rtl", true)) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR)
    val rtl = labels.optBoolean("rtl", true)
    val names = labels.optJSONObject("names") ?: JSONObject()
    val days = p?.let { PrayerModel.days(it) } ?: emptyList()
    // Jour affiché : celui de la prochaine prière (après Isha, on montre déjà demain, Fajr en tête)
    val dayIdx = days.indexOfFirst { d -> d.times.any { it.at > now } }
    if (dayIdx < 0) {
      if (full) {
        v.setTextViewText(R.id.place, labels.optString("title", "الأذان"))
        v.setTextViewText(R.id.hijri, "")
        v.setViewVisibility(R.id.cols, View.GONE)
      }
      v.setTextViewText(R.id.name, labels.optString("openApp", "افتح وِردان"))
      v.setTextViewText(R.id.time, "")
      v.setViewVisibility(R.id.countdown, View.GONE)
      return null to v
    }
    val times = days[dayIdx].times
    val next = times.first { it.at > now }
    v.setTextViewText(R.id.name, names.optString(next.id, next.id))
    v.setTextViewText(R.id.time, clock(next.at))
    v.setViewVisibility(R.id.countdown, View.VISIBLE)
    v.setChronometer(R.id.countdown, SystemClock.elapsedRealtime() + (next.at - now), labels.optString("in", "%s"), true)
    v.setChronometerCountDown(R.id.countdown, true)
    // Ciel du moment ; les vignettes et l'en-tête disparaissent quand le widget est peu haut
    val icons = h >= 190
    val header = h >= 160
    val area = when {
      full -> {
        val ground = h - (if (icons) 88f else 64f)
        val top = if (header) 78f else 58f
        SkyArea(26f, w - 26f, minOf(top, ground - 8), ground, ground, arc = ground - top > 24, radius = if (ground - top > 40) 11f else 8f)
      }
      !wide && h >= 95 -> SkyArea(24f, w - 24f, maxOf(20f, h - 62f - (w - 48) * 0.65f), h - 62f, h - 60f, arc = h >= 130, radius = 10f)
      // Une ligne : l'astre monte et descend dans l'espace libre, sans passer sous le texte
      wide -> SkyArea(w * 0.44f, w * 0.56f, h * 0.30f, h * 0.78f, null, arc = false, radius = 9f)
      else -> if (rtl) SkyArea(18f, 34f, h * 0.28f, h * 0.75f, null, arc = false, radius = 8f) else SkyArea(w - 34f, w - 18f, h * 0.28f, h * 0.75f, null, arc = false, radius = 8f)
    }
    v.setImageViewBitmap(R.id.sky, SkyPainter.draw(w, h, ctx.resources.displayMetrics.density, now, skyTimes(days, dayIdx), area, rtl))
    if (!full) return next.at to v
    v.setViewVisibility(R.id.header, if (header) View.VISIBLE else View.GONE)
    // Date hégirienne et lieu du jour civil en cours
    val todayKey = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT).format(java.util.Date(now))
    val hijri = days.firstOrNull { it.key == todayKey }?.hijri ?: ""
    v.setTextViewText(R.id.place, labels.optString("place").let { if (it.isEmpty()) "" else "◉ $it" })
    v.setTextViewText(R.id.hijri, hijri)
    v.setViewVisibility(R.id.cols, View.VISIBLE)
    val nextIdx = times.indexOf(next)
    // Prières du jour des tâches (Fajr → Fajr) : ✓ faite, ! manquée, ○ à faire ; un toucher coche
    val tasks = TaskModel.sorted(ctx, now)
    val sameDay = tasks != null && days[dayIdx].key == tasks.first
    val mark = Color.parseColor("#FF6FD39A")
    times.forEachIndexed { i, t ->
      val isNext = t.id == next.id
      val past = i < nextIdx
      v.setViewVisibility(ICONS[i], if (icons) View.VISIBLE else View.GONE)
      if (icons) v.setImageViewBitmap(ICONS[i], SkyPainter.icon(t.id, ctx.resources.displayMetrics.density, now, if (isNext) WIDGET_BG else null))
      v.setTextViewText(NAMES[i], names.optString(t.id, t.id))
      v.setTextViewText(TIMES[i], clock(t.at))
      v.setTextColor(NAMES[i], if (isNext) WIDGET_BG else Color.parseColor(if (past) "#99FFFFFF" else "#CCFFFFFF"))
      v.setTextColor(TIMES[i], if (isNext) WIDGET_BG else Color.parseColor(if (past) "#B3FFFFFF" else "#FFFFFFFF"))
      v.setInt(COLS[i], "setBackgroundResource", if (isNext) R.drawable.wirdan_widget_pill_ripple else R.drawable.wirdan_widget_chip_ripple_flat)
      // Le vendredi, Dhuhr est la tâche « jumuah »
      val item = if (!sameDay) null else tasks!!.second.firstOrNull { it.task.id == t.id || (t.id == "dhuhr" && it.task.id == "jumuah") }
      if (item == null || item.state == "later") {
        v.setTextViewText(MARKS[i], "")
        v.setOnClickPendingIntent(COLS[i], openAdhan(ctx))
      } else {
        val (txt, col) = when (item.state) {
          "done" -> "✓" to mark
          "missed" -> "!" to Color.parseColor("#FFF07A6A")
          "urgent" -> "○" to Color.parseColor("#FFF0A050")
          else -> "○" to GOLD
        }
        v.setTextViewText(MARKS[i], txt)
        v.setTextColor(MARKS[i], if (isNext) WIDGET_BG else col)
        v.setOnClickPendingIntent(COLS[i], TaskWidgets.toggleIntent(ctx, tasks!!.first, item.task.id))
      }
    }
    return next.at to v
  }

  /** Maghrib et Isha de la veille, jour affiché, Fajr et lever du lendemain (à 24 h près si le jour manque) */
  private fun skyTimes(days: List<PrayerDay>, i: Int): SkyTimes {
    val h24 = 86_400_000L
    val d = days[i].times.map { it.at }
    val before = days.getOrNull(i - 1)?.times?.map { it.at } ?: d.map { it - h24 }
    val after = days.getOrNull(i + 1)
    return SkyTimes(
      before[3], before[4], d[0], days[i].sunrise, d[1], d[2], d[3], d[4],
      after?.times?.first()?.at ?: (d[0] + h24), after?.sunrise ?: (days[i].sunrise + h24),
    )
  }
}
