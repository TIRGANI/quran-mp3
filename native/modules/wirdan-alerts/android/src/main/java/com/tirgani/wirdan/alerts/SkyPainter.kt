package com.tirgani.wirdan.alerts

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PathMeasure
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

/** Repères du ciel autour de l'heure actuelle (millisecondes), dans l'ordre. */
data class SkyTimes(val prevMaghrib: Long, val prevIsha: Long, val fajr: Long, val sunrise: Long, val dhuhr: Long, val asr: Long, val maghrib: Long, val isha: Long, val nextFajr: Long, val nextSunrise: Long)

/** Place du soleil ou de la lune dans le widget, en dp. `ground` : hauteur de l'horizon, null = pas de sol. */
data class SkyArea(val left: Float, val right: Float, val top: Float, val bottom: Float, val ground: Float?, val arc: Boolean, val radius: Float)

/**
 * Ciel du widget Adhan : la lumière suit les prières (aube au Fajr, plein jour au Dhuhr, lumière dorée
 * à l'Asr, couchant au Maghrib, nuit étoilée à l'Isha). Le soleil parcourt son arc du lever au
 * Maghrib, puis la lune du Maghrib au lever, avec sa vraie phase du jour.
 */
object SkyPainter {
  private class Key(val at: Long, val top: Int, val mid: Int, val low: Int)

  private fun c(s: String) = Color.parseColor(s)

  private fun mix(a: Int, b: Int, t: Float) = Color.rgb(
    (Color.red(a) + (Color.red(b) - Color.red(a)) * t).toInt(),
    (Color.green(a) + (Color.green(b) - Color.green(a)) * t).toInt(),
    (Color.blue(a) + (Color.blue(b) - Color.blue(a)) * t).toInt(),
  )

  private fun part(now: Long, from: Long, to: Long) = if (to <= from) 0f else ((now - from).toFloat() / (to - from)).coerceIn(0f, 1f)

  private fun keys(t: SkyTimes): List<Key> {
    val hour = 3_600_000L
    fun night(at: Long) = Key(at, c("#050A1C"), c("#0B1533"), c("#1A2750"))
    fun dawn(at: Long) = Key(at, c("#101B42"), c("#2B3468"), c("#8A5A78"))
    fun sunrise(at: Long) = Key(at, c("#2B4C86"), c("#8A6E92"), c("#F0A066"))
    fun dusk(at: Long) = Key(at, c("#2A2358"), c("#8C3F62"), c("#F0783C"))
    return listOf(
      dusk(t.prevMaghrib), night(t.prevIsha),
      night(t.fajr - hour / 2), dawn(t.fajr + hour / 4), sunrise(t.sunrise),
      Key(t.sunrise + hour * 3 / 2, c("#1F5C99"), c("#3F82B8"), c("#8FBBD6")),
      Key(t.dhuhr, c("#125A9E"), c("#2B7DBE"), c("#6DB0DA")),
      Key(t.asr, c("#235C8F"), c("#5C87A0"), c("#E0B268")),
      dusk(t.maghrib), night(t.isha),
      night(t.nextFajr - hour / 2), dawn(t.nextFajr + hour / 4), sunrise(t.nextSunrise),
    ).sortedBy { it.at }
  }

  /** 0 en plein jour, 1 en pleine nuit */
  private fun darkness(now: Long, t: SkyTimes) = when {
    now < t.prevIsha -> part(now, t.prevMaghrib, t.prevIsha)
    now < t.fajr -> 1f
    now < t.sunrise -> 1 - part(now, t.fajr, t.sunrise)
    now < t.maghrib -> 0f
    now < t.isha -> part(now, t.maghrib, t.isha)
    now < t.nextFajr -> 1f
    else -> 1 - part(now, t.nextFajr, t.nextSunrise)
  }

  /** Âge de la lune entre 0 et 1 (0 = nouvelle lune, 0,5 = pleine lune) */
  fun moonAge(now: Long): Double {
    val synodic = 29.530588853 * 86_400_000
    val newMoon = 947_182_440_000.0 // 6 janvier 2000, 18:14 UTC
    return (((now - newMoon) / synodic) % 1 + 1) % 1
  }

