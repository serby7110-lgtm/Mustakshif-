package com.sink.mustakshif.data.repo

import android.content.Context
import com.sink.mustakshif.data.ContentBundle
import com.sink.mustakshif.data.ContentLoader
import com.sink.mustakshif.data.model.Access
import com.sink.mustakshif.data.model.AzamaCategoryTaxonomy
import com.sink.mustakshif.data.model.AzamaEntry
import com.sink.mustakshif.data.model.Collection
import com.sink.mustakshif.data.model.ContentItem
import com.sink.mustakshif.data.model.DeepStory
import com.sink.mustakshif.data.model.LongForm
import com.sink.mustakshif.data.model.Myth
import com.sink.mustakshif.data.model.MythCategoryTaxonomy
import com.sink.mustakshif.data.model.SearchCollection
import com.sink.mustakshif.data.model.SearchMatch
import com.sink.mustakshif.data.model.Source
import com.sink.mustakshif.data.model.Taxonomy
import com.sink.mustakshif.data.search.SearchIndex
import com.sink.mustakshif.domain.AccessPolicy
import com.sink.mustakshif.domain.Counts
import com.sink.mustakshif.domain.ReadingTime

/**
 * Single unified interface for all Mustakshif content:
 * taxonomy, myths, deep stories, long-form works, Kitab al-Azama, and unified search.
 */
interface ContentRepo {
    fun getTaxonomy(): Taxonomy
    fun getMythCategories(): List<MythCategoryTaxonomy>
    fun getAzamaCategories(): List<AzamaCategoryTaxonomy>

    fun all(collection: Collection): List<ContentItem>
    fun byId(id: String): ContentItem?
    fun byCategory(collection: Collection, categoryId: String): List<ContentItem>
    fun getAllAvailableItems(): List<ContentItem>
    fun getAccess(item: ContentItem): Access
    fun getAccessById(id: String): Access

    fun getAvailableMyths(): List<Myth>
    fun getMythById(id: String): Myth?
    fun getMythsByCategory(category: String): List<Myth>
    fun getDocumentedCount(category: String): Int
    fun getCategoryCounts(): Map<String, Int>

    fun getDeepStory(mythId: String): DeepStory?

    fun getAvailableLongForm(): List<LongForm>
    fun getHiddenLongFormIds(): List<String>
    fun getLongFormById(id: String): LongForm?
    fun getLongFormSummary(id: String): String
    fun getLongFormIntroBody(id: String): List<String>
    fun getLongFormRegion(id: String): String
    fun getLongFormLatinName(id: String): String
    fun getLongFormSources(id: String): List<Source>

    fun getAzamaEntries(): List<AzamaEntry>
    fun getAzamaById(id: String): AzamaEntry?
    fun getAzamaByCategory(categoryId: String): List<AzamaEntry>
    fun getAzamaPreviewEntries(): List<AzamaEntry>
    fun getAzamaCategoryCounts(): Map<String, Int>

    fun getReadingTimeMinutes(entryId: String): Int
    fun isEntryAvailable(entryId: String): Boolean
    fun canPurchasePremium(entryId: String? = null): Boolean

    fun search(
        query: String,
        collections: Set<SearchCollection> = SearchCollection.entries.toSet()
    ): List<SearchMatch>
}

class DefaultContentRepo(context: Context) : ContentRepo {

    private val bundle: ContentBundle = ContentLoader.load(context.applicationContext)

    private val mergedAvailableMyths: List<Myth> by lazy {
        Counts.buildMergedAvailableMyths(
            myths = bundle.myths,
            longForm = bundle.longForm,
            longFormSummaries = bundle.longFormSummaries,
            longFormBodies = bundle.longFormBodies,
            stories = bundle.stories
        )
    }

    private val availableLongForm: List<LongForm> by lazy {
        bundle.longForm.filter { AccessPolicy.isAvailable(it) }
    }

    private val searchIndex: SearchIndex by lazy {
        SearchIndex(
            myths = bundle.myths,
            stories = bundle.stories,
            longForm = bundle.longForm,
            azama = bundle.azama,
            accessById = bundle.accessById,
            longFormSummaries = bundle.longFormSummaries,
            longFormBodies = bundle.longFormBodies
        )
    }

