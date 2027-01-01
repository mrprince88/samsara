package org.samsara.app.device

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.speech.RecognizerIntent
import android.text.format.DateFormat
import androidx.core.app.NotificationManagerCompat
import androidx.core.graphics.toColorInt
import androidx.core.net.toUri
import androidx.palette.graphics.Palette
import com.facebook.datasource.DataSources
import com.facebook.drawee.backends.pipeline.Fresco
import com.facebook.imagepipeline.image.CloseableBitmap
import com.facebook.imagepipeline.request.ImageRequestBuilder
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.UiThreadUtil
import java.io.File
import java.io.FilterInputStream
import java.io.IOException
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.security.MessageDigest
import java.util.Date
import java.util.concurrent.Executors
import java.util.zip.GZIPInputStream
import java.util.zip.ZipInputStream
import okhttp3.OkHttpClient
import okhttp3.Request
import org.samsara.app.page.Washes
import org.samsara.app.page.letterAt
import org.samsara.app.pdf.ScannedPages
import org.samsara.app.specs.NativeDeviceSpec
import org.json.JSONArray
import org.json.JSONObject

class DeviceModule(private val context: ReactApplicationContext) : NativeDeviceSpec(context) {
  private val background = Executors.newFixedThreadPool(2)
  /** Books may take a minute to arrive, and mustn't hold up covers meanwhile. */
  private val books = Executors.newCachedThreadPool()

  /** The archive can take half a minute over a page, which mustn't hold up anything else. */
  private val fetching = Executors.newFixedThreadPool(4)
  private val client by lazy { OkHttpClient() }
  private var listening: Promise? = null
  private var choosing: Promise? = null

