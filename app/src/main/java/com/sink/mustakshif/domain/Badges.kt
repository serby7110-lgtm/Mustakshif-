package com.sink.mustakshif.domain

import com.sink.mustakshif.data.model.Access
import com.sink.mustakshif.data.model.AzamaEntry
import com.sink.mustakshif.data.model.BadgesTaxonomy
import com.sink.mustakshif.data.model.Chapter
import com.sink.mustakshif.data.model.ContentItem
import com.sink.mustakshif.data.model.Evidence
import com.sink.mustakshif.data.model.LongForm
import com.sink.mustakshif.data.model.Status
import com.sink.mustakshif.data.model.Taxonomy

data class EntryBadge(
    val label: String,
    val bgHex: String,
    val fgHex: String
)

/**
 * Resolves all UI badges and Evidence pills from Evidence enum and taxonomy.json.
 */
object Badges {

    fun forEvidence(evidence: Evidence): EntryBadge = EntryBadge(
        label = evidence.label,
        bgHex = evidence.hex,
        fgHex = "#FFFFFF"
    )

    fun forContentItem(
        item: ContentItem,
        access: Access,
        taxonomy: Taxonomy
    ): List<EntryBadge> {
        val result = mutableListOf<EntryBadge>()
        val badges: BadgesTaxonomy = taxonomy.badges
        if (item is LongForm) {
            result.add(EntryBadge(badges.longForm.label, badges.longForm.bg, badges.longForm.fg))
        }
        if (access != Access.FREE) {
            result.add(EntryBadge(badges.premium.label, badges.premium.bg, badges.premium.fg))
        }
        if (item.status == Status.PARTIAL) {
            result.add(EntryBadge(badges.partial.label, badges.partial.bg, badges.partial.fg))
        }
        return result
    }

    fun forChapterLock(
        chapter: Chapter,
        isUnlocked: Boolean,
        taxonomy: Taxonomy
    ): EntryBadge {
        val badges = taxonomy.badges
        return when {
            chapter.isFree || chapter.index == 0 ->
                EntryBadge(badges.freeChapter.label, badges.freeChapter.bg, badges.freeChapter.fg)
            isUnlocked ->
                EntryBadge(badges.premium.label, badges.premium.bg, badges.premium.fg)
            else ->
                EntryBadge(badges.lockedChapter.label, badges.lockedChapter.bg, badges.lockedChapter.fg)
        }
    }

    fun isDocumentedEvidence(evidence: Evidence): Boolean =
        evidence == Evidence.QURAN ||
            evidence == Evidence.HADITH_SAHIH ||
            evidence == Evidence.HISTORICAL ||
            evidence == Evidence.EXEGETES

    fun isDocumentedEvidence(evidenceLabel: String): Boolean =
        isDocumentedEvidence(Evidence.fromLabel(evidenceLabel))

    fun azamaCategoryColorHex(entry: AzamaEntry, taxonomy: Taxonomy): String {
        return taxonomy.azamaCategories.find { it.id == entry.categoryId }?.color ?: "#4A90D9"
    }
}
