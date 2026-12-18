package com.tirgani.wirdan.alerts

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.provider.OpenableColumns
import java.io.File

/** Adhan choisi dans les fichiers du téléphone : « file:nom », copié par l'app dans files/adhan. */
object CustomVoice {
  private const val PREFIX = "file:"

  /** null pour une voix incluse dans l'app (res/raw) */
  fun file(ctx: Context, voice: String): File? =
    if (voice.startsWith(PREFIX)) File(File(ctx.filesDir, "adhan"), File(voice.removePrefix(PREFIX)).name) else null

  /** Nom affiché d'un fichier choisi dans le sélecteur (l'adresse ne contient souvent qu'un numéro) */
  fun displayName(ctx: Context, uri: String): String? = runCatching {
    ctx.contentResolver.query(Uri.parse(uri), arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
      if (it.moveToFirst()) it.getString(0) else null
    }
  }.getOrNull()

  fun duration(ctx: Context, voice: String): Double {
    val f = file(ctx, voice) ?: return 0.0
    val r = MediaMetadataRetriever()
    return try {
      r.setDataSource(f.path)
      if (r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == null) 0.0
      else r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull() ?: 0.0
    } catch (e: Exception) {
      0.0
    } finally {
      r.release()
    }
  }
}
