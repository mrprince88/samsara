package org.samsara.app.player

import android.content.ComponentName
import android.content.Intent
import android.graphics.Canvas
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.annotation.OptIn
import androidx.core.content.ContextCompat
import androidx.core.graphics.createBitmap
import androidx.media3.common.C
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.uimanager.util.ReactFindViewUtil
import kotlin.concurrent.thread
import org.samsara.app.specs.NativePlayerSpec

@OptIn(UnstableApi::class)
class PlayerModule(private val context: ReactApplicationContext) : NativePlayerSpec(context) {
  private val store = PlayerStore(context)
  private val voices = Voices(context, store)
  private val main = Handler(Looper.getMainLooper())

  // Touched on the main thread only.
  private var controller: MediaController? = null
  private var connecting = false
  private val waiting = ArrayDeque<(MediaController) -> Unit>()

  @Volatile
  private var last = Snapshot(
    index = if (store.queueJson.isEmpty()) -1 else store.index,
    positionMs = store.positionMs,
    speed = lastSpeed(),
  )

  private fun lastSpeed() = if (store.isAloud) store.voiceSpeed else store.speed

  /** Buffering has no event of its own, so it is sampled while something plays. */
  private val bufferTick = object : Runnable {
    override fun run() {
      controller?.let(::publish)
      main.postDelayed(this, 2_000)
    }
  }

  private val listener = object : Player.Listener {
    override fun onEvents(player: Player, events: Player.Events) = publish(player)

    override fun onIsPlayingChanged(isPlaying: Boolean) {
      main.removeCallbacks(bufferTick)
      if (isPlaying) main.postDelayed(bufferTick, 2_000)
    }
  }

  private val sessionListener = object : MediaController.Listener {
    override fun onExtrasChanged(controller: MediaController, extras: Bundle) = publish(controller)

    override fun onDisconnected(controller: MediaController) {
      this@PlayerModule.controller = null
      main.removeCallbacks(bufferTick)
      // The service has gone, but the queue is kept, paused, unless it was stopped on purpose.
      last = last.copy(playing = false, buffering = false, sleepAt = 0, paragraph = -1, positionMs = store.positionMs)
      if (store.queueJson.isEmpty()) last = Snapshot(speed = store.speed)
      emitOnSnapshot(last.toMap())
    }
  }

  override fun initialize() {
    super.initialize()
    // Playback may already be going, for example when the screen was closed and reopened.
    if (PlayerService.running) withController(::publish)
  }

  override fun invalidate() {
    main.post {
      main.removeCallbacks(bufferTick)
      controller?.release()
      controller = null
    }
    super.invalidate()
  }

  override fun savedQueue(): String = store.queueJson
  override fun snapshot(): WritableMap = last.toMap()
  override fun progressOf(itemId: String): String = store.progressOf(itemId)
  override fun heardIn(itemId: String): String = store.heardIn(itemId)
  override fun takeFinished(): String = store.takeFinished()

  /** Counts what's been asked for, as texts take a moment to be put away and something else may be wanted by then. */
  @Volatile private var asked = 0

  override fun setQueue(queueJson: String, index: Double, positionMs: Double, play: Boolean) {
    asked++
    store.queueJson = queueJson
    withController {
      it.setMediaItems(store.mediaItems(queueJson), index.toInt(), positionMs.toLong())
      it.prepare()
      it.playWhenReady = play
    }
  }

  override fun readAloud(queueJson: String, wordsJson: String, index: Double, positionMs: Double) {
    val mine = ++asked
    store.queueJson = queueJson
    thread {
      store.words = wordsJson
      withController {
        if (mine != asked) return@withController
        // Its cover may have been drawn since.
        it.setMediaItems(store.mediaItems(), index.toInt(), positionMs.toLong())
        it.prepare()
        it.playWhenReady = true
      }
    }
  }

