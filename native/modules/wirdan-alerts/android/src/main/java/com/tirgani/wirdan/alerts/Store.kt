package com.tirgani.wirdan.alerts

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Un adhan programmé (reçu de JS, gardé pour être reprogrammé après un redémarrage). */
data class AdhanItem(
  val id: String,
  val at: Long,
  /** Nom du fichier dans res/raw, sans extension (ex. « adhan_full ») */
  val voice: String,
  /** Ne jouer que le début (30 s) */
  val short: Boolean,
  val title: String,
  val body: String,
  /** Durée de vie de la notification restante (minutes, 0 = sans limite) */
  val ttlMin: Int,
  /** Mode alarme (setAlarmClock) : jamais retardé par l'économie d'énergie */
  val alarm: Boolean,
) {
  fun toJson(): JSONObject = JSONObject()
    .put("id", id).put("at", at).put("voice", voice).put("short", short)
    .put("title", title).put("body", body).put("ttlMin", ttlMin).put("alarm", alarm)

  companion object {
    fun fromJson(o: JSONObject) = AdhanItem(
      id = o.getString("id"),
      at = o.getLong("at"),
      voice = o.optString("voice", DEFAULT_VOICE),
      short = o.optBoolean("short", false),
      title = o.optString("title"),
      body = o.optString("body"),
      ttlMin = o.optInt("ttlMin", 0),
      alarm = o.optBoolean("alarm", false),
    )

    fun fromMap(m: Map<String, Any?>) = AdhanItem(
      id = m["id"] as String,
      at = (m["at"] as Number).toLong(),
      voice = (m["voice"] as? String) ?: DEFAULT_VOICE,
      short = (m["short"] as? Boolean) ?: false,
      title = (m["title"] as? String) ?: "",
      body = (m["body"] as? String) ?: "",
      ttlMin = (m["ttlMin"] as? Number)?.toInt() ?: 0,
      alarm = (m["alarm"] as? Boolean) ?: false,
    )
  }
}

/** Réglages de la bulle de dhikr. */
data class DhikrConfig(
  val on: Boolean,
  val perDay: Int,
  /** Plage horaire (minutes depuis minuit) pendant laquelle la bulle peut apparaître */
  val startMin: Int,
  val endMin: Int,
  val texts: List<String>,
  val title: String,
) {
  fun toJson(): JSONObject = JSONObject()
    .put("on", on).put("perDay", perDay).put("startMin", startMin).put("endMin", endMin)
    .put("texts", JSONArray(texts)).put("title", title)

  companion object {
    val OFF = DhikrConfig(false, 10, 7 * 60, 23 * 60, emptyList(), "")

    fun fromJson(o: JSONObject): DhikrConfig {
      val arr = o.optJSONArray("texts") ?: JSONArray()
      return DhikrConfig(
        on = o.optBoolean("on", false),
        perDay = o.optInt("perDay", 10),
        startMin = o.optInt("startMin", 7 * 60),
        endMin = o.optInt("endMin", 23 * 60),
        texts = (0 until arr.length()).map { arr.getString(it) },
        title = o.optString("title"),
      )
    }

    @Suppress("UNCHECKED_CAST")
    fun fromMap(m: Map<String, Any?>) = DhikrConfig(
      on = (m["on"] as? Boolean) ?: false,
      perDay = (m["perDay"] as? Number)?.toInt() ?: 10,
      startMin = (m["startMin"] as? Number)?.toInt() ?: (7 * 60),
      endMin = (m["endMin"] as? Number)?.toInt() ?: (23 * 60),
      texts = (m["texts"] as? List<String>) ?: emptyList(),
      title = (m["title"] as? String) ?: "",
    )
  }
}

const val DEFAULT_VOICE = "adhan_full"

/** Stockage local (SharedPreferences) : survit à la fermeture de l'app et au redémarrage. */
object Store {
  private const val PREFS = "wirdan_alerts"

  private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun adhans(ctx: Context): List<AdhanItem> {
    val arr = JSONArray(prefs(ctx).getString("adhans", "[]"))
    return (0 until arr.length()).mapNotNull { runCatching { AdhanItem.fromJson(arr.getJSONObject(it)) }.getOrNull() }
  }

  fun setAdhans(ctx: Context, items: List<AdhanItem>) {
    prefs(ctx).edit().putString("adhans", JSONArray(items.map { it.toJson() }).toString()).apply()
  }

  fun test(ctx: Context): AdhanItem? =
    prefs(ctx).getString("test", null)?.let { runCatching { AdhanItem.fromJson(JSONObject(it)) }.getOrNull() }

  fun setTest(ctx: Context, item: AdhanItem) {
    prefs(ctx).edit().putString("test", item.toJson().toString()).apply()
  }

  /** Identifiants actuellement programmés (pour les annuler au prochain envoi) */
  fun scheduledIds(ctx: Context): Set<String> = prefs(ctx).getStringSet("scheduled", emptySet()) ?: emptySet()

  fun setScheduledIds(ctx: Context, ids: Set<String>) {
    prefs(ctx).edit().putStringSet("scheduled", ids).apply()
  }

  /** Textes de l'interface native (bouton « Arrêter », noms des canaux), fournis par JS dans la langue choisie */
  fun label(ctx: Context, key: String, fallback: String): String = prefs(ctx).getString("label:$key", null) ?: fallback

  fun setLabels(ctx: Context, labels: Map<String, String>) {
    val e = prefs(ctx).edit()
    for ((k, v) in labels) e.putString("label:$k", v)
    e.apply()
  }

  fun dhikr(ctx: Context): DhikrConfig =
    prefs(ctx).getString("dhikr", null)?.let { runCatching { DhikrConfig.fromJson(JSONObject(it)) }.getOrNull() } ?: DhikrConfig.OFF

  fun setDhikr(ctx: Context, cfg: DhikrConfig) {
    prefs(ctx).edit().putString("dhikr", cfg.toJson().toString()).apply()
  }

  /** Index du prochain dhikr à afficher (on les fait défiler dans l'ordre) */
  fun nextDhikrIndex(ctx: Context, size: Int): Int {
    if (size <= 0) return 0
    val i = prefs(ctx).getInt("dhikrIndex", 0) % size
    prefs(ctx).edit().putInt("dhikrIndex", (i + 1) % size).apply()
    return i
  }
}
