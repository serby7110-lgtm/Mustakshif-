package com.mustakshif.app.ui

import android.app.Activity
import android.graphics.Color as AndroidColor
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Layers
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.MenuBook
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material.icons.rounded.WorkspacePremium
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import com.mustakshif.app.R
import com.mustakshif.app.ads.ProfileAdSection
import com.mustakshif.app.data.EntitlementManager
import com.mustakshif.app.data.MythRepository
import com.mustakshif.app.firebase.AnalyticsManager
import com.mustakshif.app.notifications.DailyMythPicker
import com.mustakshif.app.notifications.DailyMythScheduler
import com.mustakshif.app.notifications.NotificationHelper
import com.mustakshif.app.storage.LongFormProgressStore
import com.mustakshif.app.utils.CopyManager
import kotlinx.coroutines.launch
import com.mustakshif.app.theme.CoolBlueAccent
import com.mustakshif.app.theme.CoolBlueTint
import com.mustakshif.app.theme.DarkCoolBlueAccent
import com.mustakshif.app.theme.DarkCoolBlueTint
import com.mustakshif.app.theme.DarkPrimaryMint
import com.mustakshif.app.theme.DarkSurface
import com.mustakshif.app.theme.DarkTextPrimary
import com.mustakshif.app.theme.DarkTextSecondary
import com.mustakshif.app.theme.LightSurface
import com.mustakshif.app.theme.LightTextPrimary
import com.mustakshif.app.theme.LightTextSecondary
import com.mustakshif.app.theme.PrimaryEmerald
import com.mustakshif.app.theme.PrimaryMint
import com.mustakshif.app.tts.ArabicTtsManager
import com.sink.mustakshif.data.LocalStore
import com.sink.mustakshif.data.model.AzamaEntry
import com.sink.mustakshif.data.model.UserSettings
import com.sink.mustakshif.domain.AccessPolicy
import com.sink.mustakshif.domain.Badges
import com.sink.mustakshif.ui.navigation.Routes
import kotlinx.coroutines.launch

private fun parseColorSafely(hex: String, fallback: Color): Color {
    return try {
        Color(AndroidColor.parseColor(hex))
    } catch (_: Throwable) {
        fallback
    }
}

