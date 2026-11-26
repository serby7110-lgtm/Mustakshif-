package com.sink.mustakshif.data.model

data class MythCategoryTaxonomy(
    val key: String,
    val label: String,
    val shortLabel: String,
    val androidTitle: String,
    val subLabel: String,
    val countSuffix: String,
    val icon: String,
    val tileTint: String,
    val accentHex: String,
    val order: Int
)

data class AzamaCategoryTaxonomy(
    val id: String,
    val label: String,
    val color: String
)

data class TagTaxonomy(
    val id: String,
    val label: String,
    val color: String
)

data class BadgeSpec(
    val label: String,
    val bg: String,
    val fg: String
)

data class BadgesTaxonomy(
    val longForm: BadgeSpec,
    val premium: BadgeSpec,
    val freeChapter: BadgeSpec,
    val lockedChapter: BadgeSpec,
    val partial: BadgeSpec = BadgeSpec("قيد الإكمال", "#ECE7F8", "#583696")
)

data class SubscriptionTaxonomy(
    val productId: String,
    val manageUrl: String,
    val benefits: List<String>,
    val tips: List<String>
)

data class CategoryMeta(
    val label: String,
    val hex: String
)

data class CollectionTaxonomy(
    val label: String,
    val categories: Map<String, CategoryMeta>
)

data class Taxonomy(
    val version: String,
    val collections: Map<String, CollectionTaxonomy> = emptyMap(),
    val mythCategories: List<MythCategoryTaxonomy>,
    val azamaCategories: List<AzamaCategoryTaxonomy>,
    val mythTags: List<TagTaxonomy>,
    val azamaTags: List<TagTaxonomy>,
    val badges: BadgesTaxonomy,
    val subscription: SubscriptionTaxonomy
)
