package com.sink.mustakshif.ui.navigation

/**
 * Single source of truth route table for Mustakshif navigation.
 */
enum class Routes(
    val route: String,
    val titleAr: String,
    val showBottomBar: Boolean,
    val bannerAllowed: Boolean
) {
    HOME(
        route = "home",
        titleAr = "الرئيسية",
        showBottomBar = true,
        bannerAllowed = true
    ),
    MAP(
        route = "map",
        titleAr = "الخريطة",
        showBottomBar = true,
        bannerAllowed = false
    ),
    LIBRARY(
        route = "library",
        titleAr = "المكتبة",
        showBottomBar = true,
        bannerAllowed = true
    ),
    PROFILE(
        route = "profile",
        titleAr = "حسابي",
        showBottomBar = true,
        bannerAllowed = false
    ),
    ARTICLE(
        route = "article/{entryId}",
        titleAr = "القارئ",
        showBottomBar = false,
        bannerAllowed = false
    ),
    AZAMA(
        route = "azama",
        titleAr = "الطبقات والأكوان",
        showBottomBar = true,
        bannerAllowed = false
    ),
    AZAMA_DETAIL(
        route = "azama/{azamaId}",
        titleAr = "تفصيل العظمة",
        showBottomBar = false,
        bannerAllowed = false
    ),
    SUBSCRIPTION(
        route = "subscription",
        titleAr = "الاشتراك",
        showBottomBar = false,
        bannerAllowed = false
    );

    companion object {
        val BOTTOM_TABS: List<Routes> = listOf(HOME, MAP, LIBRARY, PROFILE)
        val BANNER_ALLOWED_ROUTES: Set<Routes> = entries.filter { it.bannerAllowed }.toSet()

        fun articleRoute(entryId: String): String = "article/$entryId"
        fun azamaDetailRoute(azamaId: String): String = "azama/$azamaId"

        fun fromRouteName(name: String?): Routes {
            if (name.isNullOrBlank()) return HOME
            return entries.find { it.name.equals(name, ignoreCase = true) || it.route.equals(name, ignoreCase = true) }
                ?: HOME
        }
    }
}
