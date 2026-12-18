package com.tirgani.wirdan.alerts

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Paint
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import org.json.JSONArray
import org.json.JSONObject

// Widgets « tâches du jour ». JS envoie le jour en cours et le suivant (créneaux déjà calculés) ;
// ici on évalue l'état à l'heure actuelle, comme lib/taskPlan.ts : le widget change de couleur
// seul quand le temps passe (alarme à la prochaine transition), même app fermée.

const val ACTION_TASK_TOGGLE = "com.tirgani.wirdan.alerts.TASK_TOGGLE"
const val ACTION_TASK_REFRESH = "com.tirgani.wirdan.alerts.TASK_REFRESH"

private val COLORS = mapOf(
  "later" to Color.parseColor("#8A8F8C"),
  "open" to Color.parseColor("#D4AF5F"),
  "urgent" to Color.parseColor("#F08A2C"),
  "missed" to Color.parseColor("#E0503F"),
  "done" to Color.parseColor("#3FAE6E"),
)
private val ESCALATED = Color.parseColor("#E0503F")
private val BG = Color.parseColor("#0E2A1E")

data class WTask(
  val id: String, val title: String, val importance: Int, val fard: Boolean, val streak: Int,
  val start: Long, val urgentAt: Long, val end: Long, val streakText: String,
)

data class WItem(val task: WTask, val state: String, val score: Double)

object TaskModel {
  private fun prefs(ctx: Context) = ctx.getSharedPreferences("wirdan_tasks", Context.MODE_PRIVATE)

  fun setPayload(ctx: Context, json: String) {
    val p = JSONObject(json)
    val e = prefs(ctx).edit().putString("payload", json)
    // Cases cochées envoyées par l'app : elles remplacent celles du widget pour ces jours
    p.optJSONObject("done")?.let { done ->
      for (key in done.keys()) e.putString("done:$key", done.getJSONArray(key).toString())
    }
    e.apply()
  }

  fun done(ctx: Context, day: String): MutableSet<String> {
    val arr = JSONArray(prefs(ctx).getString("done:$day", "[]"))
    return (0 until arr.length()).map { arr.getString(it) }.toMutableSet()
  }

  fun hasDone(ctx: Context, day: String) = prefs(ctx).contains("done:$day")

  /** Coche (sans décocher si c'est déjà fait) */
  fun setDone(ctx: Context, day: String, id: String) {
    val d = done(ctx, day)
    if (d.add(id)) prefs(ctx).edit().putString("done:$day", JSONArray(d.toList()).toString()).apply()
  }

  fun toggle(ctx: Context, day: String, id: String) {
    val d = done(ctx, day)
    if (!d.remove(id)) d.add(id)
    prefs(ctx).edit().putString("done:$day", JSONArray(d.toList()).toString()).apply()
  }

  fun labels(ctx: Context): JSONObject =
    prefs(ctx).getString("payload", null)?.let { JSONObject(it).optJSONObject("labels") } ?: JSONObject()

  /** Jour en cours (Fajr → Fajr) et ses tâches ; null si l'app n'a rien envoyé pour maintenant */
  fun current(ctx: Context, now: Long): Pair<String, List<WTask>>? {
    val payload = prefs(ctx).getString("payload", null) ?: return null
    val days = JSONObject(payload).optJSONArray("days") ?: return null
    for (i in 0 until days.length()) {
      val d = days.getJSONObject(i)
      if (now < d.getLong("from") || now >= d.getLong("to")) continue
      val arr = d.getJSONArray("tasks")
      val tasks = (0 until arr.length()).map {
        val o = arr.getJSONObject(it)
        WTask(
          o.getString("id"), o.getString("title"), o.optInt("importance", 3), o.optBoolean("fard"), o.optInt("streak"),
          o.getLong("start"), o.getLong("urgentAt"), o.getLong("end"), o.optString("streakText"),
        )
      }
      return d.getString("key") to tasks
    }
    return null
  }

  fun state(t: WTask, now: Long, done: Boolean) = when {
    done -> "done"
    now < t.start -> "later"
    now >= t.end -> "missed"
    now >= t.urgentAt -> "urgent"
    else -> "open"
  }

  /** Même priorité que l'app : prière manquée à rattraper, puis urgent, ouvert, plus tard… */
  fun score(t: WTask, state: String): Double = when (state) {
    "missed" -> if (t.fard) 100.0 + t.importance else 5.0 + t.importance / 10.0
    "urgent" -> 60.0 + t.importance * 5
    "open" -> 30.0 + t.importance * 5
    "later" -> 10.0 + t.importance
    else -> 0.0
  }

