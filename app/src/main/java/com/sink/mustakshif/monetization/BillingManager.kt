package com.sink.mustakshif.monetization

import android.app.Activity
import android.content.Context
import com.android.billingclient.api.AcknowledgePurchaseParams
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.ConsumeParams
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import com.mustakshif.app.firebase.AnalyticsManager
import com.mustakshif.app.firebase.CrashlyticsHelper
import com.mustakshif.app.firebase.PlayServicesGuard
import com.sink.mustakshif.data.model.LongForm
import com.sink.mustakshif.data.repo.EntitlementRepo
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Google Play Billing client coordinator for "premium_monthly" (SUBS) and consumable tips (INAPP).
 * Enforces AccessPolicy gating via EntitlementRepo before launching any purchase flow.
 */
object BillingManager {

    const val PRODUCT_PREMIUM_MONTHLY = LongForm.PREMIUM_MONTHLY_PRODUCT_ID
    const val PRODUCT_TIP_1 = "tip_1"
    const val PRODUCT_TIP_3 = "tip_3"
    const val PRODUCT_TIP_5 = "tip_5"

    const val MANAGE_SUBSCRIPTIONS_URL =
        "https://play.google.com/store/account/subscriptions?package=com.sink.mustakshif"

    @Volatile
    private var appContext: Context? = null

    @Volatile
    private var billingClient: BillingClient? = null

    @Volatile
    private var cachedSubscriptionDetails: ProductDetails? = null

    private val cachedTipDetails = mutableMapOf<String, ProductDetails>()

    private val purchasesUpdatedListener = PurchasesUpdatedListener { billingResult, purchases ->
        if (billingResult.responseCode == BillingClient.BillingResponseCode.OK && purchases != null) {
            processVerifiedPurchases(purchases, isFromNewPurchase = true)
        } else if (
            billingResult.responseCode == BillingClient.BillingResponseCode.BILLING_UNAVAILABLE ||
            billingResult.responseCode == BillingClient.BillingResponseCode.SERVICE_UNAVAILABLE
        ) {
            EntitlementRepo.setBillingAvailable(false)
            EntitlementRepo.setStatusMessage("خدمة الاشتراك غير متاحة على هذا الجهاز")
        }
    }

    fun init(context: Context) {
        val ctx = context.applicationContext
        appContext = ctx
        EntitlementRepo.init(ctx)
        refreshEntitlements(ctx)
    }

    fun refreshEntitlements(context: Context) {
        val ctx = context.applicationContext
        appContext = ctx

        if (!PlayServicesGuard.isGooglePlayServicesAvailable(ctx)) {
            EntitlementRepo.setBillingAvailable(false)
            return
        }

        try {
            val client = getOrCreateBillingClient(ctx)
            if (client.isReady) {
                EntitlementRepo.setBillingAvailable(true)
                queryActiveSubscriptions(client, isUserRestore = false)
                queryProductCatalog(client)
            } else {
                client.startConnection(object : BillingClientStateListener {
                    override fun onBillingSetupFinished(billingResult: BillingResult) {
                        if (billingResult.responseCode == BillingClient.BillingResponseCode.OK) {
                            EntitlementRepo.setBillingAvailable(true)
                            queryActiveSubscriptions(client, isUserRestore = false)
                            queryProductCatalog(client)
                        } else if (
                            billingResult.responseCode == BillingClient.BillingResponseCode.BILLING_UNAVAILABLE ||
                            billingResult.responseCode == BillingClient.BillingResponseCode.SERVICE_UNAVAILABLE
                        ) {
                            EntitlementRepo.setBillingAvailable(false)
                        }
                    }

                    override fun onBillingServiceDisconnected() = Unit
                })
            }
        } catch (t: Throwable) {
            EntitlementRepo.setBillingAvailable(false)
            CrashlyticsHelper.recordNonFatal("PlayBillingRefresh", t)
        }
    }

    fun restorePurchases(context: Context) {
        AnalyticsManager.logRestorePurchases()
        val ctx = context.applicationContext
        appContext = ctx

        if (!PlayServicesGuard.isGooglePlayServicesAvailable(ctx)) {
            EntitlementRepo.setBillingAvailable(false)
            EntitlementRepo.setStatusMessage("خدمة الاشتراك غير متاحة على هذا الجهاز")
            return
        }

        try {
            val client = getOrCreateBillingClient(ctx)
            if (client.isReady) {
                queryActiveSubscriptions(client, isUserRestore = true)
            } else {
                client.startConnection(object : BillingClientStateListener {
                    override fun onBillingSetupFinished(billingResult: BillingResult) {
                        if (billingResult.responseCode == BillingClient.BillingResponseCode.OK) {
                            EntitlementRepo.setBillingAvailable(true)
                            queryActiveSubscriptions(client, isUserRestore = true)
                        } else {
                            EntitlementRepo.setBillingAvailable(false)
                            EntitlementRepo.setStatusMessage("خدمة الاشتراك غير متاحة على هذا الجهاز")
                        }
                    }

                    override fun onBillingServiceDisconnected() = Unit
                })
            }
        } catch (t: Throwable) {
            EntitlementRepo.setStatusMessage("خدمة الاشتراك غير متاحة على هذا الجهاز")
            CrashlyticsHelper.recordNonFatal("PlayBillingRestore", t)
        }
    }

