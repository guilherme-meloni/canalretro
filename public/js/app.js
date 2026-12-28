import { installRemote } from './remote.js';

/**
 * CanalRetro - Frontend Engine
 * Refatoração Visual — Retro-Tech / 90s Cyberpunk
 *
 * NÚCLEO INTOCÁVEL: skipCurrentItem(), toggleFullscreen(), switchChannel()
 * e os endpoints da API seguem exatamente como antes. sync()/updateUI()
 * ganharam extensões pontuais pro Canal Filmes e Modo Dormir, mas o
 * comportamento do Retro e dos canais de série não mudou.
 */

const LOCALSTORAGE_ULTIMO_CANAL = 'canalretro_ultimo_canal';

// Restaura o último canal escolhido nesse dispositivo. Modo dormir nunca é
// lembrado aqui — é uma sessão avulsa, não uma escolha de canal permanente;
// se fosse restaurado, o app sempre abriria numa fila que já pode ter
// acabado, mostrando a tela de "sinal encerrado" sem motivo.
function getUltimoCanalSalvo() {
    try {
        const salvo = localStorage.getItem(LOCALSTORAGE_ULTIMO_CANAL);
        return (salvo && salvo !== 'dormir') ? salvo : 'retro';
    } catch (e) {
        return 'retro'; // localStorage pode falhar (modo privado, etc.) — cai pro padrão
    }
}

const state = {
    currentChannel: getUltimoCanalSalvo(),
    currentItemId: null,
    hideTimer: null
};
let movieSeekNative = true;
let movieStreamOffset = 0;

// Elementos DOM
const nodes = {
    player: document.getElementById('player'),
    moviePicker: document.getElementById('movie-picker'),
    movieGrid: document.getElementById('movie-grid'),
    overlay: document.getElementById('info-overlay'),
    title: document.getElementById('info-title'),
    subtitle: document.getElementById('info-subtitle'),
    next: document.getElementById('info-next'),
    nextGuide: document.getElementById('info-guide-next'),
    startTime: document.getElementById('info-start-time'),
    audioStatus: document.getElementById('player-audio-status'),
    badge: document.getElementById('info-badge'),
    btnSkip: document.getElementById('btn-skip'),
    sheet: document.getElementById('channels-sheet'),
    channelList: document.getElementById('channel-list'),
    hubGrid: document.getElementById('hub-grid'),
    tunerTrack: document.getElementById('tuner-track'),
    btnFullscreen: document.getElementById('btn-fullscreen'),
    btnSono: document.getElementById('btn-sono'),
    playerOffair: document.getElementById('player-offair'),
    playerOffairTitle: document.getElementById('player-offair-title'),
    playerOffairSubtitle: document.getElementById('player-offair-subtitle'),
    btnOffairEscolher: document.getElementById('btn-offair-escolher'),
    btnOffairRetro: document.getElementById('btn-offair-retro'),
    sonoPicker: document.getElementById('sono-picker'),
    sonoGrid: document.getElementById('sono-grid'),
    sonoSelectionChips: document.getElementById('sono-selection-chips'),
    btnSonoComecar: document.getElementById('btn-sono-comecar')
};

// Filme sob demanda: fluxo isolado dos canais sincronizados por horário.
document.getElementById('btn-movie-mode').addEventListener('click', openMoviePicker);

async function openMoviePicker() {
    tap();
    nodes.movieGrid.innerHTML = '<p>Carregando filmes…</p>';
    nodes.moviePicker.showModal();
    try {
        const response = await fetch('/api/filmes/catalogo');
        if (!response.ok) throw new Error('Falha ao carregar catálogo');
        const filmes = await response.json();
        nodes.movieGrid.replaceChildren();
        if (!filmes.length) {
            nodes.movieGrid.innerHTML = '<p>Nenhum filme cadastrado. Faça um rescan da biblioteca no painel admin.</p>';
            return;
        }
        for (const filme of filmes) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'sono-catalog-button movie-picker-item';
            const title = document.createElement('strong');
            title.textContent = filme.titulo;
            const detail = document.createElement('span');
            detail.textContent = `${Math.floor(filme.duracao_segundos / 60)} min`;
            button.append(title, detail);
            button.addEventListener('click', () => startMovie(filme));
            nodes.movieGrid.appendChild(button);
        }
    } catch (error) {
        nodes.movieGrid.innerHTML = '<p>Não foi possível carregar o catálogo de filmes.</p>';
        console.error(error);
    }
}

function startMovie(filme) {
    nodes.moviePicker.close();
    state.currentChannel = 'filme-solo';
    playerFrame.classList.add('is-movie-mode');
    state.currentItemId = `filme-${filme.id}`;
    movieSeekNative = filme.seek_nativo !== false;
    movieStreamOffset = 0;
    nodes.playerOffair.classList.remove('is-visible');
    updateNextProgramme(null);
    nodes.player.controls = true;
    nodes.player.autoplay = true;
    nodes.player.src = `/stream/filme/${filme.id}`;
    nodes.player.load();
    nodes.player.currentTime = 0;
    nodes.player.play().catch(() => {});
    nodes.badge.textContent = 'MODO FILME';
    nodes.badge.style.backgroundColor = 'var(--yellow-b)';
    nodes.title.textContent = filme.titulo;
    nodes.subtitle.textContent = '';
    document.getElementById('watch-now').textContent = filme.titulo;
    for (const control of document.querySelectorAll('[data-channel], .tuner__ch[data-slug]')) {
        control.classList.remove('is-active');
        if (control.matches('button')) control.setAttribute('aria-pressed', 'false');
    }
    showOverlay();
}

nodes.player.addEventListener('seeked', () => {
    if (state.currentChannel !== 'filme-solo' || movieSeekNative) return;
    const filmeId = String(state.currentItemId).replace('filme-', '');
    movieStreamOffset += nodes.player.currentTime;
    const wasPaused = nodes.player.paused;
    nodes.player.src = `/stream/filme/${filmeId}?t=${movieStreamOffset}`;
    nodes.player.load();
    nodes.player.addEventListener('loadedmetadata', () => {
        if (!wasPaused) nodes.player.play().catch(() => {});
    }, { once: true });
});

