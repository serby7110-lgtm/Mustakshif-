package com.sink.mustakshif.data.model

data class AzamaEntry(
    override val id: String,
    override val title: String,
    override val categoryId: String,
    val world: Int,
    val page: Int,
    val quote: String,
    val note: String,
    val tag: String,
    val related: List<String>,
    override val evidence: Evidence,
    override val caution: String?,
    override val sensitive: Boolean,
    override val status: Status = Status.COMPLETE,
    override val wordCount: Int = 0
) : ContentItem {
    override val collection = Collection.AZAMA
}
