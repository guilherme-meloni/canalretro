package com.canalretro.mobile

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.KeyEvent
import android.util.Log
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.CommandButton
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.SettableFuture
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@UnstableApi
class CanalPlaybackService : MediaSessionService() {
    private data class PlaybackRequest(
        val server: String,
        val channel: String,
        val channelName: String,
        val posterUrl: String,
        val audioOnly: Boolean
    )

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private lateinit var player: ExoPlayer
    private lateinit var mediaSession: MediaSession
    private var activeRequest: PlaybackRequest? = null
    private var boundaryJob: Job? = null
    private var refreshingBoundary = false
    private var audioOnly = false
    private var sleepTimerJob: Job? = null

    private val playChannelCommand = SessionCommand(ACTION_PLAY_CHANNEL, Bundle.EMPTY)
    private val skipEpisodeCommand = SessionCommand(ACTION_SKIP_EPISODE, Bundle.EMPTY)
    private val togglePlaybackCommand = SessionCommand(ACTION_TOGGLE_PLAYBACK, Bundle.EMPTY)

    private val sessionCallback = object : MediaSession.Callback {
        override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): MediaSession.ConnectionResult {
            val sessionCommands = MediaSession.ConnectionResult.DEFAULT_SESSION_COMMANDS.buildUpon()
                .add(playChannelCommand)
                .add(skipEpisodeCommand)
                .add(togglePlaybackCommand)
                .add(SessionCommand(ACTION_SET_AUDIO_ONLY, Bundle.EMPTY))
                .add(SessionCommand(ACTION_SET_SLEEP_TIMER, Bundle.EMPTY))
                .build()
            return MediaSession.ConnectionResult.AcceptedResultBuilder(session, controller)
                .setAvailableSessionCommands(sessionCommands)
                .build()
        }

        override fun onCustomCommand(
            session: MediaSession,
            controller: MediaSession.ControllerInfo,
            customCommand: SessionCommand,
            args: Bundle
        ): ListenableFuture<SessionResult> {
            val result = SettableFuture.create<SessionResult>()
            serviceScope.launch {
                try {
                    when (customCommand.customAction) {
                        ACTION_PLAY_CHANNEL -> {
                            val request = PlaybackRequest(
                                server = args.getString(EXTRA_SERVER).orEmpty(),
                                channel = args.getString(EXTRA_CHANNEL).orEmpty(),
                                channelName = args.getString(EXTRA_CHANNEL_NAME).orEmpty(),
                                posterUrl = args.getString(EXTRA_POSTER_URL).orEmpty(),
                                audioOnly = args.getBoolean(EXTRA_AUDIO_ONLY, false)
                            )
                            require(request.server.isNotBlank() && request.channel.isNotBlank()) {
                                "Endereço do servidor ou canal ausente."
                            }
                            activeRequest = request
                            audioOnly = request.audioOnly
                            playCurrentProgram(request)
                        }
                        ACTION_SKIP_EPISODE -> skipCurrentEpisode()
                        ACTION_TOGGLE_PLAYBACK -> {
                            if (activeRequest == null) {
                                val prefs = getSharedPreferences("canalretro", MODE_PRIVATE)
                                val favorite = PlaybackRequest(
                                    prefs.getString("serverUrl", "").orEmpty(),
                                    prefs.getString("favoriteSlug", "").orEmpty(),
                                    prefs.getString("favoriteChannelName", "Canal favorito").orEmpty(),
                                    prefs.getString("favoritePosterUrl", "").orEmpty(),
                                    prefs.getBoolean("audioOnly", false)
                                )
                                require(favorite.server.isNotBlank() && favorite.channel.isNotBlank()) { "Defina um canal favorito no app primeiro." }
                                activeRequest = favorite
                                audioOnly = favorite.audioOnly
                                playCurrentProgram(favorite)
                            } else if (player.isPlaying) player.pause() else player.play()
                        }
                        ACTION_SET_AUDIO_ONLY -> {
                            val request = activeRequest ?: throw IllegalStateException("Nenhum canal está tocando.")
                            val shouldResume = player.playWhenReady
                            val previousMode = audioOnly
                            audioOnly = args.getBoolean(EXTRA_AUDIO_ONLY, false)
                            boundaryJob?.cancel()
                            boundaryJob = null
                            try {
                                playCurrentProgram(request, shouldResume)
                            } catch (exception: Exception) {
                                audioOnly = previousMode
                                throw exception
                            }
                        }
                        ACTION_SET_SLEEP_TIMER -> setSleepTimer(args.getInt(EXTRA_SLEEP_MINUTES, 0))
                        else -> {
                            result.set(SessionResult(SessionResult.RESULT_ERROR_NOT_SUPPORTED))
                            return@launch
                        }
                    }
                    result.set(SessionResult(SessionResult.RESULT_SUCCESS))
                } catch (exception: Exception) {
                    Log.e(TAG, "Falha no comando de reprodução", exception)
                    result.set(SessionResult(SessionResult.RESULT_ERROR_UNKNOWN))
                }
            }
            return result
        }