// Vibração tátil leve, se suportada (feedback de "brutalismo digital")
function tap() {
    if (navigator.vibrate) navigator.vibrate(8);
}

/* --- PLAYER HUD (Seção 4.1) --- */

const playerFrame = document.getElementById('player-container');
let volumeWasSet = false;
const programmeClock = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function updateNextProgramme(upcoming) {
    const scheduledTime = Number.isFinite(upcoming?.inicio)
        ? upcoming.inicio
        : Number.isFinite(upcoming?.em_segundos) ? Date.now() + upcoming.em_segundos * 1000 : null;

    nodes.nextGuide.hidden = scheduledTime === null || !upcoming?.titulo;
    document.getElementById('watch-next').hidden = nodes.nextGuide.hidden;
    document.getElementById('watch-upcoming').textContent = upcoming?.titulo || '';
    nodes.next.textContent = upcoming?.titulo || '';
    if (scheduledTime === null) {
        nodes.startTime.removeAttribute('datetime');
        nodes.startTime.textContent = '';
    } else {
        const start = new Date(scheduledTime);
        nodes.startTime.dateTime = start.toISOString();
        nodes.startTime.textContent = programmeClock.format(start);
        document.getElementById('watch-clock').textContent = nodes.startTime.textContent;
    }
}

function showOverlay() {
    playerFrame.classList.add('is-hud-visible');
    nodes.overlay.classList.add('is-visible');
    clearTimeout(state.hideTimer);
    state.hideTimer = setTimeout(() => {
        playerFrame.classList.remove('is-hud-visible');
        nodes.overlay.classList.remove('is-visible');
        nodes.audioStatus.hidden = true;
    }, 3500);
}

playerFrame.addEventListener('pointerdown', showOverlay, { passive: true });
playerFrame.addEventListener('pointermove', showOverlay, { passive: true });
playerFrame.addEventListener('focusin', showOverlay);
showOverlay();

/* --- FULLSCREEN (Seção 4.1) --- */

async function toggleFullscreen() {
    const container = document.getElementById('player-container');
    const video = nodes.player;

    try {
        if (!document.fullscreenElement && !document.webkitFullscreenElement) {
            if (container.requestFullscreen) {
                await container.requestFullscreen();
            } else if (video.webkitEnterFullscreen) {
                // Fallback específico iOS Safari
                video.webkitEnterFullscreen();
            }
        } else {
            if (document.exitFullscreen) {
                await document.exitFullscreen();
            }
        }
    } catch (err) {
        console.error('Erro ao alternar fullscreen:', err);
    }
}

const nativePip = window.CanalRetroAndroid;
const sleepScreen = document.getElementById('sono-screen');
const sleepScreenToggle = document.getElementById('sono-screen-toggle');
const backgroundAudio = document.getElementById('btn-background-audio');
let completedSleep = null;
if (nativePip) {
    nativePip.onmessage = event => {
        if (event.data === 'pip:unavailable') pipButton.hidden = true;
        if (event.data === 'audio:on' || event.data === 'audio:off') {
            const enabled = event.data === 'audio:on';
            backgroundAudio.hidden = false;
            backgroundAudio.setAttribute('aria-pressed', String(enabled));
            backgroundAudio.textContent = enabled ? 'Áudio com tela desligada · ativado' : 'Áudio com tela desligada';
        }
        if (event.data === 'audio:stopped') {
            nodes.player.muted = true;
            volumeWasSet = true;
            nodes.player.pause();
            backgroundAudio.setAttribute('aria-pressed', 'false');
            backgroundAudio.textContent = 'Áudio com tela desligada';
        }
        if (event.data === 'sleep:on' || event.data === 'sleep:off') {
            const enabled = event.data === 'sleep:on';
            sleepScreen.hidden = false;
            sleepScreenToggle.setAttribute('aria-pressed', String(enabled));
            sleepScreenToggle.textContent = enabled ? 'Apagar tela ao terminar · ativado' : 'Apagar tela ao terminar';
        }
    };
    sleepScreenToggle.onclick = () => nativePip.postMessage('sleep:toggle');
    backgroundAudio.onclick = () => {
        if (backgroundAudio.getAttribute('aria-pressed') === 'false') {
            volumeWasSet = true;
            nodes.player.muted = false;
            nodes.player.play().catch(() => {});
        }
        nativePip.postMessage('audio:toggle');
    };
}
const pipButton = document.getElementById('btn-pip');
pipButton.hidden = !nativePip && !document.pictureInPictureEnabled;
nativePip?.postMessage('status');

function updatePipAvailability() {
    const playing = !nodes.player.paused && !nodes.player.ended && nodes.player.readyState >= 2;
    pipButton.disabled = !playing;
    nativePip?.postMessage(playing ? 'ready' : 'idle');
}

for (const event of ['playing', 'pause', 'ended', 'emptied', 'error']) {
    nodes.player.addEventListener(event, updatePipAvailability);
}
updatePipAvailability();

pipButton.onclick = async () => {
    if (nativePip) {
        nativePip.postMessage('enter');
    } else {
        try {
            await nodes.player.requestPictureInPicture();
        } catch (error) {
            console.error('Não foi possível abrir a janela de vídeo', error);
        }
    }
};

let skipInFlight = false;

