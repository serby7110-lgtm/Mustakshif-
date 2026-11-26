package com.mustakshif.app.ads

import android.app.Activity
import android.content.Context
import com.sink.mustakshif.monetization.ConsentManager as SinkConsentManager
import kotlinx.coroutines.flow.StateFlow

/**
 * Compatibility facade delegating UMP consent handling to com.sink.mustakshif.monetization.ConsentManager.
 */
object ConsentManager {

    val canRequestAdsState: StateFlow<Boolean>
        get() = SinkConsentManager.canRequestAdsState

    val isPrivacyOptionsRequired: StateFlow<Boolean>
        get() = SinkConsentManager.isPrivacyOptionsRequired

    fun canRequestAds(context: Context): Boolean = SinkConsentManager.canRequestAds(context)

    fun gatherConsent(
        activity: Activity,
        onConsentReady: (canRequestAds: Boolean) -> Unit
    ) {
        SinkConsentManager.gatherConsent(activity, onConsentReady)
    }

    fun showPrivacyOptionsForm(activity: Activity) {
        SinkConsentManager.showPrivacyOptionsForm(activity)
    }
}
