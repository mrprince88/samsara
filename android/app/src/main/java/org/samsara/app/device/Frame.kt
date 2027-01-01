package org.samsara.app.device

import android.graphics.Bitmap
import android.graphics.Color
import kotlin.math.abs

private const val ACROSS = 160
private const val DOWN = 240

/** The most a frame takes on either side, and at the foot, where many posters have their small print. */
private const val SIDE = 0.14f
private const val FOOT = 0.36f

/** How light a frame is at least, and how much its colour varies. */
private const val LIGHT = 200
private const val VARIES = 26

/**
 * The plain light frame that some posters were scanned or printed with: how much of the picture it takes on the left, at
 * the top, on the right and at the foot, from 0 to 1. Null for a picture without one. One that's light all over has none.
 */
internal fun frameOf(picture: Bitmap): List<Float>? {
  val dots = Array(DOWN) { y ->
    IntArray(ACROSS) { x -> picture.getPixel((x + 0.5f).times(picture.width).div(ACROSS).toInt(), (y + 0.5f).times(picture.height).div(DOWN).toInt()) }
  }
  val edge = (DOWN / 6 until DOWN * 5 / 6).flatMap { y -> listOf(dots[y][0], dots[y][ACROSS - 1]) }
  val middle = { part: (Int) -> Int -> edge.map(part).sorted()[edge.size / 2] }
  val (r, g, b) = listOf(middle(Color::red), middle(Color::green), middle(Color::blue))
  if (minOf(r, g, b) < LIGHT) return null

  val isPlain = { x: Int, y: Int ->
    val dot = dots[y][x]
    maxOf(abs(Color.red(dot) - r), abs(Color.green(dot) - g), abs(Color.blue(dot) - b)) <= VARIES
  }
  val column = { x: Int -> (0 until DOWN).count { y -> isPlain(x, y) } / DOWN.toFloat() }
  val side = (ACROSS * SIDE).toInt()
  val left = (0 until side).takeWhile { column(it) >= 0.93f }.size
  val right = (0 until side).takeWhile { column(ACROSS - 1 - it) >= 0.93f }.size
  if (left == 0 || right == 0 || left == side || right == side) return null

  val inside = left until ACROSS - right
  val row = { y: Int -> inside.count { x -> isPlain(x, y) } / inside.count().toFloat() }
  val foot = (DOWN * FOOT).toInt()
  val top = (0 until foot).takeWhile { row(it) >= 0.72f }.size
  // Lines of small print stand on the frame, so it goes on until the picture begins.
  val print = (0 until foot).takeWhile { row(DOWN - 1 - it) >= 0.3f }.size
  val bottom = if (print < foot) print else (0 until foot).takeWhile { row(DOWN - 1 - it) >= 0.72f }.size
  return listOf(left / ACROSS.toFloat(), top / DOWN.toFloat(), right / ACROSS.toFloat(), bottom / DOWN.toFloat())
}

private const val COLUMNS = 32
private const val ROWS = 48

/** The part of a poster that's seen at the top of its page, where nothing lies over it. */
private const val FROM = 0.19f
private const val TO = 0.6f

/** With less than this in it there's hardly more than sky to see. Most posters have twice as much. */
private const val EMPTY = 24f

/**
 * How far down a poster should begin, from 0 to 0.35. Some have nothing but sky or a plain colour where others have faces,
 * and what they're about is further down. All others begin at their top.
 */
internal fun sceneOf(picture: Bitmap): Float {
  val half = Bitmap.createScaledBitmap(picture, COLUMNS * 4, ROWS * 4, true)
  val small = Bitmap.createScaledBitmap(Bitmap.createScaledBitmap(half, COLUMNS * 2, ROWS * 2, true), COLUMNS, ROWS, true)
  val grey = Array(ROWS) { y ->
    IntArray(COLUMNS) { x -> small.getPixel(x, y).let { (Color.red(it) * 299 + Color.green(it) * 587 + Color.blue(it) * 114) / 1000 } }
  }
  val rows = grey.indices.map { y ->
    val across = (1 until COLUMNS).sumOf { abs(grey[y][it] - grey[y][it - 1]) } / (COLUMNS - 1f)
    val down = if (y == 0) 0f else (0 until COLUMNS).sumOf { abs(grey[y][it] - grey[y - 1][it]) } / COLUMNS.toFloat()
    across + down
  }
  val seen = { lower: Float -> rows.subList(((FROM + lower) * ROWS).toInt(), ((TO + lower) * ROWS).toInt()).average().toFloat() }
  val first = seen(0f)
  if (first >= EMPTY) return 0f
  val best = (0..7).map { it * 0.05f }.maxBy(seen)
  return if (seen(best) >= first * 1.5f) best else 0f
}
