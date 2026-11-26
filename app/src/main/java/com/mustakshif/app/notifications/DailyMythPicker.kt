package com.mustakshif.app.notifications

import android.content.Context
import com.mustakshif.app.data.MythModel
import com.mustakshif.app.data.MythRepository
import java.util.Calendar
import kotlin.math.abs

/**
 * Deterministic daily selector for "أسطورة اليوم" (Myth of the Day).
 * Excludes sensitive, locked/premium, and STRUCTURE entries so tapping the
 * morning 9:00 AM notification always opens a readable encyclopedia entry directly.
 */
object DailyMythPicker {

    private val CURATED_MYTH_IDS = listOf(
        "myth-anqa",
        "myth-ghul",
        "myth-irm",
        "myth-zarqa-al-yamama",
        "myth-jinn",
        "myth-allat",
        "myth-antarah",
        "myth-harut_marut",
        "myth-aluzza",
        "myth-hubal",
        "myth-city_copper",
        "myth-val_waqwaq"
    )

    fun pickMythForDate(
        context: Context,
        timeMillis: Long = System.currentTimeMillis()
    ): MythModel? {
        val repository = MythRepository(context.applicationContext)
        return pickMythForDate(repository, timeMillis)
    }

    fun pickMythForDate(
        repository: MythRepository,
        timeMillis: Long = System.currentTimeMillis()
    ): MythModel? {
        val safePool = repository.getMyths().filter { myth ->
            myth.id.isNotBlank() && myth.isAvailable && !myth.sensitive && !myth.isPremium
        }
        if (safePool.isEmpty()) return null

        val byId = safePool.associateBy { it.id }
        val curated = CURATED_MYTH_IDS.mapNotNull { byId[it] }
        val pool = curated.ifEmpty { safePool }

        val cal = Calendar.getInstance().apply { timeInMillis = timeMillis }
        val year = cal.get(Calendar.YEAR)
        val dayOfYear = cal.get(Calendar.DAY_OF_YEAR)
        val index = abs(year * 366 + dayOfYear) % pool.size
        return pool[index]
    }
}
