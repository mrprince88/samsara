package org.samsara.app.player

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Process
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.Timeline
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.ResolvingDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.Renderer
import androidx.media3.exoplayer.RenderersFactory
import androidx.media3.exoplayer.audio.MediaCodecAudioRenderer
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector
import androidx.media3.exoplayer.source.ProgressiveMediaSource
import androidx.media3.extractor.ExtractorsFactory
import androidx.media3.extractor.flac.FlacExtractor
import androidx.media3.extractor.mp3.Mp3Extractor
import androidx.media3.extractor.mp4.Mp4Extractor
import androidx.media3.extractor.ogg.OggExtractor
import androidx.media3.extractor.text.SubtitleParser
import androidx.media3.extractor.ts.AdtsExtractor
import androidx.media3.extractor.wav.WavExtractor
import androidx.media3.session.CommandButton
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import org.samsara.app.MainActivity
import org.samsara.app.R
import org.samsara.app.downloads.DownloadCenter

/** Left to itself the player brings along what it needs for films as well, which nobody would ever see here. */
@OptIn(UnstableApi::class)
private fun hearing(context: Context) = RenderersFactory { handler, _, audio, _, _ ->
  arrayOf<Renderer>(MediaCodecAudioRenderer(context, MediaCodecSelector.DEFAULT, handler, audio))
}

/** What the archive's recordings come as: mp3, m4a and m4b, ogg and opus, flac, wav, and aac. */
@OptIn(UnstableApi::class)
private val FORMATS = ExtractorsFactory {
  arrayOf(
    Mp3Extractor(),
    Mp4Extractor(SubtitleParser.Factory.UNSUPPORTED),
    OggExtractor(),
    FlacExtractor(),
    WavExtractor(),
    AdtsExtractor(),
  )
}

/** Owns playback. Everything else, including React Native, is a remote control for it. */
@OptIn(UnstableApi::class)
class PlayerService : MediaSessionService() {
  /** The one that's on: for recordings, or for what's read aloud. */
  private lateinit var player: Player
  private lateinit var recordings: ExoPlayer

  /** Only there once something has been read aloud. */
  private var voice: VoicePlayer? = null
  private lateinit var session: MediaSession
  private lateinit var store: PlayerStore
  private val handler = Handler(Looper.getMainLooper())

  /** The episode that's on, and how far it had got when that was last looked at. */
  private var episode: PlayerStore.Heard? = null

  /** The picture of the cover that was drawn for an item. It may come before the item does. */
  private var art: Pair<String, Uri>? = null

  private val saveTick = object : Runnable {
    override fun run() {
      savePlace(going = true)
      handler.postDelayed(this, SAVE_EVERY_MS)
    }
  }

  private val sleep = Runnable {
    setSleepTimer(0.0)
    player.pause()
  }