  fun sorted(ctx: Context, now: Long): Triple<String, List<WItem>, Int>? {
    val (key, tasks) = current(ctx, now) ?: return null
    val done = done(ctx, key)
    val items = tasks.map { val s = state(it, now, done.contains(it.id)); WItem(it, s, score(it, s)) }
      .sortedWith(compareByDescending<WItem> { it.score }.thenBy { it.task.end })
    return Triple(key, items, items.count { it.state == "done" })
  }

  /** Prochain changement d'état (pour recolorer le widget à temps) */
  fun nextTransition(ctx: Context, now: Long): Long? {
    val payload = prefs(ctx).getString("payload", null) ?: return null
    val days = JSONObject(payload).optJSONArray("days") ?: return null
    var next = Long.MAX_VALUE
    for (i in 0 until days.length()) {
      val d = days.getJSONObject(i)
      listOf(d.getLong("from"), d.getLong("to")).forEach { if (it > now) next = minOf(next, it) }
      val arr = d.getJSONArray("tasks")
      for (j in 0 until arr.length()) {
        val o = arr.getJSONObject(j)
        for (k in listOf("start", "urgentAt", "end")) o.getLong(k).let { if (it > now) next = minOf(next, it) }
      }
    }
    return if (next == Long.MAX_VALUE) null else next
  }
}

object TaskWidgets {
  fun refreshAll(ctx: Context) {
    val wm = AppWidgetManager.getInstance(ctx)
    TodayWidget().onUpdate(ctx, wm, wm.getAppWidgetIds(ComponentName(ctx, TodayWidget::class.java)))
    NextTaskWidget().onUpdate(ctx, wm, wm.getAppWidgetIds(ComponentName(ctx, NextTaskWidget::class.java)))
    // Le widget Adhan montre aussi les prières cochées, le widget Adhkar les séances validées
    AdhanWidget.refreshAll(ctx)
    AdhkarWidget.refreshAll(ctx)
    scheduleRefresh(ctx)
  }

  private fun refreshIntent(ctx: Context) = PendingIntent.getBroadcast(
    ctx, 7500, Intent(ctx, TodayWidget::class.java).setAction(ACTION_TASK_REFRESH), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
  )

  private fun scheduleRefresh(ctx: Context) {
    val wm = AppWidgetManager.getInstance(ctx)
    val count = wm.getAppWidgetIds(ComponentName(ctx, TodayWidget::class.java)).size + wm.getAppWidgetIds(ComponentName(ctx, NextTaskWidget::class.java)).size
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val next = TaskModel.nextTransition(ctx, System.currentTimeMillis())
    if (count == 0 || next == null) {
      am.cancel(refreshIntent(ctx))
      return
    }
    // Pas besoin d'être à la seconde : une minute de marge, sans réveiller l'appareil pour rien
    am.setWindow(AlarmManager.RTC, next + 5_000, 60_000, refreshIntent(ctx))
  }

