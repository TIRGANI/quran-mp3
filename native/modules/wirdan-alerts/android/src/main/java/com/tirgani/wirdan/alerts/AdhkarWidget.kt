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
import android.graphics.Paint
import android.graphics.RectF
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import org.json.JSONObject

// Widget « Adhkar » : la séance du moment (matin, après la prière, soir, coucher, bornes = horaires de
// prière envoyés par JS), le dhikr en cours et un compteur à toucher. Les compteurs sont ceux de l'app
// (même jour, même id de dhikr) : l'app les récupère à son retour au premier plan (getAdhkarCounts).

const val ACTION_ADHKAR = "com.tirgani.wirdan.alerts.ADHKAR"
const val ACTION_ADHKAR_REFRESH = "com.tirgani.wirdan.alerts.ADHKAR_REFRESH"

data class ZItem(val id: Int, val text: String, val repeat: Int)
data class ZSession(val key: String, val chapter: Int, val title: String, val from: Long, val to: Long)

object AdhkarModel {
  private fun prefs(ctx: Context) = ctx.getSharedPreferences("wirdan_adhkar", Context.MODE_PRIVATE)

  fun today(): String = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT).format(java.util.Date())

  fun setPayload(ctx: Context, json: String) {
    prefs(ctx).edit().putString("payload", json).apply()
  }

  fun payload(ctx: Context): JSONObject? = prefs(ctx).getString("payload", null)?.let { runCatching { JSONObject(it) }.getOrNull() }

  /** Séance selon l'heure */
  fun autoSession(p: JSONObject, now: Long): ZSession? {
    val arr = p.optJSONArray("sessions") ?: return null
    for (i in 0 until arr.length()) {
      val s = arr.getJSONObject(i)
      if (now >= s.getLong("from") && now < s.getLong("to")) {
        return ZSession(s.getString("key"), s.getInt("chapter"), s.getString("title"), s.getLong("from"), s.getLong("to"))
      }
    }
    return null
  }

  /** Séances proposées dans les pastilles : (id, chapitre, titre court, titre long) */
  fun choices(p: JSONObject): List<Triple<String, Int, Pair<String, String>>> {
    val arr = p.optJSONArray("choices") ?: return emptyList()
    return (0 until arr.length()).map {
      val o = arr.getJSONObject(it)
      Triple(o.getString("id"), o.getInt("chapter"), o.getString("short") to o.getString("title"))
    }
  }

  /**
   * Séance affichée : celle choisie avec une pastille (gardée jusqu'au prochain changement de
   * séance automatique), sinon celle de l'heure. La clé contient le jour : les curseurs repartent chaque jour.
   */
  fun session(ctx: Context, p: JSONObject, now: Long): ZSession? {
    val auto = autoSession(p, now) ?: return null
    val pick = prefs(ctx).getString("pick", null)?.split("|")
    if (pick != null && pick.size == 2 && pick[0] == auto.key) {
      choices(p).firstOrNull { it.first == pick[1] }?.let { c ->
        return ZSession(auto.key.substringBefore(":") + ":" + c.first, c.second, c.third.second, auto.from, auto.to)
      }
    }
    return auto
  }

  fun pick(ctx: Context, id: String) {
    val p = payload(ctx) ?: return
    val auto = autoSession(p, System.currentTimeMillis()) ?: return
    prefs(ctx).edit().putString("pick", "${auto.key}|$id").apply()
  }

  /** Id de séance (« morning », « evening »…) */
  fun kind(s: ZSession) = s.key.substringAfter(":")

  fun nextChange(p: JSONObject, now: Long): Long? {
    val arr = p.optJSONArray("sessions") ?: return null
    var next = Long.MAX_VALUE
    for (i in 0 until arr.length()) arr.getJSONObject(i).getLong("to").let { if (it > now) next = minOf(next, it) }
    return if (next == Long.MAX_VALUE) null else next
  }

  fun items(p: JSONObject, chapter: Int): List<ZItem> {
    val arr = p.optJSONObject("chapters")?.optJSONArray(chapter.toString()) ?: return emptyList()
    return (0 until arr.length()).map { val o = arr.getJSONObject(it); ZItem(o.getInt("id"), o.getString("text"), o.optInt("repeat", 1)) }
  }

  /** Compteurs du jour (vides si ceux enregistrés datent d'un autre jour) */
  fun counts(ctx: Context): MutableMap<Int, Int> {
    val o = prefs(ctx).getString("counts", null)?.let { runCatching { JSONObject(it) }.getOrNull() } ?: return mutableMapOf()
    if (o.optString("day") != today()) return mutableMapOf()
    val c = o.optJSONObject("counts") ?: return mutableMapOf()
    return c.keys().asSequence().associate { it.toInt() to c.getInt(it) }.toMutableMap()
  }

  private fun saveCounts(ctx: Context, counts: Map<Int, Int>, dirty: Boolean) {
    val c = JSONObject()
    for ((k, v) in counts) if (v > 0) c.put(k.toString(), v)
    prefs(ctx).edit().putString("counts", JSONObject().put("day", today()).put("counts", c).toString()).putBoolean("dirty", dirty).apply()
  }

  /**
   * Un même chapitre sert à plusieurs séances (matin et soir) : s'il a été compté dans une autre séance
   * aujourd'hui, ses compteurs sont considérés comme à zéro ici (et remis à zéro au premier toucher).
   */
  private fun owner(ctx: Context, chapter: Int): String? = prefs(ctx).getString("owner:$chapter", null)
    ?.takeIf { it.startsWith(today()) }

  fun sessionCounts(ctx: Context, s: ZSession, items: List<ZItem>): MutableMap<Int, Int> {
    val c = counts(ctx)
    val o = owner(ctx, s.chapter)
    if (o != null && o != s.key) for (it in items) c.remove(it.id)
    return c
  }

  private fun claim(ctx: Context, s: ZSession, items: List<ZItem>, counts: MutableMap<Int, Int>) {
    val o = owner(ctx, s.chapter)
    if (o != null && o != s.key) for (it in items) counts.remove(it.id)
    prefs(ctx).edit().putString("owner:${s.chapter}", s.key).apply()
  }

  fun streak(ctx: Context): Int = prefs(ctx).getInt("streak", 0)
  fun setStreak(ctx: Context, n: Int) { prefs(ctx).edit().putInt("streak", n).apply() }

  /** Envoyés par l'app : ils font foi, le widget n'a plus rien à lui rendre */
  fun setCounts(ctx: Context, day: String, counts: Map<Int, Int>, owners: Map<Int, String>) {
    if (day != today()) return saveCounts(ctx, emptyMap(), false)
    saveCounts(ctx, counts, false)
    // Chapitres comptés dans l'app : la séance où ils l'ont été
    val e = prefs(ctx).edit()
    for ((ch, key) in owners) e.putString("owner:$ch", key)
    e.apply()
  }

  /** Compteurs modifiés depuis le widget et pas encore repris par l'app (sinon null) */
  fun pending(ctx: Context): Pair<String, Map<Int, Int>>? =
    if (prefs(ctx).getBoolean("dirty", false)) today() to counts(ctx) else null

  fun cursor(ctx: Context, session: String): Int = prefs(ctx).getInt("cursor:$session", -1)
  fun setCursor(ctx: Context, session: String, i: Int) {
    // Une seule séance à la fois : on ne garde que la position de celle-ci
    val e = prefs(ctx).edit()
    for (k in prefs(ctx).all.keys) if (k.startsWith("cursor:")) e.remove(k)
    e.putInt("cursor:$session", i).apply()
  }

  /** Dhikr affiché : celui choisi avec ‹ › s'il existe, sinon le premier pas terminé */
  fun current(ctx: Context, s: ZSession, items: List<ZItem>, counts: Map<Int, Int>): Int {
    val c = cursor(ctx, s.key)
    if (c in items.indices) return c
    return items.indexOfFirst { (counts[it.id] ?: 0) < it.repeat }
  }

  fun act(ctx: Context, what: String) {
    if (what == "none") return
    val p = payload(ctx) ?: return
    if (what.startsWith("pick:")) return pick(ctx, what.removePrefix("pick:"))
    val s = session(ctx, p, System.currentTimeMillis()) ?: return
    val items = items(p, s.chapter)
    if (items.isEmpty()) return
    val counts = counts(ctx)
    claim(ctx, s, items, counts)
    val cur = current(ctx, s, items, counts)
    val e = prefs(ctx).edit().remove("flash")
    when (what) {
      "tap" -> {
        if (cur < 0 || finished(ctx, s)) return e.apply()
        val it = items[cur]
        val n = minOf(it.repeat, (counts[it.id] ?: 0) + 1)
        counts[it.id] = n
        saveCounts(ctx, counts, true)
        // Terminé : « ✓ تمّ » un instant, et on passe seul au suivant pas encore fait
        if (n >= it.repeat) {
          e.putInt("flash", it.id)
          if (items.all { x -> (counts[x.id] ?: 0) >= x.repeat }) tickTask(ctx, s)
          val next = (cur + 1 until items.size).firstOrNull { (counts[items[it].id] ?: 0) < items[it].repeat }
            ?: items.indices.firstOrNull { (counts[items[it].id] ?: 0) < items[it].repeat }
          setCursor(ctx, s.key, next ?: -1)
        } else setCursor(ctx, s.key, cur)
      }
      // Annuler le dernier toucher : sur le dhikr en cours s'il a été compté, sinon le précédent compté
      "undo" -> {
        val from = if (cur < 0) items.size - 1 else cur
        val target = (from downTo 0).firstOrNull { (counts[items[it].id] ?: 0) > 0 }
        if (target != null) {
          val id = items[target].id
          val n = (counts[id] ?: 0) - 1
          if (n > 0) counts[id] = n else counts.remove(id)
          saveCounts(ctx, counts, true)
          setCursor(ctx, s.key, target)
        }
      }
      "finish" -> {
        e.putBoolean("finished:${s.key}", true).remove("reopened:${s.key}")
        tickTask(ctx, s)
      }
      "prev" -> setCursor(ctx, s.key, if (cur <= 0) items.size - 1 else cur - 1)
      "next" -> setCursor(ctx, s.key, if (cur < 0 || cur >= items.size - 1) 0 else cur + 1)
      "reset" -> {
        // Séance validée mais pas finie : ↺ rouvre la lecture là où on en était ; sinon on recommence
        if (finished(ctx, s) && cur >= 0) {
          e.remove("finished:${s.key}").putBoolean("reopened:${s.key}", true)
        } else {
          e.remove("finished:${s.key}").putBoolean("reopened:${s.key}", true)
          for (it in items) counts.remove(it.id)
          saveCounts(ctx, counts, true)
          setCursor(ctx, s.key, 0)
        }
      }
    }
    e.apply()
  }

  fun flash(ctx: Context): Int = prefs(ctx).getInt("flash", -1)

  /** Séance validée avec « أنهيت » (pas besoin d'avoir récité chaque dhikr) */
  fun finished(ctx: Context, s: ZSession): Boolean {
    if (prefs(ctx).getBoolean("reopened:${s.key}", false)) return false
    return prefs(ctx).getBoolean("finished:${s.key}", false) || taskDone(ctx, s)
  }

  /** Tâche de la séance déjà cochée (dans l'app, la liste des tâches ou ici) */
  private fun taskDone(ctx: Context, s: ZSession): Boolean {
    val id = TASK_OF[kind(s)] ?: return false
    val (day, items, _) = TaskModel.sorted(ctx, System.currentTimeMillis()) ?: return false
    return items.any { it.task.id == id && it.state == "done" } && TaskModel.done(ctx, day).contains(id)
  }

  /** Tâche du jour correspondant à la séance */
  private val TASK_OF = mapOf("morning" to "morning", "evening" to "evening", "sleep" to "sleep", "prayer" to "afterPrayer")

  /** Coche la tâche de la séance dans les tâches du jour (widgets et app, repris au retour dans l'app) */
  private fun tickTask(ctx: Context, s: ZSession) {
    val id = TASK_OF[kind(s)] ?: return
    val (day, items, _) = TaskModel.sorted(ctx, System.currentTimeMillis()) ?: return
    if (items.any { it.task.id == id }) TaskModel.setDone(ctx, day, id)
  }

  /** Ce qu'affiche le widget à un instant donné (partagé par le widget et la liste du texte) */
  data class Snapshot(val labels: JSONObject, val s: ZSession?, val items: List<ZItem>, val counts: Map<Int, Int>, val cur: Int)

  fun view(ctx: Context, now: Long): Snapshot {
    val p = payload(ctx)
    val labels = p?.optJSONObject("labels") ?: JSONObject()
    val s = p?.let { session(ctx, it, now) }
    val items = if (p != null && s != null) items(p, s.chapter) else emptyList()
    if (s == null || items.isEmpty()) return Snapshot(labels, null, emptyList(), emptyMap(), -1)
    val counts = sessionCounts(ctx, s, items)
    return Snapshot(labels, s, items, counts, current(ctx, s, items, counts))
  }
}

