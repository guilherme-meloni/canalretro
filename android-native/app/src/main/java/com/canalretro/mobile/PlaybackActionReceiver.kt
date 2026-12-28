package com.canalretro.mobile

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.media3.session.MediaController
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.MoreExecutors

class PlaybackActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pending = goAsync()
        val controllerFuture = MediaController.Builder(
            context,
            SessionToken(context, android.content.ComponentName(context, CanalPlaybackService::class.java))
        ).buildAsync()
        controllerFuture.addListener({
            try {
                val controller = controllerFuture.get()
                val command = when (intent.action) {
                    ACTION_SKIP -> CanalPlaybackService.ACTION_SKIP_EPISODE
                    else -> CanalPlaybackService.ACTION_TOGGLE_PLAYBACK
                }
                val future = controller.sendCustomCommand(SessionCommand(command, android.os.Bundle.EMPTY), android.os.Bundle.EMPTY)
                future.addListener({
                    MediaController.releaseFuture(controllerFuture)
                    pending.finish()
                }, MoreExecutors.directExecutor())
            } catch (_: Exception) {
                MediaController.releaseFuture(controllerFuture)
                pending.finish()
            }
        }, MoreExecutors.directExecutor())
    }

    companion object {
        const val ACTION_TOGGLE = "com.canalretro.action.TOGGLE_FROM_WIDGET"
        const val ACTION_SKIP = "com.canalretro.action.SKIP_FROM_WIDGET"
    }
}