  fun draw(wDp: Int, hDp: Int, density: Float, now: Long, t: SkyTimes, area: SkyArea, rtl: Boolean): Bitmap {
    val d = density.coerceAtMost(2.5f)
    val w = (wDp * d).toInt().coerceIn(1, 1600)
    val h = (hDp * d).toInt().coerceIn(1, 1600)
    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val cv = Canvas(bmp)
    val box = RectF(0f, 0f, w.toFloat(), h.toFloat())
    val radius = minOf(24 * d, h / 2f)
    cv.save()
    cv.clipPath(Path().apply { addRoundRect(box, radius, radius, Path.Direction.CW) })
    val p = Paint(Paint.ANTI_ALIAS_FLAG)

    // Ciel
    val ks = keys(t)
    val i = ks.indexOfLast { it.at <= now }.coerceIn(0, ks.size - 2)
    val f = part(now, ks[i].at, ks[i + 1].at)
    val horizon = (area.ground ?: hDp.toFloat()) * d
    val low = mix(ks[i].low, ks[i + 1].low, f)
    p.shader = LinearGradient(0f, 0f, 0f, horizon, intArrayOf(mix(ks[i].top, ks[i + 1].top, f), mix(ks[i].mid, ks[i + 1].mid, f), low), floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP)
    cv.drawRect(box, p)
    p.shader = null

    // Étoiles, toujours aux mêmes places
    val dark = darkness(now, t)
    if (dark > 0.05f) {
      val rnd = java.util.Random(7)
      repeat((wDp * hDp / 900).coerceIn(14, 90)) {
        p.color = Color.argb((dark * (70 + rnd.nextInt(170))).toInt().coerceAtMost(255), 255, 250, 235)
        cv.drawCircle(rnd.nextFloat() * w, rnd.nextFloat() * horizon, (0.4f + rnd.nextFloat() * 0.8f) * d, p)
      }
    }

    // Astre : le soleil du lever au Maghrib, sinon la lune
    val day = now >= t.sunrise && now < t.maghrib
    val frac = when {
      day -> part(now, t.sunrise, t.maghrib)
      now < t.sunrise -> part(now, t.prevMaghrib, t.sunrise)
      else -> part(now, t.maghrib, t.nextSunrise)
    }
    val l = area.left * d
    val r = area.right * d
    val top = area.top * d
    val bot = area.bottom * d
    fun x(k: Float) = if (rtl) r - (r - l) * k else l + (r - l) * k
    fun y(k: Float) = bot - (bot - top) * sin(PI * k).toFloat()
    if (area.arc) {
      val path = Path()
      for (k in 0..60) if (k == 0) path.moveTo(x(0f), y(0f)) else path.lineTo(x(k / 60f), y(k / 60f))
      val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; color = Color.argb(90, 255, 255, 255); strokeWidth = 1.3f * d }
      line.pathEffect = DashPathEffect(floatArrayOf(3 * d, 5 * d), 0f)
      cv.drawPath(path, line)
      val pm = PathMeasure(path, false)
      val done = Path()
      pm.getSegment(0f, pm.length * frac, done, true)
      line.pathEffect = null
      line.color = if (day) Color.argb(200, 255, 226, 150) else Color.argb(150, 205, 218, 245)
      line.strokeWidth = 2 * d
      cv.drawPath(done, line)
    }
    val bx = x(frac)
    val by = y(frac)
    val br = area.radius * d
    if (day) {
      // Près de l'horizon, le soleil devient orange et sa lumière s'étale
      val height = sin(PI * frac).toFloat()
      val core = mix(c("#FF9A4A"), c("#FFF1B8"), minOf(1f, height * 1.6f))
      glow(cv, bx, by, br * (5.5f + 3 * (1 - height)), core, 170)
      p.color = core
      cv.drawCircle(bx, by, br, p)
    } else {
      val age = moonAge(now)
      val lit = ((1 - cos(2 * PI * age)) / 2).toFloat()
      // Plus la lune est pleine, plus elle éclaire
      glow(cv, bx, by, br * (3 + 3 * lit), c("#CFDcF5"), (60 + 110 * lit).toInt())
      moon(cv, bx, by, br, age)
    }