async function skipCurrentItem() {
    // Ignora cliques repetidos: sem isso, cada skip rápido dispara uma nova
    // request de stream antes da anterior ser encerrada no servidor, o que
    // acumula processos/streams pendurados e pode travar o player no celular.
    if (skipInFlight) return;
    skipInFlight = true;
    nodes.btnSkip.disabled = true;

    try {
        const res = await fetch('/api/skip', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ channel: state.currentChannel })
        });
        const result = await res.json();
        if (result.success) {
            console.log('Item skipped.');
            // Força uma resync para pegar o próximo item imediatamente
            await sync();
        } else {
            console.error('Falha ao pular item:', result.error);
        }
    } catch (e) {
        console.error('Erro ao chamar API de pular item:', e);
    } finally {
        // Cooldown de 1.5s antes de permitir outro skip
        setTimeout(() => {
            skipInFlight = false;
            nodes.btnSkip.disabled = false;
        }, 1500);
    }
}

nodes.btnFullscreen.addEventListener('click', () => { tap(); toggleFullscreen(); });
nodes.btnSkip.addEventListener('click', () => { tap(); skipCurrentItem(); });

/* --- MODO DORMIR --- */

let sonoCatalogoCache = null; // evita rebuscar toda vez que reabre na mesma sessão
let sonoSelecionados = []; // { tipo, id, titulo, key } — máximo 5, na ordem escolhida
const SONO_MAX_ITENS = 5;

const SONO_LISTAS_KEY = 'canalretro_sono_listas';
const SONO_SESSAO_KEY = 'canalretro_sono_sessao';
const sonoSlots = document.getElementById('sono-playlist-slots');
const sonoEditor = document.getElementById('sono-playlist-editor');
const sonoName = document.getElementById('sono-playlist-name');
const sonoRename = document.getElementById('sono-playlist-rename');
let sonoSlot = 0;
const sonoCarregar = document.getElementById('sono-playlist-load');
const sonoSalvar = document.getElementById('sono-playlist-save');
const sonoStatus = document.getElementById('sono-status');
const sonoSaved = document.getElementById('sono-saved');
const sonoQueueCount = document.getElementById('sono-queue-count');
const sonoTabs = document.querySelectorAll('[data-sono-view]');
let sonoView = 'series';
let sonoSessao = lerSonoLocal(SONO_SESSAO_KEY);
let podeRetomarSono = false;

function lerSonoLocal(key) {
    try {
        return JSON.parse(localStorage.getItem(key));
    } catch {
        return null;
    }
}

function listasSono() {
    const saved = lerSonoLocal(SONO_LISTAS_KEY);
    return Array.from({ length: 3 }, (_, i) => {
        const slot = saved?.[i];
        return {
            nome: typeof slot?.nome === 'string' ? slot.nome : `Lista ${i + 1}`,
            itens: Array.isArray(slot) ? slot : Array.isArray(slot?.itens) ? slot.itens : []
        };
    });
}

function atualizarListasSono(resetName = false) {
    const listas = listasSono();
    const current = listas[sonoSlot];
    if (resetName) sonoName.value = current.nome;
    sonoSlots.replaceChildren(...listas.map((slot, i) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('aria-pressed', String(i === sonoSlot));
        const title = document.createElement('strong');
        title.textContent = slot.nome;
        const detail = document.createElement('span');
        detail.textContent = slot.itens.length ? `${slot.itens.length}/${SONO_MAX_ITENS} títulos` : 'Vazia';
        button.append(title, detail);
        button.onclick = () => {
            sonoSlot = i;
            atualizarListasSono(true);
            sonoSlots.children[i].focus();
        };
        return button;
    }));
    sonoCarregar.disabled = current.itens.length === 0;
    sonoSalvar.disabled = sonoSelecionados.length === 0;
    sonoRename.hidden = current.itens.length === 0;
}

function salvarListaSono(substituirFila) {
    const listas = listasSono();
    const slot = listas[sonoSlot];
    slot.nome = sonoName.value.trim() || `Lista ${sonoSlot + 1}`;
    if (substituirFila) slot.itens = sonoSelecionados;
    try {
        localStorage.setItem(SONO_LISTAS_KEY, JSON.stringify(listas));
        sonoStatus.textContent = `“${slot.nome}” salva neste aparelho.`;
        atualizarListasSono(true);
    } catch {
        sonoStatus.textContent = 'O navegador não conseguiu salvar a lista.';
    }
}

sonoSalvar.onclick = () => salvarListaSono(true);
sonoEditor.onsubmit = event => {
    event.preventDefault();
    if (!sonoRename.hidden) salvarListaSono(false);
    else if (!sonoSalvar.disabled) salvarListaSono(true);
};
sonoCarregar.onclick = () => {
    sonoSelecionados = listasSono()[sonoSlot].itens.slice(0, SONO_MAX_ITENS);
    reaplicarSelecaoVisual();
    atualizarBarraSelecao();
    sonoStatus.textContent = 'Lista carregada.';
};

async function atualizarRetomadaSono() {
    const sessao = sonoSessao;
    if (!sessao) return;
    try {
        const response = await fetch('/api/canal/dormir/now');
        if (!response.ok) return;
        const atual = await response.json();
        if (sonoSessao === sessao) podeRetomarSono = atual.sessao === sessao;
    } catch {
        // Mantém o estado da última consulta bem-sucedida.
    }
}

function renderSonoCard() {
    const card = document.createElement('section');
    card.className = 'sono-hub-card';
    const title = document.createElement('strong');
    title.textContent = 'Modo Dormir';
    const action = document.createElement('button');
    action.type = 'button';
    action.textContent = 'Montar fila';
    action.onclick = () => window.toggleSonoPicker(true);
    card.append(title, action);
    if (podeRetomarSono) {
        card.classList.add('has-resume');
        const resume = document.createElement('button');
        resume.type = 'button';
        resume.className = 'sono-hub-card__resume';
        resume.textContent = 'Voltar a assistir';
        resume.onclick = async () => {
            await atualizarRetomadaSono();
            if (podeRetomarSono) await switchChannel('dormir');
            else loadChannels();
        };
        card.insertBefore(resume, action);
    }
    nodes.hubGrid.prepend(card);
}

