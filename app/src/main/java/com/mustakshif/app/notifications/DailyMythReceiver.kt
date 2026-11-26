package com.mustakshif.app.notifications

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.mustakshif.app.R
import com.sink.mustakshif.data.LocalStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * Receives the daily 9:00 AM alarm as well as device boot / package update / time changes
 * to deliver the "أسطورة اليوم" deep-linked notification and maintain the 9:00 AM schedule.
 */
class DailyMythReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        val appContext = context.applicationContext
        val action = intent?.action ?: return
        val pendingResult = goAsync()

        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try {
                val enabled = try {
                    LocalStore(appContext).settingsFlow.first().notificationsEnabled
                } catch (_: Throwable) {
                    true
                }

                when (action) {
                    DailyMythScheduler.ACTION_DAILY_MYTH_ALARM -> {
                        if (enabled) {
                            val myth = DailyMythPicker.pickMythForDate(appContext)
                            if (myth != null) {
                                val title = appContext.getString(
                                    R.string.notification_daily_myth_title_format,
                                    myth.name
                                )
                                val body = myth.summary.ifBlank {
                                    appContext.getString(R.string.notification_daily_myth_fallback_body)
                                }
                                NotificationHelper.showDailyMythNotification(
                                    context = appContext,
                                    mythId = myth.id,
                                    title = title,
                                    body = body
                                )
                            }
                            DailyMythScheduler.scheduleNextNineAm(appContext)
                        } else {
                            DailyMythScheduler.cancel(appContext)
                        }
                    }

                    Intent.ACTION_BOOT_COMPLETED,
                    Intent.ACTION_MY_PACKAGE_REPLACED,
                    Intent.ACTION_TIME_CHANGED,
                    Intent.ACTION_TIMEZONE_CHANGED -> {
                        DailyMythScheduler.syncWithPreferences(appContext, enabled)
                    }
                }
            } finally {
                pendingResult.finish()
            }
        }
    }
}
