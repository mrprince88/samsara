package org.samsara.app.player

import android.media.AudioFormat
import android.os.SystemClock
import kotlin.math.pow
import kotlin.math.sqrt

/**
 * How loud the voice is, moment by moment. A phrase is made faster than it's said, so what's known of it is kept until
 * it's heard.
 */
object Loudness {
  private const val MOMENT_MS = 20

  /** Speech this loud, of 1 at most, is as loud as it's shown. */
  private const val LOUD = 0.2f

  private class Phrase(val id: String, val moment: Int, val wide: Boolean) {
    var levels = FloatArray(256)
    var known = 0
    var from = 0L
    var until = Long.MAX_VALUE
    var sum = 0.0
    var counted = 0
  }

  private val phrases = ArrayDeque<Phrase>()

  /** Called when the voice begins to be heard. On the main thread. */
  var onSound: (() -> Unit)? = null

  @Synchronized
  fun begin(id: String, rate: Int, format: Int, channels: Int) {
    if (format != AudioFormat.ENCODING_PCM_16BIT && format != AudioFormat.ENCODING_PCM_8BIT) return
    phrases.addLast(Phrase(id, (rate * channels * MOMENT_MS / 1000).coerceAtLeast(1), format == AudioFormat.ENCODING_PCM_16BIT))
    while (phrases.size > 6) phrases.removeFirst()
  }

  @Synchronized
  fun add(id: String, sound: ByteArray) {
    val phrase = phrases.lastOrNull { it.id == id } ?: return
    val size = if (phrase.wide) 2 else 1
    for (i in 0..sound.size - size step size) {
      val value = if (phrase.wide) ((sound[i + 1].toInt() shl 8) or (sound[i].toInt() and 0xff)) / 32768.0
      else ((sound[i].toInt() and 0xff) - 128) / 128.0
      phrase.sum += value * value
      if (++phrase.counted < phrase.moment) continue
      if (phrase.known == phrase.levels.size) phrase.levels = phrase.levels.copyOf(phrase.known * 2)
      phrase.levels[phrase.known++] = (sqrt(phrase.sum / phrase.counted).toFloat() / LOUD).coerceAtMost(1f).pow(0.75f)
      phrase.sum = 0.0
      phrase.counted = 0
    }
  }

  fun heard(id: String) {
    synchronized(this) {
      val now = SystemClock.uptimeMillis()
      phrases.forEach { if (it.from > 0) it.until = minOf(it.until, now) }
      phrases.lastOrNull { it.id == id }?.from = now
    }
    onSound?.invoke()
  }

  @Synchronized
  fun hush() {
    val now = SystemClock.uptimeMillis()
    phrases.removeAll { it.from == 0L }
    phrases.forEach { it.until = minOf(it.until, now) }
  }

  /** From 0 to 1, at a time that has been. */
  @Synchronized
  fun at(time: Long): Float {
    val phrase = phrases.lastOrNull { it.from in 1..time } ?: return 0f
    if (time >= phrase.until) return 0f
    val moment = ((time - phrase.from) / MOMENT_MS).toInt()
    var sum = 0f
    // A single moment is too short for the eye.
    for (i in moment - 1..moment + 1) sum += if (i in 0 until phrase.known) phrase.levels[i] else 0f
    return sum / 3
  }

  /** Whether there's something to hear, now or in the last second. */
  @Synchronized
  fun isOn(time: Long): Boolean = phrases.any { it.from > 0 && time < it.until + 1000 && time < it.from + it.known * MOMENT_MS + 1000 }
}
