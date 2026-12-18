package com.tirgani.wirdan.alerts

import android.content.BroadcastReceiver
import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.TextView

/**
 * Petite bulle de dhikr (« سبحان الله وبحمده »…) affichée quelques secondes en haut de l'écran,
 * par-dessus les autres applis. Demande l'autorisation « Afficher par-dessus d'autres applis » ;
 * sans elle, le dhikr arrive en notification discrète. Rien n'est affiché écran éteint.
 */
object DhikrBubble {
  private const val TAG = "WirdanDhikr"
  private const val SHOW_MS = 6_000L
  private val main = Handler(Looper.getMainLooper())
  private var current: View? = null

  fun canDraw(ctx: Context): Boolean = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(ctx)

  /** Déclenché par l'alarme : affiche le dhikr suivant (pending = réception asynchrone à terminer) */
  fun fire(ctx: Context, pending: BroadcastReceiver.PendingResult?) {
    val cfg = Store.dhikr(ctx)
    val power = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
    if (!cfg.on || cfg.texts.isEmpty() || !power.isInteractive) {
      pending?.finish()
      return
    }
    val text = cfg.texts[Store.nextDhikrIndex(ctx, cfg.texts.size)]
    if (canDraw(ctx)) show(ctx.applicationContext, text) { pending?.finish() }
    else {
      Notifier.postDhikr(ctx, cfg.title, text)
      pending?.finish()
    }
  }

  fun show(ctx: Context, text: String, done: () -> Unit = {}) {
    main.post {
      try {
        hide(ctx)
        val wm = ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val dp = { v: Float -> TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, ctx.resources.displayMetrics) }
        val view = TextView(ctx).apply {
          this.text = text
          setTextColor(Color.parseColor("#1F1A12"))
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 19f)
          typeface = Typeface.create(Typeface.SERIF, Typeface.BOLD)
          gravity = Gravity.CENTER
          textDirection = View.TEXT_DIRECTION_RTL
          setPadding(dp(18f).toInt(), dp(10f).toInt(), dp(18f).toInt(), dp(12f).toInt())
          background = GradientDrawable().apply {
            setColor(Color.WHITE)
            cornerRadius = dp(18f)
            setStroke(dp(2.5f).toInt(), Color.parseColor("#E0B83A"))
          }
          elevation = dp(6f)
          alpha = 0f
          setOnClickListener { hide(ctx) }
        }
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        else @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE
        val lp = WindowManager.LayoutParams(
          WindowManager.LayoutParams.WRAP_CONTENT,
          WindowManager.LayoutParams.WRAP_CONTENT,
          type,
          WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
          PixelFormat.TRANSLUCENT,
        ).apply {
          gravity = Gravity.TOP or Gravity.END
          x = dp(10f).toInt()
          y = dp(64f).toInt()
        }
        wm.addView(view, lp)
        current = view
        view.animate().alpha(1f).setDuration(250).start()
        main.postDelayed({
          if (current === view) view.animate().alpha(0f).setDuration(400).withEndAction { if (current === view) hide(ctx) }.start()
        }, SHOW_MS)
        // Fin de la réception même si la bulle a été touchée (retirée) avant
        main.postDelayed(done, SHOW_MS + 600)
      } catch (e: Exception) {
        Log.e(TAG, "bubble", e)
        done()
      }
    }
  }

  private fun hide(ctx: Context) {
    val v = current ?: return
    current = null
    runCatching { (ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager).removeView(v) }
  }
}