  override fun onCreate() {
    super.onCreate()
    running = true
    store = PlayerStore(this)

    val attributes = AudioAttributes.Builder()
      .setUsage(C.USAGE_MEDIA)
      .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
      .build()
    // What has been downloaded since it was lined up is played from the phone, which may have no connection by now.
    val files = ResolvingDataSource.Factory(DefaultDataSource.Factory(this)) { asked ->
      asked.key?.let(DownloadCenter.get(this)::copyOf)?.let(asked::withUri) ?: asked
    }
    recordings = ExoPlayer.Builder(this, hearing(this), ProgressiveMediaSource.Factory(files, FORMATS))
      .setAudioAttributes(attributes, true)
      .setHandleAudioBecomingNoisy(true)
      .setWakeMode(C.WAKE_MODE_NETWORK)
      .setMaxSeekToPreviousPositionMs(RESTART_AFTER_MS)
      .setSeekBackIncrementMs(SKIP_MS)
      .setSeekForwardIncrementMs(SKIP_MS)
      .build()
    recordings.playbackParameters = PlaybackParameters(store.speed)
    recordings.addListener(PlaceKeeper(recordings))
    player = if (store.isAloud) voice() else recordings

    val openApp = PendingIntent.getActivity(
      this,
      0,
      Intent(Intent.ACTION_VIEW, Uri.parse("samsara://player"), this, MainActivity::class.java),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val stopButton = CommandButton.Builder(CommandButton.ICON_STOP)
      .setDisplayName(getString(R.string.player_stop))
      .setSessionCommand(STOP)
      .build()
    session = MediaSession.Builder(this, player)
      .setSessionActivity(openApp)
      .setMediaButtonPreferences(listOf(stopButton))
      .setCallback(Commands())
      .build()
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo) = session

  override fun onTaskRemoved(rootIntent: Intent?) {
    savePlace()
    pauseAllPlayersAndStopSelf()
  }

  override fun onDestroy() {
    running = false
    handler.removeCallbacksAndMessages(null)
    session.release()
    recordings.release()
    voice?.release()
    super.onDestroy()
  }

  private fun voice() = voice ?: VoicePlayer(this, store, ::showParagraph).also {
    it.playbackParameters = PlaybackParameters(store.voiceSpeed)
    it.addListener(PlaceKeeper(it))
    voice = it
  }

  /** Recordings are played, and texts are read aloud. Whichever does it, there's one session, and one queue. */
  private fun usePlayerFor(items: List<MediaItem>) {
    val next = if (PlayerStore.isAloud(items)) voice() else recordings
    if (next === player) return
    val last = player
    last.pause()
    last.stop()
    last.clearMediaItems()
    next.repeatMode = last.repeatMode
    player = next
    session.player = next
  }

  private fun tell(change: Bundle.() -> Unit) = session.setSessionExtras(Bundle(session.sessionExtras).apply(change))

  private fun showParagraph(paragraph: Int) {
    if (session.sessionExtras.getInt(PARAGRAPH, -1) != paragraph) tell { putInt(PARAGRAPH, paragraph) }
  }

  /** While an episode is `going`, how far it has got is only kept in mind. It's written down when it stops or makes way. */
  private fun savePlace(going: Boolean = false) {
    val item = player.currentMediaItem ?: return
    val duration = player.duration.takeIf { it != C.TIME_UNSET } ?: 0
    val position = player.currentPosition
    val before = episode
    val isEpisode = item.mediaMetadata.extras?.getBoolean(PlayerStore.EPISODE) == true
    // If the app was closed in the middle of another one, this place is all that's left of it.
    if (isEpisode) store.placeIn(item)?.takeIf { it.id != item.mediaId }?.let(store::saveHeard)
    store.savePlace(player.currentMediaItemIndex, item, position, duration)
    episode = if (isEpisode) PlayerStore.Heard(item.mediaId, position, duration) else null
    if (before != null && before.id != episode?.id) store.saveHeard(before)
    if (going) return
    episode?.let(store::saveHeard)
    if (isEpisode) tellEnded() else if (isClosing(item, position, duration)) finish(item)
  }

  private fun finish(item: MediaItem) {
    store.saveFinished(item)
    tellEnded()
  }

  /** The app hears of a pause before this has written down what has ended by it, so it's told to look again. */
  private fun tellEnded() = tell { putLong(ENDED_AT, System.currentTimeMillis()) }

  /** Whoever stops during the last words of a recording, which say who made it, has heard it all. */
  private fun isClosing(item: MediaItem, position: Long, duration: Long) =
    player.repeatMode == Player.REPEAT_MODE_OFF && !player.hasNextMediaItem() && !PlayerStore.isAloud(listOf(item)) &&
      duration > 4 * PlayerStore.CLOSING_MS && position >= duration - PlayerStore.CLOSING_MS

  private fun setSleepTimer(minutes: Double) {
    handler.removeCallbacks(sleep)
    val delay = (minutes * 60_000).toLong()
    val at = if (delay > 0) System.currentTimeMillis() + delay else 0
    if (delay > 0) handler.postDelayed(sleep, delay)
    tell { putLong(SLEEP_AT, at) }
  }

  /** Only what's told about the tracks changes, so they go on playing. */
  private fun showArt() {
    val (itemId, picture) = art ?: return
    val items = List(player.mediaItemCount, player::getMediaItemAt)
    val told = items.map {
      val about = it.mediaMetadata
      if (about.extras?.getString(PlayerStore.ITEM_ID) != itemId || about.artworkUri == picture) return@map it
      it.buildUpon().setMediaMetadata(about.buildUpon().setArtworkUri(picture).build()).build()
    }
    if (told != items) player.replaceMediaItems(0, items.size, told)
  }

  private fun stopEverything() {
    savePlace()
    setSleepTimer(0.0)
    player.stop()
    player.clearMediaItems()
    store.clearQueue()
  }

  private inner class PlaceKeeper(private val its: Player) : Player.Listener {
    override fun onIsPlayingChanged(isPlaying: Boolean) {
      if (its !== player) return
      handler.removeCallbacks(saveTick)
      if (isPlaying) handler.postDelayed(saveTick, SAVE_EVERY_MS) else savePlace()
    }

    override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
      if (its === player) savePlace()
    }

    override fun onTimelineChanged(timeline: Timeline, reason: Int) {
      if (its === player && reason == Player.TIMELINE_CHANGE_REASON_PLAYLIST_CHANGED) showArt()
    }

    override fun onPlaybackParametersChanged(playbackParameters: PlaybackParameters) {
      if (its === recordings) store.speed = playbackParameters.speed else store.voiceSpeed = playbackParameters.speed
    }

    /** A downloaded track may have been deleted since it was queued. Carry on from the archive's copy. */
    override fun onPlayerError(error: PlaybackException) {
      if (its !== recordings || its !== player) return
      val item = player.currentMediaItem ?: return
      val online = item.mediaMetadata.extras?.getString(PlayerStore.ONLINE).orEmpty()
      if (online.isEmpty() || item.localConfiguration?.uri?.scheme.orEmpty().startsWith("http")) return
      val index = player.currentMediaItemIndex
      val position = player.currentPosition
      player.replaceMediaItem(index, item.buildUpon().setUri(online).build())
      player.seekTo(index, position)
      player.prepare()
    }

    override fun onPlaybackStateChanged(playbackState: Int) {
      if (playbackState != Player.STATE_ENDED || its !== player || player.currentMediaItem == null) return
      // The book is finished: rest at its beginning, ready to start over.
      savePlace()
      player.currentMediaItem?.takeIf { episode == null }?.let(::finish)
      val itemId = player.currentMediaItem?.mediaMetadata?.extras?.getString(PlayerStore.ITEM_ID)
      player.pause()
      player.seekTo(0, 0)
      itemId?.let(store::forgetProgress)
    }
  }