function setSonoView(view) {
    sonoView = view;
    sonoTabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.sonoView === view)));
    sonoSaved.hidden = view !== 'listas';
    nodes.sonoGrid.hidden = view === 'listas';
    if (view === 'listas') atualizarListasSono(true);
    else void loadSonoCatalogo();
}

sonoTabs.forEach(tab => {
    tab.addEventListener('click', () => setSonoView(tab.dataset.sonoView));
});

window.toggleSonoPicker = function(open) {
    if (!open) {
        nodes.sonoPicker.close();
    } else if (!nodes.sonoPicker.open) {
        nodes.sheet.close();
        nodes.sonoPicker.showModal();
        atualizarBarraSelecao();
        setSonoView(sonoView);
    }
};

async function loadSonoCatalogo() {
    if (!sonoCatalogoCache) {
        nodes.sonoGrid.innerHTML = '<p class="sono-grid__loading">Carregando catálogo...</p>';
        try {
            const res = await fetch('/api/sono/catalogo');
            if (!res.ok) throw new Error(`Catálogo indisponível (HTTP ${res.status})`);
            sonoCatalogoCache = await res.json();
        } catch (e) {
            console.error('Falha ao carregar catálogo do modo dormir', e);
            nodes.sonoGrid.innerHTML = '<p class="sono-grid__loading">Falha ao carregar. Tenta de novo.</p>';
            sonoCatalogoCache = null;
            return;
        }
    }
    renderSonoCatalogo(sonoCatalogoCache);
}

function renderSonoCatalogo(data) {
    nodes.sonoGrid.replaceChildren();

    const movies = sonoView === 'filmes';
    const scrollPanel = nodes.sonoGrid.parentElement;
    scrollPanel.scrollTop = 0;
    const bySeries = new Map();
    for (const episode of data.episodios) {
        if (!bySeries.has(episode.slug_serie)) {
            bySeries.set(episode.slug_serie, { nome: episode.nome_serie, episodes: [] });
        }
        bySeries.get(episode.slug_serie).episodes.push(episode);
    }

    const search = document.createElement('input');
    search.type = 'search';
    search.placeholder = movies ? 'Buscar filme' : 'Buscar série ou episódio';
    search.setAttribute('aria-label', search.placeholder);
    const searchWrap = document.createElement('div');
    searchWrap.className = 'sono-search';
    searchWrap.append(search);
    const results = document.createElement('div');
    results.className = 'sono-results';
    nodes.sonoGrid.append(searchWrap, results);

    let activeSeries = null;
    let activeSeason = '';
    const normalize = text => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

    function heading(text) {
        const title = document.createElement('h3');
        title.className = 'sono-section__title';
        title.textContent = text;
        results.append(title);
    }

    function catalogButton(title, subtitle, action) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'sono-catalog-button';
        const name = document.createElement('strong');
        name.textContent = title;
        const detail = document.createElement('span');
        detail.textContent = subtitle;
        button.append(name, detail);
        button.onclick = action;
        return button;
    }

    function addItem(tipo, item, detail, selectedTitle) {
        const row = catalogButton(item.titulo, detail, () => toggleSonoSelecao(tipo, item.id, selectedTitle, row));
        row.classList.add('sono-episode-row');
        row.dataset.sonoKey = `${tipo}-${item.id}`;
        row.setAttribute('aria-pressed', 'false');
        results.append(row);
    }

    function episodeRow(episode) {
        const number = `T${String(episode.temporada).padStart(2, '0')} · E${String(episode.episodio).padStart(2, '0')}`;
        addItem('episodio', episode, activeSeries ? number : `${episode.nome_serie} · ${number}`,
            `${episode.nome_serie} · ${number}`);
    }

    function renderResults() {
        results.replaceChildren();
        const terms = normalize(search.value).trim().split(/\s+/).filter(Boolean);
        const matches = (...values) => terms.every(term => normalize(values.join(' ')).includes(term));
        if (activeSeries) {
            const back = document.createElement('button');
            back.type = 'button';
            back.className = 'sono-back';
            back.textContent = '‹ Todas as séries';
            back.onclick = () => {
                activeSeries = null;
                search.value = '';
                renderResults();
                scrollPanel.scrollTop = 0;
            };
            results.append(back);
        }

        if (activeSeries) {
            heading(activeSeries.nome);
            const seasons = [...new Set(activeSeries.episodes.map(ep => String(ep.temporada)))];
            if (seasons.length > 1) {
                const filter = document.createElement('div');
                filter.className = 'sono-seasons';
                filter.setAttribute('role', 'group');
                filter.setAttribute('aria-label', 'Temporadas');
                for (const season of ['', ...seasons]) {
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.textContent = season ? `Temp. ${season}` : 'Todas';
                    button.setAttribute('aria-pressed', String(activeSeason === season));
                    button.onclick = () => {
                        const offset = filter.scrollLeft;
                        activeSeason = season;
                        renderResults();
                        const next = results.querySelector('.sono-seasons');
                        next.scrollLeft = offset;
                        next.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
                    };
                    filter.append(button);
                }
                results.append(filter);
            }
        }

        if (!activeSeries && !movies) {
            const seriesGrid = document.createElement('div');
            seriesGrid.className = 'sono-catalog-grid';
            const series = [...bySeries].filter(([, item]) => matches(item.nome))
                .sort(([, a], [, b]) => a.nome.localeCompare(b.nome, 'pt-BR'));
            for (const [slug, item] of series) {
                const count = item.episodes.length;
                const button = catalogButton(item.nome, `${count} ${count === 1 ? 'episódio' : 'episódios'}`, () => {
                    activeSeries = item;
                    activeSeason = String(item.episodes[0].temporada);
                    search.value = '';
                    renderResults();
                    scrollPanel.scrollTop = 0;
                });
                const cover = document.createElement('span');
                cover.className = 'sono-series-cover';
                cover.setAttribute('aria-hidden', 'true');
                cover.textContent = item.nome.slice(0, 1);
                const image = document.createElement('img');
                image.alt = '';
                image.loading = 'lazy';
                image.src = `/poster/${encodeURIComponent(slug)}`;
                image.addEventListener('error', () => image.remove(), { once: true });
                cover.append(image);
                button.prepend(cover);
                seriesGrid.append(button);
            }
            if (series.length) results.append(seriesGrid);
            if (!terms.length && series.length) return;
        }

        const episodes = movies ? [] : (activeSeries?.episodes || data.episodios).filter(ep =>
            (!activeSeason || String(ep.temporada) === activeSeason) &&
            matches(ep.nome_serie, ep.titulo, `t${ep.temporada}e${ep.episodio}`,
                `s${String(ep.temporada).padStart(2, '0')}e${String(ep.episodio).padStart(2, '0')}`)
        );
        const films = movies ? data.filmes.filter(film => matches(film.titulo)) : [];
        if (episodes.length && !activeSeries) heading('Episódios');
        episodes.forEach(episodeRow);
        if (films.length) heading('Filmes');
        films.forEach(film => addItem('filme', film, 'Filme', film.titulo));
        if (!episodes.length && !films.length && !results.querySelector('.sono-catalog-grid')) {
            const empty = document.createElement('p');
            empty.className = 'sono-grid__loading';
            empty.textContent = 'Nenhum título encontrado.';
            results.append(empty);
        }
        reaplicarSelecaoVisual();
    }

    search.addEventListener('input', renderResults);
    renderResults();
}

