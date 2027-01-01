package org.samsara.app.page

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.os.Build
import android.os.SystemClock
import android.text.Layout
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.animation.DecelerateInterpolator
import android.widget.ScrollView
import androidx.core.graphics.withSave
import com.facebook.react.uimanager.PixelUtil.dpToPx
import com.facebook.react.uimanager.ReactOverflowView
import com.facebook.react.uimanager.events.NativeGestureUtil
import com.facebook.react.views.view.ReactViewGroup
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/**
 * Chooses words on the pages in it. Holding a word chooses it, and it grows with the finger for as long as that stays
 * down. A handle at either end makes it longer or shorter afterwards, over as many paragraphs as needed. All of it is
 * done here, as a handle that lags behind the finger feels broken: the other side only hears what was chosen in the end.
 */
class SelectView(context: Context) : ReactViewGroup(context), ViewTreeObserver.OnPreDrawListener {
  /** One paragraph on the screen, and where its first letter is. `clip` is the page it's on, and `seen` what's left of it. */
  private data class Para(
    val block: Int,
    val layout: Layout,
    val left: Float,
    val top: Float,
    val clip: RectF,
    val seen: RectF,
  ) {
    fun isIn(one: Stretch) = block in one.from.block..one.to.block
    fun from(one: Stretch) = if (block == one.from.block) one.from.letter.coerceIn(0, layout.text.length) else 0
    fun to(one: Stretch) = min(if (block == one.to.block) one.to.letter else Int.MAX_VALUE, layout.text.length)
    /** The line with this letter in it, if it's on the screen. */
    fun lineOf(letter: Int): Int? =
      layout.getLineForOffset(letter.coerceIn(0, layout.text.length)).takeIf { middleOf(it) in clip.top..clip.bottom }
    /** The line at this height. If the edge of the page cuts it off, or a handle under it, it's the one before or after it. */
    fun lineAt(y: Float, floor: Float): Int? {
      val line = layout.getLineForVertical((y.coerceIn(seen.top, seen.bottom - 1) - top).toInt())
      return listOf(line, line - 1, line + 1, line - 2).firstOrNull {
        it in 0 until layout.lineCount && top + layout.getLineTop(it) >= clip.top - 1 &&
          top + layout.getLineBottom(it) <= min(clip.bottom, floor) + 1
      }
    }
    fun middleOf(line: Int) = top + (layout.getLineTop(line) + layout.getLineBottom(line)) / 2f
  }

  /** Where a handle is: the edge of a letter. */
  private class Edge(val x: Float, val top: Float, val bottom: Float, val isStart: Boolean)

  /** The colour behind what's chosen in one paragraph. Only traced again if that changes. */
  private class Traced(val from: Int, val to: Int) {
    val shape = Path()
  }

  /** False leaves every touch to what's inside. */
  var active = true
  var onChoose: ((time: Int, chosen: Stretch, held: Boolean, done: Boolean) -> Unit)? = null
  /** From the top of the first handle to the bottom of the last, in the window. Null while it moves. */
  var onPlace: ((state: String, top: Float, bottom: Float) -> Unit)? = null
  /** A handle is held against the edge of a page that doesn't scroll any further. */
  var onTurn: ((step: Int) -> Unit)? = null

  private var chosen: Stretch? = null
  /** How often something was chosen here. What the other side says about an earlier time comes too late. */
  private var time = 0
  private var shown = emptyList<Para>()
  private val traced = HashMap<Layout, Traced>()
  /** Behind a highlight that's open. */
  private val washing = washOf(Color.TRANSPARENT)
  /** Over what's being chosen, as it may cross other highlights. It's as light or as dark as the letters, so they stay as they are. */
  private val tinting = washOf(Color.TRANSPARENT)
  private val handle = Paint(Paint.ANTI_ALIAS_FLAG)
  private var grown = 1f
  private var watched: ViewTreeObserver? = null

  private var dragging = false
  /** True if a finger went down on a word, and false if it did on a handle. */
  private var held = false
  private var moved = false
  /** What stays chosen wherever the finger goes: the word it began with, or the one at the other handle. */
  private var anchor: Stretch? = null
  private var downX = 0f
  private var downY = 0f
  private var downAt = 0L
  private var x = 0f
  private var y = 0f
  /** From the finger to the words its handle is at. */
  private var shiftX = 0f
  private var shiftY = 0f
  private var pushing = 0
  private var restingUntil = 0L
  private var glass: Glass? = null

