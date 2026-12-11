package com.mustakshif.app.utils

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Plain-text clipboard formatters and off-main-thread copy helper for Mustakshif.
 * Strictly preserves RTL text, Arabic diacritics, ﴿﴾, and «» without normalization,
 * and guarantees locked chapter text never enters any clipboard payload.
 */
object CopyManager {

    const val SIGNATURE_LINE = "من تطبيق مستكشف — موسوعة الأساطير العربية"
    const val LOCKED_CHAPTERS_NOTICE = "[الفصول التالية متاحة للمشتركين]"
    const val TOAST_STORY_COPIED = "تم نسخ القصة ✓"
    const val TOAST_CHAPTER_COPIED = "تم نسخ الفصل ✓"
    const val TOAST_ENTRY_COPIED = "تم نسخ المدخل ✓"
    const val TOAST_QUOTE_COPIED = "تم نسخ النص ✓"
    const val TOAST_COPY_ERROR = "تعذّر النسخ"

    enum class StorySourceKind {
        AZAMA,
        MYTH,
        DEEP_STORY,
        LONG_FORM
    }

    data class CopyChapterPayload(
        val index: Int,
        val title: String,
        val text: String,
        val evidenceLabel: String = "",
        val isUnlocked: Boolean = true,
        val isFree: Boolean = false
    )

    fun countWords(text: String): Int {
        val trimmed = text.trim()
        if (trimmed.isEmpty()) return 0
        return trimmed.split(Regex("\\s+")).count { it.isNotBlank() }
    }

    fun formatChapterHeadingLine(chapterIndex: Int, title: String): String {
        return "— الفصل ${chapterIndex + 1}: ${title.trim()} —"
    }

    fun formatAzamaSourceLine(page: Int): String {
        return "المصدر: كتاب العظمة — مخطوط الأزهر ٩٤٠٢٣، صفحة $page"
    }

    private fun stripOuterGuillemets(text: String): String {
        val trimmed = text.trim()
        return if (trimmed.startsWith("«") && trimmed.endsWith("»") && trimmed.length >= 2) {
            trimmed.substring(1, trimmed.length - 1).trim()
        } else {
            trimmed
        }
    }

    fun formatStorySourceLine(
        sourceKind: StorySourceKind,
        azamaPage: Int = 0,
        sources: List<String> = emptyList(),
        evidenceLabels: List<String> = emptyList(),
        evidenceLabel: String = "",
        fallbackSource: String = ""
    ): String {
        if (sourceKind == StorySourceKind.AZAMA) {
            return formatAzamaSourceLine(azamaPage)
        }

        if (sourceKind == StorySourceKind.LONG_FORM) {
            val cleaned = evidenceLabels.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
            if (cleaned.isNotEmpty()) {
                return "تصنيف الأدلة: ${cleaned.joinToString("، ")}"
            }
            val single = evidenceLabel.trim()
            return if (single.isNotEmpty()) {
                "تصنيف الأدلة: $single"
            } else {
                "تصنيف الأدلة: عمل روائي وتاريخي موثّق"
            }
        }

        val cleanedSources = sources.map { it.trim() }.filter { it.isNotEmpty() }
        if (cleanedSources.isNotEmpty()) {
            return "المصدر: ${cleanedSources.joinToString("، ")}"
        }

        val fallback = fallbackSource.trim()
        if (fallback.isNotEmpty()) {
            return if (fallback.startsWith("المصدر")) fallback else "المصدر: $fallback"
        }

        val cleanedLabels = evidenceLabels.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        if (cleanedLabels.isNotEmpty()) {
            return "المصدر: ${cleanedLabels.joinToString("، ")}"
        }

        return "المصدر: الموروث العربي الموثّق"
    }

    fun formatChapterCopyText(
        chapterIndex: Int,
        title: String,
        text: String,
        evidenceLabel: String
    ): String {
        val heading = formatChapterHeadingLine(chapterIndex, title)
        val body = text.trim()
        val evidence = evidenceLabel.trim().ifEmpty { "تراث مروي" }
        return listOf(
            heading,
            "",
            body,
            "",
            "[$evidence]",
            "",
            SIGNATURE_LINE
        ).joinToString("\n")
    }

