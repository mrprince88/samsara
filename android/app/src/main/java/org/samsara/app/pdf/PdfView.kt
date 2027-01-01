package org.samsara.app.pdf

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.LruCache
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.widget.OverScroller
import androidx.core.content.res.ResourcesCompat
import java.util.concurrent.RejectedExecutionException
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import org.json.JSONArray
import org.samsara.app.R

/**
 * A continuous, zoomable book of pages: a PDF, or scans that arrive as they're reached.
 *
 * Pages are laid out at zoom 1 to fill the width. Each has one bitmap at that size, and scans have
 * a small one before that. Once a zoomed view comes to rest, the visible area is drawn again at full
 * sharpness on top.
 */
@SuppressLint("ViewConstructor")
class PdfView(context: Context) : View(context) {
  var onPage: ((page: Int, pages: Int) -> Unit)? = null
  var onFail: ((message: String) -> Unit)? = null

  private val density = resources.displayMetrics.density
  private val gap = 12 * density
  private val letters = ResourcesCompat.getFont(context, R.font.figtree)
  private val main = Handler(Looper.getMainLooper())

  private var source: Pages? = null
  private var opened = ""
  private var startPage = 1
  private var ratios = FloatArray(0)
  private var tops = FloatArray(0)
  private var contentHeight = 0f

  private var zoom = 1f
  private var offsetX = 0f
  private var offsetY = 0f
  private var currentPage = 0

  private val pages = object : LruCache<Int, Bitmap>((Runtime.getRuntime().maxMemory() / 6).toInt()) {
    override fun sizeOf(key: Int, value: Bitmap) = value.byteCount
  }

  /** Pages in few dots, shown until the whole one is there. */
  private val smalls = object : LruCache<Int, Bitmap>(SMALLS) {
    override fun sizeOf(key: Int, value: Bitmap) = value.byteCount
  }

  /** What's being fetched, whole and small. */
  private val wholeErrands = HashMap<Int, Errand>()
  private val smallErrands = HashMap<Int, Errand>()

  /** How often a page didn't come. After a few times it's left until it's asked for again. */
  private val missed = HashMap<Int, Int>()
  private val smallMissed = HashSet<Int>()

  /** When each page arrived, so that it can fade in. */
  private val arrived = HashMap<Int, Long>()

  /** The pages on screen when it was last decided what to fetch. */
  private var seen = IntRange.EMPTY

  /** And the ones just off it that there's room for. */
  private var neighbours = emptyList<Int>()
  private var sharp: Bitmap? = null
  private val sharpen = Runnable { renderSharp() }

  private val scroller = OverScroller(context)
  private var draggingHandle = false
  private var handleShownAt = 0L