    override fun getTaxonomy(): Taxonomy = bundle.taxonomy

    override fun getMythCategories(): List<MythCategoryTaxonomy> = bundle.taxonomy.mythCategories

    override fun getAzamaCategories(): List<AzamaCategoryTaxonomy> = bundle.taxonomy.azamaCategories

    override fun all(collection: Collection): List<ContentItem> = when (collection) {
        Collection.MYTHS -> mergedAvailableMyths
        Collection.AZAMA -> bundle.azama
        Collection.LONGFORM -> availableLongForm
    }

    override fun byId(id: String): ContentItem? {
        val canonical = resolveCanonicalId(id)
        return availableLongForm.find { it.id == canonical }
            ?: mergedAvailableMyths.find { it.id == canonical }
            ?: bundle.azama.find { it.id == canonical }
    }

    override fun byCategory(collection: Collection, categoryId: String): List<ContentItem> {
        val normalized = if (collection == Collection.MYTHS || collection == Collection.LONGFORM) {
            Counts.normalizeCategoryKey(categoryId)
        } else {
            categoryId
        }
        return all(collection).filter { it.categoryId == normalized }
    }

    override fun getAllAvailableItems(): List<ContentItem> =
        mergedAvailableMyths + availableLongForm + bundle.azama

    override fun getAccess(item: ContentItem): Access =
        AccessPolicy.accessFor(item, bundle.accessById)

    override fun getAccessById(id: String): Access {
        val canonical = resolveCanonicalId(id)
        return bundle.accessById[canonical] ?: bundle.accessById[id] ?: Access.FREE
    }

    override fun getAvailableMyths(): List<Myth> = mergedAvailableMyths

    override fun getMythById(id: String): Myth? {
        val canonical = resolveCanonicalId(id)
        return mergedAvailableMyths.find { it.id == canonical || it.id == id }
    }

    override fun getMythsByCategory(category: String): List<Myth> {
        val normalized = Counts.normalizeCategoryKey(category)
        return mergedAvailableMyths.filter { it.categoryId == normalized }
    }

    override fun getDocumentedCount(category: String): Int =
        Counts.documented(this, category)

    override fun getCategoryCounts(): Map<String, Int> =
        bundle.taxonomy.mythCategories.associate { cat ->
            cat.key to Counts.tile(this, Collection.MYTHS, cat.key)
        }

    override fun getDeepStory(mythId: String): DeepStory? {
        if (mythId.isBlank()) return null
        val canonical = resolveCanonicalId(mythId)
        val alias = STORY_ID_ALIASES[canonical] ?: STORY_ID_ALIASES[mythId]
        return when {
            bundle.stories.containsKey(canonical) -> bundle.stories[canonical]
            alias != null && bundle.stories.containsKey(alias) -> bundle.stories[alias]
            bundle.stories.containsKey(mythId) -> bundle.stories[mythId]
            mythId.startsWith("al-") && bundle.stories.containsKey("myth-${mythId.removePrefix("al-")}") ->
                bundle.stories["myth-${mythId.removePrefix("al-")}"]
            else -> null
        }
    }

    override fun getAvailableLongForm(): List<LongForm> = availableLongForm

    override fun getHiddenLongFormIds(): List<String> =
        bundle.longForm.filterNot { AccessPolicy.isAvailable(it) }.map { it.id }

    override fun getLongFormById(id: String): LongForm? {
        val canonical = resolveCanonicalId(id)
        return availableLongForm.find { it.id == canonical || it.id == id }
    }

    override fun getLongFormSummary(id: String): String =
        bundle.longFormSummaries[id].orEmpty()

    override fun getLongFormIntroBody(id: String): List<String> =
        bundle.longFormBodies[id].orEmpty()

    override fun getLongFormRegion(id: String): String =
        bundle.longFormRegions[id].orEmpty()

    override fun getLongFormLatinName(id: String): String =
        bundle.longFormLatinNames[id].orEmpty()

    override fun getLongFormSources(id: String): List<Source> =
        bundle.longFormSources[id].orEmpty()

    override fun getAzamaEntries(): List<AzamaEntry> = bundle.azama

