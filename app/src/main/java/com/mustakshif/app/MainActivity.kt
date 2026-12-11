package com.mustakshif.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.LayoutDirection
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.mustakshif.app.ads.AppOpenLoadingOverlay
import com.mustakshif.app.ads.AppScreen
import com.mustakshif.app.ads.BannerAdSlot
import com.mustakshif.app.data.MythRepository
import com.mustakshif.app.firebase.AnalyticsManager
import com.mustakshif.app.firebase.PlayServicesGuard
import com.mustakshif.app.firebase.RemoteConfigManager
import com.mustakshif.app.notifications.DailyMythScheduler
import com.mustakshif.app.notifications.NotificationHelper
import com.mustakshif.app.theme.MustakshifTheme
import com.mustakshif.app.theme.ThemeManager
import com.mustakshif.app.tts.ArabicTtsManager
import com.sink.mustakshif.data.repo.EntitlementRepo
import com.sink.mustakshif.data.repo.ProgressRepo
import com.sink.mustakshif.monetization.AdManager
import com.sink.mustakshif.monetization.BillingManager
import com.sink.mustakshif.monetization.ConsentManager
import com.sink.mustakshif.ui.navigation.Routes

/**
 * MainActivity for Mustakshif Native Android App.
 * - Single route table via com.sink.mustakshif.ui.navigation.Routes.
 * - Single-read cached content via ContentLoader / DefaultContentRepo (MythRepository facade).
 * - Zero crashes across API 21 through 35+ (graceful offline mode if Play Services unavailable).
 */
class MainActivity : ComponentActivity() {

    private var ttsManager: ArabicTtsManager? = null
    private var currentRoute by mutableStateOf(Routes.HOME)
    private var previousRoute by mutableStateOf(Routes.HOME)
    private var activeMythId by mutableStateOf<String?>(null)
    private var activeAzamaId by mutableStateOf<String?>(null)
    private var activeAzamaCategoryId by mutableStateOf<String?>(null)
    private var showNotificationRationale by mutableStateOf(false)

