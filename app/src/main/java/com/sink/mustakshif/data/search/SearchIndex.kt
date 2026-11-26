package com.sink.mustakshif.data.search

import com.sink.mustakshif.data.model.Access
import com.sink.mustakshif.data.model.AzamaEntry
import com.sink.mustakshif.data.model.Collection
import com.sink.mustakshif.data.model.DeepStory
import com.sink.mustakshif.data.model.LongForm
import com.sink.mustakshif.data.model.Myth
import com.sink.mustakshif.data.model.SearchCollection
import com.sink.mustakshif.data.model.SearchDocument
import com.sink.mustakshif.data.model.SearchMatch
import com.sink.mustakshif.domain.AccessPolicy
import com.sink.mustakshif.domain.Counts

/**
 * Single unified pre-normalized search index across ALL collections:
 * Myths, Deep Stories, Long-Form Works, and Kitab al-Azama.
 * Enforces AccessPolicy: excludes incomplete entries (Status != COMPLETE)
 * and hides quote/note snippets for sensitive or caution-tagged Azama entries.
 */
class SearchIndex(
    myths: List<Myth>,
    stories: Map<String, DeepStory>,
    longForm: List<LongForm>,
    azama: List<AzamaEntry>,
    accessById: Map<String, Access> = emptyMap(),
    longFormSummaries: Map<String, String> = emptyMap(),
    longFormBodies: Map<String, List<String>> = emptyMap()
) {

    private val documents: List<SearchDocument> = buildList {
        val mergedMyths = Counts.buildMergedAvailableMyths(
            myths = myths,
            longForm = longForm,
            longFormSummaries = longFormSummaries,
            longFormBodies = longFormBodies,
            stories = stories
        )
        val longFormById = longForm.filter { AccessPolicy.isAvailable(it) }.associateBy { it.id }

        for (entry in mergedMyths) {
            val lf = longFormById[entry.id]
            val story = stories[entry.id]
            val collection = if (lf != null) SearchCollection.LONG_FORM else SearchCollection.MYTH
            val contentCol = if (lf != null) Collection.LONGFORM else Collection.MYTHS
            val access = AccessPolicy.accessFor(lf ?: entry, accessById)
            val isRestricted = entry.sensitive || !entry.caution.isNullOrBlank()

            val bodyParts = buildList {
                if (!isRestricted) {
                    addAll(entry.body.filterNot { AccessPolicy.isPlaceholderText(it) })
                    if (lf != null) {
                        lf.chapters.filterNot { AccessPolicy.isPlaceholderText(it.text) }.forEach { ch ->
                            add(ch.title)
                            add(ch.text)
                        }
                        lf.appendices.filterNot { AccessPolicy.isPlaceholderText(it.text) }.forEach { app ->
                            add(app.title)
                            add(app.text)
                        }
                    }
                    if (story != null) {
                        story.chapters.filterNot { AccessPolicy.isPlaceholderText(it.text) }.forEach { ch ->
                            add(ch.title)
                            add(ch.text)
                        }
                    }
                }
            }

            add(
                SearchDocument(
                    id = entry.id,
                    collection = collection,
                    contentCollection = contentCol,
                    title = entry.title,
                    subtitle = entry.typeLabel,
                    categoryKey = entry.categoryId,
                    region = entry.region,
                    tags = entry.tags,
                    snippet = if (isRestricted) "" else entry.summary,
                    normTitle = ArabicNormalizer.normalize(entry.title),
                    bareTitle = ArabicNormalizer.stripDefiniteArticle(entry.title),
                    normSubtitle = if (isRestricted) "" else ArabicNormalizer.normalize("${entry.summary} ${entry.latinName.orEmpty()}"),
                    normRegion = ArabicNormalizer.normalize(entry.region),
                    normTags = entry.tags.map { ArabicNormalizer.normalize(it) },
                    normBody = ArabicNormalizer.normalize(bodyParts.joinToString(" ")),
                    evidence = entry.evidence,
                    isPremium = access != Access.FREE
                )
            )
        }

        for ((storyKey, story) in stories) {
            if (mergedMyths.any { it.id == storyKey }) continue
            val hiddenMatch = longForm.any { it.id == storyKey && !AccessPolicy.isAvailable(it) }
            if (hiddenMatch) continue

            val firstChapter = story.chapters.firstOrNull()
            val firstTitle = firstChapter?.title ?: storyKey
            val textBlob = story.chapters.joinToString(" ") { "${it.title} ${it.text}" }
            add(
                SearchDocument(
                    id = storyKey,
                    collection = SearchCollection.STORY,
                    contentCollection = Collection.MYTHS,
                    title = firstTitle,
                    subtitle = story.source,
                    categoryKey = "stories",
                    region = "",
                    tags = story.themes,
                    snippet = "",
                    normTitle = ArabicNormalizer.normalize(firstTitle),
                    bareTitle = ArabicNormalizer.stripDefiniteArticle(firstTitle),
                    normSubtitle = ArabicNormalizer.normalize(story.source),
                    normRegion = "",
                    normTags = story.themes.map { ArabicNormalizer.normalize(it) },
                    normBody = ArabicNormalizer.normalize(textBlob),
                    evidence = firstChapter?.evidence ?: com.sink.mustakshif.data.model.Evidence.NARRATED,
                    isPremium = false
                )
            )
        }

        for (az in azama) {
            val restricted = AccessPolicy.isAzamaRestricted(az)
            val searchableBody = if (restricted) "" else "${az.quote} ${az.note}"
            add(
                SearchDocument(
                    id = az.id,
                    collection = SearchCollection.AZAMA,
                    contentCollection = Collection.AZAMA,
                    title = az.title,
                    subtitle = az.evidence.label,
                    categoryKey = az.categoryId,
                    region = "",
                    tags = listOf(az.tag),
                    snippet = if (restricted) "" else az.note,
                    normTitle = ArabicNormalizer.normalize(az.title),
                    bareTitle = ArabicNormalizer.stripDefiniteArticle(az.title),
                    normSubtitle = if (restricted) "" else ArabicNormalizer.normalize(az.note),
                    normRegion = "",
                    normTags = listOf(ArabicNormalizer.normalize(az.tag)),
                    normBody = ArabicNormalizer.normalize(searchableBody),
                    evidence = az.evidence,
                    isPremium = false,
                    isRestrictedAzama = restricted
                )
            )
        }
    }

    fun search(
        rawQuery: String,
        collections: Set<SearchCollection> = SearchCollection.entries.toSet()
    ): List<SearchMatch> {
        val query = rawQuery.trim()
        if (query.isEmpty()) return emptyList()

        val normQuery = ArabicNormalizer.normalize(query)
        val bareQuery = ArabicNormalizer.stripDefiniteArticle(query)
        val tokens = ArabicNormalizer.tokenize(query)

        val results = mutableListOf<SearchMatch>()
        for (doc in documents) {
            if (doc.collection !in collections) continue

            var score = 0
            if (doc.normTitle == normQuery || doc.bareTitle == bareQuery) {
                score += 100
            } else if (doc.normTitle.contains(normQuery) ||
                (bareQuery.length >= 2 && doc.bareTitle.contains(bareQuery))
            ) {
                score += 60
            }

            if (doc.normTags.any { it.contains(normQuery) || (bareQuery.length >= 2 && it.contains(bareQuery)) }) {
                score += 35
            }
            if (doc.normRegion.isNotEmpty() &&
                (doc.normRegion.contains(normQuery) || (bareQuery.length >= 2 && doc.normRegion.contains(bareQuery)))
            ) {
                score += 30
            }
            if (doc.normSubtitle.contains(normQuery) ||
                (bareQuery.length >= 2 && doc.normSubtitle.contains(bareQuery))
            ) {
                score += 25
            }
            if (doc.normBody.contains(normQuery) ||
                (bareQuery.length >= 3 && doc.normBody.contains(bareQuery))
            ) {
                score += 15
            }

            if (score == 0 && tokens.size > 1) {
                val allMatch = tokens.all { tok ->
                    doc.normTitle.contains(tok) ||
                        doc.normSubtitle.contains(tok) ||
                        doc.normRegion.contains(tok)
                }
                if (allMatch) score += 20
            }

            if (score > 0) {
                results.add(
                    SearchMatch(
                        id = doc.id,
                        collection = doc.collection,
                        title = doc.title,
                        subtitle = doc.subtitle,
                        categoryKey = doc.categoryKey,
                        snippet = doc.snippet,
                        score = score,
                        evidence = doc.evidence,
                        isPremium = doc.isPremium
                    )
                )
            }
        }

        return results.sortedByDescending { it.score }
    }
}
