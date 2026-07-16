/**
 * CanalRetro - Frontend Engine
 * Refatoração Visual — Retro-Tech / 90s Cyberpunk
 *
 * NÚCLEO INTOCÁVEL: sync(), skipCurrentItem(), toggleFullscreen(),
 * switchChannel() e os endpoints da API seguem exatamente como antes.
 * As únicas adições são de UI (dial sintonizador + barras de sinal na sheet).
 */

const state = {
    currentChannel: 'retro',
    currentItemId: null,
    isHubOpen: false,
    isSheetOpen: false,
    hideTimer: null
};

// Elementos DOM
const nodes = {
    player: document.getElementById('player'),
    overlay: document.getElementById('info-overlay'),
    title: document.getElementById('info-title'),
    subtitle: document.getElementById('info-subtitle'),
    next: document.getElementById('info-next'),
    badge: document.getElementById('info-badge'),
    btnSkip: document.getElementById('btn-skip'),
    hub: document.getElementById('hub-overlay'),
    sheet: document.getElementById('channels-sheet'),
    scrim: document.getElementById('sheet-scrim'),
    channelList: document.getElementById('channel-list'),
    hubGrid: document.getElementById('hub-grid'),
    tunerTrack: document.getElementById('tuner-track'),
    btnFullscreen: document.getElementById('btn-fullscreen'),
    navItems: document.querySelectorAll('.nav-item')
};

// Vibração tátil leve, se suportada (feedback de "brutalismo digital")
function tap() {
    if (navigator.vibrate) navigator.vibrate(8);
}

/* --- PLAYER HUD (Seção 4.1) --- */

function showOverlay() {
    nodes.overlay.classList.add('is-visible');
    clearTimeout(state.hideTimer);
    state.hideTimer = setTimeout(() => {
        nodes.overlay.classList.remove('is-visible');
    }, 3000);
}

// Interação no player para mostrar HUD
document.getElementById('player-container').addEventListener('touchstart', showOverlay, { passive: true });
document.getElementById('player-container').addEventListener('mousemove', showOverlay, { passive: true });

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
            // Tentativa de lock de orientação
            if (screen.orientation && screen.orientation.lock) {
                await screen.orientation.lock('landscape').catch(() => {});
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

async function skipCurrentItem() {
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
            sync();
        } else {
            console.error('Falha ao pular item:', result.error);
        }
    } catch (e) {
        console.error('Erro ao chamar API de pular item:', e);
    }
}

nodes.btnFullscreen.addEventListener('click', () => { tap(); toggleFullscreen(); });
nodes.btnSkip.addEventListener('click', () => { tap(); skipCurrentItem(); });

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
    state.isSheetOpen = !state.isSheetOpen;
    nodes.sheet.classList.toggle('is-open', state.isSheetOpen);
    nodes.scrim.classList.toggle('is-visible', state.isSheetOpen);

    updateNavState('nav-list');
};

window.toggleHub = function() {
    nodes.hub.scrollTo({ top: 0, behavior: 'smooth' });
    updateNavState('nav-hub');
};

window.showLive = function() {
    state.isSheetOpen = false;
    nodes.sheet.classList.remove('is-open');
    nodes.scrim.classList.remove('is-visible');

    updateNavState('nav-live');
};

function updateNavState(activeId) {
    nodes.navItems.forEach(nav => {
        nav.classList.toggle('is-active', nav.id === activeId);
    });
}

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
        li.className = `channel-item ${isActive ? 'is-active' : ''}`;
        li.onclick = () => { tap(); switchChannel(c.slug); };
        li.innerHTML = `
            <div class="status-dot"></div>
            <span>${c.nome}</span>
            <div class="signal-bars"><span></span><span></span><span></span><span></span></div>
        `;
        nodes.channelList.appendChild(li);

        // --- Card no Hub (prateleira de posters) ---
        const card = document.createElement('div');
        card.className = `hub-card ${c.slug === 'retro' ? 'is-retro' : ''}`;
        card.onclick = () => { tap(); switchChannel(c.slug); };
        const poster = c.poster || `https://placehold.co/200x300/3c3836/ebdbb2?text=${c.nome}`;

        let badgeHtml = '';
        if (c.slug === 'retro' || c.type === 'live') {
            badgeHtml = '<div class="badge">● AO VIVO</div>';
        }

        card.innerHTML = `
            <div class="hub-card-image-container">
                <img src="${poster}" loading="lazy" decoding="async">
                ${badgeHtml}
            </div>
            <div class="hub-card-info">
                <h3>${c.nome}</h3>
            </div>
        `;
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
}

async function sync() {
    const url = state.currentChannel === 'retro' ? '/api/now' : `/api/canal/${state.currentChannel}/now`;
    try {
        const res = await fetch(url);
        const data = await res.json();

        if (data.error) return;

        const isTranscoded = data.caminho.includes('?t=');

        if (data.item_id !== state.currentItemId) {
            state.currentItemId = data.item_id;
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

function updateUI(data) {
    if (state.currentChannel === 'retro') {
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
        } else {
            nodes.title.innerText = 'Intervalo';
            nodes.subtitle.innerText = data.tipo.charAt(0).toUpperCase() + data.tipo.slice(1);
        }
        nodes.next.innerText = data.proximo ? `A seguir: ${data.proximo.nome}` : '';

    } else {
        nodes.badge.innerText = '';
        nodes.badge.style.backgroundColor = '';

        nodes.title.innerText = data.serie.nome;
        nodes.subtitle.innerText = `T${data.episodio.temporada} E${data.episodio.numero} - ${data.episodio.titulo}`;
        nodes.next.innerText = '';
    }
    showOverlay();
}

async function switchChannel(slug) {
    if (state.currentChannel === slug && state.currentItemId) return;

    const container = document.getElementById('player-container');

    // Inicia animação CRT Power Off
    container.classList.remove('is-switching-in');
    container.classList.add('is-switching-out');

    // Aguarda o fim da animação de saída (ou fallback de timeout)
    await new Promise(resolve => {
        container.addEventListener('animationend', resolve, { once: true });
        setTimeout(resolve, 300); // Fallback caso animationend falhe
    });

    state.currentChannel = slug;
    state.currentItemId = null;

    showLive();
    await sync();

    // Inicia animação CRT Power On
    container.classList.remove('is-switching-out');
    container.classList.add('is-switching-in');

    container.addEventListener('animationend', () => {
        container.classList.remove('is-switching-in');
    }, { once: true });

    // Recarrega canais para atualizar o estado ativo na lista, hub e dial
    loadChannels();
}

window.switchChannel = switchChannel;

/* --- INIT --- */

loadChannels();
sync();
setInterval(sync, 5000);

// Unmute on first click
document.body.addEventListener('click', () => {
    if (nodes.player.muted) {
        nodes.player.muted = false;
        nodes.player.play();
    }
}, { once: true });

// Pausar poll quando aba não está visível (MELHORIA RECOMENDADA)
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) sync();
});
