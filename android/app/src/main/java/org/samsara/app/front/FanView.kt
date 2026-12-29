package org.samsara.app.front

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.view.View
import com.facebook.react.uimanager.PixelUtil.dpToPx
import com.facebook.react.views.view.ReactViewGroup
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.tan

/**
 * A hand of books: the front one whole, the ones that went by behind it on its left and the ones to come on its right.
 *
 * On the way from one book to the next, the edge between the two goes along with the finger, from one side of the front
 * book to the other. So each book only ever moves one way, and none of them jumps to the front.
 */
class FanView(context: Context) : ReactViewGroup(context) {
  /** How many books went by. */
  var turn = 0f
    set(value) {
      if (field == value) return
      field = value
      invalidate()
    }

  /** How far out the first and the second book on either side are. */
  var near = 0f
  var far = 0f
  var round = 0f
  var shade = 0
  var shadow = 0

  private val order = ArrayList<Int>()
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
  private val box = RectF()
  private val path = Path()
  private var blurred: Bitmap? = null

  override fun dispatchDraw(canvas: Canvas) {
    // Before the first and after the last there's nothing to turn to, so the whole hand gives way.
    val turn = turn.coerceIn(0f, (childCount - 1).coerceAtLeast(0).toFloat())
    canvas.save()
    if (turn != this.turn) canvas.translate((turn - this.turn) * getChildAt(0).width, 0f)
    order.clear()
    for (i in 0 until childCount) if (abs(turn - i) < GONE) order.add(i)
    order.sortByDescending { abs(turn - it) }
    // What the two in the middle don't cast on each other falls on the page.
    for (i in order) drawShadow(canvas, getChildAt(i), turn - i, 1 - cast(turn - i), whole = true)
    for (i in order) drawBook(canvas, getChildAt(i), turn - i)
    canvas.restore()
  }

  private fun drawBook(canvas: Canvas, book: View, past: Float) {
    drawShadow(canvas, book, past, cast(past), whole = false)
    val out = abs(past)
    val middle = (book.left + book.right) / 2f
    canvas.save()
    cut(canvas, book, past)
    val size = size(out)
    canvas.translate(sideways(past), 0f)
    canvas.rotate(tilt(past), middle, (book.top + book.bottom) / 2f)
    canvas.scale(size, size, middle, (book.top + book.bottom) / 2f)
    box.set(book.left.toFloat(), book.top.toFloat(), book.right.toFloat(), book.bottom.toFloat())
    if (out > 2) canvas.saveLayerAlpha(box, (255 * (GONE - out)).toInt())
    drawChild(canvas, book, drawingTime)
    paint.color = faded(shade, along(out, 0f, 0.34f, 0.6f, 0.7f))
    canvas.drawRoundRect(box, round, round, paint)
    canvas.restore()
    if (out > 2) canvas.restore()
  }

  /** Where the front book and the one that takes its place meet. */
  private fun edge(book: View, past: Float) =
    if (past > 0) book.right - book.width * past else book.left - book.width * past

  /**
   * Leaves out what's beyond that edge. The book on top has its corners there too: as round as ever when it's in front,
   * and sharp when both are halfway and change places. The other one goes on a little under it, to fill them.
   */
  private fun cut(canvas: Canvas, book: View, past: Float) {
    val out = abs(past)
    if (out == 0f || out >= 1) return
    val side = if (past > 0) 1 else -1
    val edge = edge(book, past)
    val corner = round * abs(1 - 2 * out)
    val far = 2f * (width + height)
    if (out > 0.5f) {
      val under = edge + side * (corner + 1)
      canvas.clipRect(if (side > 0) -far else under, -far, if (side > 0) under else far, far)
      return
    }
    // The top and the bottom of the book, where the edge crosses them.
    val turned = Math.toRadians(tilt(past).toDouble())
    val along = (edge - (book.left + book.right) / 2f - sideways(past)) * tan(turned).toFloat()
    val tall = book.height * size(out) / 2 / cos(turned).toFloat()
    val middle = (book.top + book.bottom) / 2f + along
    path.rewind()
    val inner = edge - side * corner
    path.addRect(minOf(inner, inner - side * far), -far, maxOf(inner, inner - side * far), far, Path.Direction.CW)
    val end = edge - side * 3 * corner
    path.addRoundRect(minOf(edge, end), middle - tall, maxOf(edge, end), middle + tall, corner, corner, Path.Direction.CW)
    canvas.clipPath(path)
  }