  private val slop = ViewConfiguration.get(context).scaledTouchSlop
  private val hold = Runnable(::begin)
  private val scroll = object : Runnable {
    override fun run() {
      val pages = scroller(this@SelectView) ?: return
      if (!pages.canScrollVertically(pushing)) {
        postDelayed(turn, PATIENCE)
        return
      }
      val depth = (if (pushing > 0) y - bottomEdge() else topEdge() - y) / EDGE.dpToPx()
      pages.scrollBy(0, (pushing * (SLOWEST + (FASTEST - SLOWEST) * depth.coerceIn(0f, 1f)).dpToPx()).toInt())
      follow()
      postOnAnimation(this)
    }
  }
  private val turn = Runnable {
    restingUntil = SystemClock.uptimeMillis() + TURNING
    onTurn?.invoke(pushing)
  }
  private val tell = Runnable(::sayPlace)
  private val refresh = Runnable { if (dragging) glass?.refresh() }
  /** Another page has come under a finger that hasn't moved. */
  private val catchUp = Runnable { if (dragging && moved) follow() }

  var handleColor
    get() = handle.color
    set(color) {
      handle.color = color
      // Its edge has the colour too.
      glass = null
      invalidate()
    }
  var washColor
    get() = washing.color
    set(color) {
      washing.color = color
      invalidate()
    }
  var tintColor
    get() = tinting.color
    set(color) {
      tinting.color = color
      invalidate()
    }
  /** How much of the page lies under something else, at the top and at the bottom. */
  var coveredAbove = 0f
  var coveredBelow = 0f

  /** What the other side wants to be chosen: nothing, or "time", or "time block from block to". */
  fun choose(words: String) {
    val said = words.split(' ').mapNotNull(String::toIntOrNull)
    if (dragging || said.isEmpty() || said[0] < time) return
    val wanted = if (said.size < 5) null else Stretch(Spot(said[1], said[2]), Spot(said[3], said[4]))
    if (wanted == chosen) return
    if (chosen == null) grow()
    change(wanted)
    sayPlaceIn(0)
  }

  private fun change(to: Stretch?) {
    chosen = to
    watch()
    shown = if (to == null) emptyList() else paragraphs()
    if (to == null) traced.clear()
    keepFromSystem()
    invalidate()
  }

  /* ---- What's on the screen ---- */

  private fun paragraphs(): List<Para> = ArrayList<Para>().also {
    gather(this, null, 0f, 0f, RectF(0f, 0f, width.toFloat(), height.toFloat()), it)
  }

  /** `x` and `y` are where the view is in this one, whatever was scrolled or moved on the way there. */
  private fun gather(view: View, around: Int?, x: Float, y: Float, clip: RectF, into: MutableList<Para>) {
    if (view.visibility != VISIBLE) return
    val name = nameOf(view)
    val block = if (name == null) around else name.toIntOrNull()
    val box = RectF(x, y, x + view.width, y + view.height)
    val letters = Letters.of(view)
    if (letters != null) {
      if (block != null && box.intersect(clip)) {
        into += Para(block, letters.layout, x + view.paddingLeft, y + letters.top, clip, box)
      }
      return
    }
    if (view !is ViewGroup) return
    val cuts = view is ScrollView || view is ReactOverflowView && view.overflow.let { it == "hidden" || it == "scroll" }
    if (cuts && !box.intersect(clip)) return
    for (i in 0 until view.childCount) {
      val child = view.getChildAt(i)
      gather(child, block, x + child.x - view.scrollX, y + child.y - view.scrollY, if (cuts) box else clip, into)
    }
  }

  /** True if anything has changed since. */
  private fun look(): Boolean {
    val now = paragraphs()
    if (now == shown) return false
    shown = now
    invalidate()
    return true
  }

  private fun scroller(view: View): ScrollView? = when (view) {
    is ScrollView -> view
    is ViewGroup -> (0 until view.childCount).firstNotNullOfOrNull { scroller(view.getChildAt(it)) }
    else -> null
  }

  private fun edge(isStart: Boolean): Edge? {
    val one = chosen ?: return null
    val spot = if (isStart) one.from else one.to
    for (para in shown) {
      if (para.block != spot.block) continue
      val line = para.lineOf(if (isStart) spot.letter else spot.letter - 1) ?: continue
      val letter = spot.letter.coerceIn(0, para.layout.text.length)
      val x = if (isStart) para.layout.getPrimaryHorizontal(letter) else para.layout.endOf(max(1, letter))
      val (top, bottom) = para.layout.getLineTop(line) to para.layout.getLineBottom(line)
      return Edge(para.left + x, para.top + top, para.top + bottom, isStart)
    }
    return null
  }