        @Suppress("DEPRECATION")
        override fun onMediaButtonEvent(
            session: MediaSession,
            controller: MediaSession.ControllerInfo,
            intent: Intent
        ): Boolean {
            val event = intent.getParcelableExtra<KeyEvent>(Intent.EXTRA_KEY_EVENT)
            if (event?.keyCode == KeyEvent.KEYCODE_MEDIA_NEXT) {
                if (event.action == KeyEvent.ACTION_DOWN) serviceScope.launch {
                    try {
                        skipCurrentEpisode()
                    } catch (exception: Exception) {
                        Log.w(TAG, "Não foi possível pular pelo botão do fone", exception)
                    }
                }
                return true
            }
            return super.onMediaButtonEvent(session, controller, intent)
        }
    }

    override fun onCreate() {
        super.onCreate()
        val audioAttributes = AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_SPEECH)
            .build()

        player = ExoPlayer.Builder(this)
            .setAudioAttributes(audioAttributes, true)
            .setHandleAudioBecomingNoisy(true)
            .build()
        player.setWakeMode(C.WAKE_MODE_NETWORK)
        player.addListener(object : androidx.media3.common.Player.Listener {
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                updateCompanionControls()
            }

            override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
                updateCompanionControls()
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == Player.STATE_ENDED) {
                    serviceScope.launch { refreshAfterBoundary() }
                }
            }
        })

        val skipButton = CommandButton.Builder(CommandButton.ICON_SKIP_FORWARD)
            .setDisplayName("Pular episódio")
            .setSessionCommand(skipEpisodeCommand)
            .setSlots(CommandButton.SLOT_FORWARD)
            .build()

        mediaSession = MediaSession.Builder(this, player)
            .setCallback(sessionCallback)
            .setMediaButtonPreferences(listOf(skipButton))
            .build()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession = mediaSession

    private suspend fun playCurrentProgram(request: PlaybackRequest, shouldPlay: Boolean = true) {
        val program = withContext(Dispatchers.IO) {
            CanalApi.loadCurrentProgram(request.server, request.channel, request.channelName)
        }
        playProgram(request, program, shouldPlay)
    }

    private suspend fun playProgram(request: PlaybackRequest, program: CurrentProgram, shouldPlay: Boolean = true) {
        val metadataBuilder = MediaMetadata.Builder()
            .setTitle(program.title)
            .setArtist(program.artist)
            .setAlbumTitle(program.channelName)
            .setDisplayTitle(program.title)
            .setSubtitle(program.channelName)
        if (request.posterUrl.isNotBlank()) metadataBuilder.setArtworkUri(Uri.parse(CanalApi.absoluteUrl(request.server, request.posterUrl)))
        val mediaUrl = if (audioOnly) program.audioStreamUrl else program.streamUrl
        val startPosition = if (audioOnly) 0L else program.startPositionMs
        val item = MediaItem.Builder()
            .setMediaId(program.mediaId.ifBlank { program.streamUrl })
            .setUri(mediaUrl)
            .setMediaMetadata(metadataBuilder.build())
            .build()

        setNotificationTapTarget(request)
        player.setMediaItem(item, startPosition)
        player.prepare()
        player.playWhenReady = shouldPlay
        scheduleBoundaryRefresh(program)
        getSharedPreferences("canalretro", MODE_PRIVATE).edit()
            .putString("playingChannel", request.channelName)
            .putString("playingTitle", program.title)
            .putString("playingPosterUrl", request.posterUrl)
            .apply()
        updateCompanionControls()

        if (request.posterUrl.isNotBlank()) {
            serviceScope.launch {
                val artwork = withContext(Dispatchers.IO) {
                    CanalApi.downloadArtwork(request.server, request.posterUrl)?.let(::compactArtwork)
                } ?: return@launch
                val current = player.currentMediaItem ?: return@launch
                if (current.mediaId != item.mediaId) return@launch
                val updatedMetadata = current.mediaMetadata.buildUpon()
                    .setArtworkData(artwork, MediaMetadata.PICTURE_TYPE_FRONT_COVER)
                    .build()
                player.replaceMediaItem(0, current.buildUpon().setMediaMetadata(updatedMetadata).build())
            }
        }
    }

    private suspend fun skipCurrentEpisode() {
        val request = activeRequest ?: throw IllegalStateException("Nenhum canal está tocando.")
        val previousMediaId = player.currentMediaItem?.mediaId
        val shouldPlay = player.playWhenReady
        boundaryJob?.cancel()
        boundaryJob = null
        withContext(Dispatchers.IO) { CanalApi.skipEpisode(request.server, request.channel) }

        var lastError: Exception? = null
        repeat(8) {
            delay(350)
            try {
                val next = withContext(Dispatchers.IO) {
                    CanalApi.loadCurrentProgram(request.server, request.channel, request.channelName)
                }
                if (next.mediaId != previousMediaId) {
                    playProgram(request, next, shouldPlay)
                    return
                }
            } catch (exception: Exception) {
                lastError = exception
            }
        }
        throw lastError ?: IllegalStateException("O servidor ainda não atualizou o episódio deste canal.")
    }

    private fun setSleepTimer(minutes: Int) {
        sleepTimerJob?.cancel()
        sleepTimerJob = null
        if (minutes <= 0) return
        sleepTimerJob = serviceScope.launch {
            delay(minutes * 60_000L)
            boundaryJob?.cancel()
            boundaryJob = null
            player.pause()
            sleepTimerJob = null
        }
    }

    private fun updateCompanionControls() {
        if (!::player.isInitialized) return
        val prefs = getSharedPreferences("canalretro", MODE_PRIVATE)
        prefs.edit().putBoolean("isPlaying", player.isPlaying).apply()
        CanalRetroWidgetProvider.refresh(this)
        CanalRetroTileService.refresh(this)
    }

    private fun scheduleBoundaryRefresh(program: CurrentProgram) {
        boundaryJob?.cancel()
        boundaryJob = serviceScope.launch {
            delay(program.remainingMs.coerceAtLeast(1000L))
            boundaryJob = null
            refreshAfterBoundary(program.mediaId)
        }
    }

    private suspend fun refreshAfterBoundary(expectedMediaId: String? = player.currentMediaItem?.mediaId) {
        val request = activeRequest ?: return
        if (refreshingBoundary) return
        val shouldPlay = player.playWhenReady
        refreshingBoundary = true
        boundaryJob?.cancel()
        boundaryJob = null
        try {
            repeat(6) {
                val current = withContext(Dispatchers.IO) {
                    CanalApi.loadCurrentProgram(request.server, request.channel, request.channelName)
                }
                if (current.mediaId != expectedMediaId) {
                    playProgram(request, current, shouldPlay)
                    return
                }
                if (current.remainingMs > 2000L) {
                    scheduleBoundaryRefresh(current)
                    return
                }
                delay(1200)
            }
            // O item pode acabar exatamente na virada enquanto o scheduler do
            // servidor ainda está atualizando. Reabrimos o ponto atual para não
            // deixar o player parado até uma nova ação do usuário.
            val current = withContext(Dispatchers.IO) {
                CanalApi.loadCurrentProgram(request.server, request.channel, request.channelName)
            }
            playProgram(request, current, shouldPlay)
        } catch (exception: Exception) {
            Log.w(TAG, "Não foi possível atualizar a programação na virada", exception)
        } finally {
            refreshingBoundary = false
        }
    }

    private fun setNotificationTapTarget(request: PlaybackRequest) {
        val intent = Intent(this, PlaybackActivity::class.java).apply {
            putExtra(PlaybackActivity.EXTRA_SERVER, request.server)
            putExtra(PlaybackActivity.EXTRA_CHANNEL, request.channel)
            putExtra(PlaybackActivity.EXTRA_CHANNEL_NAME, request.channelName)
            putExtra(PlaybackActivity.EXTRA_POSTER_URL, request.posterUrl)
            putExtra(PlaybackActivity.EXTRA_AUDIO_ONLY, audioOnly)
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            this,
            1,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        mediaSession.setSessionActivity(pendingIntent)
    }

    private fun compactArtwork(bytes: ByteArray): ByteArray? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null

        var sampleSize = 1
        while (bounds.outWidth / sampleSize > 512 || bounds.outHeight / sampleSize > 512) sampleSize *= 2
        val options = BitmapFactory.Options().apply { inSampleSize = sampleSize }
        val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options) ?: return null
        val scaled = if (decoded.width > 512 || decoded.height > 512) {
            val factor = minOf(512f / decoded.width, 512f / decoded.height)
            Bitmap.createScaledBitmap(decoded, (decoded.width * factor).toInt(), (decoded.height * factor).toInt(), true)
        } else decoded
        val output = java.io.ByteArrayOutputStream()
        scaled.compress(Bitmap.CompressFormat.JPEG, 82, output)
        if (scaled !== decoded) scaled.recycle()
        decoded.recycle()
        return output.toByteArray()
    }

    override fun onDestroy() {
        mediaSession.release()
        sleepTimerJob?.cancel()
        player.release()
        serviceScope.cancel()
        super.onDestroy()
    }

    companion object {
        const val ACTION_PLAY_CHANNEL = "com.canalretro.action.PLAY_CHANNEL"
        const val ACTION_SKIP_EPISODE = "com.canalretro.action.SKIP_EPISODE"
        const val ACTION_SET_AUDIO_ONLY = "com.canalretro.action.SET_AUDIO_ONLY"
        const val ACTION_SET_SLEEP_TIMER = "com.canalretro.action.SET_SLEEP_TIMER"
        const val ACTION_TOGGLE_PLAYBACK = "com.canalretro.action.TOGGLE_PLAYBACK"
        const val EXTRA_SERVER = "server"
        const val EXTRA_CHANNEL = "channel"
        const val EXTRA_CHANNEL_NAME = "channelName"
        const val EXTRA_POSTER_URL = "posterUrl"
        const val EXTRA_AUDIO_ONLY = "audioOnly"
        const val EXTRA_SLEEP_MINUTES = "sleepMinutes"
        private const val TAG = "CanalPlaybackService"
    }
}