  private val bitmapPaint = Paint(Paint.FILTER_BITMAP_FLAG)
  private val blank = Paint()
  private val note = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    typeface = letters
    textSize = 15 * density
    textAlign = Paint.Align.CENTER
  }
  private val handlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xE6303030.toInt() }
  private val handleText = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = Color.WHITE
    typeface = letters
    textSize = 13 * density
    textAlign = Paint.Align.CENTER
  }
  private val handleGrip = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = 0xFFB4B1AC.toInt()
    strokeWidth = 2 * density
    strokeCap = Paint.Cap.ROUND
  }
  private val rect = RectF()
  /** Amber, on paper of any colour. */
  private val litPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x80F0A02C.toInt() }

  /** Whether a page that isn't drawn yet is dark, as the rest of the app is. */
  var isDark = true
    set(value) {
      field = value
      blank.color = if (value) 0xFF242424.toInt() else 0xFFEBEAE7.toInt()
      note.color = if (value) 0xFFB4B1AC.toInt() else 0xFF66635E.toInt()
      invalidate()
    }

  init {
    isDark = true
  }

  /** Opens the PDF at `uri`, or the list of scans if there is one. */
  fun open(uri: String, scans: String, page: Int) {
    val wanted = scans.ifEmpty { uri }
    if (wanted == opened || wanted.isEmpty()) return
    opened = wanted
    startPage = page
    source?.close()
    forgetPages()
    val pages = try {
      if (scans.isEmpty()) PdfPages(context, uri) else ScannedPages(context, scans)
    } catch (error: Exception) {
      onFail?.invoke(error.message ?: CANT_OPEN)
      return
    }
    source = pages
    work(pages) {
      try {
        val sizes = pages.ratios()
        main.post {
          if (source !== pages) return@post
          ratios = sizes
          layoutPages()
          goToPage(startPage)
          showLit()
        }
      } catch (error: Exception) {
        main.post { if (source === pages) onFail?.invoke(error.message ?: CANT_OPEN) }
      }
    }
  }

  /** What's lit up on a page, each a part of its width and height. */
  private class Look(val id: Int, val page: Int, val boxes: List<RectF>)

  private var looking: Look? = null

  fun look(value: String) {
    val before = looking?.id
    val now = if (value.isEmpty()) null else JSONArray(value).let { look ->
      val boxes = look.getJSONArray(2)
      Look(look.getInt(0), look.getInt(1), List(boxes.length()) { i ->
        boxes.getJSONArray(i).let { RectF(it.at(0), it.at(1), it.at(2), it.at(3)) }
      })
    }
    looking = now
    if (now == null) return invalidate()
    if (now.id != before) {
      scroller.forceFinished(true)
      startPage = now.page
      goToPage(now.page)
    }
    showLit()
  }

  private fun JSONArray.at(i: Int) = getDouble(i).toFloat()

  /** Moves what's lit up into sight, if it isn't there. */
  private fun showLit() {
    invalidate()
    val (page, box) = looking?.let { look -> (look.page - 1) to (look.boxes.firstOrNull() ?: return) } ?: return
    if (page !in tops.indices) return
    val y = (tops[page] + box.top * ratios[page] * width) * zoom
    if (y - offsetY in 0f..height * 0.68f) return
    val to = (y - height * 0.3f).coerceIn(0f, maxY)
    scroller.startScroll(offsetX.toInt(), offsetY.toInt(), 0, (to - offsetY).toInt(), GLIDE_MS)
    postInvalidateOnAnimation()
  }

  private fun drawLit(canvas: Canvas, i: Int) {
    val look = looking?.takeIf { it.page - 1 == i } ?: return
    val edge = 3 * density
    for (box in look.boxes) {
      val (left, top) = rect.left + box.left * rect.width() to rect.top + box.top * rect.height()
      val (right, bottom) = rect.left + box.right * rect.width() to rect.top + box.bottom * rect.height()
      canvas.drawRoundRect(left - edge, top - edge, right + edge, bottom + edge, edge * 1.5f, edge * 1.5f, litPaint)
    }
  }

  fun close() {
    main.removeCallbacksAndMessages(null)
    source?.close()
    source = null
    forgetPages()
  }

  private fun forgetPages() {
    pages.evictAll()
    smalls.evictAll()
    (wholeErrands.values + smallErrands.values).forEach { it.callOff() }
    wholeErrands.clear()
    smallErrands.clear()
    missed.clear()
    smallMissed.clear()
    arrived.clear()
    seen = IntRange.EMPTY
    sharp = null
  }

  private fun work(on: Pages, task: () -> Unit) {
    try {
      on.workers.execute(task)
    } catch (_: RejectedExecutionException) {
      // The view has been closed; there is nothing left to draw for.
    }
  }

  /* ---- Layout ---- */

  private fun layoutPages() {
    if (width == 0) return
    tops = FloatArray(ratios.size)
    var y = 0f
    for (i in ratios.indices) {
      tops[i] = y
      y += ratios[i] * width + gap
    }
    contentHeight = max(0f, y - gap)
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    if (ratios.isEmpty() || w == oldw) return
    // The list of pages may be there before the view has a size.
    val page = if (currentPage > 0) currentPage else startPage
    pages.evictAll()
    seen = IntRange.EMPTY
    layoutPages()
    goToPage(page)
  }

  private fun goToPage(page: Int) {
    if (tops.isEmpty()) return
    val i = (page - 1).coerceIn(tops.indices)
    // A low, wide page goes to the middle of the screen. At its top, the next one would be the one that's read.
    val spare = height - ratios[i] * width * zoom
    offsetY = tops[i] * zoom - if (spare > height / 2f) spare / 2 else 0f
    moved()
  }

  private fun pageAt(y: Float): Int {
    var low = 0
    var high = tops.size - 1
    while (low < high) {
      val mid = (low + high + 1) / 2
      if (tops[mid] <= y) low = mid else high = mid - 1
    }
    return low
  }

  private val maxX get() = max(0f, width * (zoom - 1))
  private val maxY get() = max(0f, contentHeight * zoom - height)

  private fun moved() {
    offsetX = offsetX.coerceIn(0f, maxX)
    offsetY = offsetY.coerceIn(0f, maxY)
    sharp = null
    main.removeCallbacks(sharpen)
    if (zoom > 1.05f) main.postDelayed(sharpen, 150)
    if (tops.isNotEmpty()) {
      // The page under the middle of the screen is the one being read. A low one at either end never gets there.
      val page = when {
        offsetY <= 0 -> 1
        offsetY >= maxY -> tops.size
        else -> pageAt((offsetY + height / 2f) / zoom) + 1
      }
      if (page != currentPage) {
        currentPage = page
        onPage?.invoke(page, tops.size)
      }
    }
    invalidate()
  }

  /* ---- Drawing ---- */

  override fun onDraw(canvas: Canvas) {
    if (tops.isEmpty()) return
    // Views may draw past their edges, and a half-scrolled page would cover the title bar.
    canvas.clipRect(0, 0, width, height)
    val firstPage = pageAt(offsetY / zoom)
    val lastPage = pageAt((offsetY + height) / zoom)
    if (firstPage != seen.first || lastPage != seen.last) {
      seen = firstPage..lastPage
      // Coming back to a page that didn't load asks for it again.
      missed.keys.retainAll { it in seen }
      smallMissed.retainAll { it in seen }
      fetchPages()
    }
    for (i in seen) {
      placePage(i)
      val whole = pages[i]
      val small = smalls[i]
      val bitmap = whole ?: small
      if (bitmap == null) {
        drawBlank(canvas, i)
        continue
      }
      val age = System.currentTimeMillis() - (arrived[i] ?: 0)
      if (age < FADE_MS && animated) {
        if (whole != null && small != null) canvas.drawBitmap(small, null, rect, bitmapPaint) else drawBlank(canvas, i)
        bitmapPaint.alpha = (255 * age / FADE_MS).toInt()
        postInvalidateOnAnimation()
      }
      canvas.drawBitmap(bitmap, null, rect, bitmapPaint)
      bitmapPaint.alpha = 255
    }
    sharp?.let { canvas.drawBitmap(it, 0f, 0f, null) }
    looking?.let { look ->
      if (look.page - 1 in seen) {
        placePage(look.page - 1)
        drawLit(canvas, look.page - 1)
      }
    }
    drawHandle(canvas)
  }

  private fun placePage(i: Int) {
    val top = tops[i] * zoom - offsetY
    rect.set(-offsetX, top, width * zoom - offsetX, top + ratios[i] * width * zoom)
  }

  private val animated get() = Build.VERSION.SDK_INT < Build.VERSION_CODES.O || ValueAnimator.areAnimatorsEnabled()

  /** Stands in for a page on its way, breathing slowly so it's clear that something is happening. */
  private fun drawBlank(canvas: Canvas, i: Int) {
    val lost = isLost(i)
    blank.alpha = 255
    if (!lost && animated) {
      val wave = sin(System.currentTimeMillis() % BREATH_MS / BREATH_MS.toFloat() * 2 * PI).toFloat()
      blank.alpha = (205 + 50 * wave).toInt()
      postInvalidateOnAnimation()
    }
    canvas.drawRect(rect, blank)
    // It belongs to the page, so it moves with it.
    val words = if (lost) "Page ${i + 1} didn't load. Tap to try again." else "${i + 1}"
    canvas.drawText(words, width / 2f, rect.centerY(), note)
  }

  private fun isLost(i: Int) = (missed[i] ?: 0) >= TRIES

  /**
   * Sends for the pages that matter most now, as many as may be fetched at once. What's on screen comes first,
   * small versions before whole ones, so that there's something to see on every page within a moment.
   */
  private fun fetchPages() {
    val from = source ?: return
    if (seen.isEmpty() || width == 0) return
    val (first, last) = seen.first to seen.last
    val next = intArrayOf(last + 1, first - 1, last + 2, last + 3)
    neighbours = makeRoom(from, next)
    if (from.smallAtOnce > 0) {
      for (i in seen) fetchSmall(from, i)
      for (i in next) fetchSmall(from, i)
      for (i in last + 4..last + SMALLS_AHEAD) fetchSmall(from, i)
    }
    for (i in seen) fetchWhole(from, i)
    for (i in neighbours) fetchWhole(from, i)
  }

  /**
   * The pages of `next` there's room for besides the ones on screen. With any more, each page that came in would
   * push out one that's still needed, which would be fetched again and push out another, without end.
   */
  private fun makeRoom(from: Pages, next: IntArray): List<Int> {
    val bytes = { i: Int -> (width.toDouble() * width * ratios[i] * from.bytesPerDot).toInt() + width * 4 }
    val needed = seen.sumOf(bytes)
    if (pages.maxSize() < needed) pages.resize(needed)
    var room = pages.maxSize() - needed
    return next.filter { it in tops.indices }.takeWhile { i ->
      room -= bytes(i)
      room >= 0
    }
  }

  private fun fetchSmall(from: Pages, i: Int) {
    if (i !in tops.indices || pages[i] != null || smalls[i] != null) return
    if (i in smallErrands || i in smallMissed || smallErrands.size >= from.smallAtOnce) return
    fetch(from, i, smallErrands, { errand, w -> from.small(i, w, errand, 0) }) { bitmap ->
      if (bitmap == null) {
        smallMissed.add(i)
        return@fetch
      }
      smalls.put(i, bitmap)
      if (pages[i] == null) arrived[i] = System.currentTimeMillis()
    }
  }

  private fun fetchWhole(from: Pages, i: Int) {
    if (i !in tops.indices || pages[i] != null || i in wholeErrands || isLost(i)) return
    if (wholeErrands.size >= from.wholeAtOnce) {
      // A page scrolled past makes way for one that's being looked at.
      val far = wholeErrands.keys.filter { it < seen.first - 1 || it > seen.last + 1 }.maxByOrNull { abs(it - i) }
      if (i !in seen || far == null) return
      wholeErrands.remove(far)?.callOff()
    }
    val attempt = missed[i] ?: 0
    fetch(from, i, wholeErrands, { errand, w -> from.whole(i, w, errand, attempt) }) { bitmap ->
      if (bitmap == null) {
        missed[i] = attempt + 1
        return@fetch
      }
      // What's needed now counts as just used, so the page that has to go is one that isn't.
      for (needed in neighbours) pages[needed]
      for (needed in seen) pages[needed]
      pages.put(i, bitmap)
      missed.remove(i)
      arrived[i] = System.currentTimeMillis()
      smallErrands.remove(i)?.callOff()
    }
  }

  private fun fetch(
    from: Pages,
    i: Int,
    errands: HashMap<Int, Errand>,
    get: (Errand, Int) -> Bitmap?,
    done: (Bitmap?) -> Unit,
  ) {
    val errand = Errand()
    errands[i] = errand
    val w = width
    work(from) {
      val bitmap = if (errand.off) null else runCatching { get(errand, w) }.getOrNull()
      main.post {
        if (errands[i] !== errand) return@post
        errands.remove(i)
        // Turning the device while a page is on its way changes the size it's needed in.
        if (w == width) done(bitmap)
        fetchPages()
        invalidate()
      }
    }
  }

  private fun renderSharp() {
    if (width == 0 || height == 0 || tops.isEmpty()) return
    val from = source ?: return
    val (z, x, y) = Triple(zoom, offsetX, offsetY)
    val visible = pageAt(y / z)..pageAt((y + height) / z)
    val (w, h) = width to height
    work(from) {
      if (z != zoom || x != offsetX || y != offsetY) return@work
      val target = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
      val drawn = runCatching {
        for (i in visible) {
          val matrix = Matrix().apply {
            setScale(z, z)
            postTranslate(-x, tops[i] * z - y)
          }
          from.part(i, w, z, matrix, target)
        }
      }
      main.post {
        if (drawn.isSuccess && z == zoom && x == offsetX && y == offsetY) {
          sharp = target
          invalidate()
        }
      }
    }
  }

  /* ---- Scroll handle ---- */

  private val handleWidth = 52 * density
  private val handleHeight = 34 * density
  private val handleTop get() = if (maxY == 0f) 0f else offsetY / maxY * (height - handleHeight)

  private fun drawHandle(canvas: Canvas) {
    if (tops.size < 2) return
    val age = System.currentTimeMillis() - handleShownAt
    if (!draggingHandle && age > HANDLE_MS) return
    rect.set(width - handleWidth, handleTop, width + 12 * density, handleTop + handleHeight)
    canvas.drawRoundRect(rect, 12 * density, 12 * density, handlePaint)
    val (x, y) = width - handleWidth / 2 to rect.centerY()
    if (draggingHandle) {
      canvas.drawText("$currentPage", x, y + 5 * density, handleText)
    } else {
      // Two lines to take hold of. The bar at the top says which page it is.
      for (line in intArrayOf(-3, 3)) {
        canvas.drawLine(x - 8 * density, y + line * density, x + 8 * density, y + line * density, handleGrip)
      }
    }
    if (!draggingHandle) postInvalidateDelayed(HANDLE_MS - age + 16)
  }

  private fun touchesHandle(event: MotionEvent) =
    System.currentTimeMillis() - handleShownAt < HANDLE_MS &&
      event.x > width - handleWidth &&
      event.y in handleTop - gap..handleTop + handleHeight + gap

  private fun dragHandle(y: Float) {
    offsetY = ((y - handleHeight / 2) / (height - handleHeight)).coerceIn(0f, 1f) * maxY
    moved()
  }

  /* ---- Touch ---- */

  private fun zoomTo(target: Float, focusX: Float, focusY: Float) {
    val next = target.coerceIn(1f, MAX_ZOOM)
    val change = next / zoom
    offsetX = (offsetX + focusX) * change - focusX
    offsetY = (offsetY + focusY) * change - focusY
    zoom = next
    moved()
  }

  private val scales = ScaleGestureDetector(
    context,
    object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
      override fun onScale(detector: ScaleGestureDetector): Boolean {
        zoomTo(zoom * detector.scaleFactor, detector.focusX, detector.focusY)
        return true
      }
    },
  )

  private val gestures = GestureDetector(
    context,
    object : GestureDetector.SimpleOnGestureListener() {
      override fun onDown(e: MotionEvent): Boolean {
        scroller.forceFinished(true)
        return true
      }

      override fun onScroll(e1: MotionEvent?, e2: MotionEvent, distanceX: Float, distanceY: Float): Boolean {
        offsetX += distanceX
        offsetY += distanceY
        handleShownAt = System.currentTimeMillis()
        moved()
        return true
      }

      override fun onFling(e1: MotionEvent?, e2: MotionEvent, velocityX: Float, velocityY: Float): Boolean {
        scroller.fling(
          offsetX.toInt(), offsetY.toInt(), -velocityX.toInt(), -velocityY.toInt(),
          0, maxX.toInt(), 0, maxY.toInt(),
        )
        postInvalidateOnAnimation()
        return true
      }

      override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
        if (tops.isNotEmpty() && missed.remove(pageAt((offsetY + e.y) / zoom)) != null) {
          fetchPages()
          invalidate()
        }
        return true
      }

      override fun onDoubleTap(e: MotionEvent): Boolean {
        zoomTo(if (zoom > 1.5f) 1f else 2.5f, e.x, e.y)
        return true
      }
    },
  )

  override fun computeScroll() {
    if (!scroller.computeScrollOffset()) return
    offsetX = scroller.currX.toFloat()
    offsetY = scroller.currY.toFloat()
    handleShownAt = System.currentTimeMillis()
    moved()
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    parent?.requestDisallowInterceptTouchEvent(true)
    if (event.actionMasked == MotionEvent.ACTION_DOWN && touchesHandle(event)) draggingHandle = true
    if (draggingHandle) {
      dragHandle(event.y)
      if (event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL) {
        draggingHandle = false
        handleShownAt = System.currentTimeMillis()
      }
      return true
    }
    scales.onTouchEvent(event)
    if (!scales.isInProgress) gestures.onTouchEvent(event)
    return true
  }

  override fun canScrollVertically(direction: Int) = if (direction < 0) offsetY > 0 else offsetY < min(maxY, Float.MAX_VALUE)

  companion object {
    private const val MAX_ZOOM = 10f
    private const val HANDLE_MS = 1_500L
    private const val FADE_MS = 220L
    private const val GLIDE_MS = 280
    private const val BREATH_MS = 1_600L

    /** Room for about forty small pages, and how many of them to have ready below the one being read. */
    private const val SMALLS = 12 * 1024 * 1024
    private const val SMALLS_AHEAD = 8

    /** How often a page is asked for before it's said that it didn't load. */
    private const val TRIES = 2
    private const val CANT_OPEN = "This file can't be opened."
  }
}
