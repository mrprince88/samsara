package org.samsara.app.player

import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.annotation.OptIn
import androidx.core.content.ContextCompat
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.SimpleBasePlayer
import androidx.media3.common.audio.AudioFocusRequestCompat
import androidx.media3.common.audio.AudioManagerCompat
import androidx.media3.common.util.UnstableApi
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import kotlin.concurrent.thread
import org.samsara.app.player.Voices.Companion.isHere

/**
 * Reads aloud with the phone's own voice. To everyone else it's a player like any other: each track is a part of a book, and
 * how long it takes is worked out from its letters. `onParagraph` hears which paragraph is being read, or -1.
 */
@OptIn(UnstableApi::class)
class VoicePlayer(
  private val context: Context,
  private val store: PlayerStore,
  private val onParagraph: (Int) -> Unit,
) : SimpleBasePlayer(Looper.getMainLooper()) {
  private val main = Handler(Looper.getMainLooper())
  private val audio = context.getSystemService(AudioManager::class.java)
  private val awake = context.getSystemService(PowerManager::class.java)
    .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "samsara:voice")
    .apply { setReferenceCounted(false) }

  // What the player has been told.
  private var items = emptyList<MediaItem>()
  private var playlist = emptyList<MediaItemData>()
  private var index = 0
  private var wanted = false
  private var wantedBecause = Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST
  private var prepared = false
  private var ended = false
  private var interrupted = false
  private var speed = PlaybackParameters.DEFAULT
  private var repeat = Player.REPEAT_MODE_OFF
  private var error: PlaybackException? = null

  /** Counts whatever makes the words before it out of date, so that a late answer isn't taken for a new one. */
  private var turn = 0
  private var words: Words? = null

  /** Whether those are all the words there are. */
  private var fresh = false
  private var part: Words.Part? = null

  /** Where it is to go on in a part that hasn't been cut up yet. */
  private var startMs = 0L

  /** How many letters of this part have been said, and since when that has been so. */
  private var at = 0
  private var since = 0L
  private var speaking = false

  /** The last phrase the voice has been given. */
  private var given = -1
  private var retried = false

  private var engine: TextToSpeech? = null
  private var engineReady = false

  private val current: MediaItem? get() = items.getOrNull(index)
  private val durationMs: Long get() = current?.let(::durationOf) ?: 0
  private fun durationOf(item: MediaItem) =
    (item.mediaMetadata.extras?.getDouble(PlayerStore.SECONDS) ?: 0.0).times(1000).toLong().coerceAtLeast(1)

  private fun msOf(letters: Int): Long = part?.let { letters * durationMs / it.length.coerceAtLeast(1) } ?: startMs
  private fun lettersOf(ms: Long): Int = part?.let { (ms * it.length / durationMs).toInt().coerceIn(0, it.length) } ?: 0

  /** Between two words from the voice, the clock says how far it is, though never past what it was given. */
  private fun positionMs(): Long {
    val now = part ?: return startMs
    val told = msOf(at)
    if (!speaking) return told
    val phrase = now.phrases.getOrNull(now.phraseAt(at)) ?: return told
    val most = msOf(phrase.start + phrase.text.length).coerceAtLeast(told)
    return (told + ((SystemClock.elapsedRealtime() - since) * speed.speed).toLong()).coerceAtMost(most)
  }

  /* ---- What a player is asked ---- */

  override fun getState(): State = State.Builder()
    .setAvailableCommands(COMMANDS)
    .setPlayWhenReady(wanted, wantedBecause)
    .setPlaybackSuppressionReason(
      if (interrupted) Player.PLAYBACK_SUPPRESSION_REASON_TRANSIENT_AUDIO_FOCUS_LOSS
      else Player.PLAYBACK_SUPPRESSION_REASON_NONE,
    )
    .setPlaybackState(
      when {
        !prepared || error != null -> Player.STATE_IDLE
        items.isEmpty() || ended -> Player.STATE_ENDED
        part == null || !engineReady -> Player.STATE_BUFFERING
        else -> Player.STATE_READY
      },
    )
    .setPlayerError(error)
    .setRepeatMode(repeat)
    .setPlaybackParameters(speed)
    .setAudioAttributes(ATTRIBUTES)
    .setSeekBackIncrementMs(PlayerService.SKIP_MS)
    .setSeekForwardIncrementMs(PlayerService.SKIP_MS)
    .setMaxSeekToPreviousPositionMs(PlayerService.RESTART_AFTER_MS)
    .setPlaylist(playlist)
    .setCurrentMediaItemIndex(if (items.isEmpty()) C.INDEX_UNSET else index)
    .setContentPositionMs { positionMs() }
    .setContentBufferedPositionMs { durationMs }
    .setTotalBufferedDurationMs { (durationMs - positionMs()).coerceAtLeast(0) }
    .build()

  private fun hold(new: List<MediaItem>) {
    items = new
    playlist = new.map {
      MediaItemData.Builder(it.mediaId).setMediaItem(it).setMediaMetadata(it.mediaMetadata).setIsSeekable(true)
        .setDurationUs(durationOf(it) * 1000).build()
    }
  }

  private fun done(): ListenableFuture<*> = Futures.immediateVoidFuture()

  override fun handleSetMediaItems(mediaItems: MutableList<MediaItem>, startIndex: Int, startPositionMs: Long): ListenableFuture<*> {
    hush()
    hold(mediaItems)
    words = null
    goTo(if (startIndex == C.INDEX_UNSET) 0 else startIndex, startPositionMs.takeIf { it != C.TIME_UNSET } ?: 0)
    return done()
  }

  /** More of the book has come, before or after what's being read. Its words have been put in the store. */
  override fun handleAddMediaItems(index: Int, mediaItems: MutableList<MediaItem>): ListenableFuture<*> {
    val empty = items.isEmpty()
    hold(items.toMutableList().apply { addAll(index, mediaItems) })
    if (index <= this.index && !empty) this.index += mediaItems.size
    fresh = false
    return done()
  }

  /** Only what's told about them changes, so the voice goes on. */
  override fun handleReplaceMediaItems(fromIndex: Int, toIndex: Int, mediaItems: MutableList<MediaItem>): ListenableFuture<*> {
    hold(items.take(fromIndex) + mediaItems + items.drop(toIndex))
    return done()
  }

  override fun handleRemoveMediaItems(fromIndex: Int, toIndex: Int): ListenableFuture<*> {
    val left = items.take(fromIndex) + items.drop(toIndex)
    val gone = index in fromIndex until toIndex
    if (index >= toIndex) index -= toIndex - fromIndex
    hold(left)
    if (gone) {
      hush()
      goTo(fromIndex.coerceAtMost((left.size - 1).coerceAtLeast(0)), 0)
    }
    return done()
  }

  override fun handlePrepare(): ListenableFuture<*> {
    prepared = true
    error = null
    retried = false
    if (listening) presence.begin()
    if (items.isNotEmpty()) goOn()
    return done()
  }

  override fun handleSetPlayWhenReady(playWhenReady: Boolean): ListenableFuture<*> {
    want(playWhenReady, Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST)
    return done()
  }

  override fun handleSetRepeatMode(repeatMode: Int): ListenableFuture<*> {
    repeat = repeatMode
    return done()
  }

  override fun handleSetPlaybackParameters(playbackParameters: PlaybackParameters): ListenableFuture<*> {
    val going = speaking
    hush()
    speed = PlaybackParameters(playbackParameters.speed)
    if (going) goOn()
    return done()
  }

  override fun handleSeek(mediaItemIndex: Int, positionMs: Long, seekCommand: Int): ListenableFuture<*> {
    val target = positionMs.takeIf { it != C.TIME_UNSET } ?: 0
    val now = part
    ended = false
    if (mediaItemIndex != index || now == null) {
      hush()
      goTo(mediaItemIndex, target)
    } else {
      val before = lettersOf(positionMs())
      hush()
      val aim = lettersOf(target)
      val start = now.sentenceAt(aim)
      // A long sentence would otherwise swallow every step forward.
      at = if (aim > before && start <= before) now.sentenceAfter(before) else start
      goOn()
    }
    return done()
  }

  override fun handleStop(): ListenableFuture<*> {
    hush()
    prepared = false
    engine?.shutdown()
    engine = null
    engineReady = false
    presence.rest()
    return done()
  }

  override fun handleRelease(): ListenableFuture<*> {
    want(false, Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST)
    return handleStop().also { presence.end() }
  }

  /* ---- Reading ---- */

  private fun want(playing: Boolean, because: Int) {
    if (wanted == playing) return
    wantedBecause = because
    if (playing) {
      if (!listenToOthers(true)) return
      wanted = true
      goOn()
    } else {
      wanted = false
      interrupted = false
      hush()
      listenToOthers(false)
      onParagraph(-1)
    }
  }

  /** Moves to another part, which is cut up away from the screen. */
  private fun goTo(track: Int, positionMs: Long) {
    index = track
    startMs = positionMs
    part = null
    at = 0
    ended = false
    val item = current ?: return
    val mine = ++turn
    val extras = item.mediaMetadata.extras ?: Bundle.EMPTY
    val known = words.takeIf { fresh }
    fresh = true
    thread {
      val all = known ?: runCatching { Words.of(store.words) }.getOrNull()
      val cut = all?.part(extras.getInt(PlayerStore.FROM), extras.getInt(PlayerStore.TO))
      main.post {
        if (mine != turn) return@post
        words = all
        if (cut == null) return@post fail(FAILED)
        part = cut
        at = cut.sentenceAt(lettersOf(startMs))
        goOn()
        invalidateState()
      }
    }
  }

  /** Stops the voice, and remembers which word it was at. */
  private fun hush() {
    turn++
    speaking = false
    given = -1
    engine?.stop()
    Loudness.hush()
    if (awake.isHeld) awake.release()
  }

  /** Reads on from `at`, if there's everything it takes. */
  private fun goOn() {
    if (!prepared || error != null) return
    val voice = voice() ?: return
    val now = part
    if (now == null) {
      // It was stopped before it had been cut up.
      if (current != null) goTo(index, startMs)
      return
    }
    if (!wanted || interrupted || speaking) return
    val first = now.phraseAt(at)
    if (first >= now.phrases.size) return next()
    val phrase = now.phrases[first]
    at = at.coerceAtLeast(phrase.start)
    turn++
    speaking = true
    since = SystemClock.elapsedRealtime()
    voice.setSpeechRate(speed.speed)
    say(first, at - phrase.start)
    say(first + 1)
    onParagraph(phrase.paragraph)
  }

  private fun say(number: Int, from: Int = 0) {
    val now = part ?: return
    val phrase = now.phrases.getOrNull(number) ?: return
    val voice = engine ?: return
    given = number
    val before = now.phrases.getOrNull(number - 1)
    if (from == 0 && before != null && before.paragraph != phrase.paragraph) {
      voice.playSilentUtterance((BREATH_MS / speed.speed).toLong(), TextToSpeech.QUEUE_ADD, null)
    }
    val answer = voice.speak(phrase.text.substring(from), TextToSpeech.QUEUE_ADD, null, "$turn/$number/$from")
    if (answer == TextToSpeech.ERROR) main.post { trouble() }
  }

  private fun next() {
    hush()
    when {
      repeat == Player.REPEAT_MODE_ONE -> goTo(index, 0)
      index + 1 < items.size -> goTo(index + 1, 0)
      repeat == Player.REPEAT_MODE_ALL -> goTo(0, 0)
      else -> {
        ended = true
        at = part?.length ?: 0
        onParagraph(-1)
      }
    }
    invalidateState()
  }

  private inner class Progress : UtteranceProgressListener() {
    private fun told(id: String?, then: (number: Int, from: Int) -> Unit) {
      val (its, number, from) = id?.split('/')?.map(String::toInt) ?: return
      main.post { if (its == turn && speaking) then(number, from) }
    }

    override fun onBeginSynthesis(id: String?, rate: Int, format: Int, channels: Int) {
      if (id != null) Loudness.begin(id, rate, format, channels)
    }

    override fun onAudioAvailable(id: String?, sound: ByteArray?) {
      if (id != null && sound != null) Loudness.add(id, sound)
    }

    override fun onStart(id: String?) = told(id) { number, from ->
      if (id != null) Loudness.heard(id)
      val phrase = part?.phrases?.getOrNull(number) ?: return@told
      retried = false
      reach(phrase.start + from)
      // Long enough for any phrase, should the voice never be heard of again.
      awake.acquire(AWAKE_MS)
      onParagraph(phrase.paragraph)
    }

    override fun onRangeStart(id: String?, start: Int, end: Int, frame: Int) = told(id) { number, from ->
      part?.phrases?.getOrNull(number)?.let { reach(it.start + from + start) }
    }

    override fun onDone(id: String?) = told(id) { number, _ ->
      val now = part ?: return@told
      if (number + 1 >= now.phrases.size) return@told next()
      reach(now.phrases[number + 1].start)
      if (given < number + 2) say(number + 2)
    }

    override fun onError(id: String?, code: Int) = told(id) { _, _ -> trouble() }

    @Deprecated("Asked for by the class it extends")
    override fun onError(id: String?) = onError(id, TextToSpeech.ERROR)
  }

  private fun reach(letters: Int) {
    at = letters
    since = SystemClock.elapsedRealtime()
  }

  /** A voice may fall over, and does better after a fresh start. Only once, though. */
  private fun trouble() {
    if (error != null) return
    hush()
    if (retried) return fail(FAILED)
    retried = true
    engine?.shutdown()
    engine = null
    engineReady = false
    goOn()
    invalidateState()
  }

  private fun fail(code: Int) {
    hush()
    error = PlaybackException(null, null, code)
    wanted = false
    listenToOthers(false)
    onParagraph(-1)
    invalidateState()
  }

  /* ---- The voice, and whoever else makes a sound ---- */

  /** The voice, once it's there. It reads on by itself when it is. */
  private fun voice(): TextToSpeech? {
    if (engineReady) return engine
    if (engine != null) return null
    lateinit var made: TextToSpeech
    made = TextToSpeech(context) { status ->
      main.post {
        if (engine !== made) return@post
        if (status != TextToSpeech.SUCCESS) return@post fail(NO_VOICE)
        awaitWords(made)
      }
    }
    engine = made
    return null
  }

  private fun awaitWords(voice: TextToSpeech) {
    // The language is only known with the words.
    val language = words?.language ?: return main.postDelayed({ if (engine === voice) awaitWords(voice) }, 20).let { }
    if (voice.setLanguage(Voices.localeOf(language)) < TextToSpeech.LANG_AVAILABLE) return fail(NO_VOICE)
    if (store.voiceFor(language).isNotEmpty()) takeVoice(voice, language)
    voice.setAudioAttributes(ATTRIBUTES.platformAudioAttributes)
    voice.setOnUtteranceProgressListener(Progress())
    engineReady = true
    goOn()
    invalidateState()
  }

  /** The one someone chose, if it's still there, or the one the phone would. */
  private fun takeVoice(voice: TextToSpeech, language: String) {
    val name = store.voiceFor(language)
    if (name.isEmpty()) {
      voice.setLanguage(Voices.localeOf(language))
      return
    }
    if (voice.voice?.name == name) return
    runCatching { voice.voices?.find { it.name == name && it.isHere }?.let(voice::setVoice) }
  }

  /** Someone chose another voice, which goes on where this one is. */
  fun changeVoice() {
    val voice = engine ?: return
    val language = words?.language ?: return
    val now = part ?: return
    if (!engineReady) return
    val going = speaking
    at = now.sentenceAt(lettersOf(positionMs()))
    hush()
    takeVoice(voice, language)
    if (going) goOn()
    invalidateState()
  }

  private val focus = AudioFocusRequestCompat.Builder(AudioManagerCompat.AUDIOFOCUS_GAIN)
    .setAudioAttributes(ATTRIBUTES)
    // Words that are only half heard are no use to anyone.
    .setWillPauseWhenDucked(true)
    .setOnAudioFocusChangeListener({ change ->
      when (change) {
        AudioManager.AUDIOFOCUS_GAIN -> interrupted = false
        AudioManager.AUDIOFOCUS_LOSS -> want(false, Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS)
        else -> if (wanted) {
          interrupted = true
          hush()
        }
      }
      goOn()
      invalidateState()
    }, main)
    .build()

  private val unplugged = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      want(false, Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_BECOMING_NOISY)
      invalidateState()
    }
  }
  private var listening = false
  private val presence = Presence(ATTRIBUTES.platformAudioAttributes)

  /** False if something else, such as a call, may not be talked over. */
  @SuppressLint("UnspecifiedRegisterReceiverFlag")
  private fun listenToOthers(on: Boolean): Boolean {
    if (on == listening) return true
    if (on && AudioManagerCompat.requestAudioFocus(audio, focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) return false
    listening = on
    if (on) {
      val gone = IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY)
      ContextCompat.registerReceiver(context, unplugged, gone, ContextCompat.RECEIVER_NOT_EXPORTED)
      presence.begin()
    } else {
      presence.rest()
      AudioManagerCompat.abandonAudioFocusRequest(audio, focus)
      context.unregisterReceiver(unplugged)
    }
    return true
  }

  companion object {
    const val NO_VOICE = PlaybackException.CUSTOM_ERROR_CODE_BASE + 1
    const val FAILED = PlaybackException.CUSTOM_ERROR_CODE_BASE + 2

    private const val BREATH_MS = 380f
    private const val AWAKE_MS = 10 * 60_000L

    private val ATTRIBUTES = AudioAttributes.Builder()
      .setUsage(C.USAGE_MEDIA)
      .setContentType(C.AUDIO_CONTENT_TYPE_SPEECH)
      .build()

    private val COMMANDS = Player.Commands.Builder().addAll(
      Player.COMMAND_PLAY_PAUSE,
      Player.COMMAND_PREPARE,
      Player.COMMAND_STOP,
      Player.COMMAND_RELEASE,
      Player.COMMAND_SEEK_TO_DEFAULT_POSITION,
      Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM,
      Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM,
      Player.COMMAND_SEEK_TO_PREVIOUS,
      Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM,
      Player.COMMAND_SEEK_TO_NEXT,
      Player.COMMAND_SEEK_TO_MEDIA_ITEM,
      Player.COMMAND_SEEK_BACK,
      Player.COMMAND_SEEK_FORWARD,
      Player.COMMAND_SET_SPEED_AND_PITCH,
      Player.COMMAND_SET_REPEAT_MODE,
      Player.COMMAND_GET_CURRENT_MEDIA_ITEM,
      Player.COMMAND_GET_TIMELINE,
      Player.COMMAND_GET_METADATA,
      Player.COMMAND_SET_MEDIA_ITEM,
      Player.COMMAND_CHANGE_MEDIA_ITEMS,
      Player.COMMAND_GET_AUDIO_ATTRIBUTES,
    ).build()
  }
}
