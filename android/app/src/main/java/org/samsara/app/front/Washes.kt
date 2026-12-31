package org.samsara.app.front

import android.graphics.Canvas
import android.graphics.CornerPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.text.Layout
import androidx.core.graphics.toColorInt
import com.facebook.react.bridge.ReactContext
import com.facebook.react.common.annotations.UnstableReactNativeAPI
import com.facebook.react.fabric.FabricUIManager
import com.facebook.react.uimanager.PixelUtil
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.common.UIManagerType
import com.facebook.react.views.text.internal.span.CanvasEffectSpan
import kotlin.math.max
import kotlin.math.min

/**
 * Colour behind some of the words of a paragraph, as from a marker pen: "12 80 #4DF0B24A" for each of them, one to a
 * line. All the lines a wash runs over are one shape with round corners, so where two meet it's no darker than elsewhere.
 */
class Washes(all: String) : CanvasEffectSpan() {
  private class Wash(val from: Int, val to: Int, color: Int) {
    val shape = Path()
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      this.color = color
      pathEffect = CornerPathEffect(PixelUtil.toPixelFromDIP(ROUND))
    }
  }

  private val washes = all.lines().filter(String::isNotEmpty).map { line ->
    val (from, to, color) = line.split(' ')
    Wash(from.toInt(), to.toInt(), color.toColorInt())
  }
  private var drawnFor: Layout? = null

  override fun onPreDraw(start: Int, end: Int, canvas: Canvas, layout: Layout) {
    if (drawnFor !== layout) {
      drawnFor = layout
      for (wash in washes) trace(wash.shape, min(start + wash.from, end), min(start + wash.to, end), layout)
    }
    for (wash in washes) canvas.drawPath(wash.shape, wash.paint)
  }

  private fun trace(shape: Path, from: Int, to: Int, layout: Layout) {
    shape.reset()
    if (from >= to) return
    val side = PixelUtil.toPixelFromDIP(SIDE)
    val first = layout.getLineForOffset(from)
    val last = layout.getLineForOffset(to - 1)
    for (line in first..last) {
      val begins = if (line == first) layout.getPrimaryHorizontal(from) else layout.getLineLeft(line)
      // Asked for the end of a line, a layout answers with the start of the next.
      val ends = if (to < layout.getLineEnd(line)) layout.getPrimaryHorizontal(to) else layout.getLineRight(line)
      if (begins == ends) continue
      val box = Path()
      box.addRect(
        min(begins, ends) - side,
        layout.getLineTop(line).toFloat(),
        max(begins, ends) + side,
        layout.getLineBottom(line).toFloat(),
        Path.Direction.CW,
      )
      shape.op(box, Path.Op.UNION)
    }
  }

  companion object {
    private const val NAME = "SamsaraWashes"
    private const val ROUND = 5f
    private const val SIDE = 2f

    /** Each start of React Native keeps its own list of effects, so this is said again to every one. */
    @OptIn(UnstableReactNativeAPI::class)
    fun register(context: ReactContext) {
      val drawing = UIManagerHelper.getUIManager(context, UIManagerType.FABRIC) as? FabricUIManager
      drawing?.textEffectRegistry?.register(NAME) { props -> Washes(props?.getString("all").orEmpty()) }
    }
  }
}
