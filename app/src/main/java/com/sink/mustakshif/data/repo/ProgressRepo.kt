package com.sink.mustakshif.data.repo

import android.content.Context
import com.sink.mustakshif.data.LocalStore
import com.sink.mustakshif.data.model.Chapter
import com.sink.mustakshif.data.model.LongForm
import com.sink.mustakshif.data.model.LongFormResumeState
import com.sink.mustakshif.data.model.UserSettings
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * Coordinates user bookmarks, article/chapter progress, resume positions, and reading settings
 * backed by Jetpack DataStore via LocalStore.
 */
object ProgressRepo {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val _bookmarks = MutableStateFlow<Set<String>>(emptySet())
    val bookmarks: StateFlow<Set<String>> = _bookmarks.asStateFlow()

    private val _chapterProgress = MutableStateFlow<Map<String, Int>>(emptyMap())
    val chapterProgress: StateFlow<Map<String, Int>> = _chapterProgress.asStateFlow()

    private val _resumeStates = MutableStateFlow<Map<String, LongFormResumeState>>(emptyMap())
    val resumeStates: StateFlow<Map<String, LongFormResumeState>> = _resumeStates.asStateFlow()

    private val _settings = MutableStateFlow(UserSettings())
    val settings: StateFlow<UserSettings> = _settings.asStateFlow()

    @Volatile
    private var localStore: LocalStore? = null

    fun init(context: Context) {
        if (localStore != null) return
        val store = LocalStore(context.applicationContext)
        localStore = store

        scope.launch {
            store.bookmarksFlow.collect { _bookmarks.value = it }
        }
        scope.launch {
            store.chapterProgressFlow.collect { _chapterProgress.value = it }
        }
        scope.launch {
            store.resumeStatesFlow.collect { _resumeStates.value = it }
        }
        scope.launch {
            store.settingsFlow.collect { _settings.value = it }
        }
    }

    fun toggleBookmark(entryId: String) {
        val current = _bookmarks.value.toMutableSet()
        if (!current.add(entryId)) current.remove(entryId)
        _bookmarks.value = current
        val store = localStore ?: return
        scope.launch { store.toggleBookmark(entryId) }
    }

    fun isBookmarked(entryId: String): Boolean = entryId in _bookmarks.value

    fun getChapterProgress(entryId: String, chapterId: String): Int =
        _chapterProgress.value["$entryId:$chapterId"] ?: 0

    fun getOverallEntryProgress(entry: LongForm): Int {
        if (entry.chapters.isEmpty()) return 0
        val total = entry.chapters.sumOf { ch -> getChapterProgress(entry.id, ch.chapterId(entry.id)) }
        return (total / entry.chapters.size).coerceIn(0, 100)
    }

    fun getResumeState(entryId: String): LongFormResumeState? =
        _resumeStates.value[entryId]

    fun recordChapterProgress(
        context: Context,
        entryId: String,
        chapterId: String,
        chapterIndex: Int,
        chapterTitle: String,
        progressPercent: Int
    ) {
        init(context)
        val clamped = progressPercent.coerceIn(0, 100)
        val key = "$entryId:$chapterId"

        val nextProgress = _chapterProgress.value.toMutableMap()
        nextProgress[key] = maxOf(nextProgress[key] ?: 0, clamped)
        _chapterProgress.value = nextProgress

        val nextResume = _resumeStates.value.toMutableMap()
        nextResume[entryId] = LongFormResumeState(
            entryId = entryId,
            lastChapterIndex = chapterIndex,
            lastChapterId = chapterId,
            lastChapterTitle = chapterTitle,
            chapterProgressPercent = clamped,
            updatedAtEpochMs = System.currentTimeMillis()
        )
        _resumeStates.value = nextResume

        val store = localStore ?: return
        scope.launch {
            store.saveChapterProgress(
                entryId = entryId,
                chapterId = chapterId,
                chapterIndex = chapterIndex,
                chapterTitle = chapterTitle,
                progressPercent = clamped
            )
        }
    }

    fun recordChapterProgress(
        context: Context,
        entryId: String,
        chapter: Chapter,
        progressPercent: Int
    ) {
        recordChapterProgress(
            context = context,
            entryId = entryId,
            chapterId = chapter.chapterId(entryId),
            chapterIndex = chapter.index,
            chapterTitle = chapter.title,
            progressPercent = progressPercent
        )
    }

    fun updateSettings(transform: (UserSettings) -> UserSettings) {
        val updated = transform(_settings.value)
        _settings.value = updated
        val store = localStore ?: return
        scope.launch { store.updateSettings(transform) }
    }
}
