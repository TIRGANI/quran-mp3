package com.tirgani.wirdan.alerts

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Pont JS ↔ Android : adhan natif et bulle de dhikr. */
class WirdanAlertsModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context indisponible" }

  private var compass: Compass? = null

  @Suppress("DEPRECATION")
  private fun displayRotation(): Int = appContext.currentActivity?.windowManager?.defaultDisplay?.rotation ?: 0

  override fun definition() = ModuleDefinition {
    Name("WirdanAlerts")

    Events("onHeading")

    /** Boussole de la Qibla ; false si le téléphone n'en a pas */
    Function("startCompass") { lat: Double, lng: Double ->
      val cmp = compass ?: Compass(context, ::displayRotation) { heading, accuracy ->
        sendEvent("onHeading", mapOf("heading" to heading, "accuracy" to accuracy))
      }.also { compass = it }
      cmp.start(lat, lng)
    }

    Function("stopCompass") { compass?.stop() }

    OnActivityEntersBackground { compass?.pause() }
    OnActivityEntersForeground { compass?.let { if (it.wanted) it.resume() } }
    OnDestroy { compass?.stop() }

    /** Textes natifs dans la langue de l'app (bouton « Arrêter », noms des canaux) */
    Function("setLabels") { labels: Map<String, String> ->
      Store.setLabels(context, labels)
    }

    /** Remplace la liste des adhans sonores à venir (reprogrammés seuls après un redémarrage) */
    Function("setAdhans") { items: List<Map<String, Any?>> ->
      Store.setAdhans(context, items.map { AdhanItem.fromMap(it) })
      Alarms.scheduleAdhans(context)
    }

    /** Essai : adhan dans `delaySec` secondes, par le même chemin qu'à l'heure de la prière */
    Function("testAdhan") { item: Map<String, Any?>, delaySec: Int ->
      val base = AdhanItem.fromMap(item + mapOf("id" to TEST_ID, "at" to 0))
      Alarms.scheduleTest(context, base.copy(at = System.currentTimeMillis() + delaySec * 1000L))
    }

    /** Écouter une voix tout de suite (app ouverte) */
    Function("playAdhan") { item: Map<String, Any?> ->
      startAdhan(context, AdhanItem.fromMap(item + mapOf("id" to PREVIEW_ID, "at" to System.currentTimeMillis())))
    }

    /** Durée (ms) d'un fichier audio choisi par l'utilisateur, 0 s'il est illisible */
    AsyncFunction("voiceDuration") { voice: String -> CustomVoice.duration(context, voice) }

    /** Nom d'un fichier choisi dans le sélecteur, null si inconnu */
    AsyncFunction("fileDisplayName") { uri: String -> CustomVoice.displayName(context, uri) }

    Function("stopAdhan") {
      if (AdhanService.playing) context.startService(Intent(context, AdhanService::class.java).setAction(AdhanService.ACTION_STOP))
    }

    Function("isAdhanPlaying") { AdhanService.playing }

    Function("setDhikr") { cfg: Map<String, Any?> ->
      Store.setDhikr(context, DhikrConfig.fromMap(cfg))
      Alarms.scheduleDhikr(context)
    }

    Function("showDhikr") { text: String ->
      if (DhikrBubble.canDraw(context)) {
        DhikrBubble.show(context.applicationContext, text)
        true
      } else {
        false
      }
    }

    /** Tâches du jour pour les widgets (JSON : jours, cases cochées, textes) */
    Function("setTasks") { payload: Map<String, Any?> ->
      TaskModel.setPayload(context, org.json.JSONObject(payload).toString())
      TaskWidgets.refreshAll(context)
    }

    /** Cases cochées d'un jour (y compris depuis un widget), null si le widget ne connaît pas ce jour */
    Function("getTaskDone") { day: String ->
      if (TaskModel.hasDone(context, day)) TaskModel.done(context, day).toList() else null
    }

    /** Horaires des prochains jours pour le widget Adhan (JSON : jours, textes) */
    Function("setPrayerWidget") { payload: Map<String, Any?> ->
      PrayerModel.setPayload(context, org.json.JSONObject(payload).toString())
      AdhanWidget.refreshAll(context)
    }

    /** Séances et textes des adhkar pour le widget (JSON : séances, chapitres, textes) */
    Function("setAdhkarWidget") { payload: Map<String, Any?> ->
      AdhkarModel.setPayload(context, org.json.JSONObject(payload).toString())
      AdhkarWidget.refreshAll(context)
    }

    /** Compteurs de l'app (font foi) */
    Function("setAdhkarCounts") { day: String, counts: Map<String, Int>, owners: Map<String, String>, streak: Int ->
      AdhkarModel.setCounts(context, day, counts.mapKeys { it.key.toInt() }, owners.mapKeys { it.key.toInt() })
      AdhkarModel.setStreak(context, streak)
      AdhkarWidget.refreshAll(context)
    }

    /** Compteurs touchés depuis le widget et pas encore repris : { day, counts } ou null */
    Function("getAdhkarCounts") {
      AdhkarModel.pending(context)?.let { (day, counts) -> mapOf("day" to day, "counts" to counts.mapKeys { it.key.toString() }) }
    }

    Function("canDrawOverlays") { DhikrBubble.canDraw(context) }

    /** Ouvre l'écran système « Afficher par-dessus d'autres applis » pour Wirdan */
    Function("openOverlaySettings") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val i = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${context.packageName}"))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(i)
      }
    }
  }
}
