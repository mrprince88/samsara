package org.samsara.app.player

import android.content.Context
import android.net.Uri
import android.os.Bundle
import androidx.core.content.edit
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

/** What has to outlive the process: the queue, the place in it, and the place in every book. */
class PlayerStore(context: Context) {
  private val prefs = context.getSharedPreferences("player", Context.MODE_PRIVATE)

  /** In a file of its own, as it grows with every episode and the other one is written every few seconds. */
  private val heard by lazy { context.getSharedPreferences("heard", Context.MODE_PRIVATE) }

  var queueJson: String
    get() = prefs.getString("queue", "").orEmpty()
    set(value) = prefs.edit { putString("queue", value) }

  val index: Int get() = prefs.getInt("index", 0)
  val positionMs: Long get() = prefs.getLong("position", 0)

  var speed: Float
    get() = prefs.getFloat("speed", 1f).coerceAtMost(FASTEST)
    set(value) = prefs.edit { putFloat("speed", value) }

  /** The phone's voice is slower or faster than people who read for others, so it has a speed of its own. */
  var voiceSpeed: Float
    get() = prefs.getFloat("voiceSpeed", 1f).coerceAtMost(FASTEST)
    set(value) = prefs.edit { putFloat("voiceSpeed", value) }

  /** The voice someone chose for a language, or nothing. */
  fun voiceFor(language: String): String = prefs.getString("voice/$language", "").orEmpty()

  fun setVoiceFor(language: String, name: String) = prefs.edit { putString("voice/$language", name) }

  /** What's being read aloud, for as long as it's in the queue. */
  private val wordsFile = File(context.filesDir, "aloud.json")
  var words: String
    get() = wordsFile.readText()
    set(value) = wordsFile.writeText(value)

  /** Whether the queue is read by the phone's voice. */
  val isAloud: Boolean get() = isAloud(mediaItems())

  fun savePlace(index: Int, item: MediaItem, positionMs: Long, durationMs: Long) = prefs.edit {
    putInt("index", index)
    putLong("position", positionMs)
    // Where someone is in a text is kept with the text.
    if (isAloud(listOf(item))) return@edit
    val itemId = item.mediaMetadata.extras?.getString(ITEM_ID) ?: return@edit
    putString("at:$itemId", "${item.mediaId}\n$positionMs\n$durationMs")
  }

  fun progressOf(itemId: String): String = prefs.getString("at:$itemId", "").orEmpty()

  fun forgetProgress(itemId: String) = prefs.edit { remove("at:$itemId") }

  /** How far an episode of a show has been heard. */
  class Heard(val id: String, val positionMs: Long, val durationMs: Long)

  /** The episode that was on last, of the show that `item` is from. */
  fun placeIn(item: MediaItem): Heard? {
    val (id, position, duration) = progressOf(item.mediaMetadata.extras?.getString(ITEM_ID).orEmpty()).split('\n')
      .takeIf { it.size == 3 } ?: return null
    return Heard(id, position.toLongOrNull() ?: 0, duration.toLongOrNull() ?: 0)
  }

  fun saveHeard(episode: Heard) {
    val ended = episode.durationMs > 0 && episode.positionMs >= episode.durationMs - CLOSING_MS
    // Only looked into.
    if (!ended && episode.positionMs < OPENING_MS) return
    val at = if (ended) TO_THE_END else episode.positionMs
    if (heard.getLong(episode.id, 0) != at) heard.edit { putLong(episode.id, at) }
  }

  fun heardIn(itemId: String): String =
    heard.all.entries.filter { it.key.startsWith("$itemId/") }.joinToString("\n") { "${it.key}\t${it.value}" }

  /** What was played to its end is kept until the app asks for it. It may not be there when that happens. */
  fun saveFinished(item: MediaItem) {
    val itemId = item.mediaMetadata.extras?.getString(ITEM_ID) ?: return
    prefs.edit { putStringSet("finished", finished + itemId) }
  }

  private val finished get() = prefs.getStringSet("finished", null).orEmpty()

  fun takeFinished(): String {
    val ids = finished.joinToString("\n")
    if (ids.isNotEmpty()) prefs.edit { remove("finished") }
    return ids
  }

  fun clearQueue() {
    prefs.edit {
      remove("queue")
      remove("index")
      remove("position")
    }
    wordsFile.delete()
  }

  fun mediaItems(json: String = queueJson): List<MediaItem> {
    if (json.isEmpty()) return emptyList()
    val tracks: JSONArray = JSONObject(json).getJSONArray("tracks")
    return List(tracks.length()) { tracks.getJSONObject(it).toMediaItem() }
  }

  companion object {
    const val ITEM_ID = "itemId"

    /** Where a track can be streamed from, for when its download has been deleted. */
    const val ONLINE = "online"

    /** Whether a track is an episode, which is marked when it has been heard. */
    const val EPISODE = "episode"

    /** Which paragraphs a track is made of, for one that's read aloud, and how long that should take. */
    const val FROM = "from"
    const val TO = "to"
    const val SECONDS = "seconds"

    fun isAloud(items: List<MediaItem>) = items.firstOrNull()?.mediaMetadata?.extras?.containsKey(TO) == true

    /** It could once be set faster than this. */
    private const val FASTEST = 2f
    private const val TO_THE_END = -1L
    private const val OPENING_MS = 10_000L
    const val CLOSING_MS = 30_000L

    private fun JSONObject.toMediaItem(): MediaItem {
      // Asked for out here, as a Bundle has a getString of its own.
      val itemId = getString("itemId")
      val online = optString("url")
      val episode = optBoolean("episode")
      val aloud = optJSONObject("aloud")
      val seconds = optDouble("seconds", 0.0)
      val metadata = MediaMetadata.Builder()
        .setTitle(getString("title"))
        .setArtist(optString("artist"))
        .setAlbumTitle(optString("album"))
        // A cover the app draws has none until there's a picture of it.
        .setArtworkUri(optString("art", getString("cover")).takeIf { it.isNotEmpty() }?.let(Uri::parse))
        .setExtras(Bundle().apply {
          putString(ITEM_ID, itemId)
          putString(ONLINE, online)
          putBoolean(EPISODE, episode)
          if (aloud != null) {
            putInt(FROM, aloud.getInt("from"))
            putInt(TO, aloud.getInt("to"))
            putDouble(SECONDS, seconds)
          }
        })
        .build()
      val uri = Uri.parse(getString("uri"))
      return MediaItem.Builder()
        .setMediaId(getString("id"))
        .setUri(uri)
        .setCustomCacheKey(getString("id"))
        // A session strips the playback URI from items sent to it; this copy survives the trip.
        .setRequestMetadata(MediaItem.RequestMetadata.Builder().setMediaUri(uri).build())
        .setMediaMetadata(metadata)
        .build()
    }
  }
}
