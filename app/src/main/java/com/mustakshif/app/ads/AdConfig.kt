package com.mustakshif.app.ads

import com.mustakshif.app.BuildConfig
import com.mustakshif.app.firebase.RemoteConfigManager
import com.sink.mustakshif.ui.navigation.Routes

/**
 * Navigation screens mapped to single-source-of-truth Routes table.
 */
enum class AppScreen {
    HOME,
    ARTICLE,
    MAP,
    LIBRARY,
    PROFILE,
    SUBSCRIPTION,
    AZAMA,
    AZAMA_DETAIL;

    fun toRoute(): Routes = when (this) {
        HOME -> Routes.HOME
        ARTICLE -> Routes.ARTICLE
        MAP -> Routes.MAP
        LIBRARY -> Routes.LIBRARY
        PROFILE -> Routes.PROFILE
        SUBSCRIPTION -> Routes.SUBSCRIPTION
        AZAMA -> Routes.AZAMA
        AZAMA_DETAIL -> Routes.AZAMA_DETAIL
    }

    companion object {
        fun fromRoute(route: Routes): AppScreen = when (route) {
            Routes.HOME -> HOME
            Routes.ARTICLE -> ARTICLE
            Routes.MAP -> MAP
            Routes.LIBRARY -> LIBRARY
            Routes.PROFILE -> PROFILE
            Routes.SUBSCRIPTION -> SUBSCRIPTION
            Routes.AZAMA -> AZAMA
            Routes.AZAMA_DETAIL -> AZAMA_DETAIL
        }
    }
}

/**
 * Central AdMob & Remote Config Placement Configuration.
 * Supports strictly THREE ad formats: Banner, Interstitial, and App Open.
 * Feature toggles & intervals are dynamically read from Firebase Remote Config.
 */
object AdConfig {
    const val APP_OPEN_BACKGROUND_THRESHOLD_MS = 30_000L
    const val APP_OPEN_TIMEOUT_MS = 5_000L
    const val INTERSTITIAL_AFTER_APP_OPEN_COOLDOWN_MS = 60_000L

    val appId: String
        get() = BuildConfig.ADMOB_APP_ID

    val bannerUnitId: String
        get() = BuildConfig.ADMOB_BANNER_ID

    val interstitialUnitId: String
        get() = BuildConfig.ADMOB_INTERSTITIAL_ID

    val appOpenUnitId: String
        get() = BuildConfig.ADMOB_APP_OPEN_ID

    val adsEnabled: Boolean
        get() = RemoteConfigManager.current.adsEnabled

    val bannerEnabled: Boolean
        get() = adsEnabled && RemoteConfigManager.current.bannerEnabled

    val interstitialEnabled: Boolean
        get() = adsEnabled && RemoteConfigManager.current.interstitialEnabled

    val appOpenEnabled: Boolean
        get() = adsEnabled && RemoteConfigManager.current.appOpenEnabled

    val interstitialCooldownMs: Long
        get() = RemoteConfigManager.current.interstitialCapSeconds * 1_000L

    val interstitialArticleStep: Int
        get() = RemoteConfigManager.current.interstitialEveryNArticles

    val BANNER_ALLOWED_SCREENS: Set<AppScreen>
        get() = Routes.BANNER_ALLOWED_ROUTES.map { AppScreen.fromRoute(it) }.toSet()
}
