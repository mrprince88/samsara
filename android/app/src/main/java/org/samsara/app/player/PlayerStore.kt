package org.samsara.app.player

import android.content.Context
import android.net.Uri
import android.os.Bundle
import androidx.core.content.edit
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import org.json.JSONArray
import org.json.JSONObject

/** What has to outlive the process: the queue, the place in it, and the place in every book. */
class PlayerStore(context: Context) {
  private val prefs = context.getSharedPreferences("player", Context.MODE_PRIVATE)

  var queueJson: String
    get() = prefs.getString("queue", "").orEmpty()
    set(value) = prefs.edit { putString("queue", value) }

  val index: Int get() = prefs.getInt("index", 0)
  val positionMs: Long get() = prefs.getLong("position", 0)

  var speed: Float
    get() = prefs.getFloat("speed", 1f)
    set(value) = prefs.edit { putFloat("speed", value) }

  fun savePlace(index: Int, item: MediaItem, positionMs: Long, durationMs: Long) = prefs.edit {
    putInt("index", index)
    putLong("position", positionMs)
    val itemId = item.mediaMetadata.extras?.getString(ITEM_ID) ?: return@edit
    putString("at:$itemId", "${item.mediaId}\n$positionMs\n$durationMs")
  }

  fun progressOf(itemId: String): String = prefs.getString("at:$itemId", "").orEmpty()

  fun forgetProgress(itemId: String) = prefs.edit { remove("at:$itemId") }

  fun clearQueue() = prefs.edit {
    remove("queue")
    remove("index")
    remove("position")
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

    private fun JSONObject.toMediaItem(): MediaItem {
      // Asked for out here, as a Bundle has a getString of its own.
      val itemId = getString("itemId")
      val online = optString("url")
      val metadata = MediaMetadata.Builder()
        .setTitle(getString("title"))
        .setArtist(optString("artist"))
        .setAlbumTitle(optString("album"))
        .setArtworkUri(Uri.parse(getString("cover")))
        .setExtras(Bundle().apply {
          putString(ITEM_ID, itemId)
          putString(ONLINE, online)
        })
        .build()
      val uri = Uri.parse(getString("uri"))
      return MediaItem.Builder()
        .setMediaId(getString("id"))
        .setUri(uri)
        // A session strips the playback URI from items sent to it; this copy survives the trip.
        .setRequestMetadata(MediaItem.RequestMetadata.Builder().setMediaUri(uri).build())
        .setMediaMetadata(metadata)
        .build()
    }
  }
}
