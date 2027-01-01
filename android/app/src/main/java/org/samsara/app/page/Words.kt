package org.samsara.app.page

import android.text.Layout
import kotlin.math.max

/** A letter of the book: which paragraph it's in, and how far into it. */
data class Spot(val block: Int, val letter: Int) : Comparable<Spot> {
  override fun compareTo(other: Spot) = compareValuesBy(this, other, Spot::block, Spot::letter)
}

/** Everything from one letter up to another, which isn't part of it any more. */
data class Stretch(val from: Spot, val to: Spot) {
  /** From the beginning of whichever begins first to the end of whichever ends last. */
  infix fun with(other: Stretch) = Stretch(minOf(from, other.from), maxOf(to, other.to))
}

/** Where a word begins and ends, and where it does with the commas and quotation marks that cling to it. */
class Word(val from: Int, val to: Int, val before: Int, val after: Int)

private const val DASHES = "\u2012\u2013\u2014\u2015"

/** What stands between two words. Old books have two hyphens for a dash. */
private fun CharSequence.parts(at: Int): Boolean {
  val letter = this[at]
  return letter.isWhitespace() || letter in DASHES || letter == '-' && (getOrNull(at - 1) == '-' || getOrNull(at + 1) == '-')
}

/** Vowel signs belong to a Hindi word as much as its letters do. */
private fun Char.isOfWord() = isLetterOrDigit() || isSurrogate() || this == '\u200c' || this == '\u200d' || when (category) {
  CharCategory.NON_SPACING_MARK, CharCategory.COMBINING_SPACING_MARK -> true
  else -> false
}

/** The word with this letter in it. Between two it's the one before. Null if there are none. */
fun wordAt(text: CharSequence, letter: Int): Word? {
  if (text.isEmpty()) return null
  val near = letter.coerceIn(text.indices)
  val at = (near downTo 0).firstOrNull { !text.parts(it) } ?: (near until text.length).firstOrNull { !text.parts(it) }
    ?: return null
  var before = at
  while (before > 0 && !text.parts(before - 1)) before--
  var after = at + 1
  while (after < text.length && !text.parts(after)) after++
  val from = (before until after).firstOrNull { text[it].isOfWord() } ?: return Word(before, after, before, after)
  val to = (after - 1 downTo from).first { text[it].isOfWord() } + 1
  return Word(from, to, before, after)
}

/** Which letter of a line is this far to the right. Past its end it's the last one. */
internal fun Layout.letterAt(line: Int, x: Float): Int {
  val first = getLineStart(line)
  // The layout answers with the gap between two letters that's nearest.
  val gap = getOffsetForHorizontal(line, x)
  val letter = if (gap > first && getPrimaryHorizontal(gap) > x) gap - 1 else gap
  return letter.coerceIn(first, max(first, getLineVisibleEnd(line) - 1))
}

/** How far to the right some letters end. Asked for the end of a line, a layout answers with the start of the next. */
internal fun Layout.endOf(to: Int): Float {
  val line = getLineForOffset(to - 1)
  return if (to < getLineEnd(line)) getPrimaryHorizontal(to) else getLineRight(line)
}