    fun launchPurchaseFlow(activity: Activity, entryId: String? = null) {
        if (!EntitlementRepo.canPurchaseEntry(activity, entryId)) {
            EntitlementRepo.setStatusMessage("لا يمكن إتمام الاشتراك لمحتوى غير مكتمل")
            return
        }
        AnalyticsManager.logSubscribeStart(PRODUCT_PREMIUM_MONTHLY)

        if (!PlayServicesGuard.isGooglePlayServicesAvailable(activity)) {
            EntitlementRepo.setBillingAvailable(false)
            EntitlementRepo.setStatusMessage("خدمة الاشتراك غير متاحة على هذا الجهاز")
            return
        }

        try {
            val client = getOrCreateBillingClient(activity.applicationContext)
            val queryAndLaunch = {
                val existingDetails = cachedSubscriptionDetails
                if (existingDetails != null) {
                    launchSubBillingFlowWithDetails(activity, client, existingDetails)
                } else {
                    val productList = listOf(
                        QueryProductDetailsParams.Product.newBuilder()
                            .setProductId(PRODUCT_PREMIUM_MONTHLY)
                            .setProductType(BillingClient.ProductType.SUBS)
                            .build()
                    )
                    val params = QueryProductDetailsParams.newBuilder()
                        .setProductList(productList)
                        .build()

                    client.queryProductDetailsAsync(params) { result, detailsList ->
                        if (result.responseCode == BillingClient.BillingResponseCode.OK && detailsList.isNotEmpty()) {
                            val details = detailsList.first()
                            cachedSubscriptionDetails = details
                            launchSubBillingFlowWithDetails(activity, client, details)
                        } else {
                            EntitlementRepo.setStatusMessage("خدمة الاشتراك غير متاحة على هذا الجهاز")
                        }
                    }
                }
            }

            if (client.isReady) {
                queryAndLaunch()
            } else {
                client.startConnection(object : BillingClientStateListener {
                    override fun onBillingSetupFinished(billingResult: BillingResult) {
                        if (billingResult.responseCode == BillingClient.BillingResponseCode.OK) {
                            EntitlementRepo.setBillingAvailable(true)
                            queryAndLaunch()
                        } else {
                            EntitlementRepo.setBillingAvailable(false)
                            EntitlementRepo.setStatusMessage("خدمة الاشتراك غير متاحة على هذا الجهاز")
                        }
                    }

                    override fun onBillingServiceDisconnected() = Unit
                })
            }
        } catch (t: Throwable) {
            EntitlementRepo.setStatusMessage("خدمة الاشتراك غير متاحة على هذا الجهاز")
            CrashlyticsHelper.recordNonFatal("PlayBillingLaunch", t)
        }
    }

