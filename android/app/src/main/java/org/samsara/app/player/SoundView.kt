package org.samsara.app.player

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.Build
import android.os.SystemClock
import android.view.View
import com.facebook.react.uimanager.PixelUtil.dpToPx
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.sin

/** The voice, as it sounds: loud and soft leave the middle, and run out to both sides. */
class SoundView(context: Context) : View(context) {
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
  var color: Int
    get() = paint.color
    set(value) {
      paint.color = value
      invalidate()
    }

  private val wake: () -> Unit = { postInvalidateOnAnimation() }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    Loudness.onSound = wake
    invalidate()
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    if (Loudness.onSound === wake) Loudness.onSound = null
  }

  override fun onDraw(canvas: Canvas) {
    val now = SystemClock.uptimeMillis()
    val on = Loudness.isOn(now)
    val moves = Build.VERSION.SDK_INT < Build.VERSION_CODES.O || ValueAnimator.areAnimatorsEnabled()
    val gap = GAP.dpToPx()
    val wide = gap * 0.52f
    val each = ((width / gap - 1) / 2).toInt()
    for (i in -each..each) {
      val away = abs(i)
      val level = when {
        !on -> 0f
        moves -> Loudness.at(now - away * LATER_MS)
        // For someone who can do without movement, something that says it's on.
        else -> 0.4f + 0.4f * abs(sin(away * 1.7f))
      }
      val high = (height * level * exp(-(away / (each * 0.55f)).let { it * it })).coerceAtLeast(wide)
      val x = width / 2f + i * gap
      canvas.drawRoundRect(x - wide / 2, (height - high) / 2, x + wide / 2, (height + high) / 2, wide / 2, wide / 2, paint)
    }
    if (on && moves) postInvalidateOnAnimation()
  }

  private companion object {
    const val GAP = 9f
    const val LATER_MS = 34L
  }
}
