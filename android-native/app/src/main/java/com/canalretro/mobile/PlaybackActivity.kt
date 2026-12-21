package com.canalretro.mobile

import android.content.ComponentName
import android.app.PictureInPictureParams
import android.os.Build
import android.os.Bundle
import android.util.Rational
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import coil.compose.AsyncImage
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionToken
import androidx.media3.ui.PlayerView
import com.google.common.util.concurrent.ListenableFuture
import java.util.concurrent.Executor

class PlaybackActivity : ComponentActivity() {
    private var controllerFuture: ListenableFuture<MediaController>? = null
    private var controller by mutableStateOf<MediaController?>(null)
    private var connectionError by mutableStateOf<String?>(null)
    private var audioOnly by mutableStateOf(false)
    private var selectedSleepTimer by mutableStateOf(0)
    private var inPictureInPicture by mutableStateOf(false)

    private lateinit var server: String
    private lateinit var channel: String
    private lateinit var channelName: String
    private lateinit var posterUrl: String

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        server = intent.getStringExtra(EXTRA_SERVER).orEmpty()
        channel = intent.getStringExtra(EXTRA_CHANNEL).orEmpty()
        channelName = intent.getStringExtra(EXTRA_CHANNEL_NAME).orEmpty()
        posterUrl = intent.getStringExtra(EXTRA_POSTER_URL).orEmpty()
        val preferences = getSharedPreferences("canalretro", MODE_PRIVATE)
        audioOnly = intent.getBooleanExtra(EXTRA_AUDIO_ONLY, preferences.getBoolean("audioOnly", false))

        if (server.isBlank() || channel.isBlank()) {
            finish()
            return
        }

        setContent {
            MaterialTheme {
                PlaybackScreen(
                    channelName = channelName,
                    controller = controller,
                    connectionError = connectionError,
                    posterUrl = posterUrl,
                    audioOnly = audioOnly,
                    selectedSleepTimer = selectedSleepTimer,
                    inPictureInPicture = inPictureInPicture,
                    onBack = { finish() },
                    onSkip = { skipEpisode() },
                    onAudioOnlyChange = { updateAudioOnly(it) },
                    onSleepTimer = { setSleepTimer(it) }
                )
            }
        }

        val token = SessionToken(this, ComponentName(this, CanalPlaybackService::class.java))
        val future = MediaController.Builder(this, token).buildAsync()
        controllerFuture = future
        future.addListener({
            try {
                val connectedController = future.get()
                controller = connectedController
                val arguments = Bundle().apply {
                    putString(CanalPlaybackService.EXTRA_SERVER, server)
                    putString(CanalPlaybackService.EXTRA_CHANNEL, channel)
                    putString(CanalPlaybackService.EXTRA_CHANNEL_NAME, channelName)
                    putString(CanalPlaybackService.EXTRA_POSTER_URL, posterUrl)
                    putBoolean(CanalPlaybackService.EXTRA_AUDIO_ONLY, audioOnly)
                }
                val playRequest = connectedController.sendCustomCommand(
                    SessionCommand(CanalPlaybackService.ACTION_PLAY_CHANNEL, Bundle.EMPTY),
                    arguments
                )
                playRequest.addListener({
                    try {
                        if (playRequest.get().resultCode != androidx.media3.session.SessionResult.RESULT_SUCCESS) {
                            connectionError = "Não foi possível carregar o canal. Confira a conexão com o servidor."
                        }
                    } catch (_: Exception) {
                        connectionError = "Não foi possível carregar o canal. Confira a conexão com o servidor."
                    }
                }, Executor { command -> runOnUiThread(command) })
            } catch (exception: Exception) {
                connectionError = "Não foi possível iniciar a reprodução. Confira a conexão com o servidor."
            }
        }, Executor { command -> runOnUiThread(command) })
    }

    private fun skipEpisode() {
        val currentController = controller ?: return
        val skipRequest = currentController.sendCustomCommand(
            SessionCommand(CanalPlaybackService.ACTION_SKIP_EPISODE, Bundle.EMPTY),
            Bundle.EMPTY
        )
        skipRequest.addListener({
            try {
                if (skipRequest.get().resultCode != androidx.media3.session.SessionResult.RESULT_SUCCESS) {
                    connectionError = "O servidor não conseguiu pular este episódio."
                }
            } catch (_: Exception) {
                connectionError = "O servidor não conseguiu pular este episódio."
            }
        }, Executor { command -> runOnUiThread(command) })
    }

    private fun updateAudioOnly(enabled: Boolean) {
        val currentController = controller ?: return
        val arguments = Bundle().apply { putBoolean(CanalPlaybackService.EXTRA_AUDIO_ONLY, enabled) }
        val request = currentController.sendCustomCommand(
            SessionCommand(CanalPlaybackService.ACTION_SET_AUDIO_ONLY, Bundle.EMPTY),
            arguments
        )
        request.addListener({
            try {
                if (request.get().resultCode == androidx.media3.session.SessionResult.RESULT_SUCCESS) {
                    audioOnly = enabled
                    getSharedPreferences("canalretro", MODE_PRIVATE).edit().putBoolean("audioOnly", enabled).apply()
                    connectionError = null
                } else {
                    connectionError = "Não foi possível mudar o modo de reprodução."
                }
            } catch (_: Exception) {
                connectionError = "Não foi possível mudar o modo de reprodução."
            }
        }, Executor { command -> runOnUiThread(command) })
    }

    private fun setSleepTimer(minutes: Int) {
        val currentController = controller ?: return
        val arguments = Bundle().apply { putInt(CanalPlaybackService.EXTRA_SLEEP_MINUTES, minutes) }
        val request = currentController.sendCustomCommand(
            SessionCommand(CanalPlaybackService.ACTION_SET_SLEEP_TIMER, Bundle.EMPTY),
            arguments
        )
        request.addListener({
            try {
                if (request.get().resultCode == androidx.media3.session.SessionResult.RESULT_SUCCESS) {
                    selectedSleepTimer = minutes
                    connectionError = null
                } else {
                    connectionError = "Não foi possível configurar o timer."
                }
            } catch (_: Exception) {
                connectionError = "Não foi possível configurar o timer."
            }
        }, Executor { command -> runOnUiThread(command) })
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !audioOnly && controller?.isPlaying == true) {
            val params = PictureInPictureParams.Builder()
                .setAspectRatio(Rational(16, 9))
                .build()
            enterPictureInPictureMode(params)
        }
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: android.content.res.Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        inPictureInPicture = isInPictureInPictureMode
    }

    override fun onDestroy() {
        controller = null
        controllerFuture?.let { MediaController.releaseFuture(it) }
        controllerFuture = null
        super.onDestroy()
    }

    companion object {
        const val EXTRA_SERVER = "server"
        const val EXTRA_CHANNEL = "channel"
        const val EXTRA_CHANNEL_NAME = "channelName"
        const val EXTRA_POSTER_URL = "posterUrl"
        const val EXTRA_AUDIO_ONLY = "audioOnly"
    }
}

