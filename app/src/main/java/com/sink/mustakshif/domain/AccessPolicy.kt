package com.sink.mustakshif.domain

import com.sink.mustakshif.data.model.Access
import com.sink.mustakshif.data.model.AccessState
import com.sink.mustakshif.data.model.AzamaEntry
import com.sink.mustakshif.data.model.Chapter
import com.sink.mustakshif.data.model.Collection
import com.sink.mustakshif.data.model.ContentItem
import com.sink.mustakshif.data.model.LongForm
import com.sink.mustakshif.data.model.Myth
import com.sink.mustakshif.data.model.Status

/**
 * Pure availability, gating, paywall, and sensitive-content isolation policy
 * operating uniformly across the ContentItem hierarchy.
 */
object AccessPolicy {

    fun resolve(item: ContentItem, premium: Boolean, confirmed: Boolean): AccessState =
        when {
            item.sensitive && !confirmed -> AccessState.Blocked("محتوى نصّي حسّاس")
            item.status == Status.STRUCTURE -> AccessState.Hidden
            item.collection == Collection.LONGFORM && !premium ->
                AccessState.Teaser(freeChapters = 1, caution = item.caution)
            else -> AccessState.Open(item.caution)
        }

    fun isPlaceholderText(text: String?): Boolean {
        val trimmed = text?.trim().orEmpty()
        return trimmed.isEmpty() ||
            trimmed.equals("contentPending", ignoreCase = true) ||
            trimmed.contains("contentPending", ignoreCase = true)
    }

    fun isAvailable(item: ContentItem?): Boolean {
        if (item == null) return false
        if (item.status == Status.STRUCTURE) return false
        return when (item) {
            is Myth -> !isPlaceholderText(item.summary) &&
                item.body.isNotEmpty() &&
                item.body.none { isPlaceholderText(it) }
            is LongForm -> if (item.status == Status.PARTIAL) {
                item.chapters.any { ch -> !isPlaceholderText(ch.title) && !isPlaceholderText(ch.text) }
            } else {
                !hasIncompleteChapters(item.chapters)
            }
            is AzamaEntry -> !isPlaceholderText(item.title) && !isPlaceholderText(item.quote)
        }
    }

    fun isCompleteForPurchase(item: ContentItem?): Boolean {
        if (item == null || item.status != Status.COMPLETE) return false
        return when (item) {
            is LongForm -> !hasIncompleteChapters(item.chapters)
            else -> isAvailable(item)
        }
    }

    fun hasIncompleteChapters(chapters: List<Chapter>): Boolean {
        if (chapters.isEmpty()) return true
        return chapters.any { ch ->
            isPlaceholderText(ch.title) || isPlaceholderText(ch.text)
        }
    }

    fun accessFor(item: ContentItem, accessById: Map<String, Access>): Access {
        return accessById[item.id] ?: when (item) {
            is AzamaEntry -> Access.FREE
            is LongForm -> if (item.chapters.any { it.isFree }) Access.PREMIUM_TEASER else Access.PREMIUM
            is Myth -> Access.FREE
        }
    }

    fun isChapterUnlocked(
        longForm: LongForm?,
        chapterIndex: Int,
        access: Access,
        hasPremiumMonthly: Boolean
    ): Boolean {
        if (longForm == null) return false
        val chapter = longForm.chapters.getOrNull(chapterIndex) ?: return false
        return chapter.index == 0 ||
            chapter.isFree ||
            access == Access.FREE ||
            hasPremiumMonthly
    }

    fun isItemLocked(access: Access, hasPremiumMonthly: Boolean): Boolean {
        return access != Access.FREE && !hasPremiumMonthly
    }

    fun visibleParagraphs(myth: Myth, access: Access, hasPremiumMonthly: Boolean): List<String> {
        return if (isItemLocked(access, hasPremiumMonthly)) {
            myth.body.take(1)
        } else {
            myth.body
        }
    }

    fun canPurchasePremium(
        entryId: String?,
        myths: List<Myth>,
        longForm: List<LongForm>,
        accessById: Map<String, Access>
    ): Boolean {
        if (!entryId.isNullOrBlank()) {
            val lf = longForm.find { it.id == entryId }
            if (lf != null) return isCompleteForPurchase(lf)
            val myth = myths.find { it.id == entryId } ?: return false
            return isCompleteForPurchase(myth)
        }
        return longForm.any { isCompleteForPurchase(it) && accessFor(it, accessById) != Access.FREE } ||
            myths.any { isCompleteForPurchase(it) && accessFor(it, accessById) != Access.FREE }
    }

    fun isAzamaRestricted(entry: AzamaEntry?): Boolean {
        if (entry == null) return true
        return entry.sensitive || !entry.caution.isNullOrBlank()
    }
}
