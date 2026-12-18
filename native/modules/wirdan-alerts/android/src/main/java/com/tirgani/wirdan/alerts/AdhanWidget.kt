package com.tirgani.wirdan.alerts

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PathMeasure
import android.os.Bundle
import android.net.Uri
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

// Widget « Adhan » : prochaine prière avec compte à rebours (Chronometer, avance seul sans réveiller
// l'app), et les 5 horaires du jour. JS envoie les horaires de plusieurs jours à l'avance : le widget
// reste juste même si l'app n'est pas ouverte pendant une semaine.

const val ACTION_PRAYER_REFRESH = "com.tirgani.wirdan.alerts.PRAYER_REFRESH"

private val SALAT = listOf("fajr", "dhuhr", "asr", "maghrib", "isha")
private val GOLD = Color.parseColor("#D4AF5F")
private val WIDGET_BG = Color.parseColor("#0E2A1E")
private val SUN = Color.parseColor("#FFE7A8")

data class PrayerAt(val id: String, val at: Long)

object PrayerModel {
  private fun prefs(ctx: Context) = ctx.getSharedPreferences("wirdan_prayer", Context.MODE_PRIVATE)

  fun setPayload(ctx: Context, json: String) {
    prefs(ctx).edit().putString("payload", json).apply()
  }

  fun payload(ctx: Context): JSONObject? = prefs(ctx).getString("payload", null)?.let { runCatching { JSONObject(it) }.getOrNull() }

