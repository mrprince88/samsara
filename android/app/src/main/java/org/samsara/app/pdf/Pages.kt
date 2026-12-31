package org.samsara.app.pdf

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.pdf.PdfRenderer
import androidx.core.net.toUri
import java.io.File
import java.io.IOException
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt
import okhttp3.Cache
import okhttp3.Call
import okhttp3.ConnectionPool
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray

/** A page on its way, which can be called off when nobody waits for it any more. */
class Errand {
  @Volatile
  var off = false
    private set
  private var call: Call? = null

  @Synchronized
  fun on(next: Call): Call {
    call = next
    if (off) next.cancel()
    return next
  }

  @Synchronized
  fun callOff() {
    off = true
    call?.cancel()
  }
}

/** A book's pages, wherever they are. What isn't a plain value is only used from the workers. */
interface Pages {
  val workers: ExecutorService

  /** How many whole pages to get at once, and how many small ones besides, if there are any. */
  val wholeAtOnce: Int
  val smallAtOnce: Int get() = 0

  /** What each dot of a whole page takes up in memory. */
  val bytesPerDot: Int

  /** Height divided by width, for each page. */
  fun ratios(): FloatArray

  /** The whole page, `width` dots across. `attempt` counts from 0. */
  fun whole(page: Int, width: Int, errand: Errand, attempt: Int): Bitmap

  /** The page in few dots, which is there much sooner. Null if it wouldn't be. */
  fun small(page: Int, width: Int, errand: Errand, attempt: Int): Bitmap? = null

  /** Draws a page enlarged by `matrix`, which takes a page `width` dots across as its start. */
  fun part(page: Int, width: Int, zoom: Float, matrix: Matrix, target: Bitmap)

  fun close()
}

/** A PDF on the device, drawn by the system. */
class PdfPages(private val context: Context, private val uri: String) : Pages {
  /** PdfRenderer allows one open page at a time. */
  override val workers: ExecutorService = Executors.newSingleThreadExecutor()
  override val wholeAtOnce = 1
  override val bytesPerDot = 4
  private var opened: PdfRenderer? = null

  private fun renderer() = opened
    ?: PdfRenderer(context.contentResolver.openFileDescriptor(uri.toUri(), "r")!!).also { opened = it }

  override fun ratios(): FloatArray = renderer().let { pdf ->
    FloatArray(pdf.pageCount) { i -> pdf.openPage(i).use { it.height.toFloat() / it.width } }
  }

  override fun whole(page: Int, width: Int, errand: Errand, attempt: Int): Bitmap = renderer().openPage(page).use {
    val height = (width * it.height.toFloat() / it.width).roundToInt().coerceAtLeast(1)
    Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also { target ->
      target.eraseColor(Color.WHITE)
      it.render(target, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
    }
  }

  override fun part(page: Int, width: Int, zoom: Float, matrix: Matrix, target: Bitmap) {
    renderer().openPage(page).use {
      val scale = width.toFloat() / it.width
      it.render(
        target, null, Matrix(matrix).apply { preScale(scale, scale) }, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY,
      )
    }
  }

  override fun close() {
    workers.execute {
      opened?.close()
      opened = null
    }
    workers.shutdown()
  }
}

/** Pages scanned by the Internet Archive, fetched one picture at a time as they're reached. */
class ScannedPages(context: Context, list: String) : Pages {
  private class Scan(val url: String, val width: Int, val height: Int)

  private val scans = JSONArray(list).let { all ->
    List(all.length()) { i -> all.getJSONArray(i).let { Scan(it.getString(0), it.getInt(1), it.getInt(2)) } }
  }
  private val client = clientFor(context)

  /** The archive keeps every book on two servers. What one can't give, the other may. */
  private val hosts = scans.map { it.url.toHttpUrl().host }.distinct()
  private val paint = Paint(Paint.FILTER_BITMAP_FLAG)

  /** The last page fetched for a close look, as moving around in it asks for it again and again. */
  private var close: Triple<Int, Int, Bitmap>? = null

  /** The view decides how much happens at once. */
  override val workers: ExecutorService = Executors.newCachedThreadPool()
  override val wholeAtOnce = 3
  override val smallAtOnce = 4
  override val bytesPerDot = 2

  override fun ratios() = FloatArray(scans.size) { scans[it].height.toFloat() / max(1, scans[it].width) }

  private fun fetch(scan: Scan, reduction: Int, errand: Errand, attempt: Int = 0): Bitmap {
    var address = addressOf(scan.url, reduction)
    // It may already be on its way.
    ahead[address]?.let { arriving -> runCatching { arriving.get(30, TimeUnit.SECONDS) } }
    if (attempt % 2 == 1 && hosts.size > 1) {
      val url = address.toHttpUrl()
      address = url.newBuilder().host(hosts.first { it != url.host }).build().toString()
    }
    val request = Request.Builder().url(address).build()
    val bytes = errand.on(client.newCall(request)).execute().use { response ->
      if (!response.isSuccessful) throw IOException("HTTP ${response.code}")
      response.body!!.bytes()
    }
    val options = BitmapFactory.Options().apply { inPreferredConfig = Bitmap.Config.RGB_565 }
    val picture = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options) ?: throw IOException("Not a picture")
    return framed(picture, scan)
  }

