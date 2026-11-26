package com.mustakshif.app.storage

import android.content.Context
import com.mustakshif.app.data.LongFormChapter
import com.mustakshif.app.data.LongFormEntry
import com.mustakshif.app.data.LongFormResumeState
import com.sink.mustakshif.data.repo.ProgressRepo
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn

/**
 * Compatibility facade over ProgressRepo (backed by Jetpack DataStore via LocalStore).
 */
object LongFormProgressStore {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    val chapterProgress: StateFlow<Map<String, Int>>
        get() = ProgressRepo.chapterProgress

    val resumeStates: StateFlow<Map<String, LongFormResumeState>> =
        ProgressRepo.resumeStates.map { map ->
            map.mapValues { (_, state) ->
                LongFormResumeState(
                    entryId = state.entryId,
                    lastChapterIndex = state.lastChapterIndex,
                    lastChapterId = state.lastChapterId,
                    lastChapterTitle = state.lastChapterTitle,
                    chapterProgressPercent = state.chapterProgressPercent,
                    updatedAtEpochMs = state.updatedAtEpochMs
                )
            }
        }.stateIn(scope, SharingStarted.Eagerly, emptyMap())

    fun init(context: Context) {
        ProgressRepo.init(context)
    }

    fun getChapterProgress(entryId: String, chapterId: String): Int =
        ProgressRepo.getChapterProgress(entryId, chapterId)

    fun getOverallEntryProgress(entry: LongFormEntry): Int {
        if (entry.chapters.isEmpty()) return 0
        val total = entry.chapters.sumOf { ch -> getChapterProgress(entry.id, ch.id) }
        return (total / entry.chapters.size).coerceIn(0, 100)
    }

    fun getResumeState(entryId: String): LongFormResumeState? {
        val state = ProgressRepo.getResumeState(entryId) ?: return null
        return LongFormResumeState(
            entryId = state.entryId,
            lastChapterIndex = state.lastChapterIndex,
            lastChapterId = state.lastChapterId,
            lastChapterTitle = state.lastChapterTitle,
            chapterProgressPercent = state.chapterProgressPercent,
            updatedAtEpochMs = state.updatedAtEpochMs
        )
    }

    fun recordChapterProgress(
        context: Context,
        entryId: String,
        chapter: LongFormChapter,
        progressPercent: Int
    ) {
        ProgressRepo.recordChapterProgress(
            context = context,
            entryId = entryId,
            chapterId = chapter.id,
            chapterIndex = chapter.index,
            chapterTitle = chapter.title,
            progressPercent = progressPercent
        )
    }
}