    fun formatStoryCopyText(
        title: String,
        evidenceLabel: String = "",
        evidenceLabels: List<String> = emptyList(),
        chapters: List<CopyChapterPayload>,
        isPremium: Boolean,
        isUnlocked: Boolean,
        sourceKind: StorySourceKind,
        azamaPage: Int = 0,
        sources: List<String> = emptyList(),
        fallbackSource: String = ""
    ): String {
        val safeTitle = title.trim()
        val primaryEvidence = evidenceLabel.trim().ifEmpty {
            evidenceLabels.map { it.trim() }.firstOrNull { it.isNotEmpty() } ?: "تراث مروي"
        }

        val isLockedPreviewOnly = isPremium && !isUnlocked

        // Strict paywall isolation: when locked, ONLY free teaser chapters are eligible
        val eligibleChapters = chapters.filterIndexed { idx, ch ->
            if (ch.text.trim().isEmpty()) {
                false
            } else if (isLockedPreviewOnly) {
                ch.isFree || idx == 0 || ch.index == 0
            } else {
                ch.isUnlocked
            }
        }

        val chaptersToInclude = if (isLockedPreviewOnly) {
            eligibleChapters.take(1)
        } else {
            eligibleChapters
        }

        val chapterBlocks = chaptersToInclude.map { ch ->
            val heading = formatChapterHeadingLine(ch.index, ch.title)
            "$heading\n${ch.text.trim()}"
        }

        val parts = mutableListOf(
            safeTitle,
            "",
            "[$primaryEvidence]",
            ""
        )

        if (chapterBlocks.isNotEmpty()) {
            parts.add(chapterBlocks.joinToString("\n\n"))
        }

        if (isLockedPreviewOnly) {
            parts.add("")
            parts.add(LOCKED_CHAPTERS_NOTICE)
        }

        parts.add("")
        parts.add(
            formatStorySourceLine(
                sourceKind = sourceKind,
                azamaPage = azamaPage,
                sources = sources,
                evidenceLabels = evidenceLabels,
                evidenceLabel = primaryEvidence,
                fallbackSource = fallbackSource
            )
        )
        parts.add("")
        parts.add(SIGNATURE_LINE)

        return parts.joinToString("\n")
    }

    fun formatAzamaEntryCopyText(
        title: String,
        quote: String,
        note: String,
        page: Int
    ): String {
        val safeTitle = title.trim()
        val safeQuote = stripOuterGuillemets(quote)
        val safeNote = note.trim()

        val parts = mutableListOf(
            safeTitle,
            "",
            "«$safeQuote»"
        )

        if (safeNote.isNotEmpty()) {
            parts.add("")
            parts.add(safeNote)
        }

        parts.add("")
        parts.add(formatAzamaSourceLine(page))
        parts.add("")
        parts.add(SIGNATURE_LINE)

        return parts.joinToString("\n")
    }

    /**
     * Builds clipboard text on Dispatchers.Default, then writes ClipData on Dispatchers.Main
     * via ClipboardManager inside try/catch, showing a Toast on success or failure.
     */
    suspend fun copyOffMainThread(
        context: Context,
        label: String,
        successToast: String,
        errorToast: String = TOAST_COPY_ERROR,
        buildText: () -> String
    ): Boolean {
        val appContext = context.applicationContext
        val payload = try {
            withContext(Dispatchers.Default) {
                buildText()
            }
        } catch (_: Throwable) {
            withContext(Dispatchers.Main) {
                Toast.makeText(appContext, errorToast, Toast.LENGTH_SHORT).show()
            }
            return false
        }

        if (payload.isBlank()) {
            withContext(Dispatchers.Main) {
                Toast.makeText(appContext, errorToast, Toast.LENGTH_SHORT).show()
            }
            return false
        }

        return withContext(Dispatchers.Main) {
            try {
                val clipboard = appContext.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                    ?: return@withContext false.also {
                        Toast.makeText(appContext, errorToast, Toast.LENGTH_SHORT).show()
                    }
                val clip = ClipData.newPlainText(label, payload)
                clipboard.setPrimaryClip(clip)
                Toast.makeText(appContext, successToast, Toast.LENGTH_SHORT).show()
                true
            } catch (_: Throwable) {
                Toast.makeText(appContext, errorToast, Toast.LENGTH_SHORT).show()
                false
            }
        }
    }
}