class AdhkarWidget : AppWidgetProvider() {
  companion object {
    fun refreshAll(ctx: Context) {
      val wm = AppWidgetManager.getInstance(ctx)
      AdhkarWidget().onUpdate(ctx, wm, wm.getAppWidgetIds(ComponentName(ctx, AdhkarWidget::class.java)))
    }

    private fun action(ctx: Context, what: String, code: Int) = PendingIntent.getBroadcast(
      ctx, code, Intent(ctx, AdhkarWidget::class.java).setAction(ACTION_ADHKAR).putExtra("what", what),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private fun refreshIntent(ctx: Context) = PendingIntent.getBroadcast(
      ctx, 7700, Intent(ctx, AdhkarWidget::class.java).setAction(ACTION_ADHKAR_REFRESH),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private fun open(ctx: Context, chapter: Int?): PendingIntent = PendingIntent.getActivity(
      ctx, 7710,
      Intent(Intent.ACTION_VIEW, Uri.parse(if (chapter != null) "wirdan://adhkar/$chapter" else "wirdan://adhkar"))
        .setPackage(ctx.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    @Suppress("UNUSED_PARAMETER")
    private fun num(n: Int, arabic: Boolean): String = n.toString()

    /** Modèle des touchers sur le texte (liste défilante) : chaque ligne y ajoute « what » */
    fun textTemplate(ctx: Context): PendingIntent = PendingIntent.getBroadcast(
      ctx, 7740, Intent(ctx, AdhkarWidget::class.java).setAction(ACTION_ADHKAR),
      (if (android.os.Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0) or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private fun ratio(a: Int, b: Int, arabic: Boolean) = "⁦${num(a, arabic)} / ${num(b, arabic)}⁩"
  }

  override fun onReceive(ctx: Context, intent: Intent) {
    when (intent.action) {
      ACTION_ADHKAR -> {
        AdhkarModel.act(ctx, intent.getStringExtra("what") ?: return)
        // « أنهيت » ou séance finie : la tâche est cochée, tous les widgets suivent (celui-ci compris)
        TaskWidgets.refreshAll(ctx)
      }
      ACTION_ADHKAR_REFRESH -> refreshAll(ctx)
      else -> super.onReceive(ctx, intent)
    }
  }

  override fun onUpdate(ctx: Context, wm: AppWidgetManager, ids: IntArray) {
    val now = System.currentTimeMillis()
    for (id in ids) wm.updateAppWidget(id, render(ctx, now, wm.getAppWidgetOptions(id), id))
    // Le texte est une liste défilante (AdhkarTextService) : on lui demande de se relire
    if (ids.isNotEmpty()) @Suppress("DEPRECATION") wm.notifyAppWidgetViewDataChanged(ids, R.id.textList)
    // Changement de séance (et minuit, pour remettre les compteurs à zéro)
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val p = AdhkarModel.payload(ctx)
    val midnight = java.util.Calendar.getInstance().apply {
      add(java.util.Calendar.DAY_OF_YEAR, 1); set(java.util.Calendar.HOUR_OF_DAY, 0); set(java.util.Calendar.MINUTE, 0); set(java.util.Calendar.SECOND, 5)
    }.timeInMillis
    val next = minOf(p?.let { AdhkarModel.nextChange(it, now) } ?: Long.MAX_VALUE, midnight)
    if (ids.isEmpty()) am.cancel(refreshIntent(ctx)) else am.setWindow(AlarmManager.RTC, next + 1_000, 30_000, refreshIntent(ctx))
  }

  override fun onAppWidgetOptionsChanged(ctx: Context, wm: AppWidgetManager, id: Int, options: Bundle) {
    wm.updateAppWidget(id, render(ctx, System.currentTimeMillis(), options, id))
  }

  override fun onDisabled(ctx: Context) {
    (ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(refreshIntent(ctx))
  }

  private val CHIPS = listOf(R.id.c0, R.id.c1, R.id.c2, R.id.c3)
  private val GOLD = Color.parseColor("#D4AF5F")
  private val DARK = Color.parseColor("#0E2A1E")

  @Suppress("DEPRECATION")
  private fun render(ctx: Context, now: Long, options: Bundle?, widgetId: Int): RemoteViews {
    // En petit (2×2 ou 2×3), version compacte : séance et compteur seulement
    val wDp = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH) ?: 0
    val hDp = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT) ?: 0
    val small = (wDp in 1..199) || (hDp in 1..169)
    val v = RemoteViews(ctx.packageName, if (small) R.layout.wirdan_widget_adhkar_small else R.layout.wirdan_widget_adhkar)
    val view = AdhkarModel.view(ctx, now)
    val labels = view.labels
    val rtl = labels.optBoolean("rtl", true)
    v.setInt(R.id.root, "setLayoutDirection", if (rtl) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR)
    v.setOnClickPendingIntent(R.id.prev, action(ctx, "prev", 7720))
    v.setOnClickPendingIntent(R.id.next, action(ctx, "next", 7721))
    v.setOnClickPendingIntent(R.id.undo, action(ctx, "undo", 7724))
    v.setOnClickPendingIntent(R.id.titleRow, open(ctx, view.s?.chapter))
    // Texte du dhikr : liste défilante, un toucher = une répétition (comme un tasbih)
    val svc = Intent(ctx, AdhkarTextService::class.java).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
    svc.data = Uri.parse(svc.toUri(Intent.URI_INTENT_SCHEME))
    v.setRemoteAdapter(R.id.textList, svc)
    v.setPendingIntentTemplate(R.id.textList, textTemplate(ctx))
    // Texte d'exemple de l'aperçu : vide dès que la vraie liste est là
    v.setEmptyView(R.id.textList, R.id.textEmpty)
    v.setTextViewText(R.id.textEmpty, "")
    // Série de jours avec matin et soir faits
    val streak = AdhkarModel.streak(ctx)
    v.setViewVisibility(R.id.streak, if (streak >= 2) View.VISIBLE else View.GONE)
    v.setTextViewText(R.id.streak, "🔥 $streak")
    val s = view.s
    val items = view.items
    if (s == null) {
      v.setTextViewText(R.id.title, labels.optString("title", "الأذكار"))
      v.setTextViewText(R.id.count, "")
      v.setViewVisibility(R.id.chips, View.GONE)
      v.setViewVisibility(R.id.dots, View.GONE)
      v.setViewVisibility(R.id.buttons, View.GONE)
      return v
    }
    v.setViewVisibility(R.id.chips, View.VISIBLE)
    v.setViewVisibility(R.id.dots, View.VISIBLE)
    v.setViewVisibility(R.id.buttons, View.VISIBLE)
    // Pastilles de séance
    val choices = AdhkarModel.payload(ctx)?.let { AdhkarModel.choices(it) } ?: emptyList()
    CHIPS.forEachIndexed { i, id ->
      val c = choices.getOrNull(i)
      if (c == null) { v.setViewVisibility(id, View.GONE); return@forEachIndexed }
      val on = AdhkarModel.kind(s) == c.first
      v.setViewVisibility(id, View.VISIBLE)
      v.setTextViewText(id, c.third.first)
      v.setTextColor(id, if (on) DARK else Color.parseColor("#CCFFFFFF"))
      v.setInt(id, "setBackgroundResource", if (on) R.drawable.wirdan_widget_pill_ripple else R.drawable.wirdan_widget_chip_ripple)
      v.setOnClickPendingIntent(id, action(ctx, "pick:${c.first}", 7730 + i))
    }
    val counts = view.counts
    val cur = view.cur
    val done = items.count { (counts[it.id] ?: 0) >= it.repeat }
    v.setTextViewText(R.id.title, s.title)
    v.setTextViewText(R.id.count, ratio(done, items.size, rtl))
    if (!small) v.setImageViewBitmap(R.id.dots, dots(ctx, options, items, counts, cur, rtl))
    // « ✓ تمّ » juste après avoir terminé un dhikr
    val flashed = AdhkarModel.flash(ctx).takeIf { it >= 0 }
    val canUndo = items.any { (counts[it.id] ?: 0) > 0 }
    v.setViewVisibility(R.id.undo, if (canUndo) View.VISIBLE else View.INVISIBLE)
    // « أنهيت » : visible tant que la séance n'est ni finie ni validée
    val finished = AdhkarModel.finished(ctx, s)
    v.setViewVisibility(R.id.finish, if (cur >= 0 && !finished) View.VISIBLE else View.GONE)
    v.setTextViewText(R.id.finish, labels.optString("finish", "✓"))
    v.setOnClickPendingIntent(R.id.finish, action(ctx, "finish", 7725))
    if (cur < 0 || finished) {
      // Séance terminée ou validée : anneau vert, ↺ pour recommencer (ou reprendre la lecture)
      v.setTextViewText(R.id.repeat, "")
      v.setTextViewText(R.id.tap, "↺")
      v.setTextColor(R.id.tap, Color.WHITE)
      v.setImageViewBitmap(R.id.ring, ring(ctx, 1f, true, if (small) 72 else 56))
      v.setOnClickPendingIntent(R.id.tapBox, action(ctx, "reset", 7723))
      return v
    }
    val it = items[cur]
    val n = counts[it.id] ?: 0
    // « ×3 » : nombre de répétitions, s'il y en a plusieurs
    val times = if (it.repeat > 1) "\u2066×${num(it.repeat, rtl)}\u2069" else ""
    if (flashed != null) {
      v.setTextViewText(R.id.repeat, "✓ ${labels.optString("doneOne", "✓")}")
      v.setTextColor(R.id.repeat, Color.parseColor("#FF6FD39A"))
    } else {
      v.setTextViewText(R.id.repeat, times)
      v.setTextColor(R.id.repeat, Color.parseColor("#B3FFFFFF"))
    }
    v.setTextViewText(R.id.tap, if (n >= it.repeat) "✓" else if (it.repeat > 1) "${it.repeat - n}" else "+")
    v.setTextColor(R.id.tap, DARK)
    v.setImageViewBitmap(R.id.ring, ring(ctx, n.toFloat() / it.repeat, false, if (small) 72 else 56))
    v.setOnClickPendingIntent(R.id.tapBox, action(ctx, "tap", 7722))
    return v
  }

  /** Anneau du compteur : arc doré = répétitions faites (le chiffre au centre = celles qui restent) */
  private fun ring(ctx: Context, frac: Float, complete: Boolean, sizeDp: Int): Bitmap {
    val d = ctx.resources.displayMetrics.density
    val size = (sizeDp * d).toInt()
    val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val stroke = 4.5f * d
    val r = RectF(stroke, stroke, size - stroke, size - stroke)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    paint.color = if (complete) Color.parseColor("#3FAE6E") else GOLD; paint.style = Paint.Style.FILL
    c.drawCircle(size / 2f, size / 2f, size / 2f - stroke * 1.6f, paint)
    paint.style = Paint.Style.STROKE; paint.strokeWidth = stroke; paint.strokeCap = Paint.Cap.ROUND
    paint.color = Color.parseColor("#33FFFFFF"); c.drawArc(r, 0f, 360f, false, paint)
    if (frac > 0f) { paint.color = Color.parseColor(if (complete) "#6FD39A" else "#FFE7A8"); c.drawArc(r, -90f, 360f * frac.coerceAtMost(1f), false, paint) }
    return bmp
  }

  /** Un point par dhikr de la séance : doré = fait, anneau = en cours, pâle = à faire */
  private fun dots(ctx: Context, options: Bundle?, items: List<ZItem>, counts: Map<Int, Int>, cur: Int, rtl: Boolean): Bitmap {
    val d = ctx.resources.displayMetrics.density
    val wDp = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)?.takeIf { it > 0 } ?: 324
    val w = ((wDp - 28) * d).toInt().coerceIn((120 * d).toInt(), (600 * d).toInt())
    val h = (12 * d).toInt()
    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val n = items.size
    val step = w / n.toFloat()
    val r = minOf(3.5f * d, step * 0.32f)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    items.forEachIndexed { i, it ->
      val x = (if (rtl) n - 1 - i else i) * step + step / 2
      val y = h / 2f
      val k = counts[it.id] ?: 0
      when {
        i == cur -> {
          paint.style = Paint.Style.STROKE; paint.strokeWidth = 1.8f * d; paint.color = Color.parseColor("#FFE7A8")
          c.drawCircle(x, y, r + 1.2f * d, paint)
          if (k > 0) { paint.style = Paint.Style.FILL; paint.color = GOLD; c.drawCircle(x, y, r * 0.55f, paint) }
        }
        k >= it.repeat -> { paint.style = Paint.Style.FILL; paint.color = GOLD; c.drawCircle(x, y, r, paint) }
        k > 0 -> { paint.style = Paint.Style.FILL; paint.color = Color.parseColor("#99D4AF5F"); c.drawCircle(x, y, r * 0.8f, paint) }
        else -> { paint.style = Paint.Style.FILL; paint.color = Color.parseColor("#40FFFFFF"); c.drawCircle(x, y, r * 0.7f, paint) }
      }
    }
    return bmp
  }
}

/** Texte du dhikr en cours, dans une liste d'une ligne : défile s'il est long, un toucher compte. */
class AdhkarTextService : RemoteViewsService() {
  override fun onGetViewFactory(intent: Intent): RemoteViewsFactory = Factory(applicationContext)

  private class Factory(private val ctx: Context) : RemoteViewsFactory {
    private var view: AdhkarModel.Snapshot? = null

    override fun onCreate() {}
    override fun onDestroy() {}
    override fun onDataSetChanged() { view = AdhkarModel.view(ctx, System.currentTimeMillis()) }
    override fun getCount() = 1
    override fun getLoadingView(): RemoteViews? = null
    override fun getViewTypeCount() = 1
    override fun getItemId(position: Int) = 0L
    override fun hasStableIds() = false

    override fun getViewAt(position: Int): RemoteViews {
      val v = RemoteViews(ctx.packageName, R.layout.wirdan_widget_adhkar_text)
      val w = view ?: return v
      val rtl = w.labels.optBoolean("rtl", true)
      v.setInt(R.id.row, "setLayoutDirection", if (rtl) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR)
      val text = when {
        w.s == null -> w.labels.optString("openApp", "افتح وِردان")
        w.cur < 0 -> w.labels.optString("allDone", "✓")
        AdhkarModel.finished(ctx, w.s) -> w.labels.optString("finished", "✓")
        // Retire les (( )) du texte de Hisn al-Muslim, gardés pour le Coran ﴿ ﴾
        else -> w.items[w.cur].text.replace("((", "").replace("))", "").trim()
      }
      v.setTextViewText(R.id.rowText, text)
      val over = w.s != null && (w.cur < 0 || AdhkarModel.finished(ctx, w.s))
      v.setTextColor(R.id.rowText, if (over) Color.parseColor("#FF6FD39A") else Color.WHITE)
      // Complète le modèle AdhkarWidget.textTemplate
      v.setOnClickFillInIntent(R.id.row, Intent().putExtra("what", if (w.s != null && !over) "tap" else "none"))
      return v
    }
  }
}