function toggleSonoSelecao(tipo, id, titulo, el) {
    const key = `${tipo}-${id}`;
    const idx = sonoSelecionados.findIndex(s => s.key === key);

    if (idx !== -1) {
        sonoSelecionados.splice(idx, 1);
        el.classList.remove('is-selected');
    } else {
        if (sonoSelecionados.length >= SONO_MAX_ITENS) {
            sonoStatus.textContent = 'Limite de 5 títulos. Remova um para adicionar outro.';
            return;
        }
        sonoSelecionados.push({ tipo, id, titulo, key });
        el.classList.add('is-selected');
    }

    sonoStatus.textContent = '';
    tap();
    atualizarBarraSelecao();
    reaplicarSelecaoVisual();
}

function atualizarBarraSelecao() {
    const total = sonoSelecionados.length;
    sonoQueueCount.textContent = `Fila · ${total} de ${SONO_MAX_ITENS}`;

    nodes.sonoSelectionChips.replaceChildren(...sonoSelecionados.map(item => {
        const chip = document.createElement('span');
        chip.className = 'sono-chip';
        const title = document.createElement('span');
        title.textContent = item.titulo;
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'sono-chip__remove';
        remove.textContent = '×';
        remove.setAttribute('aria-label', `Remover ${item.titulo}`);
        remove.onclick = () => {
            sonoSelecionados = sonoSelecionados.filter(selected => selected.key !== item.key);
            atualizarBarraSelecao();
            reaplicarSelecaoVisual();
        };
        chip.append(title, remove);
        return chip;
    }));

    atualizarListasSono();
    nodes.btnSonoComecar.disabled = total === 0;

}

// Depois de um re-render do catálogo (busca, remoção de chip), reaplica o
// estado ".is-selected" nos elementos — o DOM é recriado mas a seleção não.
function reaplicarSelecaoVisual() {
    const selected = new Set(sonoSelecionados.map(item => item.key));
    nodes.sonoGrid.querySelectorAll('[data-sono-key]').forEach(row => {
        const active = selected.has(row.dataset.sonoKey);
        row.classList.toggle('is-selected', active);
        row.setAttribute('aria-pressed', String(active));
    });
}

async function iniciarSonoMultiplo() {
    if (sonoSelecionados.length === 0) return;
    tap();

    nodes.btnSonoComecar.disabled = true;
    try {
        const response = await fetch('/api/sono/iniciar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ itens: sonoSelecionados.map(({ tipo, id }) => ({ tipo, id })) })
        });
        const data = await response.json();
        if (!response.ok || !data.sessao) throw new Error(data.error || 'Não foi possível iniciar a sessão.');
        sonoSessao = data.sessao;
        podeRetomarSono = true;
        nodes.hubGrid.querySelector('.sono-hub-card')?.remove();
        renderSonoCard();
        try {
            localStorage.setItem(SONO_SESSAO_KEY, JSON.stringify(sonoSessao));
        } catch {
            // A reprodução ainda funciona nesta página.
        }
        window.toggleSonoPicker(false);
        if (state.currentChannel === 'dormir') state.currentItemId = null;
        nodes.playerOffair.classList.remove('is-visible');
        switchChannel('dormir');
    } catch (e) {
        sonoStatus.textContent = e.message || 'Não foi possível iniciar a sessão.';
        nodes.btnSonoComecar.disabled = false;
    }
}

nodes.btnSonoComecar.addEventListener('click', iniciarSonoMultiplo);

nodes.btnSono.addEventListener('click', () => { tap(); window.toggleSonoPicker(true); });

for (const dialog of [nodes.sheet, nodes.sonoPicker, nodes.moviePicker]) {
    dialog.querySelector('.modal-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
        if (event.target === dialog) dialog.close();
    });
}
document.getElementById('btn-channels').addEventListener('click', () => window.toggleChannels());
document.getElementById('btn-fullscreen-channels').addEventListener('click', () => window.toggleChannels());

// Mantém os modais no contexto visível do player quando ele ocupa a tela.
document.addEventListener('fullscreenchange', () => {
    showOverlay();
    const host = document.fullscreenElement || document.body;
    for (const dialog of [nodes.sheet, nodes.sonoPicker]) {
        if (dialog.parentElement !== host) {
            dialog.close();
            host.append(dialog);
        }
    }
});
nodes.btnOffairEscolher.addEventListener('click', () => { tap(); window.toggleSonoPicker(true); });
nodes.btnOffairRetro.addEventListener('click', () => { tap(); switchChannel('retro'); });