  fun openApp(ctx: Context): PendingIntent = PendingIntent.getActivity(
    ctx, 7510,
    Intent(Intent.ACTION_VIEW, Uri.parse("wirdan://today")).setPackage(ctx.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
  )

  fun toggleIntent(ctx: Context, day: String, id: String): PendingIntent = PendingIntent.getBroadcast(
    ctx, "$day/$id".hashCode(),
    Intent(ctx, TodayWidget::class.java).setAction(ACTION_TASK_TOGGLE).putExtra("day", day).putExtra("id", id),
    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
  )

  /** Modèle commun aux ✓ de la liste ; chaque ligne y ajoute son jour et son id (doit rester modifiable) */
  fun toggleTemplate(ctx: Context): PendingIntent = PendingIntent.getBroadcast(
    ctx, 7520,
    Intent(ctx, TodayWidget::class.java).setAction(ACTION_TASK_TOGGLE),
    (if (android.os.Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0) or PendingIntent.FLAG_UPDATE_CURRENT,
  )

  /** « 3 / 16 » toujours lu de gauche à droite, même dans une interface en arabe */
  fun ratio(done: Int, total: Int) = "\u2066$done / $total\u2069"

  private fun clock(ms: Long) = java.text.SimpleDateFormat("HH:mm", java.util.Locale.ROOT).format(java.util.Date(ms))

  /** « مستعجلة · 16:00 » : l'état, avec l'heure de fin (ou de début si pas encore commencée) */
  fun stateLabel(labels: JSONObject, item: WItem): String = when (item.state) {
    "missed" -> labels.optString(if (item.task.fard) "missedFard" else "missed")
    "later" -> "${labels.optString("later")} · ${clock(item.task.start)}"
    "open", "urgent" -> "${labels.optString(item.state)} · ${clock(item.task.end)}"
    else -> labels.optString(item.state)
  }

  fun direction(labels: JSONObject) = if (labels.optBoolean("rtl", true)) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR
}

/** Liste du jour (4×3) : toutes les tâches, liste défilante (TaskListService), bouton ✓ sur chaque ligne. */
class TodayWidget : AppWidgetProvider() {
  override fun onReceive(ctx: Context, intent: Intent) {
    when (intent.action) {
      ACTION_TASK_TOGGLE -> {
        val day = intent.getStringExtra("day") ?: return
        val id = intent.getStringExtra("id") ?: return
        TaskModel.toggle(ctx, day, id)
        TaskWidgets.refreshAll(ctx)
      }
      ACTION_TASK_REFRESH -> TaskWidgets.refreshAll(ctx)
      else -> super.onReceive(ctx, intent)
    }
  }

  override fun onUpdate(ctx: Context, wm: AppWidgetManager, ids: IntArray) {
    for (id in ids) wm.updateAppWidget(id, render(ctx, id))
    // Les lignes sont fournies par TaskListService : on lui demande de relire les données
    if (ids.isNotEmpty()) @Suppress("DEPRECATION") wm.notifyAppWidgetViewDataChanged(ids, R.id.list)
  }

  @Suppress("DEPRECATION")
  private fun render(ctx: Context, widgetId: Int): RemoteViews {
    val v = RemoteViews(ctx.packageName, R.layout.wirdan_widget_today)
    val labels = TaskModel.labels(ctx)
    v.setInt(R.id.root, "setLayoutDirection", TaskWidgets.direction(labels))
    v.setTextViewText(R.id.header, labels.optString("title", "مهامّي اليوم"))
    v.setOnClickPendingIntent(R.id.headerRow, TaskWidgets.openApp(ctx))
    // Adaptateur : une URI différente par widget, sinon Android partage la même liste en cache
    val svc = Intent(ctx, TaskListService::class.java)
      .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
    svc.data = Uri.parse(svc.toUri(Intent.URI_INTENT_SCHEME))
    v.setRemoteAdapter(R.id.list, svc)
    v.setEmptyView(R.id.list, R.id.empty)
    v.setPendingIntentTemplate(R.id.list, TaskWidgets.toggleTemplate(ctx))
    val data = TaskModel.sorted(ctx, System.currentTimeMillis())
    if (data == null) {
      v.setTextViewText(R.id.count, "")
      v.setProgressBar(R.id.progress, 1, 0, false)
      v.setTextViewText(R.id.empty, labels.optString("openApp", "افتح وِردان"))
      v.setOnClickPendingIntent(R.id.empty, TaskWidgets.openApp(ctx))
      return v
    }
    val (_, items, doneN) = data
    val allDone = items.isNotEmpty() && doneN == items.size
    v.setTextViewText(R.id.count, (if (allDone) "✓ " else "") + TaskWidgets.ratio(doneN, items.size))
    v.setProgressBar(R.id.progress, maxOf(1, items.size), doneN, false)
    v.setTextViewText(R.id.empty, labels.optString("allDone"))
    return v
  }
}

/** Fournit les lignes de la liste du widget (une par tâche, triées comme dans l'app). */
class TaskListService : RemoteViewsService() {
  override fun onGetViewFactory(intent: Intent): RemoteViewsFactory = Factory(applicationContext)

  private class Factory(private val ctx: Context) : RemoteViewsFactory {
    private var day = ""
    private var items: List<WItem> = emptyList()
    private var labels = JSONObject()

    override fun onCreate() {}
    override fun onDestroy() {}

    override fun onDataSetChanged() {
      labels = TaskModel.labels(ctx)
      val data = TaskModel.sorted(ctx, System.currentTimeMillis())
      day = data?.first ?: ""
      items = data?.second ?: emptyList()
    }

    override fun getCount() = items.size
    override fun getLoadingView(): RemoteViews? = null
    override fun getViewTypeCount() = 1
    override fun getItemId(position: Int) = items.getOrNull(position)?.task?.id?.hashCode()?.toLong() ?: position.toLong()
    override fun hasStableIds() = true

    override fun getViewAt(position: Int): RemoteViews {
      val v = RemoteViews(ctx.packageName, R.layout.wirdan_widget_task_item)
      val item = items.getOrNull(position) ?: return v
      val done = item.state == "done"
      val color = COLORS[item.state] ?: Color.WHITE
      val escalated = !done && item.task.streak >= 2
      v.setInt(R.id.item, "setLayoutDirection", TaskWidgets.direction(labels))
      v.setInt(R.id.bar, "setColorFilter", if (escalated) ESCALATED else color)
      v.setTextViewText(R.id.title, (if (escalated) "⚠ " else "") + item.task.title)
      v.setInt(R.id.title, "setPaintFlags", if (done) Paint.STRIKE_THRU_TEXT_FLAG or Paint.ANTI_ALIAS_FLAG else Paint.ANTI_ALIAS_FLAG)
      v.setTextColor(R.id.title, if (done) Color.parseColor("#9FB3A8") else Color.WHITE)
      val sub = TaskWidgets.stateLabel(labels, item) + if (!done && item.task.streakText.isNotEmpty()) " · ${item.task.streakText}" else ""
      v.setTextViewText(R.id.sub, sub)
      v.setTextColor(R.id.sub, color)
      v.setImageViewResource(R.id.check, if (done) R.drawable.wirdan_ic_checked else R.drawable.wirdan_ic_unchecked)
      v.setInt(R.id.check, "setColorFilter", color)
      // Complète le modèle de PendingIntent du widget (TaskWidgets.toggleTemplate)
      v.setOnClickFillInIntent(R.id.check, Intent().putExtra("day", day).putExtra("id", item.task.id))
      return v
    }
  }
}

/** Prochaine tâche (2×2) : tout le widget prend la couleur de l'état (or → orange → rouge). */
class NextTaskWidget : AppWidgetProvider() {
  override fun onReceive(ctx: Context, intent: Intent) {
    if (intent.action == ACTION_TASK_REFRESH) TaskWidgets.refreshAll(ctx) else super.onReceive(ctx, intent)
  }

  override fun onUpdate(ctx: Context, wm: AppWidgetManager, ids: IntArray) {
    for (id in ids) wm.updateAppWidget(id, render(ctx))
  }

  private fun render(ctx: Context): RemoteViews {
    val v = RemoteViews(ctx.packageName, R.layout.wirdan_widget_next)
    val labels = TaskModel.labels(ctx)
    v.setInt(R.id.root, "setLayoutDirection", TaskWidgets.direction(labels))
    v.setOnClickPendingIntent(R.id.root, TaskWidgets.openApp(ctx))
    val now = System.currentTimeMillis()
    val data = TaskModel.sorted(ctx, now)
    val item = data?.second?.firstOrNull { it.state != "done" && it.state != "later" } ?: data?.second?.firstOrNull { it.state != "done" }
    if (data == null || item == null) {
      v.setInt(R.id.bg, "setColorFilter", if (data == null) BG else COLORS.getValue("done"))
      v.setTextViewText(R.id.state, labels.optString("title", "مهامّي اليوم"))
      v.setTextViewText(R.id.title, if (data == null) labels.optString("openApp", "افتح وِردان") else labels.optString("allDone"))
      v.setTextViewText(R.id.sub, data?.let { TaskWidgets.ratio(it.third, it.second.size) } ?: "")
      v.setViewVisibility(R.id.check, View.GONE)
      return v
    }
    val escalated = item.task.streak >= 2
    v.setInt(R.id.bg, "setColorFilter", if (item.state == "open") BG else COLORS[item.state] ?: BG)
    v.setTextViewText(R.id.state, (if (escalated) "⚠ " else "") + TaskWidgets.stateLabel(labels, item))
    v.setTextColor(R.id.state, if (item.state == "open") COLORS.getValue("open") else Color.WHITE)
    v.setTextViewText(R.id.title, item.task.title)
    v.setTextViewText(R.id.sub, if (item.task.streakText.isNotEmpty()) item.task.streakText else TaskWidgets.ratio(data.third, data.second.size))
    v.setViewVisibility(R.id.check, View.VISIBLE)
    v.setOnClickPendingIntent(R.id.check, TaskWidgets.toggleIntent(ctx, data.first, item.task.id))
    return v
  }
}