@Composable
private fun PlaybackScreen(
    channelName: String,
    controller: MediaController?,
    connectionError: String?,
    posterUrl: String,
    audioOnly: Boolean,
    selectedSleepTimer: Int,
    inPictureInPicture: Boolean,
    onBack: () -> Unit,
    onSkip: () -> Unit,
    onAudioOnlyChange: (Boolean) -> Unit,
    onSleepTimer: (Int) -> Unit
) {
    var playbackError by remember(controller) { mutableStateOf<String?>(null) }
    DisposableEffect(controller) {
        val listener = object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) {
                playbackError = "Falha ao reproduzir. Confira se o servidor e o Tailscale estão disponíveis."
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == Player.STATE_READY) playbackError = null
            }
        }
        controller?.addListener(listener)
        onDispose { controller?.removeListener(listener) }
    }

    if (inPictureInPicture) {
        if (!audioOnly) AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { context -> PlayerView(context).apply { useController = true; player = controller } },
            update = { it.player = controller }
        )
        return
    }
    Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = onBack) { Text("‹ Canais") }
            Spacer(Modifier.weight(1f))
            Text(channelName, style = MaterialTheme.typography.titleMedium, maxLines = 1)
        }
        connectionError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        playbackError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Só áudio", style = MaterialTheme.typography.titleSmall)
            Spacer(Modifier.weight(1f))
            Switch(checked = audioOnly, onCheckedChange = onAudioOnlyChange)
        }
        if (audioOnly) {
            AsyncImage(
                model = posterUrl,
                contentDescription = "Capa de $channelName",
                modifier = Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(12.dp)),
                contentScale = ContentScale.Fit
            )
        } else {
            AndroidView(
                modifier = Modifier.fillMaxWidth().weight(1f),
                factory = { context ->
                    PlayerView(context).apply {
                        useController = true
                        setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING)
                        player = controller
                    }
                },
                update = { playerView -> playerView.player = controller }
            )
        }
        Button(modifier = Modifier.fillMaxWidth(), onClick = onSkip, enabled = controller != null) {
            Text("PULAR EPISÓDIO")
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Timer", style = MaterialTheme.typography.labelMedium)
            listOf(15, 30, 60).forEach { minutes ->
                TextButton(onClick = { onSleepTimer(minutes) }) {
                    Text(if (selectedSleepTimer == minutes) "✓ $minutes" else "$minutes")
                }
            }
            TextButton(onClick = { onSleepTimer(0) }) { Text(if (selectedSleepTimer == 0) "✓ off" else "off") }
        }
        Text("A notificação e os controles do fone continuam disponíveis em segundo plano.", style = MaterialTheme.typography.bodySmall)
        Spacer(Modifier.height(2.dp))
    }
}
