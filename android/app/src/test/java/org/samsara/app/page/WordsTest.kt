package org.samsara.app.page

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WordsTest {
  /** The word at the first place this stands in the text, bare and with what clings to it. */
  private fun at(text: String, part: String): Pair<String, String> {
    val word = wordAt(text, text.indexOf(part))!!
    return text.substring(word.from, word.to) to text.substring(word.before, word.after)
  }

  @Test fun `a word goes without its commas and quotation marks`() {
    assertEquals("Hush" to "“Hush!”", at("“Hush!” said the Rabbit.", "us"))
    assertEquals("Rabbit" to "Rabbit.", at("“Hush!” said the Rabbit.", "it."))
    assertEquals("don't" to "don't,", at("I don't, really", "n't"))
    assertEquals("well-known" to "well-known", at("a well-known face", "known"))
  }

  @Test fun `a dash parts two words, also as two hyphens`() {
    assertEquals("garden" to "garden", at("that garden—how", "gar"))
    assertEquals("how" to "how", at("that garden—how", "how"))
    assertEquals("constant" to "constant", at("noise--constant", "const"))
    assertEquals("noise" to "noise", at("noise--constant", "noise"))
  }

  @Test fun `in Hindi the vowel signs are part of it, and the bar at the end isn't`() {
    assertEquals("गया" to "गया।", at("वह घर गया।", "गया"))
    assertEquals("की" to "की", at("राम की गाय", "की"))
    assertEquals("में" to "में,", at("घर में, वह", "में"))
  }

  @Test fun `between two words it's the one before`() {
    assertEquals("One" to "One", at("One  two", " "))
    assertEquals("One" to "One", at("  One two", " "))
    assertEquals("two" to "two", at("One two  ", "  "))
  }

  @Test fun `dots without letters are a word of their own`() {
    assertEquals("***" to "***", at("end *** begin", "***"))
    assertNull(wordAt("", 0))
    assertNull(wordAt("   ", 1))
    assertEquals(3, wordAt("One", 99)!!.to)
  }

  @Test fun `stretches are as long as both together`() {
    val one = Stretch(Spot(3, 40), Spot(3, 44))
    assertEquals(Stretch(Spot(2, 90), Spot(3, 44)), one with Stretch(Spot(2, 90), Spot(2, 95)))
    assertEquals(Stretch(Spot(3, 40), Spot(4, 2)), one with Stretch(Spot(4, 0), Spot(4, 2)))
    assertEquals(one, one with one)
  }
}