  private fun drawShadow(canvas: Canvas, book: View, past: Float, strength: Float, whole: Boolean) {
    val alpha = strength * (GONE - abs(past)).coerceIn(0f, 1f)
    if (alpha <= 0 || book.width == 0) return
    val size = size(abs(past))
    val middle = (book.left + book.right) / 2f + sideways(past)
    var left = middle - book.width * size / 2
    var right = middle + book.width * size / 2
    if (!whole && abs(past) <= 0.5f && past != 0f) {
      if (past > 0) right = edge(book, past) else left = edge(book, past)
    }
    val down = (book.top + book.bottom) / 2f
    val spread = SPREAD.dpToPx()
    // As wide as what's to be seen of the book, with the blur around it.
    val across = spread * (right - left) / book.width
    box.set(left - across, down - book.height * size / 2 - spread * size, right + across, down + book.height * size / 2 + spread * size)
    box.offset(0f, DROP.dpToPx() * size)
    canvas.save()
    canvas.rotate(tilt(past), (left + right) / 2, down)
    paint.color = faded(shadow, alpha)
    canvas.drawBitmap(blur(book.width, book.height), null, box, paint)
    canvas.restore()
  }

  /** The shadow of a whole book. It has no detail, so a small picture of it will do. */
  private fun blur(width: Int, height: Int): Bitmap {
    val spread = SPREAD.dpToPx()
    val across = ceil((width + 2 * spread) / SMALLER).toInt()
    val down = ceil((height + 2 * spread) / SMALLER).toInt()
    blurred?.let { if (it.width == across && it.height == down) return it }
    val picture = Bitmap.createBitmap(across, down, Bitmap.Config.ALPHA_8)
    val soft = Paint(Paint.ANTI_ALIAS_FLAG)
    soft.maskFilter = BlurMaskFilter(BLUR.dpToPx() / SMALLER, BlurMaskFilter.Blur.NORMAL)
    val edge = spread / SMALLER
    Canvas(picture).drawRoundRect(edge, edge, across - edge, down - edge, round / SMALLER, round / SMALLER, soft)
    blurred = picture
    return picture
  }

  /** How much of its shadow falls on the books behind it: none while two of them change places. */
  private fun cast(past: Float): Float {
    val apart = abs(2 * abs(past) - 1).coerceAtMost(1f)
    return if (abs(past) >= 1) 1f else apart * apart * (3 - 2 * apart)
  }

  private fun size(out: Float) = along(out, 1f, 0.88f, 0.76f, 0.66f)
  private fun tilt(past: Float) = along(abs(past), 0f, 3f, 6f, 8f) * if (past > 0) -1 else 1
  private fun sideways(past: Float) =
    along(abs(past), 0f, near, far, far + 20f.dpToPx()) * if (past > 0) -1 else 1

  /** What holds this far out, from what holds in front and in the first, the second and the third place. */
  private fun along(out: Float, vararg places: Float): Float {
    val from = floor(out).toInt().coerceIn(0, places.size - 2)
    return places[from] + (places[from + 1] - places[from]) * (out - from).coerceIn(0f, 1f)
  }

  private fun faded(color: Int, by: Float) =
    Color.argb((Color.alpha(color) * by).toInt(), Color.red(color), Color.green(color), Color.blue(color))

  private companion object {
    /** From here on a book isn't seen any more. */
    const val GONE = 3f
    const val DROP = 18f
    const val BLUR = 37f
    const val SPREAD = 66f
    const val SMALLER = 8f
  }
}
