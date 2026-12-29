package org.samsara.app.front

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.view.View
import com.facebook.react.uimanager.PixelUtil.dpToPx
import com.facebook.react.views.view.ReactViewGroup
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.sin

/**
 * A hand of books: the front one whole, the ones that went by behind it on its left and the ones to come on its right.
 *
 * The front one turns aside along with the finger, as on a wheel, until it's next to the one that was right behind it. That
 * one comes to the front, and the other slides in behind it. So a book is always in sight, and whole, on its way.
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
      val aside = if (turn > front) -1 else 1
      // They're next to each other when the one that leaves goes from over the next one to under it.
      val under = eased(gone, 0.5f - CHANGE, 0.5f + CHANGE)
      if (under > 0) drawLeaving(canvas, getChildAt(front), aside, gone, 1f, under)
      drawComing(canvas, getChildAt(next), -aside, gone)
      if (under < 1) drawLeaving(canvas, getChildAt(front), aside, gone, 1 - under, 1 - under)
    }
    canvas.restore()
  }

  private fun drawInHand(canvas: Canvas, book: View, past: Float) {
    val out = abs(past)
    val side = if (past > 0) -1 else 1
    draw(
      canvas,
      book,
      side * along(out, 0f, near, far, far + 20f.dpToPx()),
      0f,
      along(out, 1f, SMALL, 0.76f, 0.66f),
      side * along(out, 0f, TILT, 6f, 8f),
      along(out, 0f, DARK, 0.6f, 0.7f),
      (GONE - out).coerceAtMost(1f),
    )
  }

  /** From the front to the first place behind it, by way of the side. `gone` is how much of the way. */
  private fun drawLeaving(canvas: Canvas, book: View, side: Int, gone: Float, alpha: Float, cast: Float) {
    val swing = sin(Math.PI * gone).toFloat()
    val there = eased(gone, 0f, 1f)
    draw(
      canvas,
      book,
      side * (near * there + ASIDE * book.width * swing),
      DOWN * book.width * swing,
      1 - (1 - SMALL) * there,
      side * (TILT * there + LEAN * swing),
      DARK * eased(gone, 0.3f, 1f),
      alpha,
      cast,
    )
  }

  /** From that place to the front. It waits a little, until there's room. */
  private fun drawComing(canvas: Canvas, book: View, side: Int, gone: Float) {
    val left = 1 - eased(gone, 0.25f, 1f)
    draw(canvas, book, side * near * left, 0f, 1 - (1 - SMALL) * left, side * TILT * left, DARK * left, 1f)
  }

  /** `cast` is how much of its shadow it has. */
  private fun draw(
    canvas: Canvas,
    book: View,
    x: Float,
    y: Float,
    size: Float,
    tilt: Float,
    dark: Float,
    alpha: Float,
    cast: Float = alpha,
  ) {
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
    paint.color = faded(shadow, cast)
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

    /** The first place behind the front one. */
    const val SMALL = 0.88f
    const val TILT = 3f
    const val DARK = 0.34f

    /** How far a book swings aside on its way there, and down, by its own width, and how much further it turns. */
    const val ASIDE = 0.56f
    const val DOWN = 0.095f
    const val LEAN = 6.5f

    /** On either side of halfway: how long it takes from over the next one to under it. */
    const val CHANGE = 0.04f

    /** The shadow. */
    const val DROP = 18f
    const val BLUR = 37f
    const val SPREAD = 66f
    const val SMALLER = 8f
  }
}
