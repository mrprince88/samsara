package org.samsara.app.front

import android.animation.ValueAnimator
import android.content.Context
import android.os.Build
import android.view.Choreographer
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import com.facebook.react.uimanager.PixelUtil.dpToPx
import com.facebook.react.views.scroll.ReactHorizontalScrollView
import com.facebook.react.views.view.ReactViewGroup
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.roundToInt

/**
 * Moves things from one stop to the next. The scroll view in it, which has nothing to see, takes the finger and is at
 * a stop as soon as that lets go. `onGlide` says where things are by then: they follow it with the speed they have,
 * slow down evenly, and never go past the stop.
 */
class GlideView(context: Context) : ReactViewGroup(context), Choreographer.FrameCallback {
  /** From one stop to the next, in pixels. */
  var step = 0f
    set(value) {
      val before = field
      field = value
      if (before > 0 && before != value) post { stayAt((at / before).roundToInt()) }
    }

  /** Which stop it's at when it first comes on. */
  var first = 0

  /** One stop for every swipe, however hard it is. */
  var single = false
  var onGlide: ((Float) -> Unit)? = null

  private var pager: ReactHorizontalScrollView? = null
  private var finger: VelocityTracker? = null
  private var held = false
  private var began = 0
  private var touchX = 0f
  private var touchY = 0f
  private var sideways = false
  /** How much further than the first or the last stop the finger pulls. */
  private var beyond = 0f
  private var at = 0f
  private var speed = 0f
  private var before = 0L
  private var moving = false
  private val slop = ViewConfiguration.get(context).scaledTouchSlop
  private val flick = ViewConfiguration.get(context).scaledMinimumFlingVelocity
  private val give = GIVE.dpToPx()
  private val fastest = ViewConfiguration.get(context).scaledMaximumFlingVelocity.toFloat()

  override fun onViewAdded(child: View) {
    super.onViewAdded(child)
    if (child !is ReactHorizontalScrollView) return
    pager = child
    at = child.scrollX.toFloat()
    child.setOnScrollChangeListener { _, _, _, _, _ -> move() }
  }

  override fun onViewRemoved(child: View) {
    super.onViewRemoved(child)
    if (child === pager) pager = null
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    val index = first
    first = 0
    if (index > 0) post { stayAt(index) }
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    Choreographer.getInstance().removeFrameCallback(this)
    moving = false
    held = false
    finger?.recycle()
    finger = null
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    val pager = pager ?: return super.dispatchTouchEvent(event)
    if (event.actionMasked == MotionEvent.ACTION_DOWN) {
      finger?.recycle()
      finger = VelocityTracker.obtain()
      held = true
      began = pager.scrollX
      touchX = event.x
      touchY = event.y
      sideways = false
    }
    finger?.addMovement(event)
    val taken = super.dispatchTouchEvent(event)
    if (event.actionMasked == MotionEvent.ACTION_MOVE) pull(pager, event.x - touchX, event.y - touchY)
    if (event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL) {
      finger?.computeCurrentVelocity(1000, fastest)
      val away = finger?.xVelocity ?: 0f
      finger?.recycle()
      finger = null
      held = false
      beyond = 0f
      val flicked = event.actionMasked == MotionEvent.ACTION_UP && pager.scrollX != began && abs(away) > flick
      stop(pager, if (flicked) -away else 0f)
    }
    return taken
  }

  /** There's nothing before the first and after the last, but they give way a little, so it's clear that they're that. */
  private fun pull(pager: ReactHorizontalScrollView, x: Float, y: Float) {
    if (!sideways && (abs(x) < slop || abs(x) < abs(y))) return
    sideways = true
    val wanted = began - x + if (x > 0) slop else -slop
    val over = wanted - wanted.coerceIn(0f, last(pager).toFloat())
    beyond = give * over / (abs(over) + 3 * give)
    if (beyond != 0f) move()
  }

  private fun last(pager: ReactHorizontalScrollView) =
    ((pager.getChildAt(0)?.width ?: 0) - pager.width).coerceAtLeast(0)

  private fun nearest(pager: ReactHorizontalScrollView) =
    if (step > 0) ((pager.scrollX / step).roundToInt() * step).roundToInt().coerceIn(0, last(pager)) else pager.scrollX

  /** The scroll view goes to the stop at once. What's seen follows it there. */
  private fun stop(pager: ReactHorizontalScrollView, speed: Float) {
    if (step <= 0) return
    val place = pager.scrollX / step
    val next = if (speed > 0) floor(place) + 1 else ceil(place) - 1
    val to = when {
      speed == 0f -> place.roundToInt().toFloat()
      single -> next
      speed > 0 -> maxOf(next, floor(place + speed * CARRY / step + 0.5f))
      else -> minOf(next, ceil(place + speed * CARRY / step - 0.5f))
    }
    pager.abortAnimation()
    pager.scrollTo((to * step).roundToInt().coerceIn(0, last(pager)), 0)
    move()
  }

  /** On a screen that got another width, the same thing stays in front. */
  private fun stayAt(index: Int) {
    val pager = pager ?: return
    pager.scrollTo((index * step).roundToInt(), 0)
    at = pager.scrollX.toFloat()
    speed = 0f
    onGlide?.invoke(at)
  }

  private fun move() {
    if (moving) return
    moving = true
    before = 0
    Choreographer.getInstance().postFrameCallback(this)
  }

  override fun doFrame(now: Long) {
    val pager = pager
    if (pager == null) {
      moving = false
      return
    }
    // A screen reader scrolls just far enough to show what it reads, which may be between two stops.
    val to = if (held) pager.scrollX + beyond else nearest(pager).toFloat()
    val passed = if (before == 0L) FRAME else ((now - before) / 1e9f).coerceIn(0f, 3 * FRAME)
    before = now
    var away = at - to
    if (away == 0f && speed == 0f || !animated()) {
      away = 0f
      speed = 0f
    } else {
      // A spring that's damped just enough never swings back, unless it arrives too fast for its strength.
      var pull = if (held) FOLLOW else LAND
      if (away * speed < 0) {
        if (!held) pull = (abs(speed) / abs(away)).coerceIn(LAND, HARDEST)
        speed = speed.coerceIn(-pull * abs(away), pull * abs(away))
      }
      val change = speed + pull * away
      val left = exp(-pull * passed)
      away = (away + change * passed) * left
      speed = (speed - pull * change * passed) * left
      if (abs(away) < 0.3f && abs(speed) < 12f) {
        away = 0f
        speed = 0f
      }
    }
    at = to + away
    onGlide?.invoke(at)
    moving = away != 0f || speed != 0f
    if (moving) Choreographer.getInstance().postFrameCallback(this)
    else if (!held && pager.scrollX != nearest(pager)) pager.scrollTo(nearest(pager), 0)
  }

  private fun animated() = Build.VERSION.SDK_INT < Build.VERSION_CODES.O || ValueAnimator.areAnimatorsEnabled()

  private companion object {
    const val FRAME = 1 / 60f

    /** How closely things follow the finger, and how they come to rest. Higher is quicker. */
    const val FOLLOW = 45f
    const val LAND = 11f
    const val HARDEST = 24f

    /** How far the first and the last can be pulled away, at most. */
    const val GIVE = 34f

    /** How long, in seconds, a flick would carry on for where it may pass several stops. */
    const val CARRY = 0.12f
  }
}
