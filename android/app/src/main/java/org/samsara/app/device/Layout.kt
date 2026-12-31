package org.samsara.app.device

import java.io.Reader

/**
 * The words of a scan, out of the archive's file that says where each of them stands. That's ten times as large, so it's
 * gone through as it arrives. A form feed comes before each page, U+2029 before each paragraph, and lines end as usual.
 */
fun wordsOf(layout: Reader): String {
  val words = StringBuilder()
  val tag = StringBuilder()
  val text = StringBuilder()
  var inTag = false
  var inWord = false
  while (true) {
    val next = layout.read()
    if (next < 0) break
    val letter = next.toChar()
    when {
      letter == '<' -> {
        inTag = true
        tag.setLength(0)
      }
      !inTag -> if (inWord) text.append(letter)
      letter != '>' -> if (tag.length < 12) tag.append(letter)
      else -> {
        inTag = false
        when (tag.takeWhile { it != ' ' && it != '\n' }.toString()) {
          "OBJECT" -> words.append('\u000c')
          "PARAGRAPH" -> words.append('\u2029')
          "/LINE" -> words.append('\n')
          "WORD" -> {
            inWord = true
            text.setLength(0)
          }
          "/WORD" -> {
            inWord = false
            if (words.isNotEmpty() && words.last() > ' ' && words.last() != '\u2029') words.append(' ')
            words.append(text.trim())
          }
        }
      }
    }
  }
  return words.toString()
}
