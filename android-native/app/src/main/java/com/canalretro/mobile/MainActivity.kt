package com.canalretro.mobile

import android.os.Bundle
import android.content.Intent
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.IOException

private val RetroBackground = Color(0xFF181916)
private val RetroSurface = Color(0xFF1D2021)
private val RetroLine = Color(0x2BD5C4A1)
private val RetroForeground = Color(0xFFEBDBB2)
private val RetroMuted = Color(0xFFBDAE93)
private val RetroGreen = Color(0xFF8EC07C)
private val RetroYellow = Color(0xFFFABD2F)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val preferences = getSharedPreferences("canalretro", MODE_PRIVATE)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(
                primary = RetroYellow,
                background = RetroBackground,
                surface = RetroSurface,
                onPrimary = RetroBackground,
                onBackground = RetroForeground,
                onSurface = RetroForeground
            )) {
                CanalRetroHome(
                    savedServer = preferences.getString("serverUrl", "") ?: "",
                    saveServer = { preferences.edit().putString("serverUrl", it).apply() },
                    favoriteSlug = preferences.getString("favoriteSlug", "") ?: "",
                    onFavorite = { channel ->
                        preferences.edit()
                            .putString("favoriteSlug", channel.slug)
                            .putString("favoriteChannelName", channel.name)
                            .putString("favoritePosterUrl", channel.posterUrl)
                            .apply()
                        CanalRetroWidgetProvider.refresh(this@MainActivity)
                        CanalRetroTileService.refresh(this@MainActivity)
                    },
                    onChannelClick = { channel ->
                        startActivity(Intent(this@MainActivity, PlaybackActivity::class.java).apply {
                            putExtra(PlaybackActivity.EXTRA_SERVER, serverUrlForPlayback(preferences))
                            putExtra(PlaybackActivity.EXTRA_CHANNEL, channel.slug)
                            putExtra(PlaybackActivity.EXTRA_CHANNEL_NAME, channel.name)
                            putExtra(PlaybackActivity.EXTRA_POSTER_URL, channel.posterUrl)
                            putExtra(PlaybackActivity.EXTRA_AUDIO_ONLY, preferences.getBoolean("audioOnly", false))
                        })
                    }
                )
            }
        }
    }
}

internal data class Channel(
    val slug: String,
    val name: String,
    val posterUrl: String,
    val nowTitle: String,
    val episode: String,
    val remaining: String,
    val nowError: String? = null,
    val upNext: String = "",
    val upNextIn: String = ""
)