/* --- GESTOS (Seção 4.2) --- */

let touchStartX = 0, touchStartY = 0;
const SWIPE_THRESHOLD_X = 60;
const SWIPE_MAX_Y = 40;

const playerContainer = document.getElementById('player-container');

playerContainer.addEventListener('touchstart', (e) => {
    touchStartX = e.changedTouches[0].clientX;
    touchStartY = e.changedTouches[0].clientY;
}, { passive: true });

playerContainer.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;

    if (Math.abs(dx) > SWIPE_THRESHOLD_X && Math.abs(dy) < SWIPE_MAX_Y) {
        // Implementar navegação se necessário
    }
}, { passive: true });

/* --- NAVEGAÇÃO E UI --- */

window.toggleChannels = function() {
    if (nodes.sheet.open) nodes.sheet.close();
    else nodes.sheet.showModal();
};

// Tocar no título abre a sheet de canais (único acionador no mobile)
nodes.title.addEventListener('click', () => {
    tap();
    window.toggleChannels();
});

/* --- API & SYNC --- */

async function loadChannels() {
    try {
        const res = await fetch('/api/canais');
        const channels = await res.json();

        renderChannels(channels);
        remote.refreshChannels(channels);
        const visible = podeRetomarSono;
        await atualizarRetomadaSono();
        if (visible !== podeRetomarSono) {
            nodes.hubGrid.querySelector('.sono-hub-card')?.remove();
            renderSonoCard();
        }
    } catch (e) {
        console.error('Falha ao carregar canais', e);
    }
}

function renderChannels(channels) {
    nodes.channelList.innerHTML = '';
    nodes.hubGrid.innerHTML = '';
    nodes.tunerTrack.innerHTML = '';

    channels.forEach((c, idx) => {
        const isActive = state.currentChannel === c.slug;
        const chNumber = String(idx + 1).padStart(2, '0');

        // --- Item na Bottom Sheet (com barras de sinal decorativas) ---
        const li = document.createElement('li');
        li.dataset.channel = c.slug;
        li.className = `channel-item ${isActive ? 'is-active' : ''}`;
        li.onclick = () => { tap(); switchChannel(c.slug); };
        li.innerHTML = `
            <div class="status-dot"></div>
            <span>${c.nome}</span>
            <div class="signal-bars"><span></span><span></span><span></span><span></span></div>
        `;
        nodes.channelList.appendChild(li);

        const card = document.createElement('button');
        card.type = 'button';
        card.className = `hub-card${isActive ? ' is-active' : ''}`;
        card.dataset.channel = c.slug;
        card.setAttribute('aria-pressed', String(isActive));
        card.onclick = () => { tap(); switchChannel(c.slug); };

        const cover = document.createElement('span');
        cover.className = 'hub-card-image-container';
        const initials = document.createElement('span');
        initials.className = 'hub-card-placeholder';
        initials.setAttribute('aria-hidden', 'true');
        initials.textContent = c.nome.trim().split(/\s+/).slice(0, 2)
            .map(word => Array.from(word)[0]).join('').toLocaleUpperCase('pt-BR');
        cover.appendChild(initials);

        if (c.poster) {
            const image = document.createElement('img');
            image.alt = '';
            image.loading = 'lazy';
            image.decoding = 'async';
            image.addEventListener('error', () => image.remove(), { once: true });
            image.src = c.poster;
            cover.appendChild(image);
        }

        if (c.type === 'retro' || c.type === 'live') {
            const badge = document.createElement('span');
            badge.className = 'badge';
            badge.textContent = '● AO VIVO';
            cover.appendChild(badge);
        }

        const title = document.createElement('span');
        title.className = 'hub-card-title';
        title.textContent = c.nome;
        card.append(cover, title);
        nodes.hubGrid.appendChild(card);

        // --- Botão no Dial Sintonizador (elemento-assinatura) ---
        const tunerBtn = document.createElement('button');
        tunerBtn.type = 'button';
        tunerBtn.className = `tuner__ch ${isActive ? 'is-active' : ''}`;
        tunerBtn.dataset.slug = c.slug;
        tunerBtn.innerHTML = `
            <span class="tuner__num">${chNumber}</span>
            <span class="tuner__name">${c.nome}</span>
        `;
        tunerBtn.onclick = () => { tap(); switchChannel(c.slug); };
        nodes.tunerTrack.appendChild(tunerBtn);

        if (isActive) {
            tunerBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        }
    });
    renderSonoCard();
}

let syncErrorStreak = 0;