    // Sol : reçoit les horaires, donc toujours sombre et lisible
    area.ground?.let { ground(cv, w.toFloat(), h.toFloat(), it * d, d, mix(c("#06120D"), low, 0.10f), rtl, mosque = it - area.top > 34) }
    cv.restore()
    p.style = Paint.Style.STROKE
    p.strokeWidth = d
    p.color = Color.argb(70, 212, 175, 95)
    box.inset(d / 2, d / 2)
    cv.drawRoundRect(box, radius, radius, p)
    return bmp
  }

  private fun glow(cv: Canvas, x: Float, y: Float, r: Float, color: Int, alpha: Int) {
    val p = Paint(Paint.ANTI_ALIAS_FLAG)
    fun a(v: Int) = Color.argb(v, Color.red(color), Color.green(color), Color.blue(color))
    p.shader = RadialGradient(x, y, r, intArrayOf(a(alpha), a(alpha / 3), a(0)), floatArrayOf(0f, 0.4f, 1f), Shader.TileMode.CLAMP)
    cv.drawCircle(x, y, r, p)
  }

  /** Lune avec sa phase : moitié éclairée (à droite quand elle croît), bordée par l'ellipse de l'ombre. */
  private fun moon(cv: Canvas, x: Float, y: Float, r: Float, age: Double) {
    val p = Paint(Paint.ANTI_ALIAS_FLAG)
    p.color = Color.argb(255, 38, 48, 78)
    cv.drawCircle(x, y, r, p)
    val waxing = age < 0.5
    val k = cos(2 * PI * age).toFloat() // 1 nouvelle lune, 0 quartier, −1 pleine lune
    val disc = RectF(x - r, y - r, x + r, y + r)
    val half = Path().apply { addArc(disc, if (waxing) -90f else 90f, 180f); close() }
    val oval = Path().apply { addOval(RectF(x - r * abs(k), y - r, x + r * abs(k), y + r), Path.Direction.CW) }
    half.op(oval, if (k > 0) Path.Op.DIFFERENCE else Path.Op.UNION)
    p.color = c("#F3F0E2")
    cv.drawPath(half, p)
    // Quelques mers, seulement sur la partie éclairée
    cv.save()
    cv.clipPath(half)
    p.color = Color.argb(40, 90, 95, 120)
    cv.drawCircle(x + r * 0.3f, y - r * 0.3f, r * 0.24f, p)
    cv.drawCircle(x - r * 0.25f, y + r * 0.1f, r * 0.3f, p)
    cv.drawCircle(x + r * 0.35f, y + r * 0.4f, r * 0.16f, p)
    cv.restore()
  }

  private fun ground(cv: Canvas, w: Float, h: Float, y: Float, d: Float, color: Int, rtl: Boolean, mosque: Boolean) {
    val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color }
    val hills = Path()
    hills.moveTo(0f, h)
    for (k in 0..40) hills.lineTo(w * k / 40, y - 2.5f * d * sin(k / 40.0 * 2 * PI + 0.6).toFloat())
    hills.lineTo(w, h)
    hills.close()
    cv.drawPath(hills, p)
    if (!mosque) return
    // Silhouette : coupole, deux minarets
    val m = if (rtl) w * 0.27f else w * 0.73f
    val b = y + 4 * d
    cv.drawRect(m - 15 * d, y - 9 * d, m + 15 * d, b, p)
    cv.drawArc(RectF(m - 11 * d, y - 20 * d, m + 11 * d, y + 2 * d), 180f, 180f, true, p)
    cv.drawRect(m - 0.6f * d, y - 25 * d, m + 0.6f * d, y - 18 * d, p)
    for (side in listOf(-22f, 22f)) {
      val mx = m + side * d
      cv.drawRect(mx - 2.2f * d, y - 24 * d, mx + 2.2f * d, b, p)
      cv.drawRect(mx - 3.4f * d, y - 20 * d, mx + 3.4f * d, y - 18 * d, p)
      cv.drawPath(Path().apply { moveTo(mx - 2.6f * d, y - 24 * d); lineTo(mx, y - 31 * d); lineTo(mx + 2.6f * d, y - 24 * d); close() }, p)
    }
  }

  /** Vignette d'une prière : hauteur et lumière de l'astre à cette heure-là. */
  fun icon(id: String, density: Float, now: Long, tint: Int?): Bitmap {
    val s = 22 * density
    val bmp = Bitmap.createBitmap(s.toInt(), s.toInt(), Bitmap.Config.ARGB_8888)
    val cv = Canvas(bmp)
    val p = Paint(Paint.ANTI_ALIAS_FLAG)
    val line = s * 0.82f
    fun sun(cy: Float, r: Float, color: String) {
      cv.save()
      cv.clipRect(0f, 0f, s, line)
      val col = tint ?: c(color)
      if (tint == null) glow(cv, s / 2, cy, r * 2.3f, col, 130)
      p.color = col
      cv.drawCircle(s / 2, cy, r, p)
      cv.restore()
    }
    when (id) {
      "dhuhr" -> sun(s * 0.30f, s * 0.21f, "#FFF1B8")
      "asr" -> sun(s * 0.50f, s * 0.20f, "#FFD37A")
      "maghrib" -> sun(line, s * 0.27f, "#FF8F4A")
      "fajr" -> sun(line + s * 0.12f, s * 0.27f, "#F5A98A")
      else -> if (tint == null) moon(cv, s / 2, s * 0.38f, s * 0.24f, moonAge(now)) else {
        val disc = Path().apply { addCircle(s / 2, s * 0.38f, s * 0.24f, Path.Direction.CW) }
        disc.op(Path().apply { addCircle(s * 0.6f, s * 0.32f, s * 0.2f, Path.Direction.CW) }, Path.Op.DIFFERENCE)
        p.color = tint
        cv.drawPath(disc, p)
      }
    }
    // Horizon
    p.color = tint ?: Color.argb(120, 255, 255, 255)
    p.strokeWidth = 1.2f * density
    p.strokeCap = Paint.Cap.ROUND
    cv.drawLine(s * 0.16f, line, s * 0.84f, line, p)
    return bmp
  }
}
