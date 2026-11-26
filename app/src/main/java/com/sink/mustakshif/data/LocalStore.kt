package com.sink.mustakshif.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.core.stringSetPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.sink.mustakshif.data.model.EntitlementSnapshot
import com.sink.mustakshif.data.model.LongFormResumeState
import com.sink.mustakshif.data.model.UserSettings
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import org.json.JSONObject

private val Context.mustakshifLocalStore: DataStore<Preferences> by preferencesDataStore(
    name = "mustakshif_local_store"
)

/**
 * Jetpack DataStore persistence layer for Mustakshif (API 21+):
 * - bookmarks
 * - reading progress (articles + per-chapter long-form + resume positions)
 * - user settings (theme, font scale, notifications, locale)
 * - subscription entitlement cache (with 7-day offline grace window)
 */
class LocalStore(private val context: Context) {

    private val dataStore: DataStore<Preferences>
        get() = context.applicationContext.mustakshifLocalStore

    companion object {
        const val OFFLINE_GRACE_PERIOD_MS = 7L * 24L * 60L * 60L * 1000L

        private val KEY_BOOKMARKS = stringSetPreferencesKey("bookmarks_ids")
        private val KEY_CHAPTER_PROGRESS_JSON = stringPreferencesKey("chapter_progress_json")
        private val KEY_RESUME_MAP_JSON = stringPreferencesKey("resume_states_json")

        private val KEY_THEME_MODE = stringPreferencesKey("settings_theme_mode")
        private val KEY_FONT_SCALE = floatPreferencesKey("settings_font_scale")
        private val KEY_NOTIFICATIONS_ENABLED = booleanPreferencesKey("settings_notifications_enabled")
        private val KEY_ONBOARDING_COMPLETED = booleanPreferencesKey("settings_onboarding_completed")
        private val KEY_PREFERRED_LOCALE = stringPreferencesKey("settings_preferred_locale")

        private val KEY_PREMIUM_ACTIVE = booleanPreferencesKey("entitlement_premium_active")
        private val KEY_LAST_VERIFIED_AT_MS = longPreferencesKey("entitlement_last_verified_at_ms")
        private val KEY_RENEWAL_DATE_TEXT = stringPreferencesKey("entitlement_renewal_date_text")
        private val KEY_PRICE_TEXT = stringPreferencesKey("entitlement_price_text")
        private val KEY_BILLING_PERIOD = stringPreferencesKey("entitlement_billing_period")
    }

    val bookmarksFlow: Flow<Set<String>> = dataStore.data.map { prefs ->
        prefs[KEY_BOOKMARKS] ?: emptySet()
    }

    suspend fun toggleBookmark(entryId: String): Set<String> {
        var result: Set<String> = emptySet()
        dataStore.edit { prefs ->
            val current = (prefs[KEY_BOOKMARKS] ?: emptySet()).toMutableSet()
            if (!current.add(entryId)) {
                current.remove(entryId)
            }
            prefs[KEY_BOOKMARKS] = current
            result = current
        }
        return result
    }

    val chapterProgressFlow: Flow<Map<String, Int>> = dataStore.data.map { prefs ->
        parseProgressJson(prefs[KEY_CHAPTER_PROGRESS_JSON])
    }

    val resumeStatesFlow: Flow<Map<String, LongFormResumeState>> = dataStore.data.map { prefs ->
        parseResumeJson(prefs[KEY_RESUME_MAP_JSON])
    }

    suspend fun saveChapterProgress(
        entryId: String,
        chapterId: String,
        chapterIndex: Int,
        chapterTitle: String,
        progressPercent: Int
    ) {
        val clamped = progressPercent.coerceIn(0, 100)
        val key = "$entryId:$chapterId"
        dataStore.edit { prefs ->
            val progressMap = parseProgressJson(prefs[KEY_CHAPTER_PROGRESS_JSON]).toMutableMap()
            val prev = progressMap[key] ?: 0
            progressMap[key] = maxOf(prev, clamped)

            val resumeMap = parseResumeJson(prefs[KEY_RESUME_MAP_JSON]).toMutableMap()
            resumeMap[entryId] = LongFormResumeState(
                entryId = entryId,
                lastChapterIndex = chapterIndex,
                lastChapterId = chapterId,
                lastChapterTitle = chapterTitle,
                chapterProgressPercent = clamped,
                updatedAtEpochMs = System.currentTimeMillis()
            )

            prefs[KEY_CHAPTER_PROGRESS_JSON] = encodeProgressJson(progressMap)
            prefs[KEY_RESUME_MAP_JSON] = encodeResumeJson(resumeMap)
        }
    }

    val settingsFlow: Flow<UserSettings> = dataStore.data.map { prefs ->
        UserSettings(
            themeMode = prefs[KEY_THEME_MODE] ?: "system",
            fontScale = prefs[KEY_FONT_SCALE] ?: 1.0f,
            notificationsEnabled = prefs[KEY_NOTIFICATIONS_ENABLED] ?: true,
            onboardingCompleted = prefs[KEY_ONBOARDING_COMPLETED] ?: false,
            preferredLocale = prefs[KEY_PREFERRED_LOCALE] ?: "ar"
        )
    }

