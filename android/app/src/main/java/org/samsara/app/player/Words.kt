package org.samsara.app.player

import java.text.BreakIterator
import java.util.Locale
import org.json.JSONObject

/** The words of a book or an article that's being read aloud: one piece of text for each of its paragraphs. */
class Words(val language: String, private val paragraphs: List<String>) {
  /** A few sentences that are said in one go. `start` is how many letters come before them in their part of the book. */
  class Phrase(val paragraph: Int, val start: Int, val text: String)

  /** A part of the book, cut up for the voice. */
  class Part(val phrases: List<Phrase>, private val sentences: IntArray, val length: Int) {
    /** Which phrase the letter at `at` is in, or the next one if it's between two. */
    fun phraseAt(at: Int): Int {
      var low = 0
      var high = phrases.size
      while (low < high) {
        val middle = (low + high) / 2
        if (phrases[middle].start + phrases[middle].text.length <= at) low = middle + 1 else high = middle
      }
      return low
    }

    /** Where the sentence around a letter begins. */
    fun sentenceAt(at: Int): Int = sentences.getOrElse(before(at)) { 0 }

    /** Where the one after it does. */
    fun sentenceAfter(at: Int): Int = sentences.getOrElse(before(at) + 1) { length }

    private fun before(at: Int): Int {
      val found = sentences.binarySearch(at)
      return if (found >= 0) found else -found - 2
    }
  }

  /** `from` and `to` count paragraphs. */
  fun part(from: Int, to: Int): Part {
    val phrases = mutableListOf<Phrase>()
    val sentences = mutableListOf<Int>()
    val breaks = BreakIterator.getSentenceInstance(Locale.forLanguageTag(language))
    var before = 0
    for (paragraph in from.coerceAtLeast(0) until to.coerceAtMost(paragraphs.size)) {
      val text = paragraphs[paragraph]
      var begun = 0
      for (end in endsOf(text, breaks)) {
        sentences += before + (begun until end).first { it == end - 1 || !text[it].isWhitespace() }
        val last = phrases.lastOrNull()
        val said = text.substring(begun, end)
        if (last != null && last.paragraph == paragraph && last.text.length + said.length <= LONG_ENOUGH) {
          phrases[phrases.size - 1] = Phrase(paragraph, last.start, last.text + said)
        } else {
          phrases += Phrase(paragraph, before + begun, said)
        }
        begun = end
      }
      before += text.length
    }
    return Part(phrases, sentences.toIntArray(), before)
  }

  private fun endsOf(text: String, breaks: BreakIterator): List<Int> {
    if (text.isBlank()) return emptyList()
    val ends = mutableListOf<Int>()
    var begun = 0
    breaks.setText(text)
    var end = breaks.next()
    while (end != BreakIterator.DONE) {
      // "Mr. Badger" is one name, and not the end of a sentence.
      if (end == text.length || !SHORTENED.containsMatchIn(text.substring((end - 8).coerceAtLeast(begun), end))) {
        while (end - begun > MOST) {
          val space = text.lastIndexOf(' ', begun + MOST).takeIf { it > begun } ?: (begun + MOST - 1)
          begun = space + 1
          ends += begun
        }
        if (text.substring(begun, end).isBlank()) ends.removeLastOrNull()
        ends += end
        begun = end
      }
      end = breaks.next()
    }
    return ends
  }

  companion object {
    /** Voices sound best with a few sentences at once, but going on after a pause should not mean hearing half a page again. */
    private const val LONG_ENOUGH = 240

    /** No voice takes more than 4000 letters. */
    private const val MOST = 3000
    private val SHORTENED = Regex("(?:^|[\\s(\"“‘'])(?:Mrs?|Ms|Dr|St|Prof|Rev|Hon|Capt|Col|Gen|Lt|Sgt|Jr|Sr|vs|No|Vol|Messrs|\\p{Lu})\\.\\s*$")

    fun of(json: String): Words = JSONObject(json).run {
      val paragraphs = getJSONArray("paragraphs")
      Words(getString("language"), List(paragraphs.length()) { paragraphs.getString(it) })
    }
  }
}