  override fun readOn(queueJson: String, wordsJson: String, index: Double) {
    val mine = asked
    thread {
      val items = store.mediaItems(queueJson)
      val now = items.getOrNull(index.toInt()) ?: return@thread
      withController {
        // Whoever has gone on to something else, or to another part, doesn't want these.
        if (mine != asked || it.currentMediaItem?.mediaId != now.mediaId) return@withController
        store.queueJson = queueJson
        store.words = wordsJson
        val had = List(it.mediaItemCount) { i -> it.getMediaItemAt(i).mediaId }.toSet()
        it.addMediaItems(items.drop(index.toInt() + 1).filter { item -> item.mediaId !in had })
        it.addMediaItems(0, items.take(index.toInt()).filter { item -> item.mediaId !in had })
      }
    }
  }

  override fun voices(language: String, promise: Promise) = voices.list(language, promise::resolve)

  override fun fetchVoice(name: String) = voices.fetch(name)

  override fun setVoice(language: String, name: String) {
    store.setVoiceFor(language, name)
    withQueue { it.sendCustomCommand(PlayerService.VOICE, Bundle.EMPTY) }
  }

  override fun openVoiceSettings() {
    val pages = listOf(Intent("com.android.settings.TTS_SETTINGS"), Intent(Settings.ACTION_SETTINGS))
    for (page in pages) {
      if (runCatching { context.startActivity(page.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess) return
    }
  }

  override fun artOf(cover: String): String = CoverProvider.find(context, cover)

  override fun makeArt(cover: String, nativeId: String, promise: Promise) = takePicture(cover, nativeId, promise, TRIES)

  /** What was just rendered may take a few frames to be there. */
  private fun takePicture(cover: String, nativeId: String, promise: Promise, tries: Int) {
    main.postDelayed({
      val view = context.currentActivity?.window?.decorView?.let { ReactFindViewUtil.findView(it, nativeId) }
      if (view != null && view.width > 0 && view.height > 0) {
        val picture = createBitmap(ART_DOTS, ART_DOTS)
        val canvas = Canvas(picture)
        canvas.scale(ART_DOTS / view.width.toFloat(), ART_DOTS / view.height.toFloat())
        view.draw(canvas)
        thread { promise.resolve(runCatching { CoverProvider.keep(context, cover, picture) }.getOrDefault("")) }
      } else if (tries > 0) {
        takePicture(cover, nativeId, promise, tries - 1)
      } else {
        promise.resolve("")
      }
    }, FRAME_MS)
  }

  override fun setArt(queueJson: String, itemId: String, art: String) {
    store.queueJson = queueJson
    main.post {
      // What isn't playing gets it from the queue when it does.
      if (controller == null && !connecting && !PlayerService.running) return@post
      withController {
        val picture = Bundle().apply {
          putString(PlayerStore.ITEM_ID, itemId)
          putString(PlayerService.PICTURE, art)
        }
        it.sendCustomCommand(PlayerService.ART, picture)
      }
    }
  }

  override fun play() = withQueue { it.play() }
  override fun pause() = withQueue { it.pause() }
  override fun next() = withQueue { it.seekToNext() }
  override fun previous() = withQueue { it.seekToPrevious() }
  override fun seekTo(positionMs: Double) = withQueue { it.seekTo(positionMs.toLong()) }
  override fun skipTo(index: Double) = withQueue {
    it.seekTo(index.toInt(), 0)
    it.play()
  }

  override fun seekBy(deltaMs: Double) = withQueue {
    val end = it.duration.takeIf { duration -> duration != C.TIME_UNSET } ?: Long.MAX_VALUE
    it.seekTo((it.currentPosition + deltaMs.toLong()).coerceIn(0, end))
  }

  override fun stop() {
    asked++
    store.clearQueue()
    if (PlayerService.running) {
      withController { it.sendCustomCommand(PlayerService.STOP, Bundle.EMPTY) }
    } else {
      last = Snapshot(speed = store.speed)
      emitOnSnapshot(last.toMap())
    }
  }

  override fun setSpeed(speed: Double) = withQueue { it.setPlaybackSpeed(speed.toFloat()) }

  override fun setRepeat(mode: Double) = withQueue {
    it.repeatMode = when (mode.toInt()) {
      1 -> Player.REPEAT_MODE_ALL
      2 -> Player.REPEAT_MODE_ONE
      else -> Player.REPEAT_MODE_OFF
    }
  }

  override fun setSleepTimer(minutes: Double) = withQueue {
    it.sendCustomCommand(PlayerService.SLEEP, Bundle().apply { putDouble(PlayerService.MINUTES, minutes) })
  }

  /** Runs once connected, after loading the saved queue if the service has just started. */
  private fun withQueue(action: (MediaController) -> Unit) = withController {
    if (it.mediaItemCount == 0) {
      val items = store.mediaItems()
      if (items.isEmpty()) return@withController
      it.setMediaItems(items, store.index.coerceIn(items.indices), store.positionMs)
      it.prepare()
    } else if (it.playbackState == Player.STATE_IDLE) {
      it.prepare()
    }
    action(it)
  }

  private fun withController(action: (MediaController) -> Unit) {
    main.post {
      controller?.let { return@post action(it) }
      waiting.addLast(action)
      if (connecting) return@post
      connecting = true
      val token = SessionToken(context, ComponentName(context, PlayerService::class.java))
      val future = MediaController.Builder(context, token).setListener(sessionListener).buildAsync()
      future.addListener(
        {
          connecting = false
          val connected = runCatching { future.get() }.getOrNull()
          controller = connected
          connected?.addListener(listener)
          while (waiting.isNotEmpty()) {
            val next = waiting.removeFirst()
            if (connected != null) next(connected)
          }
        },
        ContextCompat.getMainExecutor(context),
      )
    }
  }

  private fun publish(player: Player) {
    val duration = player.duration.takeIf { it != C.TIME_UNSET } ?: 0
    val extras = (player as? MediaController)?.sessionExtras
    last = Snapshot(
      index = if (player.mediaItemCount == 0) -1 else player.currentMediaItemIndex,
      playing = player.isPlaying,
      buffering = player.playWhenReady && player.playbackState == Player.STATE_BUFFERING,
      positionMs = player.currentPosition,
      bufferedMs = player.bufferedPosition,
      durationMs = duration,
      speed = player.playbackParameters.speed,
      repeat = when (player.repeatMode) {
        Player.REPEAT_MODE_ALL -> 1
        Player.REPEAT_MODE_ONE -> 2
        else -> 0
      },
      sleepAt = extras?.getLong(PlayerService.SLEEP_AT) ?: 0,
      paragraph = extras?.getInt(PlayerService.PARAGRAPH, -1) ?: -1,
      error = when (val code = player.playerError?.errorCode) {
        null -> ""
        VoicePlayer.NO_VOICE -> "NO_VOICE"
        VoicePlayer.FAILED -> "VOICE_FAILED"
        else -> PlaybackException.getErrorCodeName(code)
      },
    )
    emitOnSnapshot(last.toMap())
  }

  private data class Snapshot(
    val index: Int = -1,
    val playing: Boolean = false,
    val buffering: Boolean = false,
    val positionMs: Long = 0,
    val bufferedMs: Long = 0,
    val durationMs: Long = 0,
    val speed: Float = 1f,
    val repeat: Int = 0,
    val sleepAt: Long = 0,
    val paragraph: Int = -1,
    val error: String = "",
    val at: Long = System.currentTimeMillis(),
  ) {
    fun toMap(): WritableMap = Arguments.createMap().apply {
      putInt("index", index)
      putBoolean("playing", playing)
      putBoolean("buffering", buffering)
      putDouble("positionMs", positionMs.toDouble())
      putDouble("bufferedMs", bufferedMs.toDouble())
      putDouble("durationMs", durationMs.toDouble())
      putDouble("speed", Math.round(speed * 100) / 100.0)
      putInt("repeat", repeat)
      putDouble("sleepAt", sleepAt.toDouble())
      putInt("paragraph", paragraph)
      putDouble("at", at.toDouble())
      putString("error", error)
    }
  }

  companion object {
    const val NAME = NativePlayerSpec.NAME

    /** Sharp on the largest of the system's own players, and still a small file. */
    private const val ART_DOTS = 640
    private const val FRAME_MS = 16L
    private const val TRIES = 30
  }
}
