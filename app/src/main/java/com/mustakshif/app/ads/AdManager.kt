package com.mustakshif.app.ads

import android.app.Activity
import android.content.Context
import com.sink.mustakshif.monetization.AdManager as SinkAdManager
import com.sink.mustakshif.ui.navigation.Routes
import kotlinx.coroutines.flow.StateFlow

/**
 * Compatibility facade delegating AdMob coordination to com.sink.mustakshif.monetization.AdManager.
 */
object AdManager {

    val isShowingAppOpenOverlay: StateFlow<Boolean>
        get() = SinkAdManager.isShowingAppOpenOverlay

    fun onConsentGranted(context: Context) {
        SinkAdManager.onConsentGranted(context)
    }

    fun canShowBanner(screen: AppScreen, canRequestAds: Boolean): Boolean =
        SinkAdManager.canShowBanner(screen.toRoute(), canRequestAds)

    fun canShowBanner(route: Routes, canRequestAds: Boolean): Boolean =
        SinkAdManager.canShowBanner(route, canRequestAds)

    fun preloadInterstitial(context: Context) {
        SinkAdManager.preloadInterstitial(context)
    }

    fun onArticleReadingProgress(
        activity: Activity,
        progressPercent: Int,
        isBackNavigation: Boolean = false,
        articleId: String? = null
    ) {
        SinkAdManager.onArticleReadingProgress(
            activity = activity,
            progressPercent = progressPercent,
            isBackNavigation = isBackNavigation,
            articleId = articleId
        )
    }

    fun preloadAppOpen(context: Context) {
        SinkAdManager.preloadAppOpen(context)
    }

    fun onAppForegrounded(
        activity: Activity,
        isColdStart: Boolean,
        backgroundDurationMs: Long = 0L
    ) {
        SinkAdManager.onAppForegrounded(
            activity = activity,
            isColdStart = isColdStart,
            backgroundDurationMs = backgroundDurationMs
        )
    }

    fun clearAppOpenAd() {
        SinkAdManager.clearAppOpenAd()
    }

    fun clearInterstitialAd() {
        SinkAdManager.clearInterstitialAd()
    }

    fun clearLoadedAds() {
        SinkAdManager.clearLoadedAds()
    }
}