  private val onAnswer = object : BaseActivityEventListener() {
    override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
      when (requestCode) {
        LISTEN -> {
          listening?.resolve(data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull().orEmpty())
          listening = null
        }
        CHOOSE -> {
          choosing?.resolve(data?.data?.takeIf { resultCode == Activity.RESULT_OK }?.let { sayFolder(context, it) }.orEmpty())
          choosing = null
        }
      }
    }
  }

  override fun initialize() {
    super.initialize()
    context.addActivityEventListener(onAnswer)
    Washes.register(context)
  }

  override fun invalidate() {
    context.removeActivityEventListener(onAnswer)
    background.shutdown()
    books.shutdown()
    fetching.shutdown()
    super.invalidate()
  }

  override fun clockAt(at: Double): String = DateFormat.getTimeFormat(context).format(Date(at.toLong()))

  override fun notificationsEnabled(): Boolean = NotificationManagerCompat.from(context).areNotificationsEnabled()

  override fun openNotificationSettings() {
    val intent = if (Build.VERSION.SDK_INT >= 26) {
      Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
    } else {
      Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
    }
    context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  }

  override fun copyText(text: String) {
    context.getSystemService(ClipboardManager::class.java)?.setPrimaryClip(ClipData.newPlainText("Samsara", text))
  }

  override fun listen(promise: Promise) {
    val activity = context.currentActivity ?: return promise.resolve("")
    listening?.resolve("")
    listening = promise
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
    try {
      activity.startActivityForResult(intent, LISTEN)
    } catch (error: ActivityNotFoundException) {
      listening = null
      promise.reject("no_recogniser", "This device has no speech recogniser.", error)
    }
  }

  override fun chooseFolder(promise: Promise) {
    val activity = context.currentActivity ?: return promise.resolve("")
    choosing?.resolve("")
    choosing = promise
    try {
      activity.startActivityForResult(chooseFolderIntent(), CHOOSE)
    } catch (error: ActivityNotFoundException) {
      choosing = null
      promise.reject("no_picker", "This device has no folder picker.", error)
    }
  }

  override fun saveTexts(folder: String, files: String, replace: Boolean, promise: Promise) = background.execute {
    try {
      promise.resolve(JSONArray(saveTexts(context.contentResolver, folder.toUri(), JSONArray(files), replace)).toString())
    } catch (error: Exception) {
      promise.reject("not_saved", "The files couldn't be saved.", error)
    }
  }

  override fun readAsset(path: String): String = context.assets.open(path).bufferedReader().use { it.readText() }

  override fun coverColors(url: String, promise: Promise) = background.execute {
    promise.resolve(runCatching { lookAt(url) }.getOrDefault(""))
  }

  override fun pictureFrame(url: String, promise: Promise) = background.execute {
    val placed = runCatching { look(url) { frameOf(it)?.plus(0f) ?: listOf(0f, 0f, 0f, 0f, sceneOf(it)) } }.getOrNull()
    promise.resolve(Arguments.fromList(placed.orEmpty().map { it.toDouble() }))
  }

  /** Has a look at a picture, which the screen has often loaded already. */
  private fun <T> look(url: String, at: (Bitmap) -> T): T? {
    val request = ImageRequestBuilder.newBuilderWithSource(url.toUri()).build()
    val picture = DataSources.waitForFinalResult(Fresco.getImagePipeline().fetchDecodedImage(request, null))
    return picture?.use { (it.get() as? CloseableBitmap)?.underlyingBitmap?.let(at) }
  }

  override fun isDrawing(url: String, promise: Promise) = background.execute {
    promise.resolve(runCatching { isInkOnPaper(url) }.getOrDefault(false))
  }

  /** A drawing in ink leaves most of its paper white. A photograph is full of greys, and a painting of colours. */
  private fun isInkOnPaper(url: String): Boolean {
    val request = ImageRequestBuilder.newBuilderWithSource(url.toUri()).build()
    val picture = DataSources.waitForFinalResult(Fresco.getImagePipeline().fetchDecodedImage(request, null)) ?: return false
    return picture.use { reference ->
      val bitmap = (reference.get() as? CloseableBitmap)?.underlyingBitmap ?: return false
      var paper = 0
      var coloured = 0
      var grey = 0
      for (y in 0 until SAMPLES) for (x in 0 until SAMPLES) {
        val dot = bitmap.getPixel(
          (x + 0.5f).times(bitmap.width).div(SAMPLES).toInt(),
          (y + 0.5f).times(bitmap.height).div(SAMPLES).toInt(),
        )
        // Where nothing was drawn, the page shows through.
        val clear = 255 - Color.alpha(dot)
        val (r, g, b) = Triple(Color.red(dot), Color.green(dot), Color.blue(dot)).toList().map { it * (255 - clear) / 255 + clear }
        val most = maxOf(r, g, b)
        val least = minOf(r, g, b)
        // Old paper is yellow all over; that isn't a colour in the picture.
        if (most - least > 60) coloured++
        if (least > 195) paper++ else if (most > 90) grey++
      }
      val all = (SAMPLES * SAMPLES).toFloat()
      coloured / all < 0.04f && paper / all > 0.6f && grey / all < 0.3f
    }
  }

  /** Goes through the pictures the screen has already loaded, so nothing is fetched twice. */
  private fun lookAt(url: String): String {
    val request = ImageRequestBuilder.newBuilderWithSource(url.toUri()).build()
    val picture = DataSources.waitForFinalResult(Fresco.getImagePipeline().fetchDecodedImage(request, null)) ?: return ""
    val small = picture.use { reference ->
      val bitmap = (reference.get() as? CloseableBitmap)?.underlyingBitmap ?: return ""
      if (isPlain(bitmap)) return PLAIN
      val by = maxOf(1f, maxOf(bitmap.width, bitmap.height) / 128f)
      // A copy, as the picture itself may be let go of at any time.
      Bitmap.createBitmap((bitmap.width / by).toInt().coerceAtLeast(1), (bitmap.height / by).toInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
        .also { Canvas(it).drawBitmap(bitmap, null, Rect(0, 0, it.width, it.height), Paint(Paint.FILTER_BITMAP_FLAG)) }
    }
    // Palette leaves out near-black, near-white and skin tones unless told not to; a cover may be made of them.
    val palette = Palette.from(small).maximumColorCount(32).clearFilters().generate()
    small.recycle()
    return palette.swatches.joinToString(" ") { "#%06x:%d".format(it.rgb and 0xFFFFFF, it.population) }
  }

  /**
   * True when there is nothing on a cover to see. About one book in six at the archive has the picture of a sound
   * wave, a bare title page, or the archive's own sign for a missing cover.
   */
  private fun isPlain(bitmap: Bitmap): Boolean {
    val (w, h) = bitmap.width to bitmap.height
    var white = 0
    var colourless = 0
    val shades = IntArray(16 * 16 * 16)
    for (y in 0 until SAMPLES) for (x in 0 until SAMPLES) {
      val dot = bitmap.getPixel((x + 0.5f).times(w).div(SAMPLES).toInt(), (y + 0.5f).times(h).div(SAMPLES).toInt())
      val (r, g, b) = Triple(Color.red(dot), Color.green(dot), Color.blue(dot))
      val spread = maxOf(r, g, b) - minOf(r, g, b)
      if (spread < 14) colourless++
      if (spread < 14 && r + g + b > 232 * 3) white++
      shades[(r shr 4 shl 8) or (g shr 4 shl 4) or (b shr 4)]++
    }
    val all = (SAMPLES * SAMPLES).toFloat()
    val flat = shades.max() / all
    val isWave = w > h * 2.2f && colourless / all >= 0.95f
    val isBare = colourless / all >= 0.93f && (white / all >= 0.8f || flat >= 0.85f)
    val isText = h > w * 1.2f && colourless / all >= 0.97f && white / all >= 0.6f
    return isWave || isBare || isText
  }

  override fun openInBrowser(url: String, color: String, dark: Boolean): Boolean =
    openInBrowser(context.currentActivity ?: context, url.toUri(), color.toColorInt(), dark)

  override fun quietPage(view: Double, hosts: ReadableArray, promise: Promise) {
    val quiet = (0 until hosts.size()).mapNotNull(hosts::getString).toSet()
    UiThreadUtil.runOnUiThread { keepQuiet(context, view.toInt(), quiet) { promise.resolve(it) } }
  }

  override fun letterAt(view: Double, x: Double, y: Double, promise: Promise) {
    UiThreadUtil.runOnUiThread { promise.resolve(Arguments.fromList(letterAt(context, view.toInt(), x, y))) }
  }

  override fun readAhead(url: String, width: Double, small: Boolean) =
    fetching.execute { ScannedPages.readAhead(context, url, width.toInt(), small) }

  override fun pdfText(uri: String, page: Double, promise: Promise) = background.execute {
    try {
      PdfRenderer(context.contentResolver.openFileDescriptor(uri.toUri(), "r")!!).use { pdf ->
        val said = { index: Int ->
          if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) null
          else pdf.openPage(index).use { open -> open.textContents.joinToString("\n") { it.text } }
        }
        val answer = JSONObject().put("pages", pdf.pageCount)
        if (page > 0) answer.put("text", said(page.toInt() - 1) ?: JSONObject.NULL)
        else answer.put("texts", if (said(0) == null) JSONObject.NULL else JSONArray(List(pdf.pageCount, said)))
        promise.resolve(answer.toString())
      }
    } catch (error: Exception) {
      promise.reject("pdf", error)
    }
  }

  override fun findInPdf(uri: String, page: Double, words: String, promise: Promise) = background.execute {
    try {
      val boxes = JSONArray()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
        PdfRenderer(context.contentResolver.openFileDescriptor(uri.toUri(), "r")!!).use { pdf ->
          pdf.openPage(page.toInt() - 1).use { open ->
            val (across, down) = open.width.toDouble() to open.height.toDouble()
            for (box in open.searchText(words).flatMap { it.bounds }) {
              boxes.put(JSONArray(listOf(box.left / across, box.top / down, box.right / across, box.bottom / down)))
            }
          }
        }
      }
      promise.resolve(boxes.toString())
    } catch (error: Exception) {
      promise.reject("pdf", error)
    }
  }

  override fun unpackEpub(uri: String, promise: Promise) = books.execute {
    try {
      promise.resolve(unpack(uri))
    } catch (error: Exception) {
      promise.reject("unreadable", "This book can't be opened.", error)
    }
  }

  override fun readText(uri: String, most: Double, promise: Promise) = books.execute {
    try {
      val online = uri.startsWith("https://")
      val kept = File(context.cacheDir, "epub/${nameFor(uri)}.txt")
      val bytes = when {
        !online -> (context.contentResolver.openInputStream(uri.toUri()) ?: throw IOException("Can't open $uri")).use { it.readBytes() }
        kept.exists() -> kept.readBytes()
        most > 0 -> beginning(uri, most.toInt())
        else -> download(uri).use { unpacked(uri, it) }.also {
          kept.parentFile?.mkdirs()
          // Named last, so a book cut off half-way is never taken for a whole one.
          val part = File.createTempFile("book", null, kept.parentFile)
          part.writeBytes(it)
          part.renameTo(kept)
        }
      }
      promise.resolve(decode(bytes))
    } catch (error: Exception) {
      promise.reject("unreadable", "This book can't be opened.", error)
    }
  }

  private fun unpacked(uri: String, input: InputStream): ByteArray = when {
    uri.endsWith(".gz") -> Limited(GZIPInputStream(input), MOST_TEXT).readBytes()
    uri.endsWith("_djvu.xml") -> wordsOf(input.bufferedReader()).toByteArray()
    else -> Limited(input, MOST_TEXT).readBytes()
  }

  /** The start of a file, up to the end of a line so that no letter is cut in half. */
  private fun beginning(url: String, most: Int): ByteArray {
    // Asked for as it is: a server that compresses as it sends would ignore the range.
    val request = Request.Builder().url(url).header("Range", "bytes=0-${most - 1}").header("Accept-Encoding", "identity")
    val bytes = client.newCall(request.build()).execute().use {
      if (!it.isSuccessful) throw IOException("HTTP ${it.code}")
      it.body!!.source().run {
        request(most.toLong())
        readByteArray(minOf(most.toLong(), buffer.size))
      }
    }
    return if (bytes.size < most) bytes else bytes.copyOf(bytes.lastIndexOf('\n'.code.toByte()) + 1)
  }

  /** Old books rarely say how they were saved. What isn't valid UTF-8 comes from Windows, or looks just like it. */
  private fun decode(bytes: ByteArray): String = try {
    Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString().removePrefix("\uFEFF")
  } catch (_: CharacterCodingException) {
    String(bytes, charset("windows-1252"))
  }

  /** The archive moves books between servers. The part after "items" stays the same. */
  private fun nameFor(uri: String) = MessageDigest.getInstance("SHA-1")
    .digest(uri.substringAfter("/items/").toByteArray()).joinToString("") { "%02x".format(it) }

  /** Text comes back to be parsed; pictures stay on disk, where the reader can show them. */
  private fun unpack(uri: String): String {
    val online = uri.startsWith("https://")
    val hash = nameFor(uri)
    val dir = File(context.cacheDir, "epub/$hash")
    // Written last, so a book cut off half-way is never taken for a whole one.
    val ready = File(dir, "$hash.json")
    if (online && ready.exists()) return ready.readText()
    dir.deleteRecursively()
    dir.mkdirs()
    val input = if (online) download(uri)
    else context.contentResolver.openInputStream(uri.toUri()) ?: throw IOException("Can't open $uri")
    val texts = try {
      unzip(input, dir)
    } catch (error: Exception) {
      dir.deleteRecursively()
      throw error
    }
    val book = JSONObject().put("dir", dir.toUri().toString().trimEnd('/')).put("texts", texts).toString()
    if (online) ready.writeText(book)
    return book
  }

  /** Puts the pictures of a book in a folder, and returns its texts. */
  private fun unzip(input: InputStream, dir: File): JSONObject {
    val texts = JSONObject()
    ZipInputStream(input.buffered()).use { zip ->
      val words = Limited(zip, MOST_TEXT)
      val pictures = Limited(zip, MOST_PICTURES)
      while (true) {
        val entry = zip.nextEntry ?: break
        if (entry.isDirectory) continue
        when (entry.name.substringAfterLast('.').lowercase()) {
          "xml", "opf", "ncx", "xhtml", "html", "htm" -> texts.put(entry.name, words.readBytes().toString(Charsets.UTF_8))
          "jpg", "jpeg", "png", "gif", "webp" -> {
            val target = File(dir, entry.name)
            if (!target.canonicalPath.startsWith(dir.canonicalPath + File.separator)) {
              throw IOException("The book holds a file that points outside itself")
            }
            target.parentFile?.mkdirs()
            target.outputStream().use { pictures.copyTo(it) }
          }
        }
      }
    }
    return texts
  }

  /** Unpacked as it arrives, so nothing waits for the whole file. */
  private fun download(url: String): InputStream {
    val response = client.newCall(Request.Builder().url(url).build()).execute()
    if (!response.isSuccessful) {
      response.close()
      throw IOException("HTTP ${response.code}")
    }
    val body = response.body!!
    return Counted(body.byteStream(), url, maxOf(body.contentLength(), 0))
  }

  /** Says how much of a book has arrived, but not more often than anyone can read. */
  private inner class Counted(input: InputStream, private val url: String, private val total: Long) : FilterInputStream(input) {
    private var done = 0L
    private var said = 0L

    override fun read(): Int = super.read().also { if (it >= 0) count(1) }

    override fun read(into: ByteArray, from: Int, most: Int): Int = super.read(into, from, most).also { if (it > 0) count(it) }

    private fun count(more: Int) {
      done += more
      val now = SystemClock.uptimeMillis()
      if (now - said < 250) return
      said = now
      emitOnArriving(Arguments.createMap().apply {
        putString("uri", url)
        putDouble("done", done.toDouble())
        putDouble("total", total.toDouble())
      })
    }
  }

  companion object {
    private const val PLAIN = "plain"

    /** The longest books have a tenth of this. */
    private const val MOST_TEXT = 64L * 1024 * 1024
    private const val MOST_PICTURES = 1024L * 1024 * 1024

    /** Dots looked at across a cover, and down it. */
    private const val SAMPLES = 64
    const val NAME = NativeDeviceSpec.NAME
    private const val LISTEN = 7302
    private const val CHOOSE = 7303
  }
}
