package org.samsara.app.page

import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.view.View
import android.widget.Magnifier
import androidx.annotation.RequiresApi
import com.facebook.react.uimanager.PixelUtil.dpToPx
import kotlin.math.roundToInt

/** A magnifying glass above the finger, as Android has one wherever a text can be selected. */
@RequiresApi(Build.VERSION_CODES.Q)
class Glass(view: View, edge: Int) {
  private val magnifier = Magnifier.Builder(view)
    .setSize(WIDTH.dpToPx().roundToInt(), HEIGHT.dpToPx().roundToInt())
    .setInitialZoom(1.25f)
    .setCornerRadius((HEIGHT / 2).dpToPx())
    .setElevation(6f.dpToPx())
    .setDefaultSourceToMagnifierOffset(0, -ABOVE.dpToPx().roundToInt())
    // On dark paper nothing else would show where it ends.
    .setOverlay(GradientDrawable().apply {
      setColor(Color.TRANSPARENT)
      cornerRadius = (HEIGHT / 2).dpToPx()
      setStroke(1.5f.dpToPx().roundToInt(), edge and 0xffffff or (0x8c shl 24))
    })
    .build()

  fun show(x: Float, y: Float) = magnifier.show(x, y)
  fun refresh() = magnifier.update()
  fun hide() = magnifier.dismiss()

  private companion object {
    const val WIDTH = 150f
    const val HEIGHT = 48f
    const val ABOVE = 62f
  }
}