async function sync() {
    // A reprodução sob demanda é controlada pelo próprio elemento de vídeo;
    // o polling dos canais não deve corrigir posição nem retomar o filme.
    if (state.currentChannel === 'filme-solo') return;
    if (remoteControllerActive) return;
    const channel = state.currentChannel;
    const url = channel === 'retro' ? '/api/now' : `/api/canal/${encodeURIComponent(channel)}/now`;
    try {
        const res = await fetch(url);
        const data = await res.json();

        if (remoteControllerActive || channel !== state.currentChannel) return;
        if (data.error) {
            updateNextProgramme(null);
            // Modo dormir terminando é sempre um erro "de verdade" (sem
            // continuação por design) — mostra na hora. Pros outros canais,
            // um único poll vazio pode só ser uma corrida momentânea logo
            // após um skip (a fila ainda sendo preenchida) — dá mais uma
            // chance rápida antes de assumir que o canal está mesmo sem
            // conteúdo, pra não piscar o aviso de erro à toa.
            if (state.currentChannel !== 'dormir' && syncErrorStreak === 0) {
                syncErrorStreak++;
                setTimeout(sync, 1000);
                return;
            }

            if (nodes.player.currentSrc) {
                nodes.player.pause();
                nodes.player.removeAttribute('src');
                nodes.player.load();
            }
            state.currentItemId = null;

            if (state.currentChannel === 'dormir') {
                if (sonoSessao && data.sessaoEncerrada === sonoSessao && completedSleep !== sonoSessao) {
                    completedSleep = sonoSessao;
                    nativePip?.postMessage('sleep:finished');
                }
                if (podeRetomarSono) {
                    podeRetomarSono = false;
                    void loadChannels();
                }
                setOffairMessage('SINAL ENCERRADO', 'Boa noite.', true);
            } else {
                setOffairMessage('CANAL INDISPONÍVEL', 'Sem conteúdo neste canal no momento.', false);
            }
            nativePip?.postMessage('audio:finished');
            nodes.playerOffair.classList.add('is-visible');
            return;
        }

        syncErrorStreak = 0;
        updateNextProgramme(data.proximo_programa);
        if (!nodes.player.error) nodes.playerOffair.classList.remove('is-visible');

        const isTranscoded = data.caminho.includes('?t=');

        if (data.item_id !== state.currentItemId || nodes.player.error) {
            state.currentItemId = data.item_id;

            // Libera o buffer de decodificação do vídeo anterior antes de
            // trocar a fonte. Sem isso, trocas rápidas de src (skip repetido)
            // deixam o navegador mobile acumulando buffers antigos até travar.
            nodes.player.pause();
            nodes.player.removeAttribute('src');
            nodes.player.load();

            nodes.player.src = data.caminho;

            if (!isTranscoded) {
                nodes.player.currentTime = data.seek_segundos;
            }

            nodes.player.play().catch(() => {});
            updateUI(data);
        } else {
            // Sincronia leve
            if (isTranscoded) {
                // Para transcodificação, o currentTime do player é relativo ao início do stream enviado
                // Não fazemos busca automática pois quebraria o pipe do FFmpeg
            } else {
                if (Math.abs(nodes.player.currentTime - data.seek_segundos) > 2) {
                    nodes.player.currentTime = data.seek_segundos;
                }
            }
        }
    } catch (e) {
        console.error('Sync failed', e);
    }
}

function setOffairMessage(titulo, subtitulo, mostrarEscolherOutro) {
    document.getElementById('watch-now').textContent = subtitulo;
    nodes.playerOffairTitle.innerHTML = `${titulo}<span class="cursor-blink" aria-hidden="true">_</span>`;
    nodes.playerOffairSubtitle.innerText = subtitulo;
    nodes.btnOffairEscolher.style.display = mostrarEscolherOutro ? '' : 'none';
    nodes.btnOffairRetro.style.display = mostrarEscolherOutro ? 'none' : '';
}

function updateUI(data) {
    if (state.currentChannel === 'retro' || state.currentChannel === 'filmes') {
        const faixa = data.faixa_atual;
        let badgeColorVar = '--fg';

        switch (faixa) {
            case 'manhã':
                badgeColorVar = '--yellow-b';
                break;
            case 'tarde':
                badgeColorVar = '--aqua-b';
                break;
            case 'noite':
                badgeColorVar = '--blue-b';
                break;
            case 'madrugada':
                badgeColorVar = '--purple';
                break;
            default:
                badgeColorVar = '--gray';
        }

        nodes.badge.innerText = faixa ? faixa.toUpperCase() : '';
        nodes.badge.style.backgroundColor = faixa ? `var(${badgeColorVar})` : '';

        if (data.tipo === 'episodio_parte') {
            nodes.title.innerText = data.serie?.nome || 'Canal Retro';
            nodes.subtitle.innerText = `T${data.episodio.temporada} E${data.episodio.numero} - ${data.episodio.titulo}`;
        } else if (data.tipo === 'filme') {
            nodes.title.innerText = data.serie?.nome || 'Filme';
            nodes.subtitle.innerText = 'Filme';
        } else {
            nodes.title.innerText = 'Intervalo';
            nodes.subtitle.innerText = data.tipo.charAt(0).toUpperCase() + data.tipo.slice(1);
        }

    } else if (state.currentChannel === 'dormir') {
        nodes.badge.innerText = 'DORMIR';
        nodes.badge.style.backgroundColor = 'var(--purple)';
        nodes.title.innerText = data.serie?.nome || 'Modo Dormir';
        nodes.subtitle.innerText = '';

    } else {
        nodes.badge.innerText = '';
        nodes.badge.style.backgroundColor = '';

        nodes.title.innerText = data.serie.nome;
        nodes.subtitle.innerText = `T${data.episodio.temporada} E${data.episodio.numero} - ${data.episodio.titulo}`;
    }

    document.getElementById('watch-now').textContent = nodes.subtitle.textContent
        ? `${nodes.title.textContent} · ${nodes.subtitle.textContent}`
        : nodes.title.textContent;
    if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
            title: nodes.title.innerText || 'CanalRetro',
            artist: nodes.subtitle.innerText || 'CanalRetro'
        });
    }

    showOverlay();
}

async function switchChannel(slug) {
    nodes.sheet.close();
    if (state.currentChannel === slug && state.currentItemId) return;

    // Esconde na hora, não espera o próximo sync() bem-sucedido — sem isso,
    // trocar de canal saindo do Modo Dormir podia deixar a tela "sinal
    // encerrado" visível por até 1s a mais enquanto o novo canal carregava.
    nodes.playerOffair.classList.remove('is-visible');
    syncErrorStreak = 0;

    state.currentChannel = slug;
    playerFrame.classList.remove('is-movie-mode');
    nodes.player.controls = false;
    for (const control of document.querySelectorAll('[data-channel], .tuner__ch[data-slug]')) {
        const active = (control.dataset.channel || control.dataset.slug) === slug;
        control.classList.toggle('is-active', active);
        if (control.matches('button')) control.setAttribute('aria-pressed', String(active));
    }
    state.currentItemId = null;
    updateNextProgramme(null);

    if (slug !== 'dormir') {
        try {
            localStorage.setItem(LOCALSTORAGE_ULTIMO_CANAL, slug);
        } catch (e) {
            // localStorage indisponível (modo privado, etc.) — sem problema,
            // só não lembra da próxima vez.
        }
    }

    await sync();
}