    override fun getAzamaById(id: String): AzamaEntry? {
        val canonical = resolveCanonicalId(id)
        return bundle.azama.find { it.id == canonical || it.id == id }
    }

    override fun getAzamaByCategory(categoryId: String): List<AzamaEntry> =
        bundle.azama.filter { it.categoryId == categoryId }

    override fun getAzamaPreviewEntries(): List<AzamaEntry> =
        bundle.azama.filterNot { AccessPolicy.isAzamaRestricted(it) }

    override fun getAzamaCategoryCounts(): Map<String, Int> =
        bundle.taxonomy.azamaCategories.associate { cat ->
            cat.id to Counts.tile(this, Collection.AZAMA, cat.id)
        }

    override fun getReadingTimeMinutes(entryId: String): Int {
        val canonical = resolveCanonicalId(entryId)
        val longForm = getLongFormById(canonical)
        val deep = getDeepStory(canonical)
        if (longForm != null) {
            return ReadingTime.forLongForm(longForm, deep)
        }
        val myth = getMythById(canonical)
        if (myth != null) {
            return ReadingTime.forMyth(myth, deep)
        }
        val azama = getAzamaById(canonical) ?: return 1
        return ReadingTime.forAzama(azama)
    }

    override fun isEntryAvailable(entryId: String): Boolean {
        val canonical = resolveCanonicalId(entryId)
        return getMythById(canonical) != null || getLongFormById(canonical) != null || getAzamaById(canonical) != null
    }

    override fun canPurchasePremium(entryId: String?): Boolean =
        AccessPolicy.canPurchasePremium(
            entryId = entryId?.let { resolveCanonicalId(it) },
            myths = bundle.myths,
            longForm = bundle.longForm,
            accessById = bundle.accessById
        )

    override fun search(query: String, collections: Set<SearchCollection>): List<SearchMatch> =
        searchIndex.search(query, collections)

    private fun resolveCanonicalId(rawId: String): String {
        val trimmed = rawId.trim()
        if (trimmed.isEmpty()) return trimmed
        LEGACY_ID_ALIASES[trimmed]?.let { return it }
        if (bundle.myths.any { it.id == trimmed } ||
            bundle.longForm.any { it.id == trimmed } ||
            bundle.azama.any { it.id == trimmed } ||
            bundle.stories.containsKey(trimmed)
        ) {
            return trimmed
        }
        val unprefixed = trimmed.removePrefix("al-")
        listOf("myth-$trimmed", "myth-$unprefixed", "lf-$trimmed", "lf-$unprefixed", "az-$trimmed").forEach { candidate ->
            if (bundle.myths.any { it.id == candidate } ||
                bundle.longForm.any { it.id == candidate } ||
                bundle.azama.any { it.id == candidate } ||
                bundle.stories.containsKey(candidate)
            ) {
                return candidate
            }
        }
        return trimmed
    }

    companion object {
        private val LEGACY_ID_ALIASES = mapOf(
            "ghul" to "myth-ghul",
            "al-ghul" to "myth-ghul",
            "anqa" to "myth-anqa",
            "al-anqa" to "myth-anqa",
            "irm" to "myth-irm",
            "iram-dhat-al-imad" to "myth-irm",
            "juha" to "myth-juha",
            "dhul-qarnayn" to "lf-dhul-qarnayn",
            "sinbad" to "lf-sinbad",
            "ibn-battuta" to "lf-ibn-battuta",
            "az-hut" to "az-w25",
            "az-jasad" to "az-w26",
            "az-ghashi" to "az-w27"
        )

        private val STORY_ID_ALIASES = mapOf(
            "al-ghul" to "myth-ghul",
            "al-anqa" to "myth-anqa",
            "iram-dhat-al-imad" to "myth-irm",
            "al-si-la" to "myth-saqlaba",
            "al-hama" to "myth-hama",
            "wadi-abqar" to "myth-wad_abqar",
            "al-sulayk" to "myth-al-sulayk",
            "jadhima-al-abrash" to "myth-jadhima",
            "al-shiqq" to "myth-shiqq-satih",
            "kahana-arrafa" to "myth-kahana",
            "nasnas" to "myth-nasanis"
        )
    }
}
