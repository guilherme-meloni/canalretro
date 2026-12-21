package com.canalretro.mobile

import android.content.Context
import android.content.Intent
import android.content.ComponentName
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

class CanalRetroTileService : TileService() {
    override fun onStartListening() {
        super.onStartListening()
        syncTile(this)
    }

    override fun onClick() {
        super.onClick()
        sendBroadcast(Intent(this, PlaybackActionReceiver::class.java).setAction(PlaybackActionReceiver.ACTION_TOGGLE))
    }

    companion object {
        fun refresh(context: Context) {
            TileService.requestListeningState(context, ComponentName(context, CanalRetroTileService::class.java))
        }

        private fun syncTile(service: TileService) {
            val prefs = service.getSharedPreferences("canalretro", MODE_PRIVATE)
            service.qsTile?.apply {
                label = prefs.getString("favoriteChannelName", "CanalRetro") ?: "CanalRetro"
                subtitle = if (prefs.getBoolean("isPlaying", false)) "Tocando" else "Pausado"
                state = if (prefs.getBoolean("isPlaying", false)) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
                updateTile()
            }
        }
    }
}
