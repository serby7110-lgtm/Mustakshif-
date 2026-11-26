package com.sink.mustakshif.data

import android.content.Context
import com.sink.mustakshif.data.model.Access
import com.sink.mustakshif.data.model.Appendix
import com.sink.mustakshif.data.model.AzamaCategoryTaxonomy
import com.sink.mustakshif.data.model.AzamaEntry
import com.sink.mustakshif.data.model.BadgeSpec
import com.sink.mustakshif.data.model.BadgesTaxonomy
import com.sink.mustakshif.data.model.CategoryMeta
import com.sink.mustakshif.data.model.Chapter
import com.sink.mustakshif.data.model.CollectionTaxonomy
import com.sink.mustakshif.data.model.DeepChapter
import com.sink.mustakshif.data.model.DeepScene
import com.sink.mustakshif.data.model.DeepStory
import com.sink.mustakshif.data.model.EraNote
import com.sink.mustakshif.data.model.Evidence
import com.sink.mustakshif.data.model.LongForm
import com.sink.mustakshif.data.model.Myth
import com.sink.mustakshif.data.model.MythCategoryTaxonomy
import com.sink.mustakshif.data.model.Quote
import com.sink.mustakshif.data.model.Source
import com.sink.mustakshif.data.model.Status
import com.sink.mustakshif.data.model.SubscriptionTaxonomy
import com.sink.mustakshif.data.model.TagTaxonomy
import com.sink.mustakshif.data.model.Taxonomy
import com.sink.mustakshif.domain.AccessPolicy
import com.sink.mustakshif.domain.ReadingTime
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader

data class ContentBundle(
    val taxonomy: Taxonomy,
    val myths: List<Myth>,
    val stories: Map<String, DeepStory>,
    val longForm: List<LongForm>,
    val azama: List<AzamaEntry>,
    val accessById: Map<String, Access> = emptyMap(),
    val longFormSummaries: Map<String, String> = emptyMap(),
    val longFormBodies: Map<String, List<String>> = emptyMap(),
    val longFormRegions: Map<String, String> = emptyMap(),
    val longFormLatinNames: Map<String, String> = emptyMap(),
    val longFormSources: Map<String, List<Source>> = emptyMap()
)

/**
 * Single-read + in-memory cached loader for all offline content under assets/content/.
 * Reads taxonomy.json, myths.json, stories.json, longform.json, and azama.json once at startup.
 */
object ContentLoader {

    private const val CONTENT_DIR = "content"
    private const val FILE_TAXONOMY = "$CONTENT_DIR/taxonomy.json"
    private const val FILE_MYTHS = "$CONTENT_DIR/myths.json"
    private const val FILE_STORIES = "$CONTENT_DIR/stories.json"
    private const val FILE_LONG_FORM = "$CONTENT_DIR/longform.json"
    private const val FILE_AZAMA = "$CONTENT_DIR/azama.json"

    @Volatile
    private var cachedBundle: ContentBundle? = null

    fun load(context: Context): ContentBundle {
        cachedBundle?.let { return it }
        return synchronized(this) {
            cachedBundle ?: readAllFromAssets(context.applicationContext).also { cachedBundle = it }
        }
    }

    fun preload(context: Context) {
        load(context)
    }

    internal fun clearCacheForTest() {
        cachedBundle = null
    }

    private fun readAssetText(context: Context, assetPath: String): String {
        context.assets.open(assetPath).use { stream ->
            BufferedReader(InputStreamReader(stream, "UTF-8")).use { reader ->
                return reader.readText()
            }
        }
    }