  /* ---- The finger ---- */

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    if (dragging) {
      drag(event)
      return true
    }
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> if (active) {
        downX = event.x
        downY = event.y
        downAt = event.downTime
        val edge = edgeAt(event.x, event.y)
        if (edge != null) {
          grab(edge, event)
          return true
        }
        postDelayed(hold, ViewConfiguration.getLongPressTimeout().toLong())
      }
      MotionEvent.ACTION_MOVE -> if (hypot(event.x - downX, event.y - downY) > slop) removeCallbacks(hold)
      else -> removeCallbacks(hold)
    }
    return super.dispatchTouchEvent(event)
  }

  /** The handle under a finger, or the nearer one if it could be either. */
  private fun edgeAt(x: Float, y: Float): Edge? {
    fun away(edge: Edge): Float {
      val knob = if (edge.isStart) edge.top - ROUND.dpToPx() else edge.bottom + ROUND.dpToPx()
      // The line between the letters is part of it.
      return hypot(x - edge.x, y - y.coerceIn(min(knob, edge.top), max(knob, edge.bottom)))
        .let { min(it, hypot(x - edge.x, y - knob) * 0.9f) }
    }
    return listOfNotNull(edge(true), edge(false)).minByOrNull(::away)?.takeIf { away(it) < REACH.dpToPx() }
  }

  private fun grab(edge: Edge, event: MotionEvent) {
    val one = chosen ?: return
    val other = if (edge.isStart) Spot(one.to.block, max(0, one.to.letter - 1)) else one.from
    val word = shown.find { it.block == other.block }?.let { wordAt(it.layout.text, other.letter) }
    anchor = if (edge.isStart) {
      Stretch(Spot(other.block, max(word?.from ?: other.letter, if (one.from.block == other.block) one.from.letter else 0)), one.to)
    } else {
      val end = word?.to ?: (other.letter + 1)
      Stretch(one.from, Spot(other.block, if (one.to.block == other.block) min(end, one.to.letter) else end))
    }
    // A little inside the word, so that it takes a real movement to get to the next.
    shiftX = edge.x + (if (edge.isStart) INSIDE else -INSIDE).dpToPx() - event.x
    shiftY = (edge.top + edge.bottom) / 2 - event.y
    held = false
    take(event)
    magnify()
  }

  /** A finger has rested on a word. */
  private fun begin() {
    shown = paragraphs()
    val near = NEAR.dpToPx()
    val hit = hit(downX, downY)?.takeIf { (para, _) -> downY in para.seen.top - near..para.seen.bottom + near }
    val word = hit?.let { (para, letter) -> wordAt(para.layout.text, letter) } ?: return
    val one = Stretch(Spot(hit.first.block, word.from), Spot(hit.first.block, word.to))
    val end = MotionEvent.obtain(downAt, SystemClock.uptimeMillis(), MotionEvent.ACTION_CANCEL, downX, downY, 0)
    super.dispatchTouchEvent(end)
    anchor = one
    shiftX = 0f
    shiftY = 0f
    held = true
    take(end)
    end.recycle()
    performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
    grow()
    change(one)
    onChoose?.invoke(++time, one, true, false)
  }

  /** From here on the finger is this view's, and nothing else scrolls or is pressed by it. */
  private fun take(event: MotionEvent) {
    dragging = true
    moved = false
    x = downX
    y = downY
    removeCallbacks(hold)
    removeCallbacks(tell)
    NativeGestureUtil.notifyNativeGestureStarted(this, event)
    parent?.requestDisallowInterceptTouchEvent(true)
    onPlace?.invoke(MOVING, 0f, 0f)
  }

  private fun drag(event: MotionEvent) {
    when (event.actionMasked) {
      MotionEvent.ACTION_MOVE -> {
        x = event.x
        y = event.y
        if (!moved && held && hypot(x - downX, y - downY) <= slop) return
        moved = true
        follow()
        push()
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> letGo(event)
    }
  }

  private fun letGo(event: MotionEvent) {
    dragging = false
    stopPushing()
    glass?.hide()
    NativeGestureUtil.notifyNativeGestureEnded(this, event)
    keepFromSystem()
    chosen?.let { onChoose?.invoke(++time, it, held, true) }
    // The other side may want something else, and says so at once.
    sayPlaceIn(60)
  }

  /** The paragraph nearest to a place, and the letter there. What lies under something else isn't meant. */
  private fun hit(x: Float, at: Float): Pair<Para, Int>? {
    val y = open(at)
    fun away(box: RectF) = abs(y - y.coerceIn(box.top, box.bottom)) + abs(x - x.coerceIn(box.left, box.right)) / 4
    for (para in shown.filter { it.layout.text.isNotEmpty() }.sortedBy { away(it.seen) }) {
      val line = para.lineAt(y, floor()) ?: continue
      return para to para.layout.letterAt(line, x - para.left)
    }
    return null
  }

  private fun follow() {
    if (SystemClock.uptimeMillis() < restingUntil) return
    look()
    val (para, letter) = hit(x + shiftX, y + shiftY) ?: return
    val word = wordAt(para.layout.text, letter) ?: return
    // A finger past the last letter wants the full stop as well.
    val from = if (letter < word.from) word.before else word.from
    val to = if (letter >= word.to) word.after else word.to
    val next = (anchor ?: return) with Stretch(Spot(para.block, from), Spot(para.block, to))
    if (next != chosen) {
      chosen = next
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) performHapticFeedback(HapticFeedbackConstants.TEXT_HANDLE_MOVE)
      invalidate()
    }
    magnify()
  }

  private fun open(y: Float) = y.coerceIn(coveredAbove, max(coveredAbove, height - coveredBelow))
  /** A handle hangs below its line, and shouldn't hang out of the page. */
  private fun floor() = height - 1.7f * ROUND.dpToPx()
  private fun topEdge() = coveredAbove + EDGE.dpToPx()
  private fun bottomEdge() = height - coveredBelow - EDGE.dpToPx()

  /** A finger at the edge goes on to what's beyond it. */
  private fun push() {
    val meant = MEANT.dpToPx()
    val way = when {
      y > bottomEdge() && y > downY + meant -> 1
      y < topEdge() && y < downY - meant -> -1
      else -> 0
    }
    if (way == pushing) return
    stopPushing()
    pushing = way
    if (way == 0) return
    if (scroller(this) != null) postOnAnimation(scroll) else postDelayed(turn, PATIENCE)
  }

  private fun stopPushing() {
    pushing = 0
    removeCallbacks(scroll)
    removeCallbacks(turn)
  }

  /** The line under the finger, larger, as the finger covers it. */
  private fun magnify() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
    val (para, _) = hit(x + shiftX, y + shiftY) ?: return
    val middle = para.middleOf(para.lineAt(open(y + shiftY), floor()) ?: return)
    val glass = glass ?: Glass(this, handle.color).also { glass = it }
    glass.show((x + shiftX).coerceIn(para.seen.left, para.seen.right), middle)
  }

  /** Near the side of the screen Android takes a finger for the one that goes back. Not on a handle. */
  private fun keepFromSystem() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
    val reach = REACH.dpToPx().toInt()
    systemGestureExclusionRects = listOfNotNull(edge(true), edge(false)).map {
      val middle = (if (it.isStart) it.top else it.bottom).toInt()
      Rect(it.x.toInt() - reach, middle - reach, it.x.toInt() + reach, middle + reach)
    }
  }

  /* ---- Where it is ---- */

  private fun watch() {
    val wanted = chosen != null && isAttachedToWindow
    if (wanted == (watched != null)) return
    if (wanted) {
      watched = viewTreeObserver.also { it.addOnPreDrawListener(this) }
    } else {
      watched?.takeIf { it.isAlive }?.removeOnPreDrawListener(this)
      if (watched?.isAlive == false) viewTreeObserver.removeOnPreDrawListener(this)
      watched = null
    }
  }

  override fun onPreDraw(): Boolean {
    val one = chosen ?: return true
    val before = shown
    fun places(all: List<Para>) = all.filter { it.isIn(one) }.map { listOf(it.block, it.left, it.top, it.seen) }
    if (look()) {
      if (dragging) {
        removeCallbacks(catchUp)
        postDelayed(catchUp, max(0, restingUntil - SystemClock.uptimeMillis()))
      } else if (places(shown) != places(before)) {
        onPlace?.invoke(MOVING, 0f, 0f)
        sayPlaceIn(SETTLED)
        keepFromSystem()
      }
    }
    // What's under the glass is only there once it's drawn.
    if (dragging) postOnAnimation(refresh)
    return true
  }

  private fun sayPlaceIn(wait: Long) {
    removeCallbacks(tell)
    postDelayed(tell, wait)
  }

  private fun sayPlace() {
    val one = chosen ?: return
    if (dragging) return
    shown = paragraphs()
    var top = Float.MAX_VALUE
    var bottom = -Float.MAX_VALUE
    for (para in shown) {
      if (!para.isIn(one)) continue
      val (from, to) = para.from(one) to para.to(one)
      if (from >= to) continue
      val first = para.top + para.layout.getLineTop(para.layout.getLineForOffset(from))
      val last = para.top + para.layout.getLineBottom(para.layout.getLineForOffset(to - 1))
      if (last <= para.clip.top || first >= para.clip.bottom) continue
      top = min(top, max(first, para.clip.top))
      bottom = max(bottom, min(last, para.clip.bottom))
    }
    if (top > bottom) return onPlace?.invoke(GONE, 0f, 0f) ?: Unit
    edge(true)?.let { top = min(top, it.top - 2 * ROUND.dpToPx()) }
    edge(false)?.let { bottom = max(bottom, it.bottom + 2 * ROUND.dpToPx()) }
    val (_, over) = IntArray(2).also(::getLocationInWindow)
    onPlace?.invoke(HERE, over + top, over + bottom)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    watch()
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    dragging = false
    stopPushing()
    removeCallbacks(hold)
    removeCallbacks(tell)
    removeCallbacks(catchUp)
    glass?.hide()
    watch()
  }

  /* ---- Drawing ---- */

  /** The handles come out of the word. */
  private fun grow() {
    grown = 0f
    ValueAnimator.ofFloat(0f, 1f).apply {
      duration = 160
      interpolator = DecelerateInterpolator()
      addUpdateListener {
        grown = it.animatedValue as Float
        invalidate()
      }
      start()
    }
  }

  override fun dispatchDraw(canvas: Canvas) {
    val one = chosen ?: return super.dispatchDraw(canvas)
    if (Color.alpha(washing.color) > 0) cover(canvas, one, washing)
    super.dispatchDraw(canvas)
    if (dragging || Color.alpha(washing.color) == 0) cover(canvas, one, tinting)
    edge(true)?.let { draw(canvas, it) }
    edge(false)?.let { draw(canvas, it) }
  }

  private fun cover(canvas: Canvas, one: Stretch, paint: Paint) {
    for (para in shown) {
      if (!para.isIn(one)) continue
      val (from, to) = para.from(one) to para.to(one)
      val known = traced[para.layout]?.takeIf { it.from == from && it.to == to }
      val wash = known ?: Traced(from, to).also {
        trace(it.shape, para.layout, from, to)
        traced[para.layout] = it
      }
      canvas.withSave {
        clipRect(para.clip)
        translate(para.left, para.top)
        drawPath(wash.shape, paint)
      }
    }
  }

  /** A line between two letters, with a knob to hold it by: above the first letter, and below the last. */
  private fun draw(canvas: Canvas, edge: Edge) {
    val round = ROUND.dpToPx()
    val half = THICK.dpToPx() / 2
    val x = edge.x + if (edge.isStart) -half else half
    canvas.drawRoundRect(x - half, edge.top, x + half, edge.bottom, half, half, handle)
    canvas.drawCircle(x, if (edge.isStart) edge.top - round * 0.7f else edge.bottom + round * 0.7f, round * grown, handle)
  }

  private companion object {
    const val MOVING = "moving"
    const val HERE = "here"
    const val GONE = "gone"

    /** A handle's knob and its line, and how far from it a finger may be. In dp, like all that follow. */
    const val ROUND = 7.5f
    const val THICK = 2.5f
    const val REACH = 26f
    const val INSIDE = 4f

    /** This near to the top or the bottom a page moves on, if the finger went that way at least as far as is `MEANT`. */
    const val EDGE = 40f
    const val MEANT = 14f
    /** In a 60th of a second. */
    const val SLOWEST = 1.5f
    const val FASTEST = 11f

    /** How long a finger waits at the edge before the page turns, and how long that takes. In milliseconds. */
    const val PATIENCE = 420L
    const val TURNING = 560L
    /** When nothing has moved for so long, it has stopped. */
    const val SETTLED = 130L
  }
}
