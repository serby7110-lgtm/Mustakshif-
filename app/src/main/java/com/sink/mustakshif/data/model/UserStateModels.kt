package com.sink.mustakshif.data.model

data class LongFormChapterProgress(
    val entryId: String,
    val chapterId: String,
    val chapterIndex: Int,
    val progressPercent: Int,
    val isCompleted: Boolean = progressPercent >= 100
)

data class LongFormResumeState(
    val entryId: String,
    val lastChapterIndex: Int,
    val lastChapterId: String,
    val lastChapterTitle: String,
    val chapterProgressPercent: Int,
    val updatedAtEpochMs: Long
)

data class UserSettings(
    val themeMode: String = "system",
    val fontScale: Float = 1.0f,
    val notificationsEnabled: Boolean = true,
    val onboardingCompleted: Boolean = false,
    val preferredLocale: String = "ar"
)

data class EntitlementSnapshot(
    val hasPremiumMonthly: Boolean = false,
    val lastVerifiedAtMs: Long = 0L,
    val renewalDateText: String? = null,
    val formattedPrice: String = "",
    val billingPeriodLabel: String = "شهرياً"
)
