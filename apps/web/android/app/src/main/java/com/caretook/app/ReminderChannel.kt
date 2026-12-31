package com.caretook.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context

/**
 * The one channel reminders arrive under: with a sound, and over whatever is on screen. Made at every start of the
 * app, so it is there before the first reminder, and its name (the phone's settings show it) follows the phone's
 * language. What the person set for it stays: Android changes only the name of a channel it has.
 */
object ReminderChannel {
    @JvmStatic
    fun make(context: Context) {
        val channel = NotificationChannel(
            context.getString(R.string.reminders_channel_id),
            context.getString(R.string.reminders_channel),
            NotificationManager.IMPORTANCE_HIGH,
        )
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }
}