    suspend fun updateSettings(transform: (UserSettings) -> UserSettings) {
        dataStore.edit { prefs ->
            val current = UserSettings(
                themeMode = prefs[KEY_THEME_MODE] ?: "system",
                fontScale = prefs[KEY_FONT_SCALE] ?: 1.0f,
                notificationsEnabled = prefs[KEY_NOTIFICATIONS_ENABLED] ?: true,
                onboardingCompleted = prefs[KEY_ONBOARDING_COMPLETED] ?: false,
                preferredLocale = prefs[KEY_PREFERRED_LOCALE] ?: "ar"
            )
            val updated = transform(current)
            prefs[KEY_THEME_MODE] = updated.themeMode
            prefs[KEY_FONT_SCALE] = updated.fontScale.coerceIn(0.85f, 1.5f)
            prefs[KEY_NOTIFICATIONS_ENABLED] = updated.notificationsEnabled
            prefs[KEY_ONBOARDING_COMPLETED] = updated.onboardingCompleted
            prefs[KEY_PREFERRED_LOCALE] = updated.preferredLocale
        }
    }

    suspend fun readEntitlementSnapshot(): EntitlementSnapshot {
        val prefs = dataStore.data.first()
        val cachedActive = prefs[KEY_PREMIUM_ACTIVE] ?: false
        val lastVerified = prefs[KEY_LAST_VERIFIED_AT_MS] ?: 0L
        val withinGrace = (System.currentTimeMillis() - lastVerified) <= OFFLINE_GRACE_PERIOD_MS
        return EntitlementSnapshot(
            hasPremiumMonthly = cachedActive && withinGrace,
            lastVerifiedAtMs = lastVerified,
            renewalDateText = prefs[KEY_RENEWAL_DATE_TEXT],
            formattedPrice = prefs[KEY_PRICE_TEXT].orEmpty(),
            billingPeriodLabel = prefs[KEY_BILLING_PERIOD] ?: "شهرياً"
        )
    }

    suspend fun writeEntitlementStatus(active: Boolean, verifiedAtMs: Long, renewalDateText: String?) {
        dataStore.edit { prefs ->
            prefs[KEY_PREMIUM_ACTIVE] = active
            prefs[KEY_LAST_VERIFIED_AT_MS] = verifiedAtMs
            if (renewalDateText != null) {
                prefs[KEY_RENEWAL_DATE_TEXT] = renewalDateText
            } else {
                prefs.remove(KEY_RENEWAL_DATE_TEXT)
            }
        }
    }

    suspend fun writeSubscriptionPricing(formattedPrice: String, billingPeriodLabel: String) {
        dataStore.edit { prefs ->
            if (formattedPrice.isNotBlank()) {
                prefs[KEY_PRICE_TEXT] = formattedPrice
            }
            if (billingPeriodLabel.isNotBlank()) {
                prefs[KEY_BILLING_PERIOD] = billingPeriodLabel
            }
        }
    }

    private fun parseProgressJson(raw: String?): Map<String, Int> {
        if (raw.isNullOrBlank()) return emptyMap()
        return try {
            val obj = JSONObject(raw)
            val out = linkedMapOf<String, Int>()
            val keys = obj.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                out[k] = obj.optInt(k, 0).coerceIn(0, 100)
            }
            out
        } catch (_: Throwable) {
            emptyMap()
        }
    }

    private fun encodeProgressJson(map: Map<String, Int>): String {
        val obj = JSONObject()
        for ((k, v) in map) obj.put(k, v)
        return obj.toString()
    }

    private fun parseResumeJson(raw: String?): Map<String, LongFormResumeState> {
        if (raw.isNullOrBlank()) return emptyMap()
        return try {
            val obj = JSONObject(raw)
            val out = linkedMapOf<String, LongFormResumeState>()
            val keys = obj.keys()
            while (keys.hasNext()) {
                val entryId = keys.next()
                val item = obj.optJSONObject(entryId) ?: continue
                out[entryId] = LongFormResumeState(
                    entryId = entryId,
                    lastChapterIndex = item.optInt("lastChapterIndex", 0),
                    lastChapterId = item.optString("lastChapterId", ""),
                    lastChapterTitle = item.optString("lastChapterTitle", ""),
                    chapterProgressPercent = item.optInt("chapterProgressPercent", 0).coerceIn(0, 100),
                    updatedAtEpochMs = item.optLong("updatedAtEpochMs", 0L)
                )
            }
            out
        } catch (_: Throwable) {
            emptyMap()
        }
    }

    private fun encodeResumeJson(map: Map<String, LongFormResumeState>): String {
        val obj = JSONObject()
        for ((entryId, state) in map) {
            val item = JSONObject().apply {
                put("lastChapterIndex", state.lastChapterIndex)
                put("lastChapterId", state.lastChapterId)
                put("lastChapterTitle", state.lastChapterTitle)
                put("chapterProgressPercent", state.chapterProgressPercent)
                put("updatedAtEpochMs", state.updatedAtEpochMs)
            }
            obj.put(entryId, item)
        }
        return obj.toString()
    }
}
