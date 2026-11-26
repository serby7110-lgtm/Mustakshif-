package com.mustakshif.app.notifications

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import com.sink.mustakshif.data.LocalStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import java.util.Calendar

/**
 * Schedules a daily local "Myth of the Day" alarm at 9:00 AM local time.
 * Compatible with API 21 through API 35+ (handles API 23 Doze & API 31+ exact alarm restrictions).
 */
object DailyMythScheduler {

    const val DAILY_HOUR = 9
    const val DAILY_MINUTE = 0
    const val ACTION_DAILY_MYTH_ALARM = "com.mustakshif.app.ACTION_DAILY_MYTH_ALARM"
    const val REQUEST_CODE_DAILY_MYTH = 9009

    private val schedulerScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    /**
     * Computes the epoch timestamp (ms) for the next 09:00:00.000 local time.
     * If [nowMillis] is at or past today's 09:00:00.000, advances to tomorrow at 09:00:00.000.
     */
    fun computeNextNineAmTriggerAtMillis(nowMillis: Long = System.currentTimeMillis()): Long {
        val target = Calendar.getInstance().apply {
            timeInMillis = nowMillis
            set(Calendar.HOUR_OF_DAY, DAILY_HOUR)
            set(Calendar.MINUTE, DAILY_MINUTE)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            if (timeInMillis <= nowMillis) {
                add(Calendar.DAY_OF_YEAR, 1)
            }
        }
        return target.timeInMillis
    }

    fun scheduleNextNineAm(context: Context, nowMillis: Long = System.currentTimeMillis()) {
        val appContext = context.applicationContext
        val alarmManager = appContext.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val pendingIntent = buildAlarmPendingIntent(appContext)
        val triggerAtMillis = computeNextNineAmTriggerAtMillis(nowMillis)

        alarmManager.cancel(pendingIntent)

        val canUseExact = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            alarmManager.canScheduleExactAlarms()
        } else {
            true
        }

        try {
            if (canUseExact) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    alarmManager.setExactAndAllowWhileIdle(
                        AlarmManager.RTC_WAKEUP,
                        triggerAtMillis,
                        pendingIntent
                    )
                } else {
                    alarmManager.setExact(
                        AlarmManager.RTC_WAKEUP,
                        triggerAtMillis,
                        pendingIntent
                    )
                }
            } else {
                scheduleInexactFallback(alarmManager, triggerAtMillis, pendingIntent)
            }
        } catch (_: SecurityException) {
            scheduleInexactFallback(alarmManager, triggerAtMillis, pendingIntent)
        }
    }

    private fun scheduleInexactFallback(
        alarmManager: AlarmManager,
        triggerAtMillis: Long,
        pendingIntent: PendingIntent
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            alarmManager.setAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP,
                triggerAtMillis,
                pendingIntent
            )
        } else {
            alarmManager.set(
                AlarmManager.RTC_WAKEUP,
                triggerAtMillis,
                pendingIntent
            )
        }
    }

    fun cancel(context: Context) {
        val appContext = context.applicationContext
        val alarmManager = appContext.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val pendingIntent = buildAlarmPendingIntent(appContext)
        alarmManager.cancel(pendingIntent)
        pendingIntent.cancel()
    }

    fun syncWithPreferences(context: Context, enabled: Boolean) {
        if (enabled) {
            scheduleNextNineAm(context)
        } else {
            cancel(context)
        }
    }

    fun rescheduleIfEnabled(context: Context) {
        val appContext = context.applicationContext
        schedulerScope.launch {
            val enabled = try {
                LocalStore(appContext).settingsFlow.first().notificationsEnabled
            } catch (_: Throwable) {
                true
            }
            syncWithPreferences(appContext, enabled)
        }
    }

    private fun buildAlarmPendingIntent(context: Context): PendingIntent {
        val intent = Intent(context, DailyMythReceiver::class.java).apply {
            action = ACTION_DAILY_MYTH_ALARM
        }
        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        return PendingIntent.getBroadcast(
            context,
            REQUEST_CODE_DAILY_MYTH,
            intent,
            flags
        )
    }
}