  private inner class Commands : MediaSession.Callback {
    /**
     * Any app on the phone may ask for this: a watch, a car, a headset, or one that's up to something. They all may play,
     * pause and skip. What is played, and with which picture, only Samsara says, as it's opened with Samsara's own rights.
     */
    override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): MediaSession.ConnectionResult {
      val accepted = MediaSession.ConnectionResult.AcceptedResultBuilder(session)
      val commands = MediaSession.ConnectionResult.DEFAULT_SESSION_COMMANDS.buildUpon().add(STOP)
      if (controller.uid == Process.myUid()) return accepted
        .setAvailableSessionCommands(commands.add(SLEEP).add(ART).add(VOICE).build())
        .build()
      return accepted
        .setAvailableSessionCommands(commands.build())
        .setAvailablePlayerCommands(
          MediaSession.ConnectionResult.DEFAULT_PLAYER_COMMANDS.buildUpon()
            .removeAll(
              Player.COMMAND_SET_MEDIA_ITEM,
              Player.COMMAND_CHANGE_MEDIA_ITEMS,
              Player.COMMAND_SET_PLAYLIST_METADATA,
            )
            .build(),
        )
        .build()
    }

    override fun onCustomCommand(
      session: MediaSession,
      controller: MediaSession.ControllerInfo,
      customCommand: SessionCommand,
      args: Bundle,
    ): ListenableFuture<SessionResult> {
      when (customCommand.customAction) {
        STOP.customAction -> stopEverything()
        SLEEP.customAction -> setSleepTimer(args.getDouble(MINUTES))
        VOICE.customAction -> voice?.changeVoice()
        ART.customAction -> {
          art = args.getString(PlayerStore.ITEM_ID).orEmpty() to Uri.parse(args.getString(PICTURE))
          showArt()
        }
      }
      return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
    }

    override fun onAddMediaItems(
      mediaSession: MediaSession,
      controller: MediaSession.ControllerInfo,
      mediaItems: MutableList<MediaItem>,
    ): ListenableFuture<MutableList<MediaItem>> = Futures.immediateFuture(
      mediaItems.map { it.buildUpon().setUri(it.requestMetadata.mediaUri).setCustomCacheKey(it.mediaId).build() }.toMutableList(),
    )

    override fun onSetMediaItems(
      mediaSession: MediaSession,
      controller: MediaSession.ControllerInfo,
      mediaItems: MutableList<MediaItem>,
      startIndex: Int,
      startPositionMs: Long,
    ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
      usePlayerFor(mediaItems)
      return super.onSetMediaItems(mediaSession, controller, mediaItems, startIndex, startPositionMs)
    }

    /** A headset button or the system's media card can restart a queue after the process has gone. */
    override fun onPlaybackResumption(
      mediaSession: MediaSession,
      controller: MediaSession.ControllerInfo,
      isForPlayback: Boolean,
    ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
      val items = store.mediaItems()
      if (items.isEmpty()) return Futures.immediateFailedFuture(IllegalStateException("Nothing to resume"))
      usePlayerFor(items)
      return Futures.immediateFuture(
        MediaSession.MediaItemsWithStartPosition(items, store.index.coerceIn(items.indices), store.positionMs),
      )
    }
  }

  companion object {
    val STOP = SessionCommand("samsara.STOP", Bundle.EMPTY)
    val SLEEP = SessionCommand("samsara.SLEEP", Bundle.EMPTY)
    val ART = SessionCommand("samsara.ART", Bundle.EMPTY)
    val VOICE = SessionCommand("samsara.VOICE", Bundle.EMPTY)
    const val MINUTES = "minutes"
    const val PICTURE = "picture"
    const val SLEEP_AT = "sleepAt"

    /** Which paragraph is being read aloud, or -1. */
    const val PARAGRAPH = "paragraph"

    private const val ENDED_AT = "endedAt"
    private const val SAVE_EVERY_MS = 5_000L
    const val RESTART_AFTER_MS = 5_000L
    const val SKIP_MS = 10_000L

    @Volatile
    var running = false
      private set
  }
}
