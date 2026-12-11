package com.mustakshif.app.data

import android.content.Context
import com.sink.mustakshif.data.model.Access
import com.sink.mustakshif.data.model.AzamaCategoryTaxonomy
import com.sink.mustakshif.data.model.AzamaEntry
import com.sink.mustakshif.data.model.DeepStory
import com.sink.mustakshif.data.model.LongForm
import com.sink.mustakshif.data.model.Myth
import com.sink.mustakshif.data.model.MythCategoryTaxonomy
import com.sink.mustakshif.data.model.SearchCollection
import com.sink.mustakshif.data.model.SearchMatch
import com.sink.mustakshif.data.model.Status
import com.sink.mustakshif.data.model.Taxonomy
import com.sink.mustakshif.data.repo.ContentRepo
import com.sink.mustakshif.data.repo.DefaultContentRepo
import com.sink.mustakshif.domain.AccessPolicy
import com.sink.mustakshif.domain.Badges
import com.sink.mustakshif.domain.Counts

data class MythModel(
    val id: String,
    val name: String,
    val typeLabel: String,
    val category: String,
    val summary: String,
    val body: List<String>,
    val region: String,
    val readingTimeMinutes: Int,
    val heroImage: String = "",
    val isLongForm: Boolean = false,
    val isPremium: Boolean = false,
    val isHistorical: Boolean = false,
    val isAvailable: Boolean = true,
    val requiredSubscription: String? = null,
    val entryType: String = typeLabel,
    val evidenceLabels: List<String> = emptyList(),
    val targetWords: Int = 0,
    val sourcesCount: Int = 0,
    val sources: List<String> = emptyList(),
    val isPartial: Boolean = false,
    val caution: String? = null,
    val sensitive: Boolean = false
)

/**
 * Facade delegating all content loading, counting, search, and gating to
 * com.sink.mustakshif.data.repo.DefaultContentRepo (single source of truth under assets/content/).
 */
class MythRepository(context: Context) {

    private val repo: ContentRepo = DefaultContentRepo(context.applicationContext)

    fun getTaxonomy(): Taxonomy = repo.getTaxonomy()

    fun getMythCategories(): List<MythCategoryTaxonomy> = repo.getMythCategories()

    fun getAzamaCategories(): List<AzamaCategoryTaxonomy> = repo.getAzamaCategories()

    fun getMyths(): List<MythModel> = repo.getAvailableMyths().map { it.toMythModel() }

    fun getEntriesByCategory(category: String): List<MythModel> =
        repo.getMythsByCategory(category).map { it.toMythModel() }

    fun getCategoryCounts(): Map<String, Int> = repo.getCategoryCounts()

    fun getDocumentedCount(category: String): Int = repo.getDocumentedCount(category)

    fun searchEntries(query: String): List<MythModel> {
        val matches = repo.search(query, setOf(SearchCollection.MYTH, SearchCollection.LONG_FORM))
        return matches.mapNotNull { getMythById(it.id) }
    }

    fun searchUnified(
        query: String,
        collections: Set<SearchCollection> = SearchCollection.entries.toSet()
    ): List<SearchMatch> = repo.search(query, collections)

    fun getLongFormEntries(): List<LongFormEntry> =
        repo.getAvailableLongForm().map { it.toLegacyLongFormEntry() }

    fun getHiddenLongFormEntryIds(): List<String> = repo.getHiddenLongFormIds()

    fun getLongFormEntryById(id: String): LongFormEntry? =
        repo.getLongFormById(id)?.toLegacyLongFormEntry()

    fun getMythById(id: String): MythModel? = repo.getMythById(id)?.toMythModel()

    fun getDeepStory(mythId: String): DeepStory? = repo.getDeepStory(mythId)

    fun getAzamaEntries(): List<AzamaEntry> = repo.getAzamaEntries()

    fun getAzamaPreviewEntries(): List<AzamaEntry> = repo.getAzamaPreviewEntries()

    fun getAzamaById(id: String): AzamaEntry? = repo.getAzamaById(id)

    fun getAzamaByCategory(categoryId: String): List<AzamaEntry> = repo.getAzamaByCategory(categoryId)

    fun getAzamaCategoryCounts(): Map<String, Int> = repo.getAzamaCategoryCounts()