@Composable
fun MustakshifHomeScreen(
    repository: MythRepository,
    onOpenArticle: (String) -> Unit,
    onOpenAzama: () -> Unit,
    onOpenSubscription: () -> Unit,
    modifier: Modifier = Modifier
) {
    val isDark = isSystemInDarkTheme()
    val hasPremium by EntitlementManager.hasPremiumMonthly.collectAsState()
    val allEntries = remember(repository) { repository.getMyths() }
    val categories = remember(repository) { repository.getMythCategories() }
    val categoryCounts = remember(repository) { repository.getCategoryCounts() }
    val azamaEntries = remember(repository) { repository.getAzamaEntries() }
    var searchQuery by remember { mutableStateOf("") }
    var activeCategoryKey by remember { mutableStateOf<String?>(null) }

    val searchResults = remember(searchQuery, repository) {
        if (searchQuery.isBlank()) emptyList() else repository.searchEntries(searchQuery)
    }

    val surfaceColor = if (isDark) DarkSurface else LightSurface
    val borderColor = if (isDark) Color(0xFF1C443C) else Color(0xFFD7EFE6)
    val accentEmerald = if (isDark) DarkPrimaryMint else PrimaryEmerald
    val textPrimary = if (isDark) DarkTextPrimary else LightTextPrimary
    val textSecondary = if (isDark) DarkTextSecondary else LightTextSecondary

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
        LazyColumn(
            modifier = modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                HomePremiumBanner(
                    hasPremiumMonthly = hasPremium,
                    onOpenSubscription = onOpenSubscription
                )
            }

            item {
                Column {
                    Text(
                        text = stringResource(R.string.app_name),
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.Bold,
                        color = accentEmerald
                    )
                    Text(
                        text = stringResource(R.string.app_subtitle),
                        style = MaterialTheme.typography.bodySmall,
                        color = textSecondary
                    )
                }
            }

            item {
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    placeholder = { Text("ابحث في ${allEntries.size} مدخلة متاحة...") },
                    leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null, tint = accentEmerald) },
                    trailingIcon = {
                        if (searchQuery.isNotBlank()) {
                            IconButton(onClick = { searchQuery = "" }) {
                                Icon(Icons.Rounded.Close, contentDescription = "مسح البحث")
                            }
                        }
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )
            }

            if (searchQuery.isNotBlank()) {
                if (searchResults.isEmpty()) {
                    item {
                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            colors = CardDefaults.cardColors(containerColor = surfaceColor),
                            border = BorderStroke(1.dp, borderColor)
                        ) {
                            Text(
                                text = "لا توجد نتائج مطابقة لهذا البحث.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = textSecondary,
                                modifier = Modifier.padding(16.dp)
                            )
                        }
                    }
                } else {
                    items(searchResults, key = { "search_${it.id}" }) { entry ->
                        MythEntryCard(
                            entry = entry,
                            hasPremiumMonthly = hasPremium,
                            onClick = {
                                if (entry.isPremium && !hasPremium) {
                                    AnalyticsManager.logLockedEntryTap(entry.id)
                                }
                                onOpenArticle(entry.id)
                            }
                        )
                    }
                }
            } else {
                // Dedicated Kitab al-Azama entry tile with live count derived from azama.json
                item {
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable(onClick = onOpenAzama),
                        shape = RoundedCornerShape(18.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = if (isDark) DarkCoolBlueTint else CoolBlueTint
                        ),
                        border = BorderStroke(1.dp, (if (isDark) DarkCoolBlueAccent else CoolBlueAccent).copy(alpha = 0.45f))
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(14.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                modifier = Modifier.weight(1f)
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Layers,
                                    contentDescription = null,
                                    tint = if (isDark) DarkCoolBlueAccent else CoolBlueAccent
                                )
                                Column {
                                    Text(
                                        text = Routes.AZAMA.titleAr,
                                        style = MaterialTheme.typography.titleMedium,
                                        fontWeight = FontWeight.Bold,
                                        color = textPrimary
                                    )
                                    Text(
                                        text = "تأملات في بدء الخلق والطبقات والأفلاك",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = textSecondary
                                    )
                                }
                            }
                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = if (isDark) DarkCoolBlueAccent else CoolBlueAccent
                            ) {
                                Text(
                                    text = "${azamaEntries.size} مدخلاً",
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = Color.White,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                                )
                            }
                        }
                    }
                }

                // Category grid derived dynamically from taxonomy.json + Counts
                val activeCats = categories.filter { (categoryCounts[it.key] ?: 0) > 0 }
                items(activeCats.chunked(2)) { pair ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        pair.forEach { cat ->
                            val count = categoryCounts[cat.key] ?: 0
                            val accent = parseColorSafely(cat.accentHex, accentEmerald)
                            Card(
                                modifier = Modifier
                                    .weight(1f)
                                    .clickable { activeCategoryKey = cat.key },
                                shape = RoundedCornerShape(16.dp),
                                colors = CardDefaults.cardColors(containerColor = surfaceColor),
                                border = BorderStroke(1.dp, accent.copy(alpha = 0.35f))
                            ) {
                                Column(
                                    modifier = Modifier.padding(14.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    Text(
                                        text = cat.androidTitle.ifBlank { cat.label },
                                        style = MaterialTheme.typography.titleSmall,
                                        fontWeight = FontWeight.Bold,
                                        color = textPrimary
                                    )
                                    Text(
                                        text = repository.formatCategoryCountLabel(cat.key, count),
                                        style = MaterialTheme.typography.labelMedium,
                                        fontWeight = FontWeight.Bold,
                                        color = accent
                                    )
                                }
                            }
                        }
                        if (pair.size == 1) {
                            Spacer(modifier = Modifier.weight(1f))
                        }
                    }
                }
            }
        }
    }

    val selectedCatKey = activeCategoryKey
    if (selectedCatKey != null) {
        val catMeta = categories.find { it.key == selectedCatKey }
        val entries = remember(selectedCatKey, repository) { repository.getEntriesByCategory(selectedCatKey) }
        val documentedCount = remember(selectedCatKey, repository) { repository.getDocumentedCount(selectedCatKey) }

        Dialog(onDismissRequest = { activeCategoryKey = null }) {
            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = surfaceColor,
                    border = BorderStroke(1.dp, borderColor),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column {
                                Text(
                                    text = catMeta?.androidTitle?.ifBlank { catMeta.label } ?: selectedCatKey,
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = accentEmerald
                                )
                                Text(
                                    text = "$documentedCount مدخلة موثقة",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = textSecondary
                                )
                            }
                            IconButton(onClick = { activeCategoryKey = null }) {
                                Icon(Icons.Rounded.Close, contentDescription = "إغلاق", tint = textSecondary)
                            }
                        }

                        LazyColumn(
                            modifier = Modifier.height(380.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            items(entries, key = { "modal_${it.id}" }) { entry ->
                                MythEntryCard(
                                    entry = entry,
                                    hasPremiumMonthly = hasPremium,
                                    onClick = {
                                        activeCategoryKey = null
                                        if (entry.isPremium && !hasPremium) {
                                            AnalyticsManager.logLockedEntryTap(entry.id)
                                        }
                                        onOpenArticle(entry.id)
                                    }
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun MustakshifAzamaScreen(
    repository: MythRepository,
    initialCategoryId: String? = null,
    onOpenAzamaDetail: (String) -> Unit,
    onBack: () -> Unit,
    modifier: Modifier = Modifier
) {
    val isDark = isSystemInDarkTheme()
    val categories = remember(repository) { repository.getAzamaCategories() }
    val categoryCounts = remember(repository) { repository.getAzamaCategoryCounts() }
    val allEntries = remember(repository) { repository.getAzamaEntries() }
    var selectedCategoryId by remember(initialCategoryId) { mutableStateOf(initialCategoryId) }

    val visibleEntries = remember(allEntries, selectedCategoryId) {
        if (selectedCategoryId == null) allEntries
        else allEntries.filter { it.categoryId == selectedCategoryId }
    }

    val surfaceColor = if (isDark) DarkSurface else LightSurface
    val borderColor = if (isDark) Color(0xFF1C443C) else Color(0xFFD7EFE6)
    val accentEmerald = if (isDark) DarkPrimaryMint else PrimaryEmerald
    val textPrimary = if (isDark) DarkTextPrimary else LightTextPrimary
    val textSecondary = if (isDark) DarkTextSecondary else LightTextSecondary

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
        LazyColumn(
            modifier = modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = onBack) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                                contentDescription = "رجوع",
                                tint = accentEmerald
                            )
                        }
                        Column {
                            Text(
                                text = Routes.AZAMA.titleAr,
                                style = MaterialTheme.typography.headlineSmall,
                                fontWeight = FontWeight.Bold,
                                color = accentEmerald
                            )
                            Text(
                                text = "${allEntries.size} مدخلاً من كتاب العظمة",
                                style = MaterialTheme.typography.bodySmall,
                                color = textSecondary
                            )
                        }
                    }
                }
            }

            item {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    FilterChip(
                        selected = selectedCategoryId == null,
                        onClick = { selectedCategoryId = null },
                        label = {
                            Text(
                                text = "الكل (${allEntries.size})",
                                style = MaterialTheme.typography.labelSmall
                            )
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = accentEmerald,
                            selectedLabelColor = Color.White
                        )
                    )
                    categories.forEach { cat ->
                        val count = categoryCounts[cat.id] ?: 0
                        val catColor = parseColorSafely(cat.color, accentEmerald)
                        FilterChip(
                            selected = selectedCategoryId == cat.id,
                            onClick = { selectedCategoryId = cat.id },
                            label = {
                                Text(
                                    text = "${cat.label} ($count)",
                                    style = MaterialTheme.typography.labelSmall
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = catColor,
                                selectedLabelColor = Color.White
                            )
                        )
                    }
                }
            }

            if (selectedCategoryId == "ashrat") {
                item {
                    AzamaCautionBanner(
                        caution = "مادّة هذا القسم تنبؤاتٌ أثرية بلا إسناد صحيح، وفيها روايتان متعارضتان جمع بينهما الجامع دون ترجيح. تُعرض كوثيقةٍ أدبية عن المخيال الأُخروي، لا كإخبارٍ عن المستقبل."
                    )
                }
            }

            items(visibleEntries, key = { "azama_${it.id}" }) { entry ->
                val cat = categories.find { it.id == entry.categoryId }
                val catColor = parseColorSafely(
                    Badges.azamaCategoryColorHex(entry, repository.getTaxonomy()),
                    accentEmerald
                )
                val evidenceColor = parseColorSafely(entry.evidence.hex, catColor)
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onOpenAzamaDetail(entry.id) },
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = surfaceColor),
                    border = BorderStroke(1.dp, borderColor)
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = entry.title,
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = textPrimary,
                                modifier = Modifier.weight(1f)
                            )
                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = evidenceColor.copy(alpha = 0.16f)
                            ) {
                                Text(
                                    text = entry.evidence.label,
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = evidenceColor,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                )
                            }
                        }

                        if (AccessPolicy.isAzamaRestricted(entry) && !entry.caution.isNullOrBlank()) {
                            AzamaCautionBanner(caution = entry.caution!!)
                        } else if (!AccessPolicy.isAzamaRestricted(entry)) {
                            Text(
                                text = entry.quote,
                                style = MaterialTheme.typography.bodyMedium,
                                color = textSecondary,
                                maxLines = 3
                            )
                        }
                        Text(
                            text = "${cat?.label ?: entry.categoryId} • ص ${entry.page}",
                            style = MaterialTheme.typography.labelSmall,
                            color = accentEmerald
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun MustakshifAzamaDetailScreen(
    azamaId: String?,
    repository: MythRepository,
    onOpenAzamaDetail: (String) -> Unit,
    onBack: () -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()
    val isDark = isSystemInDarkTheme()
    val entry: AzamaEntry? = remember(azamaId, repository) { azamaId?.let { repository.getAzamaById(it) } }
    val categories = remember(repository) { repository.getAzamaCategories() }

    val surfaceColor = if (isDark) DarkSurface else LightSurface
    val borderColor = if (isDark) Color(0xFF1C443C) else Color(0xFFD7EFE6)
    val accentEmerald = if (isDark) DarkPrimaryMint else PrimaryEmerald
    val textPrimary = if (isDark) DarkTextPrimary else LightTextPrimary
    val textSecondary = if (isDark) DarkTextSecondary else LightTextSecondary

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
        Column(
            modifier = modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.weight(1f)
                ) {
                    IconButton(onClick = onBack) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                            contentDescription = "رجوع",
                            tint = accentEmerald
                        )
                    }
                    Text(
                        text = entry?.title ?: Routes.AZAMA_DETAIL.titleAr,
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        color = accentEmerald
                    )
                }

                if (entry != null) {
                    IconButton(
                        onClick = {
                            coroutineScope.launch {
                                val copied = CopyManager.copyOffMainThread(
                                    context = context,
                                    label = entry.title,
                                    successToast = CopyManager.TOAST_ENTRY_COPIED
                                ) {
                                    CopyManager.formatAzamaEntryCopyText(
                                        title = entry.title,
                                        quote = entry.quote,
                                        note = entry.note,
                                        page = entry.page
                                    )
                                }
                                if (copied) {
                                    AnalyticsManager.logCopyEntry(entry.id)
                                }
                            }
                        }
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.ContentCopy,
                            contentDescription = stringResource(R.string.copy_entry),
                            tint = accentEmerald,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }
            }

            if (entry == null) {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(containerColor = surfaceColor),
                    border = BorderStroke(1.dp, borderColor)
                ) {
                    Text(
                        text = "المدخلة غير متاحة حالياً.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = textSecondary,
                        modifier = Modifier.padding(16.dp)
                    )
                }
                return@Column
            }

            val cat = categories.find { it.id == entry.categoryId }
            Text(
                text = "${cat?.label ?: entry.categoryId} • العالم ${entry.world} • ص ${entry.page} • ${entry.evidence.label}",
                style = MaterialTheme.typography.labelMedium,
                color = textSecondary
            )

            if (AccessPolicy.isAzamaRestricted(entry) && !entry.caution.isNullOrBlank()) {
                AzamaCautionBanner(caution = entry.caution!!)
            }

            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = surfaceColor),
                border = BorderStroke(1.dp, borderColor)
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "النص المقتبس",
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold,
                            color = accentEmerald
                        )
                        OutlinedButton(
                            onClick = {
                                coroutineScope.launch {
                                    CopyManager.copyOffMainThread(
                                        context = context,
                                        label = entry.title,
                                        successToast = CopyManager.TOAST_QUOTE_COPIED
                                    ) {
                                        "${entry.title}\n«${entry.quote}»\n— كتاب العظمة (العالم ${entry.world} • ص ${entry.page})"
                                    }
                                }
                            },
                            shape = RoundedCornerShape(999.dp),
                            border = BorderStroke(1.dp, borderColor),
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.ContentCopy,
                                contentDescription = stringResource(R.string.copy_quote),
                                tint = accentEmerald,
                                modifier = Modifier.size(14.dp)
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(
                                text = stringResource(R.string.copy_quote),
                                style = MaterialTheme.typography.labelSmall,
                                color = accentEmerald
                            )
                        }
                    }
                    Text(
                        text = entry.quote,
                        style = MaterialTheme.typography.bodyLarge,
                        color = textPrimary
                    )
                }
            }

            if (entry.note.isNotBlank()) {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = surfaceColor),
                    border = BorderStroke(1.dp, borderColor)
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text(
                            text = "التحليل والملاحظة",
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold,
                            color = accentEmerald
                        )
                        Text(
                            text = entry.note,
                            style = MaterialTheme.typography.bodyMedium,
                            color = textPrimary
                        )
                    }
                }
            }

            if (entry.related.isNotEmpty()) {
                Text(
                    text = "مدخلات ذات صلة",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = accentEmerald
                )
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    entry.related.mapNotNull { repository.getAzamaById(it) }.forEach { rel ->
                        OutlinedButton(
                            onClick = { onOpenAzamaDetail(rel.id) },
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, borderColor)
                        ) {
                            Text(
                                text = rel.title,
                                style = MaterialTheme.typography.labelSmall,
                                color = textPrimary
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AzamaCautionBanner(caution: String) {
    val isDark = isSystemInDarkTheme()
    val bg = if (isDark) DarkCoolBlueTint else CoolBlueTint
    val accent = if (isDark) DarkCoolBlueAccent else CoolBlueAccent
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(color = bg, shape = RoundedCornerShape(12.dp))
            .padding(10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Icon(
            imageVector = Icons.Rounded.Info,
            contentDescription = null,
            tint = accent,
            modifier = Modifier.size(18.dp)
        )
        Text(
            text = caution,
            style = MaterialTheme.typography.bodySmall,
            color = accent,
            fontWeight = FontWeight.Medium
        )
    }
}

@Composable
fun MustakshifArticleScreen(
    mythId: String?,
    repository: MythRepository,
    ttsManager: ArabicTtsManager?,
    onBack: () -> Unit,
    onOpenSubscription: () -> Unit,
    onArticleProgressReached: (Int, Boolean, String?) -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val activity = context as? Activity
    val coroutineScope = rememberCoroutineScope()
    val isDark = isSystemInDarkTheme()
    val hasPremium by EntitlementManager.hasPremiumMonthly.collectAsState()
    val localizedPrice by EntitlementManager.formattedPrice.collectAsState()
    val statusMessage by EntitlementManager.statusMessage.collectAsState()

    val longEntry = remember(mythId, repository) { mythId?.let { repository.getLongFormEntryById(it) } }
    val mythModel = remember(mythId, repository) { mythId?.let { repository.getMythById(it) } }
    val deepStory = remember(mythId, repository) { mythId?.let { repository.getDeepStory(it) } }
    val chapterProgressMap by LongFormProgressStore.chapterProgress.collectAsState()
    val resumeStates by LongFormProgressStore.resumeStates.collectAsState()

    var activeChapterIndex by remember(mythId) { mutableIntStateOf(0) }
    var isSpeaking by remember(mythId) { mutableStateOf(false) }
    var sensitiveConfirmed by remember(mythId) { mutableStateOf(false) }

    LaunchedEffect(statusMessage) {
        statusMessage?.let { msg ->
            Toast.makeText(context, msg, Toast.LENGTH_SHORT).show()
            EntitlementManager.clearStatusMessage()
        }
    }

    LaunchedEffect(mythId) {
        if (mythId != null && longEntry == null && mythModel != null) {
            onArticleProgressReached(100, false, mythId)
        }
    }

    val surfaceColor = if (isDark) DarkSurface else LightSurface
    val borderColor = if (isDark) Color(0xFF1C443C) else Color(0xFFD7EFE6)
    val accentEmerald = if (isDark) DarkPrimaryMint else PrimaryEmerald
    val textPrimary = if (isDark) DarkTextPrimary else LightTextPrimary
    val textSecondary = if (isDark) DarkTextSecondary else LightTextSecondary

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
        Column(
            modifier = modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = {
                        ttsManager?.stop()
                        isSpeaking = false
                        onBack()
                    }) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                            contentDescription = "رجوع",
                            tint = accentEmerald
                        )
                    }
                    Text(
                        text = longEntry?.name ?: mythModel?.name ?: "القارئ",
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        color = accentEmerald
                    )
                }

                if (mythModel != null || longEntry != null) {
                    val isEntrySensitive = (longEntry?.sensitive == true) || (mythModel?.sensitive == true)
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        if (!isEntrySensitive || sensitiveConfirmed) {
                            IconButton(
                                onClick = {
                                    val entryIdValue = longEntry?.id ?: mythModel?.id ?: mythId.orEmpty()
                                    val titleValue = longEntry?.name ?: mythModel?.name ?: ""
                                    var totalWordsCopied = 0
                                    coroutineScope.launch {
                                        val copied = CopyManager.copyOffMainThread(
                                            context = context,
                                            label = titleValue,
                                            successToast = CopyManager.TOAST_STORY_COPIED
                                        ) {
                                            when {
                                                longEntry != null -> {
                                                    val cleanChapters = longEntry.chapters.filter { ch ->
                                                        val chTitle = ch.title.trim()
                                                        ch.id != "dq-app-b" &&
                                                            !ch.id.endsWith("dq-app-b") &&
                                                            chTitle != "عدّة المبدع" &&
                                                            chTitle != "عدة المبدع" &&
                                                            chTitle != "Creator Kit"
                                                    }
                                                    val payloads = cleanChapters.map { ch ->
                                                        val unlocked = longEntry.isChapterUnlocked(ch.index, hasPremium) && !ch.contentPending
                                                        val text = if (unlocked) ch.paragraphs.joinToString("\n\n") else ""
                                                        totalWordsCopied += CopyManager.countWords(text)
                                                        CopyManager.CopyChapterPayload(
                                                            index = ch.index,
                                                            title = ch.title,
                                                            text = text,
                                                            evidenceLabel = ch.evidenceLabel,
                                                            isUnlocked = unlocked,
                                                            isFree = ch.isFree || ch.index == 0
                                                        )
                                                    }
                                                    CopyManager.formatStoryCopyText(
                                                        title = titleValue,
                                                        evidenceLabels = longEntry.evidenceLabels,
                                                        chapters = payloads,
                                                        isPremium = longEntry.isPremium,
                                                        isUnlocked = hasPremium,
                                                        sourceKind = CopyManager.StorySourceKind.LONG_FORM
                                                    )
                                                }
                                                deepStory != null && deepStory.chapters.isNotEmpty() -> {
                                                    val storyIsPremium = (mythModel?.isPremium == true) || deepStory.isPremium
                                                    val cleanChapters = deepStory.chapters.filter { ch ->
                                                        val chTitle = ch.title.trim()
                                                        chTitle != "عدّة المبدع" && chTitle != "عدة المبدع" && chTitle != "Creator Kit"
                                                    }
                                                    val payloads = cleanChapters.mapIndexed { idx, ch ->
                                                        val unlocked = !storyIsPremium || ch.isFree || idx == 0 || hasPremium
                                                        val text = if (unlocked) ch.text else ""
                                                        totalWordsCopied += CopyManager.countWords(text)
                                                        CopyManager.CopyChapterPayload(
                                                            index = idx,
                                                            title = ch.title,
                                                            text = text,
                                                            evidenceLabel = ch.evidence.label,
                                                            isUnlocked = unlocked,
                                                            isFree = ch.isFree || idx == 0
                                                        )
                                                    }
                                                    CopyManager.formatStoryCopyText(
                                                        title = titleValue,
                                                        evidenceLabels = deepStory.evidenceLabels.ifEmpty { mythModel?.evidenceLabels ?: emptyList() },
                                                        chapters = payloads,
                                                        isPremium = storyIsPremium,
                                                        isUnlocked = hasPremium,
                                                        sourceKind = CopyManager.StorySourceKind.DEEP_STORY,
                                                        sources = mythModel?.sources ?: emptyList(),
                                                        fallbackSource = deepStory.source
                                                    )
                                                }
                                                mythModel != null -> {
                                                    val isBodyLocked = mythModel.isPremium && !hasPremium
                                                    val bodyText = (if (isBodyLocked) mythModel.body.take(1) else mythModel.body)
                                                        .filter { it.isNotBlank() }
                                                        .joinToString("\n\n")
                                                    totalWordsCopied = CopyManager.countWords(bodyText)
                                                    CopyManager.formatStoryCopyText(
                                                        title = titleValue,
                                                        evidenceLabels = mythModel.evidenceLabels,
                                                        chapters = listOf(
                                                            CopyManager.CopyChapterPayload(
                                                                index = 0,
                                                                title = mythModel.typeLabel,
                                                                text = bodyText,
                                                                evidenceLabel = mythModel.evidenceLabels.firstOrNull() ?: "",
                                                                isUnlocked = true,
                                                                isFree = true
                                                            )
                                                        ),
                                                        isPremium = mythModel.isPremium,
                                                        isUnlocked = hasPremium,
                                                        sourceKind = CopyManager.StorySourceKind.MYTH,
                                                        sources = mythModel.sources
                                                    )
                                                }
                                                else -> ""
                                            }
                                        }
                                        if (copied && entryIdValue.isNotBlank()) {
                                            AnalyticsManager.logCopyStory(entryIdValue, totalWordsCopied)
                                        }
                                    }
                                }
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.ContentCopy,
                                    contentDescription = stringResource(R.string.copy_full_story),
                                    tint = accentEmerald,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }

                        OutlinedButton(
                            onClick = {
                                if (isSpeaking) {
                                    ttsManager?.stop()
                                    isSpeaking = false
                                } else {
                                    val textToSpeak = when {
                                        longEntry != null -> {
                                            val chapter = longEntry.chapters.getOrNull(activeChapterIndex)
                                            val unlocked = longEntry.isChapterUnlocked(activeChapterIndex, hasPremium)
                                            if (chapter != null && unlocked) {
                                                chapter.paragraphs.joinToString("\n")
                                            } else {
                                                longEntry.chapters.firstOrNull()?.paragraphs?.joinToString("\n")
                                                    ?: longEntry.summary
                                            }
                                        }
                                        mythModel != null -> {
                                            if (mythModel.isPremium && !hasPremium) {
                                                mythModel.body.firstOrNull() ?: mythModel.summary
                                            } else {
                                                mythModel.body.joinToString("\n")
                                            }
                                        }
                                        else -> ""
                                    }
                                    if (textToSpeak.isNotBlank()) {
                                        isSpeaking = true
                                        ttsManager?.speak(
                                            text = textToSpeak,
                                            utteranceId = mythId ?: "article",
                                            mythId = mythId
                                        )
                                    }
                                }
                            },
                            shape = RoundedCornerShape(999.dp),
                            border = BorderStroke(1.dp, borderColor)
                        ) {
                            Icon(
                                imageVector = if (isSpeaking) Icons.Rounded.Stop else Icons.Rounded.VolumeUp,
                                contentDescription = null,
                                tint = accentEmerald,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(
                                text = if (isSpeaking) "إيقاف" else "استمع",
                                style = MaterialTheme.typography.labelSmall,
                                color = accentEmerald
                            )
                        }
                    }
                }
            }

            if (longEntry == null && mythModel == null) {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(containerColor = surfaceColor),
                    border = BorderStroke(1.dp, borderColor)
                ) {
                    Text(
                        text = "المحتوى غير متاح حالياً.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = textSecondary,
                        modifier = Modifier.padding(16.dp)
                    )
                }
                return@Column
            }

            val isSensitive = (longEntry?.sensitive == true) || (mythModel?.sensitive == true)
            val entryCaution = longEntry?.caution ?: mythModel?.caution
            if (isSensitive && !sensitiveConfirmed) {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(18.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = if (isDark) Color(0xFF281D42) else Color(0xFFF5F2FD)
                    ),
                    border = BorderStroke(1.dp, Color(0xFF8E7BE8).copy(alpha = 0.45f))
                ) {
                    Column(
                        modifier = Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            text = "محتوى نصّي حسّاس",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = textPrimary
                        )
                        Text(
                            text = "يتضمّن هذا المدخل إشاراتٍ عقديةً أو وصفيةً حسّاسة، ويُعرض كاملاً بعد تأكيد الرغبة في القراءة.",
                            style = MaterialTheme.typography.bodySmall,
                            color = textSecondary
                        )
                        Button(
                            onClick = { sensitiveConfirmed = true },
                            colors = ButtonDefaults.buttonColors(
                                containerColor = accentEmerald,
                                contentColor = Color.White
                            ),
                            shape = RoundedCornerShape(999.dp)
                        ) {
                            Text("أوافق على عرض النص", fontWeight = FontWeight.Bold)
                        }
                    }
                }
                return@Column
            }

            if (!entryCaution.isNullOrBlank()) {
                AzamaCautionBanner(caution = entryCaution)
            }

            if (longEntry != null) {
                val canPurchaseLong = repository.canPurchasePremiumForEntry(longEntry.id)
                val visibleChapters = remember(longEntry) {
                    longEntry.chapters.filter { ch ->
                        val title = ch.title.trim()
                        ch.id != "dq-app-b" &&
                            !ch.id.endsWith("dq-app-b") &&
                            title != "عدّة المبدع" &&
                            title != "عدة المبدع" &&
                            title != "Creator Kit"
                    }
                }
                LongFormLibraryBadges(
                    isLongForm = true,
                    isPremium = longEntry.isPremium,
                    isPartial = longEntry.isPartial
                )

                val resumeState = resumeStates[longEntry.id]
                val overallProgress = LongFormProgressStore.getOverallEntryProgress(longEntry)
                LongFormResumeBanner(
                    entry = longEntry,
                    resumeState = resumeState,
                    overallProgressPercent = overallProgress,
                    onResumeChapter = { idx -> activeChapterIndex = idx }
                )

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    visibleChapters.forEachIndexed { idx, ch ->
                        val selected = idx == activeChapterIndex
                        FilterChip(
                            selected = selected,
                            onClick = { activeChapterIndex = idx },
                            label = {
                                Text(
                                    text = "${idx + 1}. ${ch.title}",
                                    style = MaterialTheme.typography.labelSmall
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = accentEmerald,
                                selectedLabelColor = Color.White
                            )
                        )
                    }
                }

                val currentChapter = visibleChapters.getOrNull(activeChapterIndex)
                    ?: visibleChapters.firstOrNull()
                if (currentChapter != null) {
                    val unlocked = longEntry.isChapterUnlocked(currentChapter.index, hasPremium)
                    val chProgress = chapterProgressMap["${longEntry.id}:${currentChapter.id}"] ?: 0
                    LongFormChapterCard(
                        chapter = currentChapter,
                        isUnlocked = unlocked,
                        chapterProgressPercent = chProgress,
                        localizedPrice = localizedPrice,
                        canPurchase = canPurchaseLong,
                        onReadChapter = {
                            LongFormProgressStore.recordChapterProgress(
                                context = context,
                                entryId = longEntry.id,
                                chapter = currentChapter,
                                progressPercent = 100
                            )
                            onArticleProgressReached(100, false, "${longEntry.id}:${currentChapter.id}")
                        },
                        onUnlockPremium = {
                            if (canPurchaseLong) {
                                if (activity != null) {
                                    EntitlementManager.launchPurchaseFlow(activity, longEntry.id)
                                } else {
                                    onOpenSubscription()
                                }
                            }
                        },
                        onRestorePurchases = {
                            if (canPurchaseLong) {
                                EntitlementManager.restorePurchases(context)
                            }
                        },
                        onCopyChapter = if (unlocked && !currentChapter.contentPending && currentChapter.paragraphs.isNotEmpty()) {
                            {
                                coroutineScope.launch {
                                    val bodyText = currentChapter.paragraphs.joinToString("\n\n")
                                    val wordsCount = CopyManager.countWords(bodyText)
                                    val copied = CopyManager.copyOffMainThread(
                                        context = context,
                                        label = currentChapter.title,
                                        successToast = CopyManager.TOAST_CHAPTER_COPIED
                                    ) {
                                        CopyManager.formatChapterCopyText(
                                            chapterIndex = currentChapter.index,
                                            title = currentChapter.title,
                                            text = bodyText,
                                            evidenceLabel = currentChapter.evidenceLabel
                                        )
                                    }
                                    if (copied) {
                                        AnalyticsManager.logCopyChapter(
                                            entryId = longEntry.id,
                                            chapterIndex = currentChapter.index,
                                            words = wordsCount
                                        )
                                    }
                                }
                            }
                        } else {
                            null
                        }
                    )
                }
            } else if (mythModel != null) {
                LongFormLibraryBadges(
                    isLongForm = mythModel.isLongForm,
                    isPremium = mythModel.isPremium,
                    isPartial = mythModel.isPartial
                )

                Text(
                    text = "${mythModel.typeLabel} • ${mythModel.region} • ${mythModel.readingTimeMinutes} دقيقة قراءة",
                    style = MaterialTheme.typography.labelMedium,
                    color = textSecondary
                )

                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = surfaceColor),
                    border = BorderStroke(1.dp, borderColor)
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        val isSingleBodyLocked = mythModel.isPremium && !hasPremium
                        val paragraphs = if (isSingleBodyLocked) {
                            mythModel.body.take(1)
                        } else {
                            mythModel.body
                        }
                        paragraphs.forEach { p ->
                            Text(
                                text = p,
                                style = MaterialTheme.typography.bodyLarge,
                                color = textPrimary
                            )
                        }

                        if (isSingleBodyLocked && mythModel.body.size > 1) {
                            val canPurchaseMyth = repository.canPurchasePremiumForEntry(mythModel.id)
                            SingleBodyPremiumPaywallCard(
                                entryId = mythModel.id,
                                localizedPrice = localizedPrice,
                                canPurchase = canPurchaseMyth,
                                onUnlockPremium = {
                                    if (canPurchaseMyth) {
                                        if (activity != null) {
                                            EntitlementManager.launchPurchaseFlow(activity, mythModel.id)
                                        } else {
                                            onOpenSubscription()
                                        }
                                    }
                                },
                                onRestorePurchases = {
                                    if (canPurchaseMyth) {
                                        EntitlementManager.restorePurchases(context)
                                    }
                                }
                            )
                        }
                    }
                }

                if (deepStory != null && deepStory.chapters.isNotEmpty()) {
                    val storyIsPremium = mythModel.isPremium || deepStory.isPremium
                    val deepChapters = remember(deepStory) {
                        deepStory.chapters.filter { ch ->
                            val chTitle = ch.title.trim()
                            chTitle != "عدّة المبدع" && chTitle != "عدة المبدع" && chTitle != "Creator Kit"
                        }
                    }
                    if (deepChapters.isNotEmpty()) {
                        Text(
                            text = deepStory.title.ifBlank { "الحكاية الكاملة" },
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = accentEmerald
                        )
                        deepChapters.forEachIndexed { idx, chapter ->
                            val isChapterLocked = storyIsPremium && idx > 0 && !chapter.isFree && !hasPremium
                            Card(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(16.dp),
                                colors = CardDefaults.cardColors(containerColor = surfaceColor),
                                border = BorderStroke(1.dp, borderColor)
                            ) {
                                Column(
                                    modifier = Modifier.padding(16.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Text(
                                            text = "#${idx + 1}",
                                            style = MaterialTheme.typography.labelMedium,
                                            fontWeight = FontWeight.Bold,
                                            color = textSecondary
                                        )
                                        if (isChapterLocked) {
                                            Icon(
                                                imageVector = Icons.Rounded.Lock,
                                                contentDescription = stringResource(R.string.long_form_locked_badge),
                                                tint = CoolBlueAccent,
                                                modifier = Modifier.size(16.dp)
                                            )
                                        } else {
                                            IconButton(
                                                onClick = {
                                                    coroutineScope.launch {
                                                        val wordsCount = CopyManager.countWords(chapter.text)
                                                        val copied = CopyManager.copyOffMainThread(
                                                            context = context,
                                                            label = chapter.title,
                                                            successToast = CopyManager.TOAST_CHAPTER_COPIED
                                                        ) {
                                                            CopyManager.formatChapterCopyText(
                                                                chapterIndex = idx,
                                                                title = chapter.title,
                                                                text = chapter.text,
                                                                evidenceLabel = chapter.evidence.label
                                                            )
                                                        }
                                                        if (copied) {
                                                            AnalyticsManager.logCopyChapter(
                                                                entryId = mythModel.id,
                                                                chapterIndex = idx,
                                                                words = wordsCount
                                                            )
                                                        }
                                                    }
                                                },
                                                modifier = Modifier.size(32.dp)
                                            ) {
                                                Icon(
                                                    imageVector = Icons.Outlined.ContentCopy,
                                                    contentDescription = stringResource(R.string.copy_chapter),
                                                    tint = accentEmerald,
                                                    modifier = Modifier.size(18.dp)
                                                )
                                            }
                                        }
                                        Text(
                                            text = chapter.title,
                                            style = MaterialTheme.typography.titleSmall,
                                            fontWeight = FontWeight.Bold,
                                            color = textPrimary,
                                            modifier = Modifier.weight(1f)
                                        )
                                    }

                                    if (isChapterLocked) {
                                        Text(
                                            text = stringResource(R.string.long_form_unlock_prompt),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = textSecondary
                                        )
                                    } else {
                                        Text(
                                            text = chapter.text,
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = textPrimary
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun MustakshifMapScreen(
    repository: MythRepository,
    onOpenArticle: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val isDark = isSystemInDarkTheme()
    val hasPremium by EntitlementManager.hasPremiumMonthly.collectAsState()
    val groupedByRegion = remember(repository) {
        repository.getMyths().groupBy { it.region.ifBlank { "الجزيرة العربية" } }
            .entries
            .sortedByDescending { it.value.size }
    }

    val surfaceColor = if (isDark) DarkSurface else LightSurface
    val borderColor = if (isDark) Color(0xFF1C443C) else Color(0xFFD7EFE6)
    val accentEmerald = if (isDark) DarkPrimaryMint else PrimaryEmerald
    val textPrimary = if (isDark) DarkTextPrimary else LightTextPrimary
    val textSecondary = if (isDark) DarkTextSecondary else LightTextSecondary

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
        LazyColumn(
            modifier = modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Text(
                    text = "خريطة المواطن والمصادر",
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.Bold,
                    color = accentEmerald
                )
            }
            items(groupedByRegion, key = { it.key }) { (region, entries) ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = surfaceColor),
                    border = BorderStroke(1.dp, borderColor)
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = region,
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = textPrimary
                            )
                            Text(
                                text = "${entries.size} مدخلة",
                                style = MaterialTheme.typography.labelSmall,
                                color = accentEmerald,
                                fontWeight = FontWeight.Bold
                            )
                        }
                        entries.forEach { entry ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { onOpenArticle(entry.id) }
                                    .padding(vertical = 4.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = entry.name,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = textSecondary
                                )
                                LongFormLibraryBadges(
                                    isLongForm = entry.isLongForm,
                                    isPremium = entry.isPremium && !hasPremium
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun MustakshifLibraryScreen(
    repository: MythRepository,
    onOpenArticle: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val isDark = isSystemInDarkTheme()
    val hasPremium by EntitlementManager.hasPremiumMonthly.collectAsState()
    var filterMode by remember { mutableStateOf("all") }

    val allAvailable = remember(repository) { repository.getMyths() }
    val filtered = remember(allAvailable, filterMode) {
        when (filterMode) {
            "long" -> allAvailable.filter { it.isLongForm }
            "premium" -> allAvailable.filter { it.isPremium }
            else -> allAvailable
        }
    }

    val accentEmerald = if (isDark) DarkPrimaryMint else PrimaryEmerald

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
        LazyColumn(
            modifier = modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Text(
                    text = "المكتبة (${filtered.size})",
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.Bold,
                    color = accentEmerald
                )
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(
                        "all" to "الكل (${allAvailable.size})",
                        "long" to "طويلة",
                        "premium" to "Premium"
                    ).forEach { (key, label) ->
                        FilterChip(
                            selected = filterMode == key,
                            onClick = { filterMode = key },
                            label = { Text(label, style = MaterialTheme.typography.labelSmall) }
                        )
                    }
                }
            }
            items(filtered, key = { "lib_${it.id}" }) { entry ->
                MythEntryCard(
                    entry = entry,
                    hasPremiumMonthly = hasPremium,
                    onClick = { onOpenArticle(entry.id) }
                )
            }
        }
    }
}

@Composable
fun MustakshifProfileScreen(
    repository: MythRepository,
    onRequestNotificationPermission: () -> Unit,
    onOpenSubscription: () -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val localStore = remember(context) { LocalStore(context.applicationContext) }
    val userSettings by localStore.settingsFlow.collectAsState(initial = UserSettings())
    val featuredToday = remember(repository) { DailyMythPicker.pickMythForDate(repository) }
    val hasNotificationPermission = NotificationHelper.canPostNotifications(context)

    val isDark = isSystemInDarkTheme()
    val hasPremium by EntitlementManager.hasPremiumMonthly.collectAsState()
    val surfaceColor = if (isDark) DarkSurface else LightSurface
    val borderColor = if (isDark) Color(0xFF1C443C) else Color(0xFFD7EFE6)
    val accentEmerald = if (isDark) DarkPrimaryMint else PrimaryEmerald
    val textPrimary = if (isDark) DarkTextPrimary else LightTextPrimary
    val textSecondary = if (isDark) DarkTextSecondary else LightTextSecondary

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
        Column(
            modifier = modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Text(
                text = "الملف والتفضيلات",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                color = accentEmerald
            )

            // Daily 9:00 AM "Myth of the Day" Notification Card
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = surfaceColor),
                border = BorderStroke(1.dp, borderColor)
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            modifier = Modifier.weight(1f),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.NotificationsActive,
                                contentDescription = null,
                                tint = accentEmerald
                            )
                            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    text = stringResource(R.string.profile_daily_myth_title),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = textPrimary
                                )
                                Text(
                                    text = stringResource(R.string.profile_daily_myth_subtitle),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = textSecondary
                                )
                            }
                        }

                        Switch(
                            checked = userSettings.notificationsEnabled,
                            onCheckedChange = { enabled ->
                                scope.launch {
                                    localStore.updateSettings { it.copy(notificationsEnabled = enabled) }
                                    DailyMythScheduler.syncWithPreferences(context, enabled)
                                    if (enabled && !NotificationHelper.canPostNotifications(context)) {
                                        onRequestNotificationPermission()
                                    }
                                }
                            },
                            colors = SwitchDefaults.colors(
                                checkedThumbColor = Color.White,
                                checkedTrackColor = accentEmerald
                            )
                        )
                    }

                    Text(
                        text = stringResource(R.string.profile_daily_myth_schedule_hint),
                        style = MaterialTheme.typography.labelMedium,
                        color = accentEmerald,
                        fontWeight = FontWeight.Bold
                    )

                    if (featuredToday != null) {
                        Text(
                            text = "أسطورة اليوم: ${featuredToday.name}",
                            style = MaterialTheme.typography.bodySmall,
                            color = textPrimary,
                            fontWeight = FontWeight.SemiBold
                        )
                    }

                    if (userSettings.notificationsEnabled && !hasNotificationPermission) {
                        Text(
                            text = stringResource(R.string.profile_daily_myth_permission_missing),
                            style = MaterialTheme.typography.labelSmall,
                            color = Color(0xFFB45309)
                        )
                    }

                    OutlinedButton(
                        onClick = {
                            if (!NotificationHelper.canPostNotifications(context)) {
                                onRequestNotificationPermission()
                                Toast.makeText(
                                    context,
                                    context.getString(R.string.profile_daily_myth_permission_missing),
                                    Toast.LENGTH_SHORT
                                ).show()
                            } else if (featuredToday != null) {
                                NotificationHelper.showDailyMythNotification(
                                    context = context,
                                    mythId = featuredToday.id,
                                    title = context.getString(
                                        R.string.notification_daily_myth_title_format,
                                        featuredToday.name
                                    ),
                                    body = featuredToday.summary.ifBlank {
                                        context.getString(R.string.notification_daily_myth_fallback_body)
                                    }
                                )
                            }
                        },
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, borderColor),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = stringResource(R.string.profile_daily_myth_preview_cta),
                            color = accentEmerald,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }

            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = surfaceColor),
                border = BorderStroke(1.dp, borderColor)
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = stringResource(R.string.subscription_screen_title),
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = textPrimary
                        )
                        Text(
                            text = stringResource(
                                if (hasPremium) R.string.subscription_status_active else R.string.subscription_status_inactive
                            ),
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold,
                            color = if (hasPremium) Color(0xFF3DDC97) else textSecondary
                        )
                    }
                    Button(
                        onClick = onOpenSubscription,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFF4A90D9),
                            contentColor = Color.White
                        ),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(Icons.Rounded.WorkspacePremium, contentDescription = null)
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "إدارة الاشتراك و Premium",
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }

            ProfileAdSection()
        }
    }
}

