package com.canalretro.mobile

import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.util.concurrent.TimeUnit

internal object CanalApi {
    fun normalizeServer(address: String): String {
        val input = address.trim().removeSuffix("/")
        require(input.isNotEmpty()) { "Informe o IP ou hostname do servidor." }
        val withScheme = if (input.contains("://")) input else "http://$input"
        val uri = try { URI(withScheme) } catch (_: Exception) {
            throw IllegalArgumentException("Endereço inválido. Use um IP ou hostname Tailscale e, se necessário, a porta.")
        }
        val scheme = uri.scheme?.lowercase()
        require((scheme == "http" || scheme == "https") && uri.host != null && uri.rawUserInfo == null &&
            uri.rawQuery == null && uri.rawFragment == null && (uri.rawPath.isNullOrEmpty() || uri.rawPath == "/") &&
            uri.port <= 65535 && uri.port != 0) {
            "Use somente IP ou hostname, com porta opcional (por exemplo, 100.x.y.z:3000)."
        }
        val port = if (uri.port == -1 && scheme == "http") 3000 else uri.port
        return buildString {
            append(scheme).append("://").append(uri.host)
            if (port != -1) append(':').append(port)
        }
    }

    fun loadChannels(server: String): List<Channel> {
        val array = JSONArray(get(server, "/api/canais"))
        return (0 until array.length()).map { index ->
            val item = array.getJSONObject(index)
            val slug = item.getString("slug")
            val name = item.optString("nome", slug)
            val poster = absolute(server, item.optString("poster", ""))
            try {
                val nowPath = if (slug == "retro") "/api/now" else "/api/canal/${encodePath(slug)}/now"
                val now = JSONObject(get(server, nowPath))
                val series = now.optJSONObject("serie")
                val episode = now.optJSONObject("episodio")
                val title = series?.optString("nome")?.takeIf { !it.isNullOrBlank() }
                    ?: episode?.optString("titulo")?.takeIf { !it.isNullOrBlank() }
                    ?: if (now.has("tipo")) now.optString("tipo") else "Sem informação de programação"
                val episodeLabel = episodeLabel(episode)
                val remaining = now.optDouble("duracao_restante", Double.NaN).takeIf { it.isFinite() && it > 0 }
                    ?.let(::formatDuration).orEmpty()
                val next = now.optJSONObject("proximo_programa") ?: now.optJSONObject("proximo")
                val nextTitle = next?.optString("titulo")?.takeIf { it.isNotBlank() }
                    ?: next?.optString("nome")?.takeIf { it.isNotBlank() }.orEmpty()
                val nextIn = next?.optDouble("em_segundos", Double.NaN)?.takeIf { it.isFinite() && it > 0 }
                    ?.let(::formatDuration).orEmpty()
                Channel(slug, name, poster, title, episodeLabel, remaining, upNext = nextTitle, upNextIn = nextIn)
            } catch (exception: Exception) {
                Channel(slug, name, poster, "", "", "", "Programação indisponível neste momento.")
            }
        }
    }

    fun loadCurrentProgram(server: String, channel: String, displayName: String): CurrentProgram {
        val path = if (channel == "retro") "/api/now" else "/api/canal/${encodePath(channel)}/now"
        val json = JSONObject(get(server, path))
        if (json.has("error")) {
            throw IllegalStateException(json.optString("error", "Este canal não tem programação ativa."))
        }

        val streamPath = json.optString("caminho").takeIf { it.isNotBlank() }
            ?: throw IllegalStateException("O servidor não informou o vídeo atual.")
        val episode = json.optJSONObject("episodio")
        val series = json.optJSONObject("serie")
        val episodeTitle = episode?.optString("titulo")?.takeIf { it.isNotBlank() }
        val seriesTitle = series?.optString("nome")?.takeIf { it.isNotBlank() }
        val title = episodeTitle ?: seriesTitle ?: json.optString("tipo").takeIf { it.isNotBlank() } ?: "CanalRetro"
        val artist = listOfNotNull(displayName, seriesTitle?.takeIf { it != displayName })
            .joinToString(" · ")
        val seekSeconds = json.optDouble("seek_segundos", 0.0).coerceAtLeast(0.0)
        val remainingSeconds = json.optDouble("duracao_restante", 0.0).coerceAtLeast(0.0)
        // Formatos não nativos já chegam transcodificados a partir de ?t=seek.
        // MP4/WebM nativos recebem o seek inicial no player do aparelho.
        val startPositionMs = if (streamPath.contains("?t=")) 0L else (seekSeconds * 1000).toLong()
        val audioPath = streamPath.substringBefore('?').replaceFirst("/stream", "/stream-audio")

        return CurrentProgram(
            streamUrl = absolute(server, streamPath),
            audioStreamUrl = absolute(server, "$audioPath?t=$seekSeconds"),
            mediaId = json.optString("item_id"),
            title = title,
            artist = artist.ifBlank { displayName },
            channelName = displayName,
            startPositionMs = startPositionMs,
            remainingMs = (remainingSeconds * 1000).toLong()
        )
    }

