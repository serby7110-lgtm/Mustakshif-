package com.sink.mustakshif.data.model

enum class SearchCollection {
    MYTH,
    STORY,
    LONG_FORM,
    AZAMA
}

data class SearchDocument(
    val id: String,
    val collection: SearchCollection,
    val contentCollection: Collection?,
    val title: String,
    val subtitle: String,
    val categoryKey: String,
    val region: String,
    val tags: List<String>,
    val snippet: String,
    val normTitle: String,
    val bareTitle: String,
    val normSubtitle: String,
    val normRegion: String,
    val normTags: List<String>,
    val normBody: String,
    val evidence: Evidence = Evidence.NARRATED,
    val isPremium: Boolean,
    val isRestrictedAzama: Boolean = false
)

data class SearchMatch(
    val id: String,
    val collection: SearchCollection,
    val title: String,
    val subtitle: String,
    val categoryKey: String,
    val snippet: String,
    val score: Int,
    val evidence: Evidence = Evidence.NARRATED,
    val isPremium: Boolean
)
