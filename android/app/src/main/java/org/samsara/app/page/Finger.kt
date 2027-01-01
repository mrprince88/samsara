package org.samsara.app.page

import android.graphics.Rect
import android.view.View
import android.view.ViewGroup
import com.facebook.react.R
import com.facebook.react.bridge.ReactContext
import com.facebook.react.uimanager.PixelUtil
import com.facebook.react.uimanager.UIManagerHelper

private fun ReactContext.find(tag: Int): View? = UIManagerHelper.getUIManagerForReactTag(this, tag)?.resolveView(tag)

/** The text at a place in the window, if there is one in this view. */
private fun textAt(view: View, x: Int, y: Int): View? {
  val box = Rect()
  if (view.visibility != View.VISIBLE || !view.getGlobalVisibleRect(box) || !box.contains(x, y)) return null
  if (Letters.of(view) != null) return view
  if (view !is ViewGroup) return null
  return (view.childCount - 1 downTo 0).firstNotNullOfOrNull { textAt(view.getChildAt(it), x, y) }
}

/** What a view is called on the other side. The one around a paragraph has the paragraph's number for a name. */
internal fun nameOf(view: View): String? = view.getTag(R.id.view_tag_native_id) as? String

/** What's under a finger: the number of the paragraph, and which letter of it. Empty where there's no text. */
fun letterAt(context: ReactContext, tag: Int, x: Double, y: Double): List<Int> {
  val root = context.find(tag) ?: return emptyList()
  val (left, down) = PixelUtil.toPixelFromDIP(x).toInt() to PixelUtil.toPixelFromDIP(y).toInt()
  // Between two paragraphs, the one that's nearer.
  val near = PixelUtil.toPixelFromDIP(NEAR).toInt()
  val text = listOf(0, -near / 2, near / 2, -near, near).firstNotNullOfOrNull { textAt(root, left, down + it) }
    ?: return emptyList()
  val name = generateSequence(text) { it.parent as? View }.firstNotNullOfOrNull(::nameOf)?.toIntOrNull()
    ?: return emptyList()
  val letters = Letters.of(text) ?: return emptyList()
  val (textLeft, textTop) = IntArray(2).also(text::getLocationInWindow)
  val line = letters.layout.getLineForVertical((down - textTop - letters.top).toInt())
  return listOf(name, letters.layout.letterAt(line, (left - textLeft - text.paddingLeft).toFloat()))
}

/** Less than the height of a line, in dp. */
internal const val NEAR = 14f
