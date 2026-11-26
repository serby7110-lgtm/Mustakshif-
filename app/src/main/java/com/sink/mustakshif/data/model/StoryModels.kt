package com.sink.mustakshif.data.model

data class Quote(
    val text: String,
    val source: String,
    val literal: Boolean
)

data class DeepChapter(
    val title: String,
    val text: String,
    val evidence: Evidence = Evidence.NARRATED,
    val source: String = "",
    val isAppendix: Boolean = false,
    val isFree: Boolean = true,
    val wordCount: Int = 0,
    val estimatedReadingMinutes: Int = 1
)

data class DeepScene(
    val title: String,
    val text: String
)

data class DeepStory(
    val mythId: String,
    val title: String = "",
    val summary: String = "",
    val heroImage: String = "",
    val evidenceLabels: List<String> = emptyList(),
    val isPremium: Boolean = false,
    val requiredSubscription: String = "",
    val chaptersCount: Int = 0,
    val totalWords: Int = 0,
    val estimatedReadingMinutes: Int = 1,
    val source: String = "",
    val chapters: List<DeepChapter> = emptyList(),
    val quotes: List<Quote> = emptyList(),
    val motifs: List<String> = emptyList(),
    val themes: List<String> = emptyList(),
    val cast: List<String> = emptyList(),
    val writingHooks: List<String> = emptyList(),
    val storyHooks: List<String> = emptyList(),
    val traits: List<String> = emptyList(),
    val scenes: List<DeepScene> = emptyList(),
    val decision: String = ""
)