    fun skipEpisode(server: String, channel: String) {
        val connection = URL(server + "/api/skip").openConnection() as HttpURLConnection
        connection.connectTimeout = 8000
        connection.readTimeout = 10000
        connection.requestMethod = "POST"
        connection.doOutput = true
        connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        try {
            connection.outputStream.bufferedWriter(Charsets.UTF_8).use {
                it.write(JSONObject().put("channel", channel).toString())
            }
            val code = connection.responseCode
            if (code !in 200..299) throw IllegalStateException("O servidor não conseguiu pular o episódio (HTTP $code).")
            connection.inputStream.close()
        } finally {
            connection.disconnect()
        }
    }

    fun downloadArtwork(server: String, path: String): ByteArray? {
        if (path.isBlank()) return null
        val connection = URL(absolute(server, path)).openConnection() as HttpURLConnection
        connection.connectTimeout = 8000
        connection.readTimeout = 10000
        return try {
            if (connection.responseCode !in 200..299) return null
            connection.inputStream.use { input ->
                val output = java.io.ByteArrayOutputStream()
                val buffer = ByteArray(8192)
                var total = 0
                while (true) {
                    val read = input.read(buffer)
                    if (read < 0) break
                    total += read
                    if (total > 4 * 1024 * 1024) return null
                    output.write(buffer, 0, read)
                }
                output.toByteArray()
            }
        } finally {
            connection.disconnect()
        }
    }

    private fun episodeLabel(episode: JSONObject?): String {
        if (episode == null) return ""
        val season = episode.optInt("temporada", -1)
        val number = episode.optInt("numero", -1)
        val title = episode.optString("titulo", "").takeIf { it.isNotBlank() }
        val code = if (season >= 0 && number >= 0) "T${season.toString().padStart(2, '0')} · E${number.toString().padStart(2, '0')}" else ""
        return listOfNotNull(code.takeIf { it.isNotBlank() }, title).joinToString(" · ")
    }

    private fun formatDuration(seconds: Double): String {
        val total = seconds.toLong()
        val hours = TimeUnit.SECONDS.toHours(total)
        val minutes = TimeUnit.SECONDS.toMinutes(total) % 60
        val secs = total % 60
        return if (hours > 0) "%d h %02d min".format(hours, minutes) else "%d min".format(if (minutes > 0) minutes else 1)
    }

    private fun get(server: String, path: String): String {
        val connection = URL(server + path).openConnection() as HttpURLConnection
        connection.connectTimeout = 8000
        connection.readTimeout = 10000
        connection.requestMethod = "GET"
        return try {
            val code = connection.responseCode
            if (code !in 200..299) throw IllegalStateException("Servidor respondeu HTTP $code em $path.")
            connection.inputStream.bufferedReader().use { it.readText() }
        } finally {
            connection.disconnect()
        }
    }

    fun absoluteUrl(server: String, path: String): String = if (path.startsWith("http://") || path.startsWith("https://")) path else server + path
    private fun absolute(server: String, path: String): String = absoluteUrl(server, path)
    private fun encodePath(value: String): String = java.net.URLEncoder.encode(value, Charsets.UTF_8.name()).replace("+", "%20")
}

internal data class CurrentProgram(
    val streamUrl: String,
    val audioStreamUrl: String,
    val mediaId: String,
    val title: String,
    val artist: String,
    val channelName: String,
    val startPositionMs: Long,
    val remainingMs: Long
)
