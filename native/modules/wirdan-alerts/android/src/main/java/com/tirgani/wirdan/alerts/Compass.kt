package com.tirgani.wirdan.alerts

import android.content.Context
import android.hardware.GeomagneticField
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.SystemClock
import android.view.Surface

/**
 * Boussole pour la Qibla : cap par rapport au nord géographique (déclinaison magnétique du lieu
 * comprise). N'utilise que les capteurs : aucune autorisation, aucune position demandée.
 */
class Compass(
  private val ctx: Context,
  private val rotation: () -> Int,
  private val onHeading: (heading: Double, accuracy: Int) -> Unit,
) : SensorEventListener {
  private val sm = ctx.getSystemService(Context.SENSOR_SERVICE) as SensorManager
  private var declination = 0f
  private var accuracy = SensorManager.SENSOR_STATUS_ACCURACY_HIGH
  private var last = 0L
  private val matrix = FloatArray(9)
  private val remapped = FloatArray(9)
  private val angles = FloatArray(3)

  /** Écran ouvert : sert à reprendre quand l'app revient au premier plan */
  var wanted = false
    private set

  /** false si le téléphone n'a pas de boussole */
  fun start(lat: Double, lng: Double): Boolean {
    declination = GeomagneticField(lat.toFloat(), lng.toFloat(), 0f, System.currentTimeMillis()).declination
    wanted = resume()
    return wanted
  }

  fun resume(): Boolean {
    pause()
    val mag = sm.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD) ?: return false
    val rot = sm.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) ?: sm.getDefaultSensor(Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR) ?: return false
    // Le magnétomètre ne sert qu'à savoir s'il faut étalonner la boussole
    sm.registerListener(this, mag, SensorManager.SENSOR_DELAY_NORMAL)
    return sm.registerListener(this, rot, SensorManager.SENSOR_DELAY_UI)
  }

  fun pause() = sm.unregisterListener(this)

  fun stop() {
    wanted = false
    pause()
  }

  override fun onSensorChanged(e: SensorEvent) {
    if (e.sensor.type == Sensor.TYPE_MAGNETIC_FIELD) {
      accuracy = e.accuracy
      return
    }
    val now = SystemClock.elapsedRealtime()
    if (now - last < 50) return
    last = now
    // Certains téléphones envoient plus de 4 valeurs, ce que le calcul n'accepte pas partout
    SensorManager.getRotationMatrixFromVector(matrix, if (e.values.size > 4) e.values.copyOf(4) else e.values)
    val (x, y) = when (rotation()) {
      Surface.ROTATION_90 -> SensorManager.AXIS_Y to SensorManager.AXIS_MINUS_X
      Surface.ROTATION_180 -> SensorManager.AXIS_MINUS_X to SensorManager.AXIS_MINUS_Y
      Surface.ROTATION_270 -> SensorManager.AXIS_MINUS_Y to SensorManager.AXIS_X
      else -> SensorManager.AXIS_X to SensorManager.AXIS_Y
    }
    SensorManager.remapCoordinateSystem(matrix, x, y, remapped)
    SensorManager.getOrientation(remapped, angles)
    onHeading((Math.toDegrees(angles[0].toDouble()) + declination + 360) % 360, accuracy)
  }

  override fun onAccuracyChanged(sensor: Sensor?, value: Int) {}
}
