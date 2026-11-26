package com.sink.mustakshif.data.repo

import android.content.Context
import com.sink.mustakshif.data.LocalStore
import com.sink.mustakshif.data.model.Access
import com.sink.mustakshif.data.model.ContentItem
import com.sink.mustakshif.data.model.LongForm
import com.sink.mustakshif.domain.AccessPolicy
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * Single repository state for user subscription entitlements and access checks.
 * Syncs with LocalStore (7-day offline grace) and BillingManager (Google Play Billing).
 */
object EntitlementRepo {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val _hasPremiumMonthly = MutableStateFlow(false)
    val hasPremiumMonthly: StateFlow<Boolean> = _hasPremiumMonthly.asStateFlow()

    private val _isBillingAvailable = MutableStateFlow(true)
    val isBillingAvailable: StateFlow<Boolean> = _isBillingAvailable.asStateFlow()

    private val _formattedPrice = MutableStateFlow("")
    val formattedPrice: StateFlow<String> = _formattedPrice.asStateFlow()

    private val _billingPeriodLabel = MutableStateFlow("شهرياً")
    val billingPeriodLabel: StateFlow<String> = _billingPeriodLabel.asStateFlow()

    private val _renewalDateText = MutableStateFlow<String?>(null)
    val renewalDateText: StateFlow<String?> = _renewalDateText.asStateFlow()

    private val _tipPrices = MutableStateFlow<Map<String, String>>(emptyMap())
    val tipPrices: StateFlow<Map<String, String>> = _tipPrices.asStateFlow()

    private val _statusMessage = MutableStateFlow<String?>(null)
    val statusMessage: StateFlow<String?> = _statusMessage.asStateFlow()

    @Volatile
    private var localStore: LocalStore? = null

    fun init(context: Context) {
        val store = localStore ?: LocalStore(context.applicationContext).also { localStore = it }
        scope.launch {
            try {
                val snapshot = store.readEntitlementSnapshot()
                _hasPremiumMonthly.value = snapshot.hasPremiumMonthly
                if (snapshot.formattedPrice.isNotBlank()) {
                    _formattedPrice.value = snapshot.formattedPrice
                }
                if (snapshot.billingPeriodLabel.isNotBlank()) {
                    _billingPeriodLabel.value = snapshot.billingPeriodLabel
                }
                _renewalDateText.value = snapshot.renewalDateText
            } catch (_: Throwable) {
                _hasPremiumMonthly.value = false
            }
        }
    }

    fun setBillingAvailable(available: Boolean) {
        _isBillingAvailable.value = available
    }

    fun setStatusMessage(message: String?) {
        _statusMessage.value = message
    }

    fun updatePricing(formattedPrice: String, billingPeriodLabel: String) {
        if (formattedPrice.isNotBlank()) {
            _formattedPrice.value = formattedPrice
        }
        if (billingPeriodLabel.isNotBlank()) {
            _billingPeriodLabel.value = billingPeriodLabel
        }
        val store = localStore ?: return
        scope.launch {
            store.writeSubscriptionPricing(formattedPrice, billingPeriodLabel)
        }
    }

    fun updateTipPrices(prices: Map<String, String>) {
        _tipPrices.value = prices
    }

    fun updateEntitlement(active: Boolean, verifiedAtMs: Long, renewalDateText: String?) {
        _hasPremiumMonthly.value = active
        _renewalDateText.value = renewalDateText
        val store = localStore ?: return
        scope.launch {
            store.writeEntitlementStatus(active, verifiedAtMs, renewalDateText)
        }
    }

    fun resolve(item: ContentItem, confirmed: Boolean = false): com.sink.mustakshif.data.model.AccessState =
        AccessPolicy.resolve(item, _hasPremiumMonthly.value, confirmed)

    fun isChapterUnlocked(entry: LongForm?, chapterIndex: Int, access: Access = Access.PREMIUM_TEASER): Boolean =
        AccessPolicy.isChapterUnlocked(entry, chapterIndex, access, _hasPremiumMonthly.value)

    fun isItemLocked(item: ContentItem, access: Access): Boolean =
        AccessPolicy.isItemLocked(access, _hasPremiumMonthly.value)

    fun canPurchaseEntry(context: Context, entryId: String? = null): Boolean =
        DefaultContentRepo(context.applicationContext).canPurchasePremium(entryId)
}
