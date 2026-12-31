package org.samsara.app.player

import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.Timeline
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.CommandButton
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import org.samsara.app.MainActivity
import org.samsara.app.R

/** Owns playback. Everything else, including React Native, is a remote control for it. */
@OptIn(UnstableApi::class)
class PlayerService : MediaSessionService() {
  private lateinit var player: ExoPlayer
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
    player = ExoPlayer.Builder(this)
      .setAudioAttributes(attributes, true)
      .setHandleAudioBecomingNoisy(true)
      .setWakeMode(C.WAKE_MODE_NETWORK)
      .setMaxSeekToPreviousPositionMs(RESTART_AFTER_MS)
      .setSeekBackIncrementMs(SKIP_MS)
      .setSeekForwardIncrementMs(SKIP_MS)
      .build()
    player.playbackParameters = PlaybackParameters(store.speed)
    player.addListener(PlaceKeeper())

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
    player.release()
    super.onDestroy()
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
    if (!going) episode?.let(store::saveHeard)
  }

  private fun setSleepTimer(minutes: Double) {
    handler.removeCallbacks(sleep)
    val delay = (minutes * 60_000).toLong()
    val at = if (delay > 0) System.currentTimeMillis() + delay else 0
    if (delay > 0) handler.postDelayed(sleep, delay)
    session.setSessionExtras(Bundle().apply { putLong(SLEEP_AT, at) })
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

  private inner class PlaceKeeper : Player.Listener {
    override fun onIsPlayingChanged(isPlaying: Boolean) {
      handler.removeCallbacks(saveTick)
      if (isPlaying) handler.postDelayed(saveTick, SAVE_EVERY_MS) else savePlace()
    }

    override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) = savePlace()

    override fun onTimelineChanged(timeline: Timeline, reason: Int) {
      if (reason == Player.TIMELINE_CHANGE_REASON_PLAYLIST_CHANGED) showArt()
    }

    override fun onPlaybackParametersChanged(playbackParameters: PlaybackParameters) {
      store.speed = playbackParameters.speed
    }

    /** A downloaded track may have been deleted since it was queued. Carry on from the archive's copy. */
    override fun onPlayerError(error: PlaybackException) {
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
      if (playbackState != Player.STATE_ENDED) return
      // The book is finished: rest at its beginning, ready to start over.
      savePlace()
      val itemId = player.currentMediaItem?.mediaMetadata?.extras?.getString(PlayerStore.ITEM_ID)
      player.pause()
      player.seekTo(0, 0)
      itemId?.let(store::forgetProgress)
    }
  }

  private inner class Commands : MediaSession.Callback {
    override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo) =
      MediaSession.ConnectionResult.AcceptedResultBuilder(session)
        .setAvailableSessionCommands(
          MediaSession.ConnectionResult.DEFAULT_SESSION_COMMANDS.buildUpon().add(STOP).add(SLEEP).add(ART).build(),
        )
        .build()

    override fun onCustomCommand(
      session: MediaSession,
      controller: MediaSession.ControllerInfo,
      customCommand: SessionCommand,
      args: Bundle,
    ): ListenableFuture<SessionResult> {
      when (customCommand.customAction) {
        STOP.customAction -> stopEverything()
        SLEEP.customAction -> setSleepTimer(args.getDouble(MINUTES))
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
      mediaItems.map { it.buildUpon().setUri(it.requestMetadata.mediaUri).build() }.toMutableList(),
    )

    /** A headset button or the system's media card can restart a queue after the process has gone. */
    override fun onPlaybackResumption(
      mediaSession: MediaSession,
      controller: MediaSession.ControllerInfo,
      isForPlayback: Boolean,
    ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
      val items = store.mediaItems()
      if (items.isEmpty()) return Futures.immediateFailedFuture(IllegalStateException("Nothing to resume"))
      return Futures.immediateFuture(
        MediaSession.MediaItemsWithStartPosition(items, store.index.coerceIn(items.indices), store.positionMs),
      )
    }
  }

  companion object {
    val STOP = SessionCommand("samsara.STOP", Bundle.EMPTY)
    val SLEEP = SessionCommand("samsara.SLEEP", Bundle.EMPTY)
    val ART = SessionCommand("samsara.ART", Bundle.EMPTY)
    const val MINUTES = "minutes"
    const val PICTURE = "picture"
    const val SLEEP_AT = "sleepAt"

    private const val SAVE_EVERY_MS = 5_000L
    private const val RESTART_AFTER_MS = 5_000L
    private const val SKIP_MS = 10_000L

    @Volatile
    var running = false
      private set
  }
}
