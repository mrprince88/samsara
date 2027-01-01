package org.samsara.app.downloads

import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.core.net.toUri
import androidx.documentfile.provider.DocumentFile
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.CopyOnWriteArraySet
import org.json.JSONObject

enum class Status { QUEUED, DOWNLOADING, PAUSED, COMPLETED, FAILED, REMOVED }

/** `request` is what JavaScript asked for, kept whole so it can be handed back unchanged. */
data class Download(
  val id: String,
  val request: JSONObject,
  val addedAt: Long,
  val status: Status = Status.QUEUED,
  val done: Long = 0,
  val total: Long = 0,
  val uri: String = "",
) {
  val url: String get() = request.getString("url")
  val title: String get() = request.getString("title")

  fun toJson(): JSONObject = JSONObject()
    .put("id", id)
    .put("request", request)
    .put("addedAt", addedAt)
    .put("status", status.name)
    .put("done", done)
    .put("total", total)
    .put("uri", uri)

  companion object {
    fun fromJson(json: JSONObject) = Download(
      id = json.getString("id"),
      request = json.getJSONObject("request"),
      addedAt = json.getLong("addedAt"),
      status = Status.valueOf(json.getString("status")),
      done = json.getLong("done"),
      total = json.getLong("total"),
      uri = json.getString("uri"),
    )
  }
}

/** The one list of downloads, shared by the service that fetches them and the module that shows them. */
class DownloadCenter private constructor(private val context: Context) {
  private val prefs = context.getSharedPreferences("downloads", Context.MODE_PRIVATE)
  private val entries = LinkedHashMap<String, Download>()
  val listeners = CopyOnWriteArraySet<(Download) -> Unit>()

  init {
    prefs.all.values
      .mapNotNull { runCatching { Download.fromJson(JSONObject(it as String)) }.getOrNull() }
      .sortedBy { it.addedAt }
      .forEach { entries[it.id] = it }
  }

  @Synchronized fun all(): List<Download> = entries.values.toList()
  @Synchronized operator fun get(id: String): Download? = entries[id]
  @Synchronized fun nextQueued(): Download? = entries.values.firstOrNull { it.status == Status.QUEUED }

  /** Downloads run one at a time, so anything still marked as running was cut off by the process ending. */
  fun restart() {
    all().filter { it.status == Status.DOWNLOADING }.forEach { update(it.copy(status = Status.QUEUED)) }
    if (nextQueued() != null) wake()
  }

  fun enqueue(request: JSONObject) {
    val id = request.getString("id")
    val known = this[id]
    val finished = known?.status == Status.COMPLETED && exists(known.uri)
    if (finished || known?.status == Status.QUEUED || known?.status == Status.DOWNLOADING) return
    val fresh = Download(id, request, known?.addedAt ?: System.currentTimeMillis())
    update(fresh.copy(done = partial(id).length()))
    wake()
  }

  fun pause(id: String) = change(id) { it.copy(status = Status.PAUSED) }

  fun resume(id: String) {
    change(id) { it.copy(status = Status.QUEUED) }
    wake()
  }

  fun remove(id: String) {
    val entry = synchronized(this) { entries.remove(id) } ?: return
    prefs.edit { remove(id) }
    partial(id).delete()
    if (entry.uri.isNotEmpty()) delete(entry.uri.toUri())
    listeners.forEach { it(entry.copy(status = Status.REMOVED)) }
  }

  private fun change(id: String, edit: (Download) -> Download) {
    this[id]?.let { update(edit(it)) }
  }

  fun update(entry: Download, persist: Boolean = true) {
    synchronized(this) { entries[entry.id] = entry }
    if (persist) prefs.edit { putString(entry.id, entry.toJson().toString()) }
    listeners.forEach { it(entry) }
  }

  private fun wake() = ContextCompat.startForegroundService(context, DownloadService.intent(context))

  /* ---- Files ---- */

  /** Fetched here first, so an interrupted download never leaves a broken book in the user's folder. */
  fun partial(id: String): File {
    val folder = File(context.filesDir, "partial").apply { mkdirs() }
    val hash = MessageDigest.getInstance("SHA-1").digest(id.toByteArray())
    return File(folder, hash.joinToString("") { "%02x".format(it) })
  }

  var folder: Uri?
    get() = context.getSharedPreferences("folder", Context.MODE_PRIVATE).getString("uri", null)?.toUri()
    set(value) = context.getSharedPreferences("folder", Context.MODE_PRIVATE).edit { putString("uri", value?.toString()) }

  fun folderName(): String =
    folder?.let { DocumentsContract.getTreeDocumentId(it).substringAfter(':').ifEmpty { "Storage" } }.orEmpty()

  /** Moves a finished download to creator/book/file and returns where it ended up. */
  fun publish(entry: Download): Uri {
    val source = partial(entry.id)
    val path = listOf("creator", "itemTitle").map { safeName(entry.request.optString(it).ifEmpty { "Unknown" }) }
    val name = safeName(entry.request.getString("fileName"))

    val tree = folder?.let { DocumentFile.fromTreeUri(context, it) }?.takeIf { it.canWrite() }
    if (tree != null) {
      val parent = path.fold(tree) { at, part ->
        at.findFile(part)?.takeIf { it.isDirectory } ?: at.createDirectory(part) ?: throw IOException("No folder $part")
      }
      parent.findFile(name)?.delete()
      val target = parent.createFile(mimeOf(name), name) ?: throw IOException("Can't create $name")
      context.contentResolver.openOutputStream(target.uri)!!.use { out -> source.inputStream().use { it.copyTo(out) } }
      source.delete()
      return target.uri
    }

    val parent = path.fold(File(context.getExternalFilesDir(null) ?: context.filesDir, "Books")) { at, part -> File(at, part) }
    parent.mkdirs()
    val target = File(parent, name)
    target.delete()
    if (!source.renameTo(target)) {
      source.copyTo(target, overwrite = true)
      source.delete()
    }
    return target.toUri()
  }

  /** Where a finished download is, if it's still there. */
  fun copyOf(id: String): Uri? = this[id]?.uri?.takeIf(::exists)?.toUri()

  fun exists(uri: String): Boolean = uri.isNotEmpty() && runCatching {
    context.contentResolver.openFileDescriptor(uri.toUri(), "r")!!.close()
  }.isSuccess

  private fun delete(uri: Uri) {
    if (uri.scheme == "file") uri.path?.let { File(it).delete() } else DocumentFile.fromSingleUri(context, uri)?.delete()
  }

  companion object {
    @Volatile private var instance: DownloadCenter? = null

    fun get(context: Context): DownloadCenter = instance ?: synchronized(this) {
      instance ?: DownloadCenter(context.applicationContext).also { instance = it }
    }

    private fun safeName(name: String) =
      name.replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "_").trim(' ', '.').take(120).ifEmpty { "Unknown" }

    private fun mimeOf(name: String) = when (name.substringAfterLast('.').lowercase()) {
      "pdf" -> "application/pdf"
      "epub" -> "application/epub+zip"
      "mp3" -> "audio/mpeg"
      "m4a" -> "audio/mp4"
      "ogg" -> "audio/ogg"
      "flac" -> "audio/flac"
      "wav" -> "audio/x-wav"
      else -> "application/octet-stream"
    }
  }
}
