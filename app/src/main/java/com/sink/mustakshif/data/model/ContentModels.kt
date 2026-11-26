package com.sink.mustakshif.data.model

enum class Evidence(val label: String, val hex: String) {
    QURAN("نص قرآني", "#147F6E"),
    HADITH_SAHIH("نص حديثي صحيح", "#147F6E"),
    NARRATED("مروي", "#4A90D9"),
    EXEGETES("أقوال المفسرين", "#4A90D9"),
    HISTORICAL("موثق تاريخياً", "#147F6E"),
    REPORTED_MARVEL("من عجائب روايته", "#4A90D9"),
    LITERARY("خيال أدبي", "#8E7BE8"),
    IMAGINED("إعادة تخيل أدبي", "#8E7BE8"),
    MANUSCRIPT("مخطوط", "#5C7B75");

    companion object {
        fun fromLabel(raw: String?): Evidence {
            val trimmed = raw?.trim().orEmpty()
            if (trimmed.isEmpty()) return NARRATED

            entries.firstOrNull { it.label == trimmed }?.let { return it }

            return when {
                trimmed.contains("قرآن") -> QURAN
                trimmed.contains("حديث صحيح") || trimmed.contains("صحيح البخاري") || trimmed.contains("صحيح مسلم") -> HADITH_SAHIH
                trimmed.contains("موثق تاريخ") || trimmed.contains("تاريخي") -> HISTORICAL
                trimmed.contains("مفسر") -> EXEGETES
                trimmed.contains("عجائب") -> REPORTED_MARVEL
                trimmed.contains("إعادة تخيل") -> IMAGINED
                trimmed.contains("مخطوط") -> MANUSCRIPT
                trimmed.contains("خيال") || trimmed.contains("متخي") || trimmed.contains("شعبي") -> LITERARY
                else -> NARRATED
            }
        }
    }
}

enum class Collection(val label: String) {
    MYTHS("الأساطير"),
    AZAMA("الطبقات والأكوان"),
    LONGFORM("القصص الطويلة")
}

enum class Status { COMPLETE, PARTIAL, STRUCTURE }

enum class Access { FREE, PREMIUM_TEASER, PREMIUM }

sealed interface ContentItem {
    val id: String
    val title: String
    val collection: Collection
    val categoryId: String
    val evidence: Evidence
    val caution: String?
    val sensitive: Boolean
    val status: Status
    val wordCount: Int
}

sealed interface AccessState {
    data class Blocked(val reason: String) : AccessState
    object Hidden : AccessState
    data class Teaser(val freeChapters: Int, val caution: String? = null) : AccessState
    data class Open(val caution: String? = null) : AccessState
}