    fun formatCategoryCountLabel(categoryKey: String, count: Int): String {
        val cat = repo.getMythCategories().find { it.key == categoryKey }
        return Counts.formatCategoryCountLabel(cat, count)
    }

    fun isEntryAvailable(id: String): Boolean = repo.isEntryAvailable(id)

    fun canPurchasePremiumForEntry(entryId: String? = null): Boolean =
        repo.canPurchasePremium(entryId)

    private fun Myth.toMythModel(): MythModel {
        val longForm = repo.getLongFormById(id)
        val access = repo.getAccessById(id)
        val isPremium = access != Access.FREE
        val evLabels = if (longForm != null) {
            (longForm.chapters.map { it.evidence.label } + longForm.appendices.map { it.evidence.label }).distinct()
        } else {
            listOf(evidence.label)
        }
        return MythModel(
            id = id,
            name = title,
            typeLabel = typeLabel,
            category = categoryId,
            summary = summary,
            body = body,
            region = region,
            readingTimeMinutes = repo.getReadingTimeMinutes(id),
            heroImage = heroImage,
            isLongForm = longForm != null,
            isPremium = isPremium,
            isHistorical = longForm?.isHistorical ?: Badges.isDocumentedEvidence(evidence),
            isAvailable = status != Status.STRUCTURE,
            requiredSubscription = if (isPremium) LongForm.PREMIUM_MONTHLY_PRODUCT_ID else null,
            entryType = longForm?.entryType ?: typeLabel,
            evidenceLabels = evLabels,
            targetWords = longForm?.targetWords ?: wordCount,
            sourcesCount = maxOf(sources.size, if (Badges.isDocumentedEvidence(evidence)) 1 else 0),
            sources = sources.map { src ->
                if (src.author.isNotBlank()) "${src.title} — ${src.author}" else src.title
            }.filter { it.isNotBlank() },
            isPartial = status == Status.PARTIAL,
            caution = caution,
            sensitive = sensitive
        )
    }

    private fun LongForm.toLegacyLongFormEntry(): LongFormEntry {
        val access = repo.getAccessById(id)
        val isPremium = access != Access.FREE
        val catLabel = repo.getMythCategories().find { it.key == categoryId }?.androidTitle
            ?: repo.getTaxonomy().collections["myths"]?.categories?.get(categoryId)?.label
            ?: categoryId
        val combinedChapters = chapters.map { ch ->
            val pending = AccessPolicy.isPlaceholderText(ch.text)
            LongFormChapter(
                id = ch.chapterId(id),
                index = ch.index,
                title = ch.title,
                evidenceLabel = ch.evidence.label,
                isAppendix = false,
                isFree = ch.isFree,
                estimatedWords = ch.wordCount,
                contentPending = pending,
                paragraphs = if (pending) emptyList() else ch.text.split("\n\n").filter { it.isNotBlank() }
            )
        } + appendices.mapIndexed { offset, app ->
            val pending = AccessPolicy.isPlaceholderText(app.text)
            LongFormChapter(
                id = "${id}_app_$offset",
                index = chapters.size + offset,
                title = app.title,
                evidenceLabel = app.evidence.label,
                isAppendix = true,
                isFree = false,
                estimatedWords = 0,
                contentPending = pending,
                paragraphs = if (pending) emptyList() else app.text.split("\n\n").filter { it.isNotBlank() }
            )
        }

        return LongFormEntry(
            id = id,
            name = title,
            latinName = repo.getLongFormLatinName(id),
            category = catLabel,
            categoryKey = categoryId,
            entryType = entryType,
            isLongForm = true,
            isPremium = isPremium,
            isHistorical = isHistorical,
            isAvailable = status != Status.STRUCTURE,
            requiredSubscription = LongForm.PREMIUM_MONTHLY_PRODUCT_ID,
            heroImage = heroImage,
            evidenceLabels = (chapters.map { it.evidence.label } + appendices.map { it.evidence.label }).distinct(),
            targetWords = targetWords,
            region = repo.getLongFormRegion(id),
            approxYear = 0,
            summary = repo.getLongFormSummary(id),
            body = repo.getLongFormIntroBody(id),
            chapters = combinedChapters,
            status = status,
            caution = caution,
            sensitive = sensitive
        )
    }
}