    private val requestNotificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { isGranted: Boolean ->
        if (isGranted) {
            NotificationHelper.createNotificationChannels(this)
            DailyMythScheduler.rescheduleIfEnabled(this)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        ThemeManager.applyTheme(ThemeManager.MODE_SYSTEM)
        NotificationHelper.createNotificationChannels(this)
        handleDeepLinkIntent(intent)

        if (RemoteConfigManager.current.pushEnabled) {
            checkAndRequestNotificationPermission()
        }

        BillingManager.init(this)
        ProgressRepo.init(this)
        ttsManager = ArabicTtsManager(this)

        if (PlayServicesGuard.isGooglePlayServicesAvailable(this)) {
            ConsentManager.gatherConsent(this) { canRequestAds ->
                if (canRequestAds && !isFinishing && !isDestroyed) {
                    AdManager.onConsentGranted(this)
                    AdManager.onAppForegrounded(
                        activity = this,
                        isColdStart = true,
                        backgroundDurationMs = 0L
                    )
                }
            }
        }

        setContent {
            val remoteConfig by RemoteConfigManager.values.collectAsState()
            val showAppOpenOverlay by AdManager.isShowingAppOpenOverlay.collectAsState()
            val hasPremiumMonthly by EntitlementRepo.hasPremiumMonthly.collectAsState()

            LaunchedEffect(hasPremiumMonthly) {
                if (hasPremiumMonthly) {
                    AdManager.clearLoadedAds()
                }
            }

            LaunchedEffect(remoteConfig.adsEnabled, remoteConfig.appOpenEnabled, remoteConfig.interstitialEnabled) {
                if (!remoteConfig.adsEnabled) {
                    AdManager.clearLoadedAds()
                } else {
                    if (!remoteConfig.appOpenEnabled) AdManager.clearAppOpenAd()
                    if (!remoteConfig.interstitialEnabled) AdManager.clearInterstitialAd()
                }
            }

            LaunchedEffect(remoteConfig.pushEnabled) {
                if (remoteConfig.pushEnabled) {
                    checkAndRequestNotificationPermission()
                }
            }

            MustakshifTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    val repository = remember { MythRepository(this@MainActivity) }
                    val openArticle: (String) -> Unit = { id ->
                        if (repository.isEntryAvailable(id)) {
                            activeMythId = id
                            previousRoute = if (
                                currentRoute != Routes.ARTICLE &&
                                currentRoute != Routes.SUBSCRIPTION
                            ) {
                                currentRoute
                            } else {
                                Routes.HOME
                            }
                            onRouteChanged(Routes.ARTICLE)
                            AnalyticsManager.logArticleOpen(mythId = id, category = "encyclopedia")
                        }
                    }

                    val openAzamaDetail: (String) -> Unit = { azamaId ->
                        if (repository.getAzamaById(azamaId) != null) {
                            activeAzamaId = azamaId
                            previousRoute = if (currentRoute != Routes.AZAMA_DETAIL) currentRoute else Routes.AZAMA
                            onRouteChanged(Routes.AZAMA_DETAIL)
                        }
                    }

                    Box(modifier = Modifier.fillMaxSize()) {
                        Column(modifier = Modifier.fillMaxSize()) {
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .fillMaxWidth()
                            ) {
                                when (currentRoute) {
                                    Routes.HOME -> com.mustakshif.app.ui.MustakshifHomeScreen(
                                        repository = repository,
                                        onOpenArticle = openArticle,
                                        onOpenAzama = {
                                            activeAzamaCategoryId = null
                                            previousRoute = Routes.HOME
                                            onRouteChanged(Routes.AZAMA)
                                        },
                                        onOpenSubscription = {
                                            previousRoute = Routes.HOME
                                            onRouteChanged(Routes.SUBSCRIPTION)
                                        }
                                    )
                                    Routes.ARTICLE -> com.mustakshif.app.ui.MustakshifArticleScreen(
                                        mythId = activeMythId,
                                        repository = repository,
                                        ttsManager = ttsManager,
                                        onBack = { onRouteChanged(previousRoute) },
                                        onOpenSubscription = {
                                            previousRoute = Routes.ARTICLE
                                            onRouteChanged(Routes.SUBSCRIPTION)
                                        },
                                        onArticleProgressReached = { progress, isBack, articleId ->
                                            onArticleProgressReached(progress, isBack, articleId)
                                        }
                                    )
                                    Routes.MAP -> com.mustakshif.app.ui.MustakshifMapScreen(
                                        repository = repository,
                                        onOpenArticle = openArticle
                                    )
                                    Routes.LIBRARY -> com.mustakshif.app.ui.MustakshifLibraryScreen(
                                        repository = repository,
                                        onOpenArticle = openArticle
                                    )
                                    Routes.PROFILE -> com.mustakshif.app.ui.MustakshifProfileScreen(
                                        repository = repository,
                                        onRequestNotificationPermission = {
                                            checkAndRequestNotificationPermission()
                                        },
                                        onOpenSubscription = {
                                            previousRoute = Routes.PROFILE
                                            onRouteChanged(Routes.SUBSCRIPTION)
                                        }
                                    )
                                    Routes.AZAMA -> com.mustakshif.app.ui.MustakshifAzamaScreen(
                                        repository = repository,
                                        initialCategoryId = activeAzamaCategoryId,
                                        onOpenAzamaDetail = openAzamaDetail,
                                        onBack = { onRouteChanged(Routes.HOME) }
                                    )
                                    Routes.AZAMA_DETAIL -> com.mustakshif.app.ui.MustakshifAzamaDetailScreen(
                                        azamaId = activeAzamaId,
                                        repository = repository,
                                        onOpenAzamaDetail = openAzamaDetail,
                                        onBack = { onRouteChanged(Routes.AZAMA) }
                                    )
                                    Routes.SUBSCRIPTION -> com.mustakshif.app.ui.SubscriptionScreen(
                                        onBack = { onRouteChanged(previousRoute) }
                                    )
                                }
                            }

                            BannerAdSlot(screen = AppScreen.fromRoute(currentRoute))

                            if (currentRoute.showBottomBar) {
                                com.mustakshif.app.ui.MustakshifBottomBar(
                                    currentRoute = currentRoute,
                                    onNavigate = { target -> onRouteChanged(target) }
                                )
                            }
                        }

                        AppOpenLoadingOverlay(visible = showAppOpenOverlay)
                    }

                    if (showNotificationRationale && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
                            AlertDialog(
                                onDismissRequest = { showNotificationRationale = false },
                                title = {
                                    Text(text = stringResource(R.string.notification_permission_rationale_title))
                                },
                                text = {
                                    Text(text = stringResource(R.string.notification_permission_rationale_body))
                                },
                                confirmButton = {
                                    TextButton(onClick = {
                                        showNotificationRationale = false
                                        requestNotificationPermissionLauncher.launch(
                                            Manifest.permission.POST_NOTIFICATIONS
                                        )
                                    }) {
                                        Text(text = stringResource(R.string.notification_permission_allow))
                                    }
                                },
                                dismissButton = {
                                    TextButton(onClick = { showNotificationRationale = false }) {
                                        Text(text = stringResource(R.string.notification_permission_later))
                                    }
                                }
                            )
                        }
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDeepLinkIntent(intent)
    }

    private fun handleDeepLinkIntent(intent: Intent?) {
        val mythId = intent?.getStringExtra(NotificationHelper.EXTRA_DEEP_LINK_MYTH_ID)
            ?: intent?.getStringExtra("myth_id")
            ?: return

        val repository = MythRepository(this)
        if (mythId.isNotBlank() && repository.isEntryAvailable(mythId)) {
            activeMythId = mythId
            previousRoute = Routes.HOME
            currentRoute = Routes.ARTICLE
            AnalyticsManager.logArticleOpen(mythId = mythId, category = "daily_myth")
            AnalyticsManager.logScreenView("article")
        }
    }

    fun onRouteChanged(route: Routes) {
        currentRoute = route
        AnalyticsManager.logScreenView(route.name.lowercase())
    }

    fun onArticleProgressReached(
        progressPercent: Int,
        isBackNavigation: Boolean = false,
        articleId: String? = null
    ) {
        AdManager.onArticleReadingProgress(
            activity = this,
            progressPercent = progressPercent,
            isBackNavigation = isBackNavigation,
            articleId = articleId
        )
    }

    fun checkAndRequestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val permission = Manifest.permission.POST_NOTIFICATIONS
            if (ContextCompat.checkSelfPermission(this, permission) != PackageManager.PERMISSION_GRANTED) {
                if (ActivityCompat.shouldShowRequestPermissionRationale(this, permission)) {
                    showNotificationRationale = true
                } else {
                    requestNotificationPermissionLauncher.launch(permission)
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        BillingManager.refreshEntitlements(this)
    }

    override fun onStop() {
        super.onStop()
        ttsManager?.stop()
    }

    override fun onDestroy() {
        super.onDestroy()
        BillingManager.disconnect()
        ttsManager?.shutdown()
        ttsManager = null
    }
}