    fun launchTipPurchaseFlow(activity: Activity, tipProductId: String) {
        if (tipProductId !in setOf(PRODUCT_TIP_1, PRODUCT_TIP_3, PRODUCT_TIP_5)) return
        if (!PlayServicesGuard.isGooglePlayServicesAvailable(activity)) {
            EntitlementRepo.setBillingAvailable(false)
            EntitlementRepo.setStatusMessage("خدمة الاشتراك غير متاحة على هذا الجهاز")
            return
        }

        try {
            val client = getOrCreateBillingClient(activity.applicationContext)
            val launchWithDetails = { details: ProductDetails ->
                val productDetailsParams = BillingFlowParams.ProductDetailsParams.newBuilder()
                    .setProductDetails(details)
                    .build()
                val flowParams = BillingFlowParams.newBuilder()
                    .setProductDetailsParamsList(listOf(productDetailsParams))
                    .build()

                activity.runOnUiThread {
                    if (!activity.isFinishing && !activity.isDestroyed) {
                        client.launchBillingFlow(activity, flowParams)
                    }
                }
            }

            val queryTip = {
                val cached = cachedTipDetails[tipProductId]
                if (cached != null) {
                    launchWithDetails(cached)
                } else {
                    val params = QueryProductDetailsParams.newBuilder()
                        .setProductList(
                            listOf(
                                QueryProductDetailsParams.Product.newBuilder()
                                    .setProductId(tipProductId)
                                    .setProductType(BillingClient.ProductType.INAPP)
                                    .build()
                            )
                        )
                        .build()

                    client.queryProductDetailsAsync(params) { result, detailsList ->
                        if (result.responseCode == BillingClient.BillingResponseCode.OK && detailsList.isNotEmpty()) {
                            val details = detailsList.first()
                            cachedTipDetails[tipProductId] = details
                            launchWithDetails(details)
                        } else {
                            EntitlementRepo.setStatusMessage("خدمة الاشتراك غير متاحة على هذا الجهاز")
                        }
                    }
                }
            }

            if (client.isReady) {
                queryTip()
            } else {
                client.startConnection(object : BillingClientStateListener {
                    override fun onBillingSetupFinished(billingResult: BillingResult) {
                        if (billingResult.responseCode == BillingClient.BillingResponseCode.OK) {
                            queryTip()
                        } else {
                            EntitlementRepo.setBillingAvailable(false)
                            EntitlementRepo.setStatusMessage("خدمة الاشتراك غير متاحة على هذا الجهاز")
                        }
                    }

                    override fun onBillingServiceDisconnected() = Unit
                })
            }
        } catch (t: Throwable) {
            EntitlementRepo.setStatusMessage("خدمة الاشتراك غير متاحة على هذا الجهاز")
            CrashlyticsHelper.recordNonFatal("PlayBillingTip", t)
        }
    }

    fun disconnect() {
        try {
            billingClient?.endConnection()
        } catch (_: Throwable) {
        } finally {
            billingClient = null
        }
    }

    private fun getOrCreateBillingClient(context: Context): BillingClient {
        val existing = billingClient
        if (existing != null) return existing

        return synchronized(this) {
            billingClient ?: BillingClient.newBuilder(context.applicationContext)
                .setListener(purchasesUpdatedListener)
                .enablePendingPurchases(
                    PendingPurchasesParams.newBuilder()
                        .enableOneTimeProducts()
                        .build()
                )
                .build()
                .also { billingClient = it }
        }
    }

    private fun queryProductCatalog(client: BillingClient) {
        try {
            val subParams = QueryProductDetailsParams.newBuilder()
                .setProductList(
                    listOf(
                        QueryProductDetailsParams.Product.newBuilder()
                            .setProductId(PRODUCT_PREMIUM_MONTHLY)
                            .setProductType(BillingClient.ProductType.SUBS)
                            .build()
                    )
                )
                .build()

            client.queryProductDetailsAsync(subParams) { result, detailsList ->
                if (result.responseCode == BillingClient.BillingResponseCode.OK && detailsList.isNotEmpty()) {
                    val details = detailsList.first()
                    cachedSubscriptionDetails = details
                    val pricingPhase = details.subscriptionOfferDetails
                        ?.firstOrNull()
                        ?.pricingPhases
                        ?.pricingPhaseList
                        ?.firstOrNull()

                    val price = pricingPhase?.formattedPrice.orEmpty()
                    val periodLabel = when (pricingPhase?.billingPeriod) {
                        "P1M" -> "شهرياً"
                        "P1Y" -> "سنوياً"
                        "P1W" -> "أسبوعياً"
                        else -> "شهرياً"
                    }
                    EntitlementRepo.updatePricing(price, periodLabel)
                }
            }

            val tipProducts = listOf(PRODUCT_TIP_1, PRODUCT_TIP_3, PRODUCT_TIP_5).map { id ->
                QueryProductDetailsParams.Product.newBuilder()
                    .setProductId(id)
                    .setProductType(BillingClient.ProductType.INAPP)
                    .build()
            }
            val inAppParams = QueryProductDetailsParams.newBuilder()
                .setProductList(tipProducts)
                .build()

            client.queryProductDetailsAsync(inAppParams) { result, detailsList ->
                if (result.responseCode == BillingClient.BillingResponseCode.OK && detailsList.isNotEmpty()) {
                    val updatedPrices = EntitlementRepo.tipPrices.value.toMutableMap()
                    for (details in detailsList) {
                        cachedTipDetails[details.productId] = details
                        details.oneTimePurchaseOfferDetails?.formattedPrice?.let { price ->
                            updatedPrices[details.productId] = price
                        }
                    }
                    EntitlementRepo.updateTipPrices(updatedPrices)
                }
            }
        } catch (t: Throwable) {
            CrashlyticsHelper.recordNonFatal("PlayBillingCatalog", t)
        }
    }

