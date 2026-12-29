package org.samsara.app.downloads

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import java.io.FileOutputStream
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import okhttp3.OkHttpClient
import okhttp3.Request
import org.samsara.app.MainActivity
import org.samsara.app.R

/** Works through the queue one file at a time, then stops itself. */
class DownloadService : Service() {
  private lateinit var center: DownloadCenter
  private lateinit var notifications: NotificationManager
  private var worker: Thread? = null

  private val client = OkHttpClient.Builder()
    .connectTimeout(30, TimeUnit.SECONDS)
    .readTimeout(2, TimeUnit.MINUTES)
    .build()

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    center = DownloadCenter.get(this)
    notifications = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) {
      notifications.createNotificationChannel(
        NotificationChannel(CHANNEL, getString(R.string.downloads_channel), NotificationManager.IMPORTANCE_LOW),
      )
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val type = if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC else 0
    ServiceCompat.startForeground(this, ONGOING, progressNotification(center.nextQueued()), type)
    intent?.getStringExtra(PAUSE)?.let(center::pause)
    synchronized(this) {
      if (worker == null) worker = thread(name = "downloads") { work() }
    }
    return START_NOT_STICKY
  }

  /** Android 15 limits how long this kind of service may run in the background. */
  override fun onTimeout(startId: Int, fgsType: Int) {
    center.all().filter { it.status == Status.DOWNLOADING || it.status == Status.QUEUED }.forEach { center.pause(it.id) }
    stopSelf()
  }

  private fun work() {
    while (true) {
      val next = synchronized(this) {
        center.nextQueued() ?: run {
          worker = null
          stopSelf()
          null
        }
      } ?: return
      fetchWithRetries(next)
    }
  }

  private fun fetchWithRetries(entry: Download) {
    center.update(entry.copy(status = Status.DOWNLOADING))
    for (attempt in 1..ATTEMPTS) {
      try {
        if (fetch(entry.id)) {
          val current = center[entry.id] ?: return
          val uri = center.publish(current)
          center.update(current.copy(status = Status.COMPLETED, done = current.total, uri = uri.toString()))
          notifications.notify(entry.id.hashCode(), finishedNotification(current))
        }
        return
      } catch (error: IOException) {
        val refused = error is RefusedException
        if (refused || attempt == ATTEMPTS) {
          center[entry.id]?.let { center.update(it.copy(status = Status.FAILED)) }
          return
        }
        Thread.sleep(1_000L shl attempt)
        if (!isWanted(entry.id)) return
      }
    }
  }

  private fun isWanted(id: String) = center[id]?.status == Status.DOWNLOADING

  /** Continues from whatever is already on disk. False means it was paused or removed on the way. */
  private fun fetch(id: String): Boolean {
    val url = center[id]?.url ?: return false
    val file = center.partial(id)
    val have = file.length()
    val request = Request.Builder().url(url)
    if (have > 0) request.header("Range", "bytes=$have-")

    client.newCall(request.build()).execute().use { response ->
      if (response.code == 416 && have > 0) return true
      if (response.code in 400..499) throw RefusedException(response.code)
      if (!response.isSuccessful) throw IOException("HTTP ${response.code}")
      val body = response.body ?: throw IOException("Empty answer")
      val resuming = response.code == 206
      var done = if (resuming) have else 0
      val total = body.contentLength().let { if (it > 0) it + done else 0 }

      FileOutputStream(file, resuming).use { out ->
        val source = body.byteStream()
        val buffer = ByteArray(128 * 1024)
        var reported = 0L
        while (true) {
          if (!isWanted(id)) return false
          val read = source.read(buffer)
          if (read < 0) break
          out.write(buffer, 0, read)
          done += read
          val now = System.currentTimeMillis()
          if (now - reported >= REPORT_EVERY_MS) {
            reported = now
            report(id, done, total)
          }
        }
      }
      if (total > 0 && done < total) throw IOException("Connection ended early")
      center[id]?.let { center.update(it.copy(done = done, total = done), persist = false) }
      return true
    }
  }

  private fun report(id: String, done: Long, total: Long) {
    val entry = center[id]?.takeIf { it.status == Status.DOWNLOADING }?.copy(done = done, total = total) ?: return
    center.update(entry, persist = false)
    notifications.notify(ONGOING, progressNotification(entry))
  }

  private fun openApp() = PendingIntent.getActivity(
    this,
    1,
    Intent(this, MainActivity::class.java),
    PendingIntent.FLAG_IMMUTABLE,
  )

  private fun progressNotification(entry: Download?): Notification {
    val builder = NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(R.drawable.ic_notification)
      .setContentTitle(entry?.title ?: getString(R.string.downloads_channel))
      .setContentIntent(openApp())
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setProgress(100, percent(entry), entry == null || entry.total == 0L)
    if (entry != null) {
      val pause = PendingIntent.getService(
        this,
        entry.id.hashCode(),
        intent(this).putExtra(PAUSE, entry.id),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
      )
      builder.addAction(0, getString(R.string.downloads_pause), pause)
    }
    return builder.build()
  }

  private fun finishedNotification(entry: Download) = NotificationCompat.Builder(this, CHANNEL)
    .setSmallIcon(R.drawable.ic_notification)
    .setContentTitle(entry.title)
    .setContentText(getString(R.string.downloads_done))
    .setContentIntent(openApp())
    .setAutoCancel(true)
    .build()

  private fun percent(entry: Download?) =
    if (entry == null || entry.total == 0L) 0 else (entry.done * 100 / entry.total).toInt()

  /** The server said no, so asking again won't help. */
  private class RefusedException(code: Int) : IOException("HTTP $code")

  companion object {
    private const val CHANNEL = "downloads"
    private const val PAUSE = "pause"
    private const val ONGOING = 41
    private const val ATTEMPTS = 4
    private const val REPORT_EVERY_MS = 500L

    fun intent(context: Context) = Intent(context, DownloadService::class.java)
  }
}