  /** A page that turns out to have another shape than the list said is put in the middle of one that has it. */
  private fun framed(picture: Bitmap, scan: Scan): Bitmap {
    val shape = scan.height.toFloat() / max(1, scan.width)
    val own = picture.height.toFloat() / picture.width
    if (abs(own - shape) <= shape * 0.04f) return picture
    val width = if (own > shape) (picture.height / shape).roundToInt() else picture.width
    val height = if (own > shape) picture.height else (picture.width * shape).roundToInt()
    val page = Bitmap.createBitmap(max(1, width), max(1, height), Bitmap.Config.RGB_565)
    Canvas(page).apply {
      drawColor(Color.WHITE)
      drawBitmap(picture, (width - picture.width) / 2f, (height - picture.height) / 2f, paint)
    }
    picture.recycle()
    return page
  }

  override fun small(page: Int, width: Int, errand: Errand, attempt: Int): Bitmap? {
    val scan = scans[page]
    val by = smallReduction(scan.width, width)
    return if (by == reduction(scan.width, width.toFloat())) null else fetch(scan, by, errand, attempt)
  }

  override fun whole(page: Int, width: Int, errand: Errand, attempt: Int): Bitmap {
    val scan = scans[page]
    // Half the memory of full colour, which on paper can't be told apart, so more pages stay ready.
    val picture = fetch(scan, reduction(scan.width, width.toFloat()), errand, attempt)
    if (picture.width <= width) return picture
    val height = (picture.height.toFloat() * width / picture.width).roundToInt().coerceAtLeast(1)
    return Bitmap.createScaledBitmap(picture, width, height, true).also { if (it !== picture) picture.recycle() }
  }

  override fun part(page: Int, width: Int, zoom: Float, matrix: Matrix, target: Bitmap) {
    val scan = scans[page]
    val by = reduction(scan.width, width * zoom)
    val picture = synchronized(this) { close?.takeIf { it.first == page && it.second == by }?.third }
      ?: fetch(scan, by, Errand()).also { synchronized(this) { close = Triple(page, by, it) } }
    val scale = width.toFloat() / picture.width
    Canvas(target).drawBitmap(picture, Matrix(matrix).apply { preScale(scale, scale) }, paint)
  }

  override fun close() {
    client.dispatcher.cancelAll()
    workers.shutdownNow()
    close = null
  }

  companion object {
    private var shared: OkHttpClient? = null

    /** The archive halves a picture as often as it's asked to. This is how often it can be, and still fill the width. */
    private fun reduction(scanWidth: Int, width: Float): Int {
      var by = 1
      while (by < 32 && scanWidth / (by * 2) >= width * 0.9f) by *= 2
      return by
    }

    /** A quarter of that each way: a tenth of the bytes, and far less work for the archive. */
    private fun smallReduction(scanWidth: Int, width: Int): Int {
      val whole = reduction(scanWidth, width.toFloat())
      var by = whole
      while (by < whole * 4 && scanWidth / (by * 2) >= LEAST_DOTS) by *= 2
      return by
    }

    /** Fewer dots across than this, and a page is only a smudge. */
    private const val LEAST_DOTS = 200

    private fun addressOf(url: String, reduction: Int) = "$url&scale=$reduction&rotate=0"

    private val ahead = ConcurrentHashMap<String, CompletableFuture<Unit>>()

    /** Puts a page among those already on the device, as it's shown when a book opens. Blocks until it's there. */
    fun readAhead(context: Context, url: String, scanWidth: Int, small: Boolean) {
      val width = context.resources.displayMetrics.widthPixels
      val by = if (small) smallReduction(scanWidth, width) else reduction(scanWidth, width.toFloat())
      val address = addressOf(url, by)
      val arriving = CompletableFuture<Unit>()
      if (ahead.putIfAbsent(address, arriving) != null) return
      try {
        clientFor(context).newCall(Request.Builder().url(address).build()).execute().use { it.body!!.bytes() }
      } catch (_: IOException) {
        // It's asked for again when it's needed.
      } finally {
        ahead.remove(address)
        arriving.complete(Unit)
      }
    }

    /** Pages already read stay on the device, for as long as Android has the room. */
    @Synchronized
    private fun clientFor(context: Context) = shared ?: OkHttpClient.Builder()
      .cache(Cache(File(context.cacheDir, "pages"), 250L * 1024 * 1024))
      .callTimeout(40, TimeUnit.SECONDS)
      // Greeting a server on the other side of the world takes a second, so the line is kept open.
      .connectionPool(ConnectionPool(8, 5, TimeUnit.MINUTES))
      .addNetworkInterceptor { chain ->
        // The archive lets a page be kept for an hour. A scan never changes, so a month is safe.
        chain.proceed(chain.request()).newBuilder()
          .removeHeader("Pragma")
          .header("Cache-Control", "private, max-age=2592000")
          .build()
      }
      .build()
      .also { shared = it }
  }
}
