package org.samsara.app.player

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack

/**
 * A sound that nobody hears. The pause button of a headset, and earbuds that were taken out, speak to the app that was
 * last heard. But when the phone's voice reads something aloud, it's the voice that's heard, and not Samsara, so they'd
 * speak to whatever was played before. This goes along with the voice, and makes Samsara the one.
 */
class Presence(private val attributes: AudioAttributes) {
  private var track: AudioTrack? = null

  fun begin() {
    runCatching {
      val quiet = track ?: make().also { track = it }
      quiet.play()
      // It's gone after the phone's sound has started over.
    }.onFailure { end() }
  }

  fun rest() {
    runCatching { track?.pause() }.onFailure { end() }
  }

  fun end() {
    track?.release()
    track = null
  }

  private fun make(): AudioTrack {
    // As soft as it can be without being nothing at all, which a phone might leave out.
    val sound = ShortArray(RATE) { if (it % RATE < RATE / 2) 1 else 0 }
    val quiet = AudioTrack.Builder()
      .setAudioAttributes(attributes)
      .setAudioFormat(
        AudioFormat.Builder()
          .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
          .setSampleRate(RATE)
          .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
          .build(),
      )
      .setBufferSizeInBytes(sound.size * 2)
      .setTransferMode(AudioTrack.MODE_STATIC)
      .build()
    quiet.write(sound, 0, sound.size)
    quiet.setLoopPoints(0, sound.size, -1)
    return quiet
  }

  private companion object {
    const val RATE = 8000
  }
}