@Composable
fun MustakshifBottomBar(
    currentRoute: Routes,
    onNavigate: (Routes) -> Unit,
    modifier: Modifier = Modifier
) {
    val isDark = isSystemInDarkTheme()
    val containerColor = if (isDark) DarkSurface else LightSurface
    val accentEmerald = if (isDark) DarkPrimaryMint else PrimaryEmerald
    val textSecondary = if (isDark) DarkTextSecondary else LightTextSecondary

    val tabIcons = mapOf(
        Routes.HOME to Icons.Rounded.Home,
        Routes.MAP to Icons.Rounded.Map,
        Routes.LIBRARY to Icons.Rounded.MenuBook,
        Routes.PROFILE to Icons.Rounded.Person
    )

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
        NavigationBar(
            modifier = modifier,
            containerColor = containerColor
        ) {
            Routes.BOTTOM_TABS.forEach { route ->
                val selected = currentRoute == route
                val icon = tabIcons[route] ?: Icons.Rounded.Home
                NavigationBarItem(
                    selected = selected,
                    onClick = { onNavigate(route) },
                    icon = { Icon(imageVector = icon, contentDescription = route.titleAr) },
                    label = {
                        Text(
                            text = route.titleAr,
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal
                        )
                    },
                    colors = NavigationBarItemDefaults.colors(
                        selectedIconColor = accentEmerald,
                        selectedTextColor = accentEmerald,
                        unselectedIconColor = textSecondary,
                        unselectedTextColor = textSecondary,
                        indicatorColor = if (isDark) Color(0xFF1A4B3E) else PrimaryMint.copy(alpha = 0.28f)
                    )
                )
            }
        }
    }
}
