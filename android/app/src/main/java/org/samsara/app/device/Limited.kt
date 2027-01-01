package org.samsara.app.device

import java.io.FilterInputStream
import java.io.IOException
import java.io.InputStream

/**
 * Gives up on what goes on for longer than any book does. Anybody can put a file in the archive, and a small one can be
 * made to unpack into so much that it fills the phone.
 */
class Limited(input: InputStream, private var left: Long) : FilterInputStream(input) {
  private fun take(bytes: Int) {
    left -= bytes
    if (left < 0) throw IOException("This is more than a book holds")
  }

  override fun read(): Int = super.read().also { if (it >= 0) take(1) }

  override fun read(into: ByteArray, from: Int, most: Int): Int = super.read(into, from, most).also { if (it > 0) take(it) }
}