@Composable
private fun CanalRetroHome(
    savedServer: String,
    saveServer: (String) -> Unit,
    favoriteSlug: String,
    onFavorite: (Channel) -> Unit,
    onChannelClick: (Channel) -> Unit
) {
    var address by remember { mutableStateOf(savedServer.removePrefix("http://").removePrefix("https://").trimEnd('/')) }
    var serverUrl by remember { mutableStateOf(savedServer) }
    var channels by remember { mutableStateOf<List<Channel>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    suspend fun refresh(url: String) {
        loading = true
        error = null
        try {
            channels = withContext(Dispatchers.IO) { CanalApi.loadChannels(url) }
        } catch (exception: Exception) {
            error = if (exception is IOException) {
                "Não foi possível conectar. Confira o Tailscale, o endereço e se o servidor CanalRetro está ligado."
            } else {
                exception.message ?: "Não foi possível carregar os canais."
            }
            channels = emptyList()
        } finally {
            loading = false
        }
    }

    LaunchedEffect(serverUrl) {
        if (serverUrl.isNotBlank()) refresh(serverUrl)
    }

    Surface(modifier = Modifier.fillMaxSize(), color = RetroBackground) {
        Column(modifier = Modifier.fillMaxSize().padding(horizontal = 20.dp, vertical = 18.dp)) {
            Text(
                buildAnnotatedString {
                    withStyle(SpanStyle(color = RetroForeground)) { append("Canal") }
                    withStyle(SpanStyle(color = RetroYellow)) { append("Retro") }
                },
                fontSize = 25.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = (-0.8).sp
            )
            Text("Sua televisão, no seu tempo.", color = RetroMuted, fontSize = 14.sp)
            Spacer(Modifier.height(20.dp))

            Text("SERVIDOR TAILSCALE", color = RetroMuted, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = address,
                onValueChange = { address = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("IP ou hostname, ex.: 100.x.y.z:3000") },
                placeholder = { Text("100.x.y.z:3000") }
            )
            Spacer(Modifier.height(8.dp))
            Button(
                modifier = Modifier.fillMaxWidth(),
                enabled = address.isNotBlank() && !loading,
                onClick = {
                    try {
                        val normalized = CanalApi.normalizeServer(address)
                        serverUrl = normalized
                        saveServer(normalized)
                    } catch (exception: IllegalArgumentException) {
                        error = exception.message
                    }
                }
            ) { Text(if (loading) "Conectando…" else "Salvar e carregar canais") }

            error?.let {
                Spacer(Modifier.height(10.dp))
                Text(it, color = Color(0xFFFB4934), style = MaterialTheme.typography.bodyMedium)
            }

            Spacer(Modifier.height(20.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("GUIA DE PROGRAMAÇÃO", color = RetroForeground, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.weight(1f))
                if (loading) CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
            }
            Spacer(Modifier.height(10.dp))

            if (channels.isEmpty() && !loading && error == null) {
                Text("Configure o servidor para carregar a programação.", color = RetroMuted)
            } else {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(channels, key = { it.slug }) { channel ->
                        ChannelCard(channel, isFavorite = channel.slug == favoriteSlug,
                            onFavorite = { onFavorite(channel) }, onClick = { onChannelClick(channel) })
                    }
                }
            }
        }
    }
}

@Composable
private fun ChannelCard(channel: Channel, isFavorite: Boolean, onFavorite: () -> Unit, onClick: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(RetroSurface)
            .border(1.dp, RetroLine, RoundedCornerShape(18.dp))
            .clickable(onClick = onClick).padding(12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        AsyncImage(
            model = channel.posterUrl,
            contentDescription = "Capa de ${channel.name}",
            modifier = Modifier.size(width = 76.dp, height = 96.dp).clip(RoundedCornerShape(8.dp)).background(Color(0xFF3C3836)),
            contentScale = ContentScale.Crop
        )
        Column(modifier = Modifier.weight(1f)) {
            Text(channel.name, color = RetroForeground, fontSize = 17.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(5.dp))
            if (channel.nowError != null) {
                Text(channel.nowError, color = RetroMuted, fontSize = 13.sp)
            } else {
                Text("PASSANDO AGORA", color = RetroGreen, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                Text(channel.nowTitle, color = RetroForeground, fontSize = 14.sp, maxLines = 2)
                if (channel.episode.isNotBlank()) Text(channel.episode, color = RetroMuted, fontSize = 12.sp)
                if (channel.remaining.isNotBlank()) Text("Faltam ${channel.remaining}", color = RetroMuted, fontSize = 12.sp)
                if (channel.upNext.isNotBlank()) {
                    Spacer(Modifier.height(6.dp))
                    Text("A SEGUIR", color = RetroGreen, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                    Text(channel.upNext, color = RetroForeground, fontSize = 13.sp, maxLines = 2)
                    if (channel.upNextIn.isNotBlank()) Text("em ${channel.upNextIn}", color = RetroMuted, fontSize = 12.sp)
                }
            }
        }
        androidx.compose.material3.TextButton(onClick = onFavorite) {
            Text(if (isFavorite) "★" else "☆", color = if (isFavorite) RetroYellow else RetroMuted, fontSize = 22.sp)
        }
    }
}

private fun serverUrlForPlayback(preferences: android.content.SharedPreferences): String =
    preferences.getString("serverUrl", "") ?: ""
