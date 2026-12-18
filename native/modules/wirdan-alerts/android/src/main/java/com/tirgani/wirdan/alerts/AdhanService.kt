package com.tirgani.wirdan.alerts

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import org.json.JSONObject

/**
 * Joue l'adhan dans un service au premier plan.
 *
 * Avant, l'adhan était le son d'une notification : Android ne joue qu'un son de notification à la
 * fois, et un message reçu (WhatsApp, SMS…) coupait l'adhan. Ici l'app joue elle-même le fichier :
 * un son de notification arrivant pendant l'adhan le baisse un instant (« ducking ») sans l'arrêter.
 * Un appel téléphonique le met en pause ; le bouton « Arrêter » ou un toucher sur la notification l'arrête.
 */
class AdhanService : Service() {
  companion object {
    const val ACTION_PLAY = "com.tirgani.wirdan.alerts.PLAY"
    const val ACTION_STOP = "com.tirgani.wirdan.alerts.STOP"
    private const val TAG = "WirdanAdhan"
    private const val SHORT_MS = 30_000L
    private const val FADE_MS = 2_000L

    @Volatile var playing = false
      private set
  }

  private var player: MediaPlayer? = null
  private var focus: AudioFocusRequest? = null
  private var item: AdhanItem? = null
  private val handler = Handler(Looper.getMainLooper())
  private var volume = 1f
  private var pausedByFocus = false

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      finish(stoppedByUser = true)
      return START_NOT_STICKY
    }
    val json = intent?.getStringExtra("item") ?: run { stopSelf(); return START_NOT_STICKY }
    val next = AdhanItem.fromJson(JSONObject(json))
    // Un adhan déjà en cours est remplacé par le nouveau
    release()
    item = next
    val notification = Notifier.playing(this, next)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(Notifier.ID_PLAYING, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    } else {
      startForeground(Notifier.ID_PLAYING, notification)
    }
    play(next)
    return START_NOT_STICKY
  }

  private fun play(item: AdhanItem) {
    val audio = getSystemService(Context.AUDIO_SERVICE) as AudioManager
    // Écoute demandée dans l'app : on joue toujours, au volume des médias (comme une sourate)
    val preview = item.id == PREVIEW_ID
    // Mode silencieux ou vibreur : pas de son, comme pour une notification (on garde le bandeau) ;
    // en vibreur, le téléphone vibre pour signaler l'heure de la prière (et l'essai)
    if (!preview && audio.ringerMode != AudioManager.RINGER_MODE_NORMAL) {
      if (audio.ringerMode == AudioManager.RINGER_MODE_VIBRATE) vibrate()
      finish(stoppedByUser = false)
      return
    }
    val attrs = if (preview) {
      AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build()
    } else {
      AudioAttributes.Builder()
        // Volume des notifications (rien en « Ne pas déranger »), comme l'ancien son de notification
        .setUsage(AudioAttributes.USAGE_NOTIFICATION)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()
    }
    if (!requestFocus(audio, attrs)) Log.w(TAG, "audio focus refused, playing anyway")
    val ok = start(item.voice, attrs) || (item.voice != DEFAULT_VOICE && start(DEFAULT_VOICE, attrs))
    if (!ok) {
      finish(stoppedByUser = false)
      return
    }
    playing = true
    if (item.short) handler.postDelayed({ fadeOut() }, SHORT_MS)
  }

  /** Lance une voix ; false si elle est illisible (fichier personnel supprimé ou abîmé) : on prend alors celle d'origine. */
  private fun start(voice: String, attrs: AudioAttributes): Boolean {
    val mp = MediaPlayer()
    return try {
      val file = CustomVoice.file(this, voice)
      if (file != null) {
        mp.setDataSource(file.path)
      } else {
        resources.openRawResourceFd(resources.getIdentifier(voice, "raw", packageName)).use {
          mp.setDataSource(it.fileDescriptor, it.startOffset, it.length)
        }
      }
      mp.apply {
        setAudioAttributes(attrs)
        setWakeMode(this@AdhanService, PowerManager.PARTIAL_WAKE_LOCK)
        setOnCompletionListener { finish(stoppedByUser = false) }
        setOnErrorListener { _, what, extra ->
          Log.e(TAG, "player error $what/$extra")
          finish(stoppedByUser = false)
          true
        }
        prepare()
        start()
      }
      player = mp
      true
    } catch (e: Exception) {
      Log.e(TAG, "play $voice", e)
      mp.release()
      false
    }
  }

  /** Trois longues vibrations, comme un appel */
  private fun vibrate() {
    try {
      val pattern = longArrayOf(0, 700, 400, 700, 400, 700)
      val attrs = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build()
      val v = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
      } else {
        @Suppress("DEPRECATION") getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
      }
      if (!v.hasVibrator()) return
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        @Suppress("DEPRECATION") v.vibrate(VibrationEffect.createWaveform(pattern, -1), attrs)
      } else {
        @Suppress("DEPRECATION") v.vibrate(pattern, -1)
      }
    } catch (e: Exception) {
      Log.w(TAG, "vibrate", e)
    }
  }

  private fun requestFocus(audio: AudioManager, attrs: AudioAttributes): Boolean {
    val listener = AudioManager.OnAudioFocusChangeListener { change ->
      val p = player ?: return@OnAudioFocusChangeListener
      when (change) {
        // Son de notification (message…) : on baisse l'adhan un instant, sans l'arrêter
        AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> p.setVolume(0.3f * volume, 0.3f * volume)
        // Appel, assistant vocal : pause, reprise ensuite
        AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> if (p.isPlaying) { p.pause(); pausedByFocus = true }
        AudioManager.AUDIOFOCUS_GAIN -> {
          p.setVolume(volume, volume)
          if (pausedByFocus) { pausedByFocus = false; p.start() }
        }
        // Une autre app prend le son pour de bon (musique lancée par l'utilisateur) : on s'arrête
        AudioManager.AUDIOFOCUS_LOSS -> finish(stoppedByUser = false)
      }
    }
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
        .setAudioAttributes(attrs)
        .setWillPauseWhenDucked(false)
        .setOnAudioFocusChangeListener(listener, handler)
        .build()
      focus = req
      audio.requestAudioFocus(req) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
    } else {
      @Suppress("DEPRECATION")
      audio.requestAudioFocus(listener, AudioManager.STREAM_NOTIFICATION, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
    }
  }

  /** Fin de l'extrait de 30 s : fondu de 2 s puis arrêt */
  private fun fadeOut() {
    val steps = 20
    for (i in 1..steps) {
      handler.postDelayed({
        volume = 1f - i.toFloat() / steps
        player?.setVolume(volume, volume)
        if (i == steps) finish(stoppedByUser = false)
      }, FADE_MS * i / steps)
    }
  }

  private fun release() {
    handler.removeCallbacksAndMessages(null)
    player?.let { runCatching { it.stop() }; it.release() }
    player = null
    playing = false
    volume = 1f
    pausedByFocus = false
    val audio = getSystemService(Context.AUDIO_SERVICE) as AudioManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) focus?.let { audio.abandonAudioFocusRequest(it) }
    focus = null
  }

  /** Arrête le son, retire la notification « en cours » et laisse celle de la prière dans le volet. */
  private fun finish(stoppedByUser: Boolean) {
    val done = item
    release()
    item = null
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE) else @Suppress("DEPRECATION") stopForeground(true)
    if (done != null && done.id != TEST_ID && done.id != PREVIEW_ID && !stoppedByUser) Notifier.postAdhan(this, done, sound = false)
    stopSelf()
  }

  override fun onDestroy() {
    release()
    super.onDestroy()
  }
}
