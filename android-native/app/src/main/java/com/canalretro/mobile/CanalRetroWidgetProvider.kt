package com.canalretro.mobile

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

class CanalRetroWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = update(context, manager, ids)

    companion object {
        fun refresh(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, CanalRetroWidgetProvider::class.java))
            update(context, manager, ids)
        }

        private fun update(context: Context, manager: AppWidgetManager, ids: IntArray) {
            val prefs = context.getSharedPreferences("canalretro", Context.MODE_PRIVATE)
            val channel = prefs.getString("playingChannel", null)
                ?: prefs.getString("favoriteChannelName", "Canal favorito")
            val title = prefs.getString("playingTitle", "Toque para começar")
            val isPlaying = prefs.getBoolean("isPlaying", false)
            ids.forEach { id ->
                val views = RemoteViews(context.packageName, R.layout.widget_canalretro)
                views.setTextViewText(R.id.widget_channel, channel)
                views.setTextViewText(R.id.widget_program, title)
                views.setTextViewText(R.id.widget_play, if (isPlaying) "Ⅱ" else "▶")
                val toggle = Intent(context, PlaybackActionReceiver::class.java).setAction(PlaybackActionReceiver.ACTION_TOGGLE)
                views.setOnClickPendingIntent(R.id.widget_play, PendingIntent.getBroadcast(context, 20, toggle, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
                val open = PendingIntent.getActivity(context, 21, Intent(context, MainActivity::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
                views.setOnClickPendingIntent(R.id.widget_root, open)
                manager.updateAppWidget(id, views)
            }
        }
    }
}
