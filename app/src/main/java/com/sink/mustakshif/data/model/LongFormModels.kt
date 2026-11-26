package com.sink.mustakshif.data.model

data class Chapter(
    val index: Int,
    val title: String,
    val text: String,
    val evidence: Evidence,
    val wordCount: Int,
    val isFree: Boolean
) {
    fun chapterId(entryId: String): String = "${entryId}_ch_$index"
}

data class Appendix(
    val title: String,
    val text: String,
    val evidence: Evidence
)

data class LongForm(
    override val id: String,
    override val title: String,
    override val categoryId: String,
    val entryType: String,
    val isHistorical: Boolean,
    val heroImage: String,
    val targetWords: Int,
    val chapters: List<Chapter>,
    val appendices: List<Appendix>,
    val quotes: List<Quote>,
    val motifs: List<String>,
    val themes: List<String>,
    val cast: List<String>,
    val gameHooks: List<String>,
    val writingHooks: List<String>,
    override val evidence: Evidence,
    override val caution: String?,
    override val sensitive: Boolean = false,
    override val status: Status,
    override val wordCount: Int
) : ContentItem {
    override val collection = Collection.LONGFORM

    companion object {
        const val PREMIUM_MONTHLY_PRODUCT_ID = "premium_monthly"
    }
}
