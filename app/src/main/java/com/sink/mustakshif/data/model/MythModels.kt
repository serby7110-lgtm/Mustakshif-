package com.sink.mustakshif.data.model

data class Source(
    val title: String,
    val author: String,
    val era: String
)

data class EraNote(
    val era: String,
    val note: String
)

data class Myth(
    override val id: String,
    override val title: String,
    val latinName: String?,
    override val categoryId: String,
    val typeLabel: String,
    val summary: String,
    val body: List<String>,
    val sources: List<Source>,
    val timeline: List<EraNote>,
    val region: String,
    val coords: Pair<Int, Int>?,
    val tags: List<String>,
    val related: List<String>,
    val heroImage: String,
    val hasDeepStory: Boolean,
    override val evidence: Evidence = Evidence.NARRATED,
    override val caution: String? = null,
    override val sensitive: Boolean = false,
    override val status: Status = Status.COMPLETE,
    override val wordCount: Int = 0
) : ContentItem {
    override val collection = Collection.MYTHS
}
