package com.sink.mustakshif.data.search

/**
 * Arabic text normalizer matching Mustakshif search semantics:
 * - Strips Tashkeel / Harakat (\u064B-\u065F, \u0670)
 * - Removes Tatweel / Kashida (\u0640)
 * - Folds Alef variants [أإآا] -> ا
 * - Folds Taa Marbuta [ة] -> ه
 * - Folds Yaa / Alef Maqsura [ىي] -> ي
 * - Strips definite article "ال" for root/bare matching
 */
object ArabicNormalizer {

    private val TASHKEEL_REGEX = Regex("[\u064B-\u065F\u0670]")
    private val ALEF_REGEX = Regex("[أإآا]")
    private val YAA_REGEX = Regex("[ىي]")

    fun normalize(text: String?): String {
        if (text.isNullOrEmpty()) return ""
        return text
            .replace(TASHKEEL_REGEX, "")
            .replace("\u0640", "")
            .replace(ALEF_REGEX, "ا")
            .replace('ة', 'ه')
            .replace(YAA_REGEX, "ي")
            .replace('ؤ', 'و')
            .replace('ئ', 'ي')
            .trim()
            .lowercase()
    }

    fun stripDefiniteArticle(text: String?): String {
        val norm = normalize(text)
        return if (norm.startsWith("ال") && norm.length > 2) {
            norm.substring(2)
        } else {
            norm
        }
    }

    fun tokenize(text: String?): List<String> {
        val norm = normalize(text)
        if (norm.isEmpty()) return emptyList()
        return norm.split(Regex("\\s+")).filter { it.isNotBlank() }
    }
}