  /** Jours envoyés par JS : (clé « 2026-12-18 », date hégirienne, horaires des 5 prières) */
  fun days(p: JSONObject): List<Triple<String, String, List<PrayerAt>>> {
    val arr = p.optJSONArray("days") ?: return emptyList()
    return (0 until arr.length()).map { i ->
      val d = arr.getJSONObject(i)
      val t = d.getJSONObject("times")
      Triple(d.getString("key"), d.optString("hijri"), SALAT.map { PrayerAt(it, t.getLong(it)) })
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
    // moins tous les quarts d'heure pour faire avancer le soleil sur la courbe (alarme non réveillante)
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
    val v = RemoteViews(ctx.packageName, R.layout.wirdan_widget_adhan)
    v.setOnClickPendingIntent(R.id.root, openAdhan(ctx))
    val p = PrayerModel.payload(ctx)
    val labels = p?.optJSONObject("labels") ?: JSONObject()
    v.setInt(R.id.root, "setLayoutDirection", if (labels.optBoolean("rtl", true)) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR)
    val rtl = labels.optBoolean("rtl", true)
    val names = labels.optJSONObject("names") ?: JSONObject()
    val days = p?.let { PrayerModel.days(it) } ?: emptyList()
    // Jour affiché : celui de la prochaine prière (après Isha, on montre déjà demain, Fajr en tête)
    val dayIdx = days.indexOfFirst { d -> d.third.any { it.at > now } }
    if (dayIdx < 0) {
      v.setTextViewText(R.id.place, labels.optString("title", "الأذان"))
      v.setTextViewText(R.id.hijri, "")
      v.setTextViewText(R.id.name, labels.optString("openApp", "افتح وِردان"))
      v.setTextViewText(R.id.time, "")
      v.setViewVisibility(R.id.countdown, View.GONE)
      v.setViewVisibility(R.id.graph, View.GONE)
      v.setViewVisibility(R.id.cols, View.GONE)
      return null to v
    }
    val (_, _, times) = days[dayIdx]
    val next = times.first { it.at > now }
    // Date hégirienne et lieu du jour civil en cours
    val todayKey = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT).format(java.util.Date(now))
    val hijri = days.firstOrNull { it.first == todayKey }?.second ?: ""
    v.setTextViewText(R.id.place, labels.optString("place").let { if (it.isEmpty()) "" else "◉ $it" })
    v.setTextViewText(R.id.hijri, hijri)
    v.setTextViewText(R.id.name, names.optString(next.id, next.id))
    v.setTextViewText(R.id.time, clock(next.at))
    v.setViewVisibility(R.id.countdown, View.VISIBLE)
    v.setChronometer(R.id.countdown, SystemClock.elapsedRealtime() + (next.at - now), labels.optString("in", "%s"), true)
    v.setChronometerCountDown(R.id.countdown, true)
    v.setViewVisibility(R.id.cols, View.VISIBLE)
    // Courbe : de la prière précédente (veille au besoin) à la prochaine, le soleil avance avec l'heure
    val prev = days.getOrNull(dayIdx - 1)?.third?.last()
    val nextIdx = times.indexOf(next)
    val fromAt = if (nextIdx > 0) times[nextIdx - 1].at else prev?.at
    val frac = if (fromAt == null) 0f else ((now - fromAt).toFloat() / (next.at - fromAt)).coerceIn(0f, 1f)
    v.setViewVisibility(R.id.graph, View.VISIBLE)
    v.setImageViewBitmap(R.id.graph, graph(ctx, options, nextIdx, frac, rtl))
    // Prières du jour des tâches (Fajr → Fajr) : ✓ faite, ! manquée, ○ à faire ; un toucher coche
    val tasks = TaskModel.sorted(ctx, now)
    val sameDay = tasks != null && days[dayIdx].first == tasks.first
    val mark = Color.parseColor("#FF6FD39A")
    times.forEachIndexed { i, t ->
      val isNext = t.id == next.id
      val past = i < nextIdx
      v.setTextViewText(NAMES[i], names.optString(t.id, t.id))
      v.setTextViewText(TIMES[i], clock(t.at))
      v.setTextColor(NAMES[i], if (isNext) WIDGET_BG else Color.parseColor(if (past) "#66FFFFFF" else "#B3FFFFFF"))
      v.setTextColor(TIMES[i], if (isNext) WIDGET_BG else Color.parseColor(if (past) "#80FFFFFF" else "#FFFFFFFF"))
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

  /**
   * Petite courbe du jour, alignée sur les 5 colonnes en dessous : un point par prière (dorés quand
   * passées), arc doré jusqu'au soleil qui marque l'heure actuelle entre la prière passée et la prochaine.
   */
  private fun graph(ctx: Context, options: Bundle?, nextIdx: Int, frac: Float, rtl: Boolean): Bitmap {
    val dm = ctx.resources.displayMetrics
    val d = dm.density
    // Largeur réelle du widget (dp), moins les marges intérieures ; 300 dp à défaut
    val wDp = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)?.takeIf { it > 0 } ?: 324
    val w = ((wDp - 24) * d).toInt().coerceIn((120 * d).toInt(), (600 * d).toInt())
    val h = (34 * d).toInt()
    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val n = SALAT.size
    val colW = w / n.toFloat()
    fun x(i: Int) = (if (rtl) n - 1 - i else i) * colW + colW / 2
    val top = 8 * d
    val bottom = h - 7 * d
    // Arc en cloche (comme la course du soleil), sommet au milieu
    fun y(px: Float): Float {
      val t = (px - x(0)) / (x(n - 1) - x(0))
      return bottom - (bottom - top) * 4 * t * (1 - t)
    }
    val path = Path()
    val steps = 60
    for (k in 0..steps) {
      val px = x(0) + (x(n - 1) - x(0)) * k / steps
      if (k == 0) path.moveTo(px, y(px)) else path.lineTo(px, y(px))
    }
    val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
    // Reste de la journée : pointillés discrets
    line.color = Color.parseColor("#40FFFFFF"); line.strokeWidth = 1.5f * d
    line.pathEffect = DashPathEffect(floatArrayOf(4 * d, 4 * d), 0f)
    c.drawPath(path, line)
    // Partie écoulée : trait doré plein jusqu'au soleil
    val sunX = if (nextIdx == 0) x(0) else x(nextIdx - 1) + (x(nextIdx) - x(nextIdx - 1)) * frac
    val pm = PathMeasure(path, false)
    val len = pm.length
    // Position du soleil le long du tracé (le tracé va toujours de x(0) vers x(n-1))
    val along = ((sunX - x(0)) / (x(n - 1) - x(0))).coerceIn(0f, 1f) * len
    if (along > 0) {
      val done = Path()
      pm.getSegment(0f, along, done, true)
      line.pathEffect = null; line.color = GOLD; line.strokeWidth = 2.5f * d
      c.drawPath(done, line)
    }
    val dot = Paint(Paint.ANTI_ALIAS_FLAG)
    for (i in 0 until n) {
      val px = x(i)
      when {
        i < nextIdx -> { dot.color = GOLD; c.drawCircle(px, y(px), 3.5f * d, dot) }
        i == nextIdx -> {
          dot.color = Color.parseColor("#0E2A1E"); c.drawCircle(px, y(px), 4.5f * d, dot)
          val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; color = GOLD; strokeWidth = 2 * d }
          c.drawCircle(px, y(px), 4.5f * d, ring)
        }
        else -> { dot.color = Color.parseColor("#66FFFFFF"); c.drawCircle(px, y(px), 3f * d, dot) }
      }
    }
    val sy = y(sunX)
    if (nextIdx == 0) {
      // Nuit (avant Fajr) : croissant de lune argenté au départ de la courbe
      dot.color = Color.argb(50, 220, 228, 240); c.drawCircle(sunX, sy, 8 * d, dot)
      dot.color = Color.parseColor("#DCE4F0"); c.drawCircle(sunX, sy, 5 * d, dot)
      dot.color = Color.parseColor("#0E2A1E"); c.drawCircle(sunX + (if (rtl) -2.2f else 2.2f) * d, sy - 1.5f * d, 4.2f * d, dot)
    } else {
      // Soleil : halo puis disque
      dot.color = Color.argb(60, 255, 231, 168); c.drawCircle(sunX, sy, 8 * d, dot)
      dot.color = SUN; c.drawCircle(sunX, sy, 5 * d, dot)
    }
    return bmp
  }
}
