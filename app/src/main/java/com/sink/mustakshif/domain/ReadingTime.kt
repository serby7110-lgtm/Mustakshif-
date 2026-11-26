package com.sink.mustakshif.domain

import com.sink.mustakshif.data.model.AzamaEntry
import com.sink.mustakshif.data.model.ContentItem
import com.sink.mustakshif.data.model.DeepStory
import com.sink.mustakshif.data.model.LongForm
import com.sink.mustakshif.data.model.Myth
import kotlin.math.ceil

/**
 * Computes estimated Arabic reading time at 180 words per minute (rounded up, min 1 minute)
 * across ContentItem (Myth, LongForm, AzamaEntry) and optional DeepStory supplements.
 */
object ReadingTime {

    const val ARABIC_WPM = 180.0

    fun countWords(text: String?): Int {
        val trimmed = text?.trim().orEmpty()
        if (trimmed.isEmpty()) return 0
        return trimmed.split(Regex("\\s+")).count { it.isNotBlank() }
    }

    fun estimateMinutes(wordCount: Int): Int {
        return ceil(wordCount / ARABIC_WPM).toInt().coerceAtLeast(1)
    }

    fun forMyth(myth: Myth, deepStory: DeepStory? = null): Int {
        val baseWords = if (myth.wordCount > 0) {
            myth.wordCount
        } else {
            countWords(myth.title) + myth.body.sumOf { countWords(it) }
        }
        val deepWords = deepStory?.let { storyWords(it) } ?: 0
        return estimateMinutes(baseWords + deepWords)
    }

    fun forLongForm(longForm: LongForm, deepStory: DeepStory? = null): Int {
        val computedWords = if (longForm.wordCount > 0) {
            longForm.wordCount
        } else {
            longForm.chapters.sumOf { ch ->
                if (ch.wordCount > 0) ch.wordCount else countWords(ch.title) + countWords(ch.text)
            } + longForm.appendices.sumOf { app ->
                countWords(app.title) + countWords(app.text)
            } + longForm.quotes.sumOf { q ->
                countWords(q.text) + countWords(q.source)
            }
        }
        val deepWords = deepStory?.let { storyWords(it) } ?: 0
        return estimateMinutes(computedWords + deepWords)
    }

    fun forAzama(entry: AzamaEntry): Int {
        val words = if (entry.wordCount > 0) {
            entry.wordCount
        } else {
            countWords(entry.title) + countWords(entry.quote) + countWords(entry.note)
        }
        return estimateMinutes(words)
    }

    fun forContentItem(item: ContentItem, deepStory: DeepStory? = null): Int = when (item) {
        is Myth -> forMyth(item, deepStory)
        is LongForm -> forLongForm(item, deepStory)
        is AzamaEntry -> forAzama(item)
    }

    private fun storyWords(story: DeepStory): Int {
        val chWords = story.chapters.sumOf { countWords(it.title) + countWords(it.text) }
        val qWords = story.quotes.sumOf { countWords(it.text) + countWords(it.source) }
        return chWords + qWords
    }
}
