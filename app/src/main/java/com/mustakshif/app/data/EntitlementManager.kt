package com.mustakshif.app.data

import android.app.Activity
import android.content.Context
import com.sink.mustakshif.data.repo.EntitlementRepo
import com.sink.mustakshif.monetization.BillingManager
import kotlinx.coroutines.flow.StateFlow

/**
 * Compatibility facade over EntitlementRepo and BillingManager in com.sink.mustakshif.
 */
object EntitlementManager {

    const val PRODUCT_PREMIUM_MONTHLY = BillingManager.PRODUCT_PREMIUM_MONTHLY
    const val PRODUCT_TIP_1 = BillingManager.PRODUCT_TIP_1
    const val PRODUCT_TIP_3 = BillingManager.PRODUCT_TIP_3
    const val PRODUCT_TIP_5 = BillingManager.PRODUCT_TIP_5

    const val MANAGE_SUBSCRIPTIONS_URL = BillingManager.MANAGE_SUBSCRIPTIONS_URL

    val hasPremiumMonthly: StateFlow<Boolean>
        get() = EntitlementRepo.hasPremiumMonthly

    val isBillingAvailable: StateFlow<Boolean>
        get() = EntitlementRepo.isBillingAvailable

    val formattedPrice: StateFlow<String>
        get() = EntitlementRepo.formattedPrice

    val billingPeriodLabel: StateFlow<String>
        get() = EntitlementRepo.billingPeriodLabel

    val renewalDateText: StateFlow<String?>
        get() = EntitlementRepo.renewalDateText

    val tipPrices: StateFlow<Map<String, String>>
        get() = EntitlementRepo.tipPrices

    val statusMessage: StateFlow<String?>
        get() = EntitlementRepo.statusMessage

    fun init(context: Context) {
        BillingManager.init(context)
    }

    fun refreshEntitlements(context: Context) {
        BillingManager.refreshEntitlements(context)
    }

    fun restorePurchases(context: Context) {
        BillingManager.restorePurchases(context)
    }

    fun canPurchaseEntry(context: Context, entryId: String? = null): Boolean {
        return EntitlementRepo.canPurchaseEntry(context, entryId)
    }

    fun launchPurchaseFlow(activity: Activity, entryId: String? = null) {
        BillingManager.launchPurchaseFlow(activity, entryId)
    }

    fun launchTipPurchaseFlow(activity: Activity, tipProductId: String) {
        BillingManager.launchTipPurchaseFlow(activity, tipProductId)
    }

    fun clearStatusMessage() {
        EntitlementRepo.setStatusMessage(null)
    }

    fun isChapterUnlocked(entry: LongFormEntry, chapterIndex: Int): Boolean {
        return entry.isChapterUnlocked(chapterIndex, EntitlementRepo.hasPremiumMonthly.value)
    }

    fun disconnect() {
        BillingManager.disconnect()
    }
}
