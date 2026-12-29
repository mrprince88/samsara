package org.samsara.app.front

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Region
import android.view.View
import com.facebook.react.uimanager.PixelUtil.dpToPx
import com.facebook.react.views.view.ReactViewGroup
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.sin

/**
 * A hand of books: the front one whole, the ones that went by behind it on its left and the ones to come on its right.
 *
 * The front one leaves as the recordings on the Listen page do: on the rim of a wheel, along with the finger. The next
 * one was right behind it, and comes up as it goes. Once it's out of the way it fades, and turns up behind the others.
 */
class FanView(context: Context) : ReactViewGroup(context) {
  /** How many books went by. */
  var turn = 0f
    set(value) {
      if (field == value) return
      field = value
      if (value >= front + 1) front = floor(value).toInt()
      if (value <= front - 1) front = ceil(value).toInt()
      invalidate()
    }

  /** The book that was in front when it last stood still, or went by since. */
  private var front = 0

  /** How far out the first and the second book on either side are. */
  var near = 0f
  var far = 0f
  var round = 0f
  var shade = 0
  var shadow = 0

  private val order = ArrayList<Int>()
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
  private val box = RectF()
  private val place = Matrix()
  private val edge = Path()
  private var blurred: Bitmap? = null

  override fun dispatchDraw(canvas: Canvas) {
    if (childCount == 0) return
    // Before the first and after the last there's nothing to turn to, so the whole hand gives way.
    val turn = turn.coerceIn(0f, childCount - 1f)
    val front = front.coerceIn(0, childCount - 1)
    val gone = abs(turn - front)
    val next = if (turn > front) front + 1 else front - 1
    canvas.save()
    if (turn != this.turn) canvas.translate((turn - this.turn) * getChildAt(0).width, 0f)
    order.clear()
    for (i in 0 until childCount) if (abs(turn - i) < GONE && i != front && (gone == 0f || i != next)) order.add(i)
    order.sortByDescending { abs(turn - it) }
    for (i in order) drawInHand(canvas, getChildAt(i), turn - i)
    if (gone == 0f) {
      drawInHand(canvas, getChildAt(front), 0f)
    } else {
      if (gone > BACK) drawInHand(canvas, getChildAt(front), turn - front, eased(gone, BACK, 1f))
      drawInHand(canvas, getChildAt(next), turn - next)
      if (gone < CLEAR) {
        drawLeaving(canvas, getChildAt(front), turn - front, 1f)
      } else {
        // It's off the next one first, so that title is soon clear. What's beside it takes longer to fade.
        edge.rewind()
        edge.addRoundRect(box, round, round, Path.Direction.CW)
        edge.transform(place)
        canvas.save()
        @Suppress("DEPRECATION") // What took its place needs Android 8.
        canvas.clipPath(edge, Region.Op.DIFFERENCE)
        drawLeaving(canvas, getChildAt(front), turn - front, 1 - eased(gone, 0.5f, 0.88f))
        canvas.restore()
        canvas.clipPath(edge)
        drawLeaving(canvas, getChildAt(front), turn - front, 1 - eased(gone, CLEAR, 0.6f))
      }
    }
    canvas.restore()
  }

  /** `shown` is how far it has come out from behind the front one, on its way back into the hand. */
  private fun drawInHand(canvas: Canvas, book: View, past: Float, shown: Float = 1f) {
    val out = abs(past)
    val side = if (past > 0) -1 else 1
    // Just behind the front one, which isn't quite in the middle yet.
    val hidden = -near * (1 - out) + book.width * (size(1 - out) - size(out)) / 2
    val across = along(out, 0f, near, far, far + 20f.dpToPx())
    draw(
      canvas,
      book,
      side * (hidden + (across - hidden) * shown),
      0f,
      size(out),
      side * along(out, 0f, 3f, 6f, 8f),
      along(out, 0f, 0.34f, 0.6f, 0.7f),
      (GONE - out).coerceAtMost(1f),
    )
  }

  private fun drawLeaving(canvas: Canvas, book: View, past: Float, alpha: Float) {
    val out = abs(past)
    val turned = Math.toRadians((ANGLE * past).toDouble())
    // So far down that a book goes as far as the finger does.
    val hub = book.width / sin(Math.toRadians(ANGLE.toDouble()))
    draw(
      canvas,
      book,
      (-hub * sin(turned)).toFloat(),
      (hub * (1 - cos(turned))).toFloat(),
      1 - 0.18f * out,
      -ANGLE * past,
      0f,
      alpha,
    )
  }

  private fun draw(canvas: Canvas, book: View, x: Float, y: Float, size: Float, tilt: Float, dark: Float, alpha: Float) {
    if (alpha <= 0 || book.width == 0) return
    val middle = (book.left + book.right) / 2f
    val down = (book.top + book.bottom) / 2f
    place.setScale(size, size, middle, down)
    place.postRotate(tilt, middle, down)
    place.postTranslate(x, y)
    canvas.save()
    canvas.concat(place)
    val spread = SPREAD.dpToPx()
    box.set(book.left - spread, book.top - spread, book.right + spread, book.bottom + spread)
    box.offset(0f, DROP.dpToPx())
    paint.color = faded(shadow, alpha)
    canvas.drawBitmap(blur(book.width, book.height), null, box, paint)
    box.set(book.left.toFloat(), book.top.toFloat(), book.right.toFloat(), book.bottom.toFloat())
    if (alpha < 1) canvas.saveLayerAlpha(box, (255 * alpha).toInt())
    drawChild(canvas, book, drawingTime)
    if (dark > 0) {
      paint.color = faded(shade, dark)
      canvas.drawRoundRect(box, round, round, paint)
    }
    if (alpha < 1) canvas.restore()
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

  private fun size(out: Float) = along(out, 1f, 0.88f, 0.76f, 0.66f)

  /** What holds this far out, from what holds in front and in the first, the second and the third place. */
  private fun along(out: Float, vararg places: Float): Float {
    val from = floor(out).toInt().coerceIn(0, places.size - 2)
    return places[from] + (places[from + 1] - places[from]) * (out - from).coerceIn(0f, 1f)
  }

  /** From 0 to 1 between these two, without a jerk at either end. */
  private fun eased(at: Float, from: Float, to: Float): Float {
    val part = ((at - from) / (to - from)).coerceIn(0f, 1f)
    return part * part * (3 - 2 * part)
  }

  private fun faded(color: Int, by: Float) =
    Color.argb((Color.alpha(color) * by).toInt(), Color.red(color), Color.green(color), Color.blue(color))

  private companion object {
    /** From here on a book isn't seen any more. */
    const val GONE = 3f

    /** From one book to the next on the wheel, as on the Listen page. */
    const val ANGLE = 28f

    /** When the one that left turns up behind the others. */
    const val BACK = 0.7f

    /** When the next one starts to come through the one that leaves. */
    const val CLEAR = 0.44f

    /** The shadow. */
    const val DROP = 18f
    const val BLUR = 37f
    const val SPREAD = 66f
    const val SMALLER = 8f
  }
}