    private fun readAllFromAssets(context: Context): ContentBundle {
        val accessMap = linkedMapOf<String, Access>()
        val lfSummaries = linkedMapOf<String, String>()
        val lfBodies = linkedMapOf<String, List<String>>()
        val lfRegions = linkedMapOf<String, String>()
        val lfLatinNames = linkedMapOf<String, String>()
        val lfSources = linkedMapOf<String, List<Source>>()

        val taxonomy = parseTaxonomy(safelyRead(context, FILE_TAXONOMY))
        val stories = parseStories(safelyRead(context, FILE_STORIES))
        val myths = parseMyths(safelyRead(context, FILE_MYTHS), stories, accessMap)
        val longForm = parseLongForm(
            raw = safelyRead(context, FILE_LONG_FORM),
            stories = stories,
            accessMap = accessMap,
            summaries = lfSummaries,
            bodies = lfBodies,
            regions = lfRegions,
            latinNames = lfLatinNames,
            sourcesMap = lfSources
        )
        val azama = parseAzama(safelyRead(context, FILE_AZAMA), accessMap)

        return ContentBundle(
            taxonomy = taxonomy,
            myths = myths,
            stories = stories,
            longForm = longForm,
            azama = azama,
            accessById = accessMap,
            longFormSummaries = lfSummaries,
            longFormBodies = lfBodies,
            longFormRegions = lfRegions,
            longFormLatinNames = lfLatinNames,
            longFormSources = lfSources
        )
    }

    private fun safelyRead(context: Context, path: String): String {
        return try {
            readAssetText(context, path)
        } catch (_: Throwable) {
            ""
        }
    }

    private fun parseTaxonomy(raw: String): Taxonomy {
        if (raw.isBlank()) return defaultTaxonomy()
        return try {
            val root = JSONObject(raw)
            val collections = root.optJSONObject("collections").toCollections()
            val mythCats = root.optJSONArray("mythCategories").toMythCategories()
            val azamaCats = root.optJSONArray("azamaCategories").toAzamaCategories()
            val mythTags = root.optJSONArray("mythTags").toTags()
            val azamaTags = root.optJSONArray("azamaTags").toTags()

            val badgesObj = root.optJSONObject("badges") ?: JSONObject()
            val badges = BadgesTaxonomy(
                longForm = badgesObj.optJSONObject("longForm").toBadge("طويلة", "#9FE8CC", "#0E5C4D"),
                premium = badgesObj.optJSONObject("premium").toBadge("Premium", "#4A90D9", "#FFFFFF"),
                freeChapter = badgesObj.optJSONObject("freeChapter").toBadge("فصل أول مجاني", "#F2FBF7", "#0E5C4D"),
                lockedChapter = badgesObj.optJSONObject("lockedChapter").toBadge("مقفل — Premium", "#4A90D9", "#FFFFFF"),
                partial = badgesObj.optJSONObject("partial").toBadge("قيد الإكمال", "#ECE7F8", "#583696")
            )

            val subObj = root.optJSONObject("subscription") ?: JSONObject()
            val subscription = SubscriptionTaxonomy(
                productId = subObj.optString("productId", LongForm.PREMIUM_MONTHLY_PRODUCT_ID),
                manageUrl = subObj.optString(
                    "manageUrl",
                    "https://play.google.com/store/account/subscriptions?package=com.sink.mustakshif"
                ),
                benefits = subObj.optJSONArray("benefits").toStringList(),
                tips = subObj.optJSONArray("tips").toStringList()
            )

            Taxonomy(
                version = root.optString("version", "1.4.0"),
                collections = collections,
                mythCategories = mythCats,
                azamaCategories = azamaCats,
                mythTags = mythTags,
                azamaTags = azamaTags,
                badges = badges,
                subscription = subscription
            )
        } catch (_: Throwable) {
            defaultTaxonomy()
        }
    }

