package com.sink.mustakshif.domain

import com.sink.mustakshif.data.model.AzamaCategoryTaxonomy
import com.sink.mustakshif.data.model.AzamaEntry
import com.sink.mustakshif.data.model.Collection
import com.sink.mustakshif.data.model.DeepStory
import com.sink.mustakshif.data.model.Evidence
import com.sink.mustakshif.data.model.LongForm
import com.sink.mustakshif.data.model.Myth
import com.sink.mustakshif.data.model.MythCategoryTaxonomy
import com.sink.mustakshif.data.model.Status
import com.sink.mustakshif.data.repo.ContentRepo

/**
 * Pure derived-count helpers. Zero hardcoded numbers; every counter is computed
 * directly from live, available datasets via ContentRepo.all(collection).
 */
object Counts {

    private val DOCUMENTED_EVIDENCE = setOf(
        Evidence.QURAN,
        Evidence.HADITH_SAHIH,
        Evidence.HISTORICAL,
        Evidence.EXEGETES
    )

    fun tile(repo: ContentRepo, collection: Collection, categoryId: String): Int {
        val normalized = normalizeCategoryKey(categoryId)
        return repo.all(collection).count {
            it.categoryId == normalized && it.status != Status.STRUCTURE
        }
    }

    fun documented(repo: ContentRepo, categoryId: String): Int {
        val normalized = normalizeCategoryKey(categoryId)
        return repo.all(Collection.MYTHS)
            .filterIsInstance<Myth>()
            .count { it.categoryId == normalized && (it.sources.isNotEmpty() || it.hasDeepStory) }
    }

    fun totalAvailableMyths(
        myths: List<Myth>,
        longForm: List<LongForm>,
        longFormSummaries: Map<String, String> = emptyMap(),
        longFormBodies: Map<String, List<String>> = emptyMap(),
        stories: Map<String, DeepStory> = emptyMap()
    ): Int = buildMergedAvailableMyths(
        myths = myths,
        longForm = longForm,
        longFormSummaries = longFormSummaries,
        longFormBodies = longFormBodies,
        stories = stories
    ).size

    fun mythsCountByCategory(
        myths: List<Myth>,
        longForm: List<LongForm>,
        categories: List<MythCategoryTaxonomy>,
        longFormSummaries: Map<String, String> = emptyMap(),
        longFormBodies: Map<String, List<String>> = emptyMap(),
        stories: Map<String, DeepStory> = emptyMap()
    ): Map<String, Int> {
        val merged = buildMergedAvailableMyths(
            myths = myths,
            longForm = longForm,
            longFormSummaries = longFormSummaries,
            longFormBodies = longFormBodies,
            stories = stories
        )
        val counts = linkedMapOf<String, Int>()
        for (cat in categories) {
            counts[cat.key] = 0
        }
        for (entry in merged) {
            counts[entry.categoryId] = (counts[entry.categoryId] ?: 0) + 1
        }
        return counts
    }

    fun documentedCountForCategory(
        myths: List<Myth>,
        longForm: List<LongForm>,
        stories: Map<String, DeepStory>,
        categoryKey: String,
        longFormSummaries: Map<String, String> = emptyMap(),
        longFormBodies: Map<String, List<String>> = emptyMap()
    ): Int {
        val normalizedKey = normalizeCategoryKey(categoryKey)
        val entries = buildMergedAvailableMyths(
            myths = myths,
            longForm = longForm,
            longFormSummaries = longFormSummaries,
            longFormBodies = longFormBodies,
            stories = stories
        ).filter { it.categoryId == normalizedKey }

        return entries.count { entry ->
            entry.sources.isNotEmpty() ||
                entry.evidence in DOCUMENTED_EVIDENCE ||
                entry.hasDeepStory ||
                stories[entry.id]?.chapters?.isNotEmpty() == true
        }
    }

    fun totalAzama(entries: List<AzamaEntry>): Int = entries.size

    fun azamaCountByCategory(
        entries: List<AzamaEntry>,
        categories: List<AzamaCategoryTaxonomy>
    ): Map<String, Int> {
        val counts = linkedMapOf<String, Int>()
        for (cat in categories) {
            counts[cat.id] = 0
        }
        for (entry in entries) {
            if (entry.categoryId in counts) {
                counts[entry.categoryId] = (counts[entry.categoryId] ?: 0) + 1
            }
        }
        return counts
    }

    fun formatCategoryCountLabel(
        taxonomy: MythCategoryTaxonomy?,
        count: Int
    ): String {
        val suffix = taxonomy?.countSuffix.orEmpty().trim()
        return if (suffix.isEmpty()) "$count" else "$count $suffix"
    }

    fun normalizeCategoryKey(raw: String): String =
        if (raw == "الشخصيات" || raw == "شخصيات" || raw == "characters") "personalities" else raw

    fun buildMergedAvailableMyths(
        myths: List<Myth>,
        longForm: List<LongForm>,
        longFormSummaries: Map<String, String> = emptyMap(),
        longFormBodies: Map<String, List<String>> = emptyMap(),
        stories: Map<String, DeepStory> = emptyMap()
    ): List<Myth> {
        val hiddenLongIds = longForm
            .filterNot { AccessPolicy.isAvailable(it) }
            .map { it.id }
            .toSet()

        val merged = linkedMapOf<String, Myth>()
        for (entry in myths) {
            if (entry.id !in hiddenLongIds && AccessPolicy.isAvailable(entry)) {
                merged[entry.id] = entry
            }
        }
        for (lf in longForm) {
            if (AccessPolicy.isAvailable(lf)) {
                val existing = merged[lf.id]
                val summary = longFormSummaries[lf.id]?.takeIf { it.isNotBlank() }
                    ?: existing?.summary
                    ?: lf.chapters.firstOrNull()?.title.orEmpty()
                val body = longFormBodies[lf.id]?.takeIf { it.isNotEmpty() }
                    ?: existing?.body
                    ?: lf.chapters.take(1).map { it.text }
                merged[lf.id] = Myth(
                    id = lf.id,
                    title = lf.title,
                    latinName = existing?.latinName,
                    categoryId = lf.categoryId.ifBlank { "personalities" },
                    typeLabel = lf.entryType.ifBlank { "قصة طويلة" },
                    summary = summary,
                    body = body,
                    sources = existing?.sources ?: emptyList(),
                    timeline = existing?.timeline ?: emptyList(),
                    region = existing?.region.orEmpty(),
                    coords = existing?.coords,
                    tags = existing?.tags ?: emptyList(),
                    related = existing?.related ?: emptyList(),
                    heroImage = lf.heroImage,
                    hasDeepStory = stories.containsKey(lf.id) || lf.chapters.isNotEmpty(),
                    evidence = lf.evidence,
                    caution = lf.caution,
                    sensitive = lf.sensitive,
                    status = lf.status,
                    wordCount = lf.wordCount
                )
            }
        }
        return merged.values.toList()
    }
}
