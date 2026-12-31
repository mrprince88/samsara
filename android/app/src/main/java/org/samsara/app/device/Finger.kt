package org.samsara.app.device

import android.graphics.Rect
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import com.facebook.react.R
import com.facebook.react.bridge.ReactContext
import com.facebook.react.uimanager.PixelUtil
import com.facebook.react.uimanager.UIManagerHelper
import kotlin.math.max

private fun ReactContext.find(tag: Int): View? = UIManagerHelper.getUIManagerForReactTag(this, tag)?.resolveView(tag)

/** The text at a place in the window, if there is one in this view. */
private fun textAt(view: View, x: Int, y: Int): View? {
  val box = Rect()
  if (view.visibility != View.VISIBLE || !view.getGlobalVisibleRect(box) || !box.contains(x, y)) return null
  if (Letters.of(view) != null) return view
  if (view !is ViewGroup) return null
  return (view.childCount - 1 downTo 0).firstNotNullOfOrNull { textAt(view.getChildAt(it), x, y) }
}

/** What the first view around this one with a name is called. */
private fun nameAround(view: View): String? =
  generateSequence(view) { it.parent as? View }.firstNotNullOfOrNull { it.getTag(R.id.view_tag_native_id) as? String }

private fun topOf(view: View) = IntArray(2).also(view::getLocationInWindow)

/**
 * What's under a finger: the tag of the text, the number that the view around it has for a name, and which letter of it.
 * Empty where there's no text. For one that was `held` the phone answers with a tick, if its owner likes that.
 */
fun letterAt(context: ReactContext, tag: Int, x: Double, y: Double, held: Boolean): List<Int> {
  val root = context.find(tag) ?: return emptyList()
  val (left, down) = PixelUtil.toPixelFromDIP(x).toInt() to PixelUtil.toPixelFromDIP(y).toInt()
  // Between two paragraphs, the one that's nearer.
  val near = PixelUtil.toPixelFromDIP(NEAR).toInt()
  val text = listOf(0, -near / 2, near / 2, -near, near).firstNotNullOfOrNull { textAt(root, left, down + it) }
    ?: return emptyList()
  val name = nameAround(text)?.toIntOrNull() ?: return emptyList()
  val letters = Letters.of(text) ?: return emptyList()
  val (textLeft, textTop) = topOf(text)
  val layout = letters.layout
  val line = layout.getLineForVertical((down - textTop - letters.top).toInt())
  val letter = layout.getOffsetForHorizontal(line, (left - textLeft - text.paddingLeft).toFloat())
  // Past the last word of a line it answers with the first letter of the next.
  val last = max(layout.getLineStart(line), layout.getLineVisibleEnd(line) - 1)
  if (held) text.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
  return listOf(text.id, name, letter.coerceAtMost(last))
}

/** Less than the height of a line, in dp. */
private const val NEAR = 14f

/** Where some of the letters of a text are in the window: how far down they begin, and end. Empty if it's gone. */
fun heightsOf(context: ReactContext, tag: Int, from: Int, to: Int): List<Double> {
  val text = context.find(tag) ?: return emptyList()
  val letters = Letters.of(text) ?: return emptyList()
  val layout = letters.layout
  val (_, top) = topOf(text)
  val end = layout.text.length
  val first = layout.getLineTop(layout.getLineForOffset(from.coerceIn(0, end)))
  val last = layout.getLineBottom(layout.getLineForOffset((to - 1).coerceIn(0, end)))
  return listOf(first, last).map { PixelUtil.toDIPFromPixel(top + letters.top + it).toDouble() }
}
