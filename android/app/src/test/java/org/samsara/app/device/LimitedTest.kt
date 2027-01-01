package org.samsara.app.device

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class LimitedTest {
  private val book = ByteArray(1000) { it.toByte() }

  @Test fun `a book comes through whole, up to the last byte that's allowed`() =
    assertArrayEquals(book, Limited(ByteArrayInputStream(book), 1000).readBytes())

  @Test fun `what's longer is given up on`() {
    assertThrows(IOException::class.java) { Limited(ByteArrayInputStream(book), 999).readBytes() }
    assertThrows(IOException::class.java) { Limited(ByteArrayInputStream(book), 2).run { repeat(3) { read() } } }
  }

  @Test fun `so is a small file that unpacks into a huge one`() {
    val small = ByteArrayOutputStream()
    GZIPOutputStream(small).use { out -> repeat(50) { out.write(ByteArray(1024 * 1024)) } }
    assert(small.size() < 100_000)
    assertThrows(IOException::class.java) {
      Limited(GZIPInputStream(ByteArrayInputStream(small.toByteArray())), 10L * 1024 * 1024).readBytes()
    }
  }
}
