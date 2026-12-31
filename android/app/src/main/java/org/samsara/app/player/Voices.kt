package org.samsara.app.player

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.Voice
import java.util.Locale
import kotlin.concurrent.thread
import org.json.JSONArray
import org.json.JSONObject

/** The voices a phone has for a language, and those it can get. Asked for by the menu that has them. */
class Voices(private val context: Context, private val store: PlayerStore) {
  private val main = Handler(Looper.getMainLooper())
  private var engine: TextToSpeech? = null
  private var ready = false
  private val waiting = ArrayDeque<(TextToSpeech?) -> Unit>()

  /** It's a program of its own, and stays there for as long as someone holds on to it. */
  private val letGo = Runnable {
    engine?.shutdown()
    engine = null
    ready = false
  }

  /** Those that work without a connection: `[{ name, region, place, here }]`, with the one that was chosen as `now`. */
  fun list(language: String, then: (String) -> Unit) = withEngine { voice ->
    if (voice == null) return@withEngine then("{\"voices\":[]}")
    thread {
      val all = runCatching { voice.voices }.getOrNull().orEmpty().filter { it.isFor(language) }.sortedBy { it.name }
      val now = store.voiceFor(language).takeIf { name -> all.any { it.name == name && it.isHere } }.orEmpty()
      val voices = JSONArray()
      for (one in all) {
        voices.put(
          JSONObject()
            .put("name", one.name)
            .put("region", regionOf(one))
            .put("place", Locale("", regionOf(one)).getDisplayCountry(Locale.ENGLISH))
            .put("here", one.isHere),
        )
      }
      then(JSONObject().put("voices", voices).put("now", now).toString())
    }
  }

  /** Asking for a voice that isn't there yet is what makes the phone get it. */
  fun fetch(name: String) = withEngine { voice ->
    voice ?: return@withEngine
    thread { runCatching { voice.voices?.find { it.name == name }?.let(voice::setVoice) } }
  }

  private fun withEngine(action: (TextToSpeech?) -> Unit) {
    main.post {
      main.removeCallbacks(letGo)
      main.postDelayed(letGo, KEEP_MS)
      if (ready) return@post action(engine)
      waiting.addLast(action)
      if (engine != null) return@post
      lateinit var made: TextToSpeech
      made = TextToSpeech(context) { status ->
        main.post {
          if (engine !== made) return@post
          ready = status == TextToSpeech.SUCCESS
          while (waiting.isNotEmpty()) waiting.removeFirst()(made.takeIf { ready })
          if (!ready) letGo.run()
        }
      }
      engine = made
    }
  }

  companion object {
    private const val KEEP_MS = 60_000L

    /** English as it's spoken where the phone is from. */
    fun localeOf(language: String): Locale =
      Locale.getDefault().takeIf { it.language == language } ?: Locale.forLanguageTag(language)

    /** Some phones say "eng" and "USA" where others say "en" and "US". */
    private fun Voice.isFor(language: String) =
      runCatching { locale.isO3Language == Locale(language).isO3Language }.getOrDefault(false) &&
        !isNetworkConnectionRequired && !name.endsWith("-language")

    private fun regionOf(voice: Voice): String {
      val country = voice.locale.country
      if (country.length != 3) return country
      return Locale.getISOCountries().find { runCatching { Locale("", it).isO3Country }.getOrNull() == country } ?: country
    }

    val Voice.isHere: Boolean get() = TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in features.orEmpty()
  }
}