window.switchChannel = switchChannel;

/* --- CONTROLE REMOTO --- */
let remoteControllerActive = false;
let remoteMuted = null;
let remoteMediaVersion = 0;
let videoWaiting = true;
nodes.player.addEventListener('loadstart', () => { remoteMediaVersion++; videoWaiting = true; });
nodes.player.addEventListener('waiting', () => { videoWaiting = true; });
nodes.player.addEventListener('playing', () => { videoWaiting = false; });
nodes.player.addEventListener('volumechange', () => {
    if (remoteMuted !== null && !nodes.player.muted) nodes.player.muted = true;
});

const remote = installRemote({
    player: nodes.player,
    snapshot() {
        const player = nodes.player;
        const source = player.currentSrc ? new URL(player.currentSrc) : null;
        return {
            source: source?.origin === location.origin ? source.pathname : '',
            channel: nodes.tunerTrack.querySelector('.is-active .tuner__name')?.textContent?.slice(0, 100) || '',
            title: document.getElementById('watch-now').textContent.slice(0, 180),
            next: nodes.next.textContent.slice(0, 180),
            clock: nodes.startTime.textContent,
            position: Math.max(0, Number(source?.searchParams.get('t') || 0) + player.currentTime),
            volume: player.volume,
            playing: !videoWaiting && !player.paused && !player.ended && player.readyState >= 2,
            version: remoteMediaVersion,
        };
    },
    step: stepChannel,
    select(slug) {
        if ([...nodes.tunerTrack.querySelectorAll('[data-slug]')].some(channel => channel.dataset.slug === slug)) {
            void switchChannel(slug);
        }
    },
    skip: skipCurrentItem,
    onController(active) {
        remoteControllerActive = active;
        state.currentItemId = null;
        if (active) {
            nodes.player.pause();
            nodes.player.removeAttribute('src');
            nodes.player.load();
        } else void sync();
    },
    onPrivateAudio(active) {
        if (active && remoteMuted === null) {
            remoteMuted = nodes.player.muted;
            nodes.player.muted = true;
        } else if (!active && remoteMuted !== null) {
            const wasMuted = remoteMuted;
            remoteMuted = null;
            nodes.player.muted = wasMuted;
        }
    }
});

document.getElementById('watch-sleep').onclick = () => window.toggleSonoPicker(true);

/* --- INIT --- */

nodes.player.addEventListener('error', () => {
    if (!nodes.player.getAttribute('src')) return;
    setOffairMessage('FALHA NO VÍDEO', 'Tentando reconectar ao canal…', false);
    nodes.playerOffair.classList.add('is-visible');
});
nodes.player.addEventListener('playing', () => nodes.playerOffair.classList.remove('is-visible'));

loadChannels();
sync();
setInterval(sync, 5000);

// Comando de "próxima faixa" do fone/fronte de bloqueio pula o item atual —
// mesmo botão do "PULAR" na tela. De propósito NÃO implementamos
// 'previoustrack': é uma transmissão pseudo-ao-vivo, não existe "voltar".
// Deixar o handler ausente faz o sistema esconder ou desabilitar esse botão
// nos controles, em vez de mostrar um botão que não faz nada.
if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('nexttrack', () => {
        skipCurrentItem();
    });
}

// Unmute on first click
document.body.addEventListener('click', () => {
    if (nodes.player.muted && !volumeWasSet) {
        nodes.player.muted = false;
        nodes.player.play().catch(error => {
            if (error.name !== 'AbortError') console.error('Falha ao iniciar o vídeo', error);
        });
    }
}, { once: true });

function showAudioLevel() {
    nodes.audioStatus.textContent = nodes.player.muted ? 'Sem som' : `Volume ${Math.round(nodes.player.volume * 100)}%`;
    nodes.audioStatus.hidden = false;
    showOverlay();
}

function stepChannel(direction) {
    const channels = [...nodes.tunerTrack.querySelectorAll('[data-slug]')].map(button => button.dataset.slug);
    if (!channels.length) return;
    const active = channels.indexOf(state.currentChannel);
    const next = active < 0 ? (direction > 0 ? 0 : channels.length - 1) : (active + direction + channels.length) % channels.length;
    void switchChannel(channels[next]);
}

document.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing ||
        event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]') ||
        nodes.sheet.open || nodes.sonoPicker.open || nodes.moviePicker.open) return;

    const key = event.key.toLowerCase();
    if (event.shiftKey && key !== 'n') return;
    switch (key) {
        case 'n':
            if (!event.shiftKey || event.repeat) return;
            void skipCurrentItem();
            break;
        case 'arrowup':
        case 'arrowdown':
            volumeWasSet = true;
            nodes.player.volume = Math.min(1, Math.max(0, nodes.player.volume + (key === 'arrowup' ? .1 : -.1)));
            nodes.player.muted = nodes.player.volume === 0;
            showAudioLevel();
            break;
        case 'arrowleft':
        case 'arrowright':
            if (event.repeat) return;
            stepChannel(key === 'arrowright' ? 1 : -1);
            break;
        case 'm':
            if (event.repeat) return;
            volumeWasSet = true;
            nodes.player.muted = !nodes.player.muted;
            showAudioLevel();
            break;
        case 'f':
            if (event.repeat) return;
            void toggleFullscreen();
            break;
        case 'p':
            if (event.repeat || pipButton.hidden || pipButton.disabled) return;
            pipButton.click();
            break;
        case 'c':
            if (event.repeat) return;
            window.toggleChannels();
            break;
        default:
            return;
    }
    event.preventDefault();
});

// Pausar poll quando aba não está visível (MELHORIA RECOMENDADA)
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
        sync();
        if (sonoSessao) loadChannels();
    }
});