    private fun parseMyths(
        raw: String,
        stories: Map<String, DeepStory>,
        accessMap: MutableMap<String, Access>
    ): List<Myth> {
        if (raw.isBlank()) return emptyList()
        return try {
            val arr = JSONArray(raw)
            val list = ArrayList<Myth>(arr.length())
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optString("id", "").trim()
                if (id.isEmpty()) continue

                val title = obj.optString("name", obj.optString("title", ""))
                val summary = obj.optString("summary", "")
                val body = obj.optJSONArray("body").toStringList()
                val isAvailableFlag = obj.optBoolean("isAvailable", true)
                val isPremium = obj.optBoolean("isPremium", false)
                val isHistorical = obj.optBoolean("isHistorical", false)
                val sources = obj.optJSONArray("sources").toSources()
                val evidenceLabels = obj.optJSONArray("evidenceLabels").toStringList()

                val rawStatus = obj.optString("status", "").trim().uppercase()
                val status = when (rawStatus) {
                    "COMPLETE" -> Status.COMPLETE
                    "PARTIAL" -> Status.PARTIAL
                    "STRUCTURE" -> Status.STRUCTURE
                    else -> when {
                        !isAvailableFlag || AccessPolicy.isPlaceholderText(summary) -> Status.STRUCTURE
                        body.isEmpty() -> Status.STRUCTURE
                        body.any { AccessPolicy.isPlaceholderText(it) } -> Status.PARTIAL
                        else -> Status.COMPLETE
                    }
                }

                val evidence = when {
                    evidenceLabels.isNotEmpty() -> Evidence.fromLabel(evidenceLabels.first())
                    isHistorical -> Evidence.HISTORICAL
                    else -> Evidence.NARRATED
                }

                val coordsObj = obj.optJSONObject("coords")
                val coords = coordsObj?.let {
                    Pair(it.optInt("lat", 0), it.optInt("lng", 0))
                }

                val caution = obj.optString("caution", "").takeIf { it.isNotBlank() }
                val sensitive = obj.optBoolean("sensitive", false)
                val words = ReadingTime.countWords(title) + body.sumOf { ReadingTime.countWords(it) }

                val storyRef = stories[id]
                val storyIsPremium = storyRef?.isPremium == true
                accessMap[id] = when {
                    isPremium -> if (body.size > 1) Access.PREMIUM_TEASER else Access.PREMIUM
                    storyIsPremium -> if (storyRef?.chapters?.any { it.isFree } == true) Access.PREMIUM_TEASER else Access.PREMIUM
                    else -> Access.FREE
                }

                list.add(
                    Myth(
                        id = id,
                        title = title,
                        latinName = obj.optString("latinName", "").takeIf { it.isNotBlank() },
                        categoryId = obj.optString("category", "creatures"),
                        typeLabel = obj.optString("typeLabel", ""),
                        summary = summary,
                        body = body,
                        sources = sources,
                        timeline = obj.optJSONArray("timeline").toEraNotes(),
                        region = obj.optString("region", "شبه الجزيرة العربية"),
                        coords = coords,
                        tags = obj.optJSONArray("tags").toStringList(),
                        related = obj.optJSONArray("related").toStringList(),
                        heroImage = obj.optString("heroImage", ""),
                        hasDeepStory = obj.optBoolean("hasDeepStory", false) || stories.containsKey(id),
                        evidence = evidence,
                        caution = caution,
                        sensitive = sensitive,
                        status = status,
                        wordCount = words
                    )
                )
            }
            list
        } catch (_: Throwable) {
            emptyList()
        }
    }

    private fun parseStories(raw: String): Map<String, DeepStory> {
        if (raw.isBlank()) return emptyMap()
        return try {
            val root = JSONObject(raw)
            val result = linkedMapOf<String, DeepStory>()
            val keys = root.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                val obj = root.optJSONObject(key) ?: continue
                result[key] = DeepStory(
                    mythId = key,
                    title = obj.optString("title", ""),
                    summary = obj.optString("summary", ""),
                    heroImage = obj.optString("heroImage", ""),
                    evidenceLabels = obj.optJSONArray("evidenceLabels").toStringList(),
                    isPremium = obj.optBoolean("isPremium", false),
                    requiredSubscription = obj.optString("requiredSubscription", ""),
                    chaptersCount = obj.optInt("chaptersCount", 0),
                    totalWords = obj.optInt("totalWords", 0),
                    estimatedReadingMinutes = obj.optInt("estimatedReadingMinutes", 1),
                    source = obj.optString("source", ""),
                    chapters = obj.optJSONArray("chapters").toDeepChapters(),
                    quotes = obj.optJSONArray("quotes").toQuotes(),
                    motifs = obj.optJSONArray("motifs").toStringList(),
                    themes = obj.optJSONArray("themes").toStringList(),
                    cast = obj.optJSONArray("cast").toStringList(),
                    writingHooks = obj.optJSONArray("writingHooks").toStringList(),
                    storyHooks = obj.optJSONArray("storyHooks").toStringList(),
                    traits = obj.optJSONArray("traits").toStringList(),
                    scenes = obj.optJSONArray("scenes").toDeepScenes(),
                    decision = obj.optString("decision", "")
                )
            }
            result
        } catch (_: Throwable) {
            emptyMap()
        }
    }

    private fun parseLongForm(
        raw: String,
        stories: Map<String, DeepStory>,
        accessMap: MutableMap<String, Access>,
        summaries: MutableMap<String, String>,
        bodies: MutableMap<String, List<String>>,
        regions: MutableMap<String, String>,
        latinNames: MutableMap<String, String>,
        sourcesMap: MutableMap<String, List<Source>>
    ): List<LongForm> {
        if (raw.isBlank()) return emptyList()
        return try {
            val arr = JSONArray(raw)
            val result = ArrayList<LongForm>(arr.length())
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optString("id", "").trim()
                if (id.isEmpty()) continue

                val title = obj.optString("name", obj.optString("title", ""))
                val summary = obj.optString("summary", "")
                val introBody = obj.optJSONArray("body").toStringList()
                val evidenceList = obj.optJSONArray("evidenceLabels").toStringList()
                val chaptersArr = obj.optJSONArray("chapters") ?: JSONArray()

                val mainChapters = mutableListOf<Chapter>()
                val appendices = mutableListOf<Appendix>()
                var pendingCount = 0
                var filledCount = 0

                for (c in 0 until chaptersArr.length()) {
                    val chObj = chaptersArr.optJSONObject(c) ?: continue
                    val idx = chObj.optInt("index", c)
                    val chTitle = chObj.optString("title", "")
                    val chParagraphs = chObj.optJSONArray("paragraphs").toStringList()
                    val chPending = chObj.optBoolean("contentPending", false) ||
                        chParagraphs.isEmpty() ||
                        chParagraphs.any { AccessPolicy.isPlaceholderText(it) }
                    val chText = if (chPending && chParagraphs.isEmpty()) {
                        "contentPending"
                    } else {
                        chParagraphs.joinToString("\n\n")
                    }
                    if (chPending) pendingCount++ else filledCount++

                    val chEvidence = Evidence.fromLabel(
                        chObj.optString("evidenceLabel", evidenceList.firstOrNull().orEmpty())
                    )
                    val isAppendix = chObj.optBoolean("isAppendix", false)
                    val isFree = chObj.optBoolean("isFree", idx == 0)
                    val chWordCount = chObj.optInt("wordCount", 0).takeIf { it > 0 }
                        ?: (ReadingTime.countWords(chTitle) + ReadingTime.countWords(chText))

                    if (isAppendix) {
                        appendices.add(Appendix(title = chTitle, text = chText, evidence = chEvidence))
                    } else {
                        mainChapters.add(
                            Chapter(
                                index = idx,
                                title = chTitle,
                                text = chText,
                                evidence = chEvidence,
                                wordCount = chWordCount,
                                isFree = isFree
                            )
                        )
                    }
                }

                val isAvailableFlag = obj.optBoolean("isAvailable", true)
                val rawStatus = obj.optString("status", "").trim().uppercase()
                val status = when (rawStatus) {
                    "COMPLETE" -> Status.COMPLETE
                    "PARTIAL" -> Status.PARTIAL
                    "STRUCTURE" -> Status.STRUCTURE
                    else -> when {
                        !isAvailableFlag && filledCount > 0 -> Status.PARTIAL
                        !isAvailableFlag || (filledCount == 0 && pendingCount > 0) -> Status.STRUCTURE
                        pendingCount > 0 && filledCount > 0 -> Status.PARTIAL
                        pendingCount > 0 -> Status.STRUCTURE
                        mainChapters.isEmpty() && appendices.isEmpty() -> Status.STRUCTURE
                        else -> Status.COMPLETE
                    }
                }

                val metaObj = obj.optJSONObject("metadata")
                val deepFallback = stories[id]
                val quotes = metaObj?.optJSONArray("quotes")?.toQuotes()
                    ?: deepFallback?.quotes
                    ?: emptyList()
                val motifs = metaObj?.optJSONArray("motifs")?.toStringList()
                    ?: deepFallback?.motifs
                    ?: emptyList()
                val themes = metaObj?.optJSONArray("themes")?.toStringList()
                    ?: deepFallback?.themes
                    ?: emptyList()
                val cast = metaObj?.optJSONArray("cast")?.toStringList()
                    ?: deepFallback?.cast
                    ?: emptyList()
                val gameHooks = metaObj?.optJSONArray("gameHooks")?.toStringList()
                    ?: emptyList()
                val writingHooks = metaObj?.optJSONArray("writingHooks")?.toStringList()
                    ?: deepFallback?.writingHooks
                    ?: emptyList()

                val isPremium = obj.optBoolean("isPremium", true)
                accessMap[id] = when {
                    !isPremium -> Access.FREE
                    mainChapters.any { it.isFree } -> Access.PREMIUM_TEASER
                    else -> Access.PREMIUM
                }

                summaries[id] = summary
                bodies[id] = introBody
                regions[id] = obj.optString("region", "")
                latinNames[id] = obj.optString("latinName", "")
                sourcesMap[id] = obj.optJSONArray("sources").toSources()

                val totalWords = metaObj?.optInt("totalWords", 0)?.takeIf { it > 0 } ?: (
                    introBody.sumOf { ReadingTime.countWords(it) } +
                        mainChapters.sumOf { it.wordCount } +
                        appendices.sumOf { ReadingTime.countWords(it.title) + ReadingTime.countWords(it.text) }
                    )

                val primaryEvidence = evidenceList.firstOrNull()?.let { Evidence.fromLabel(it) }
                    ?: mainChapters.firstOrNull()?.evidence
                    ?: if (obj.optBoolean("isHistorical", false)) Evidence.HISTORICAL else Evidence.NARRATED

                result.add(
                    LongForm(
                        id = id,
                        title = title,
                        categoryId = obj.optString("categoryKey", "personalities"),
                        entryType = obj.optString("entryType", obj.optString("typeLabel", "")),
                        isHistorical = obj.optBoolean("isHistorical", false),
                        heroImage = obj.optString("heroImage", ""),
                        targetWords = obj.optInt("targetWords", 0),
                        chapters = mainChapters,
                        appendices = appendices,
                        quotes = quotes,
                        motifs = motifs,
                        themes = themes,
                        cast = cast,
                        gameHooks = gameHooks,
                        writingHooks = writingHooks,
                        evidence = primaryEvidence,
                        caution = obj.optString("caution", "").takeIf { it.isNotBlank() },
                        sensitive = obj.optBoolean("sensitive", false),
                        status = status,
                        wordCount = totalWords
                    )
                )
            }
            result
        } catch (_: Throwable) {
            emptyList()
        }
    }

    private fun parseAzama(
        raw: String,
        accessMap: MutableMap<String, Access>
    ): List<AzamaEntry> {
        if (raw.isBlank()) return emptyList()
        return try {
            val arr = JSONArray(raw)
            val result = ArrayList<AzamaEntry>(arr.length())
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optString("id", "").trim()
                if (id.isEmpty()) continue
                val title = obj.optString("title", "")
                val quote = obj.optString("quote", "")
                val note = obj.optString("note", "")
                val tag = obj.optString("tag", "مروي")
                val cautionRaw = obj.optString("caution", "").takeIf { it.isNotBlank() }
                val sensitive = obj.optBoolean("sensitive", false)
                val words = ReadingTime.countWords("$title $quote $note")

                val rawStatus = obj.optString("status", "").trim().uppercase()
                val azStatus = when (rawStatus) {
                    "STRUCTURE" -> Status.STRUCTURE
                    "PARTIAL" -> Status.PARTIAL
                    else -> Status.COMPLETE
                }

                accessMap[id] = Access.FREE
                result.add(
                    AzamaEntry(
                        id = id,
                        title = title,
                        categoryId = obj.optString("cat", "tabaqat"),
                        world = obj.optInt("world", 0),
                        page = obj.optInt("page", 0),
                        quote = quote,
                        note = note,
                        tag = tag,
                        related = obj.optJSONArray("related").toStringList(),
                        evidence = Evidence.fromLabel(tag),
                        caution = cautionRaw,
                        sensitive = sensitive,
                        status = azStatus,
                        wordCount = words
                    )
                )
            }
            result
        } catch (_: Throwable) {
            emptyList()
        }
    }

    private fun JSONArray?.toStringList(): List<String> {
        if (this == null) return emptyList()
        val list = ArrayList<String>(length())
        for (i in 0 until length()) {
            val value = optString(i, "")
            if (value.isNotEmpty()) list.add(value)
        }
        return list
    }

    private fun JSONArray?.toMythCategories(): List<MythCategoryTaxonomy> {
        if (this == null) return emptyList()
        val list = ArrayList<MythCategoryTaxonomy>(length())
        for (i in 0 until length()) {
            val obj = optJSONObject(i) ?: continue
            list.add(
                MythCategoryTaxonomy(
                    key = obj.optString("key", ""),
                    label = obj.optString("label", ""),
                    shortLabel = obj.optString("shortLabel", ""),
                    androidTitle = obj.optString("androidTitle", obj.optString("label", "")),
                    subLabel = obj.optString("subLabel", ""),
                    countSuffix = obj.optString("countSuffix", ""),
                    icon = obj.optString("icon", "sparkles"),
                    tileTint = obj.optString("tileTint", "#E8F1FB"),
                    accentHex = obj.optString("accentHex", "#0E5C4D"),
                    order = obj.optInt("order", i + 1)
                )
            )
        }
        return list.sortedBy { it.order }
    }

    private fun JSONObject?.toCollections(): Map<String, CollectionTaxonomy> {
        if (this == null) return emptyMap()
        val result = linkedMapOf<String, CollectionTaxonomy>()
        val colKeys = keys()
        while (colKeys.hasNext()) {
            val colKey = colKeys.next()
            val colObj = optJSONObject(colKey) ?: continue
            val colLabel = colObj.optString("label", "")
            val catsObj = colObj.optJSONObject("categories")
            val catMap = linkedMapOf<String, CategoryMeta>()
            if (catsObj != null) {
                val catKeys = catsObj.keys()
                while (catKeys.hasNext()) {
                    val catKey = catKeys.next()
                    val catObj = catsObj.optJSONObject(catKey) ?: continue
                    catMap[catKey] = CategoryMeta(
                        label = catObj.optString("label", ""),
                        hex = catObj.optString("hex", "#4A90D9")
                    )
                }
            }
            result[colKey] = CollectionTaxonomy(label = colLabel, categories = catMap)
        }
        return result
    }

    private fun JSONArray?.toAzamaCategories(): List<AzamaCategoryTaxonomy> {
        if (this == null) return emptyList()
        val list = ArrayList<AzamaCategoryTaxonomy>(length())
        for (i in 0 until length()) {
            val obj = optJSONObject(i) ?: continue
            list.add(
                AzamaCategoryTaxonomy(
                    id = obj.optString("id", ""),
                    label = obj.optString("label", ""),
                    color = obj.optString("color", "#4A90D9")
                )
            )
        }
        return list
    }

    private fun JSONArray?.toTags(): List<TagTaxonomy> {
        if (this == null) return emptyList()
        val list = ArrayList<TagTaxonomy>(length())
        for (i in 0 until length()) {
            val obj = optJSONObject(i) ?: continue
            list.add(
                TagTaxonomy(
                    id = obj.optString("id", ""),
                    label = obj.optString("label", ""),
                    color = obj.optString("color", "#0E5C4D")
                )
            )
        }
        return list
    }

    private fun JSONObject?.toBadge(defaultLabel: String, defaultBg: String, defaultFg: String): BadgeSpec {
        return BadgeSpec(
            label = this?.optString("label", defaultLabel) ?: defaultLabel,
            bg = this?.optString("bg", defaultBg) ?: defaultBg,
            fg = this?.optString("fg", defaultFg) ?: defaultFg
        )
    }

    private fun JSONArray?.toSources(): List<Source> {
        if (this == null) return emptyList()
        val list = ArrayList<Source>(length())
        for (i in 0 until length()) {
            val obj = optJSONObject(i) ?: continue
            list.add(
                Source(
                    title = obj.optString("title", ""),
                    author = obj.optString("author", ""),
                    era = obj.optString("year", obj.optString("era", ""))
                )
            )
        }
        return list
    }

    private fun JSONArray?.toEraNotes(): List<EraNote> {
        if (this == null) return emptyList()
        val list = ArrayList<EraNote>(length())
        for (i in 0 until length()) {
            val obj = optJSONObject(i) ?: continue
            list.add(
                EraNote(
                    era = obj.optString("era", ""),
                    note = obj.optString("note", "")
                )
            )
        }
        return list
    }

    private fun JSONArray?.toDeepChapters(): List<DeepChapter> {
        if (this == null) return emptyList()
        val list = ArrayList<DeepChapter>(length())
        for (i in 0 until length()) {
            val obj = optJSONObject(i) ?: continue
            list.add(
                DeepChapter(
                    title = obj.optString("title", ""),
                    text = obj.optString("text", ""),
                    evidence = Evidence.fromLabel(obj.optString("evidenceLabel", "")),
                    source = obj.optString("source", ""),
                    isAppendix = obj.optBoolean("isAppendix", false),
                    isFree = obj.optBoolean("isFree", i == 0),
                    wordCount = obj.optInt("wordCount", 0),
                    estimatedReadingMinutes = obj.optInt("estimatedReadingMinutes", 1)
                )
            )
        }
        return list
    }

    private fun JSONArray?.toQuotes(): List<Quote> {
        if (this == null) return emptyList()
        val list = ArrayList<Quote>(length())
        for (i in 0 until length()) {
            val obj = optJSONObject(i) ?: continue
            val typeStr = obj.optString("type", "")
            val literalFlag = obj.optBoolean("literal", typeStr == "نص حرفي")
            list.add(
                Quote(
                    text = obj.optString("text", ""),
                    source = obj.optString("source", ""),
                    literal = literalFlag
                )
            )
        }
        return list
    }

    private fun JSONArray?.toDeepScenes(): List<DeepScene> {
        if (this == null) return emptyList()
        val list = ArrayList<DeepScene>(length())
        for (i in 0 until length()) {
            val obj = optJSONObject(i) ?: continue
            list.add(
                DeepScene(
                    title = obj.optString("title", ""),
                    text = obj.optString("text", "")
                )
            )
        }
        return list
    }

    private fun defaultTaxonomy(): Taxonomy = Taxonomy(
        version = "1.4.0",
        mythCategories = emptyList(),
        azamaCategories = emptyList(),
        mythTags = emptyList(),
        azamaTags = emptyList(),
        badges = BadgesTaxonomy(
            longForm = BadgeSpec("طويلة", "#9FE8CC", "#0E5C4D"),
            premium = BadgeSpec("Premium", "#4A90D9", "#FFFFFF"),
            freeChapter = BadgeSpec("فصل أول مجاني", "#F2FBF7", "#0E5C4D"),
            lockedChapter = BadgeSpec("مقفل — Premium", "#4A90D9", "#FFFFFF"),
            partial = BadgeSpec("قيد الإكمال", "#ECE7F8", "#583696")
        ),
        subscription = SubscriptionTaxonomy(
            productId = LongForm.PREMIUM_MONTHLY_PRODUCT_ID,
            manageUrl = "https://play.google.com/store/account/subscriptions?package=com.sink.mustakshif",
            benefits = listOf("فتح كل القصص الطويلة", "إزالة كل الإعلانات"),
            tips = listOf("tip_1", "tip_3", "tip_5")
        )
    )
}