    private fun queryActiveSubscriptions(client: BillingClient, isUserRestore: Boolean) {
        try {
            val params = QueryPurchasesParams.newBuilder()
                .setProductType(BillingClient.ProductType.SUBS)
                .build()

            client.queryPurchasesAsync(params) { billingResult, purchases ->
                if (billingResult.responseCode == BillingClient.BillingResponseCode.OK) {
                    processVerifiedPurchases(purchases, isFromNewPurchase = false)
                    if (isUserRestore) {
                        EntitlementRepo.setStatusMessage(
                            if (EntitlementRepo.hasPremiumMonthly.value) "تم تفعيل Premium"
                            else "لا توجد اشتراكات نشطة للاستعادة"
                        )
                    }
                } else if (isUserRestore) {
                    EntitlementRepo.setStatusMessage("خدمة الاشتراك غير متاحة على هذا الجهاز")
                }
            }
        } catch (t: Throwable) {
            CrashlyticsHelper.recordNonFatal("PlayBillingQueryPurchases", t)
        }
    }

    private fun processVerifiedPurchases(purchases: List<Purchase>, isFromNewPurchase: Boolean) {
        var activePremium = false
        var latestPurchaseTimeMs = 0L

        for (purchase in purchases) {
            if (purchase.purchaseState != Purchase.PurchaseState.PURCHASED) continue

            if (purchase.products.contains(PRODUCT_PREMIUM_MONTHLY)) {
                activePremium = true
                if (purchase.purchaseTime > latestPurchaseTimeMs) {
                    latestPurchaseTimeMs = purchase.purchaseTime
                }
                if (!purchase.isAcknowledged) {
                    acknowledgePurchaseSafely(purchase)
                }
            }

            if (purchase.products.any { it == PRODUCT_TIP_1 || it == PRODUCT_TIP_3 || it == PRODUCT_TIP_5 }) {
                consumeTipPurchaseSafely(purchase)
            }
        }

        val renewalText = if (activePremium) {
            val baseTime = if (latestPurchaseTimeMs > 0L) latestPurchaseTimeMs else System.currentTimeMillis()
            val nextMonthMs = baseTime + (30L * 24L * 60L * 60L * 1000L)
            SimpleDateFormat("yyyy/MM/dd", Locale("ar")).format(Date(nextMonthMs))
        } else {
            null
        }

        EntitlementRepo.updateEntitlement(
            active = activePremium,
            verifiedAtMs = System.currentTimeMillis(),
            renewalDateText = renewalText
        )

        if (activePremium) {
            AdManager.clearLoadedAds()
            if (isFromNewPurchase) {
                AnalyticsManager.logSubscribeSuccess(PRODUCT_PREMIUM_MONTHLY)
                EntitlementRepo.setStatusMessage("تم تفعيل Premium")
            }
        }
    }

    private fun acknowledgePurchaseSafely(purchase: Purchase) {
        val client = billingClient ?: return
        if (!client.isReady) return
        try {
            val ackParams = AcknowledgePurchaseParams.newBuilder()
                .setPurchaseToken(purchase.purchaseToken)
                .build()
            client.acknowledgePurchase(ackParams) { }
        } catch (t: Throwable) {
            CrashlyticsHelper.recordNonFatal("PlayBillingAck", t)
        }
    }

    private fun consumeTipPurchaseSafely(purchase: Purchase) {
        val client = billingClient ?: return
        if (!client.isReady) return
        try {
            val consumeParams = ConsumeParams.newBuilder()
                .setPurchaseToken(purchase.purchaseToken)
                .build()
            client.consumeAsync(consumeParams) { result, _ ->
                if (result.responseCode == BillingClient.BillingResponseCode.OK) {
                    val tipId = purchase.products.firstOrNull().orEmpty()
                    if (tipId.isNotBlank()) {
                        AnalyticsManager.logTipPurchase(tipId)
                    }
                    EntitlementRepo.setStatusMessage("شكراً لدعمك مستكشف!")
                }
            }
        } catch (t: Throwable) {
            CrashlyticsHelper.recordNonFatal("PlayBillingConsumeTip", t)
        }
    }

    private fun launchSubBillingFlowWithDetails(
        activity: Activity,
        client: BillingClient,
        productDetails: ProductDetails
    ) {
        val offerToken = productDetails.subscriptionOfferDetails?.firstOrNull()?.offerToken
        if (offerToken == null) {
            EntitlementRepo.setStatusMessage("خدمة الاشتراك غير متاحة على هذا الجهاز")
            return
        }

        val productDetailsParams = BillingFlowParams.ProductDetailsParams.newBuilder()
            .setProductDetails(productDetails)
            .setOfferToken(offerToken)
            .build()

        val flowParams = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(listOf(productDetailsParams))
            .build()

        activity.runOnUiThread {
            if (!activity.isFinishing && !activity.isDestroyed) {
                client.launchBillingFlow(activity, flowParams)
            }
        }
    }
}
