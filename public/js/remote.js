export function installRemote({ player, snapshot, step, select, skip, onController, onPrivateAudio }) {
    const get = id => document.getElementById(id);
    const dialog = get('remote-dialog');
    const tv = get('remote-tv');
    const phone = get('remote-phone');
    const form = get('remote-form');
    const controls = get('remote-controls');
    const audio = get('remote-audio');
    const status = get('remote-status');
    const usePhone = get('remote-sound-phone');
    const usePC = get('remote-sound-pc');
    const offset = get('remote-offset');
    let socket;
    let role;
    let section;
    let linked = false;
    let audioKey;
    let latest;
    let phoneAudio = false;
    let audioVersion = -1;
    let audioStart = 0;
    let audioOpened = 0;
    let codeExpiry = 0;
    let requested = false;
    let message = '';
    let endedByUser = false;

    function send(payload) {
        if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
    }

    function showStatus(text) {
        message = text;
        status.textContent = text;
    }

    function render() {
        tv.hidden = section !== 'tv';
        phone.hidden = section !== 'phone';
        form.hidden = linked || requested;
        controls.disabled = !linked;
        get('remote-confirm').hidden = !requested || role !== 'tv';
        get('remote-disconnect').hidden = !codeExpiry && !linked && !requested;
        get('remote-generate').hidden = role === 'tv' && Boolean(codeExpiry || linked);
        get('remote-code').hidden = !codeExpiry || linked;
        get('remote-code-expiry').hidden = !codeExpiry || linked;
        usePhone.disabled = !latest?.playing || !latest.source;
        usePhone.setAttribute('aria-pressed', String(phoneAudio));
        usePC.setAttribute('aria-pressed', String(!phoneAudio));
        get('remote-audio-options').hidden = !phoneAudio;
        get('tv-paired').hidden = role !== 'tv' || !linked;
        status.textContent = message;
    }

    function stopAudioSource() {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        audioVersion = -1;
    }

    function setAudioRoute(on) {
        if (role !== 'phone') return;
        phoneAudio = on;
        if (on) syncAudio(true);
        else {
            send({ type: 'audio', enabled: false, version: 0 });
            stopAudioSource();
            showStatus('Som na TV.');
        }
        render();
    }

    function syncAudio(force = false) {
        if (!phoneAudio) return;
        if (!latest?.playing || !latest.source) {
            if (audioVersion !== -1) stopAudioSource();
            return;
        }

        const target = Math.max(0, latest.position + (performance.now() - latest.received) / 1000 + Number(offset.value));
        const drift = target - (audioStart + audio.currentTime);
        const changed = audioVersion !== latest.version;
        if (force || changed || Math.abs(drift) > 2.5 && performance.now() - audioOpened > 8000) {
            if (audioVersion !== -1) send({ type: 'audio', enabled: false, version: audioVersion });
            audioVersion = latest.version;
            audioStart = target;
            audioOpened = performance.now();
            audio.src = `${latest.source}?t=${target.toFixed(3)}&audio=${encodeURIComponent(audioKey)}`;
            audio.playbackRate = 1;
            showStatus('Conectando o áudio…');
            const source = audio.src;
            audio.play().catch(error => {
                if (!phoneAudio || audio.src !== source || error.name === 'AbortError') return;
                setAudioRoute(false);
                showStatus('Toque em Celular para tentar ouvir novamente.');
            });
        } else if (!audio.paused) {
            audio.playbackRate = Math.abs(drift) < .3 ? 1 : drift > 0 ? 1.045 : .955;
        }
    }

    audio.addEventListener('playing', () => {
        if (!phoneAudio || audioVersion !== latest?.version) return;
        send({ type: 'audio', enabled: true, version: audioVersion });
        showStatus('Áudio no celular. A imagem continua na TV.');
    });
    for (const event of ['waiting', 'ended', 'error']) {
        audio.addEventListener(event, () => {
            if (!phoneAudio || audioVersion < 0) return;
            send({ type: 'audio', enabled: false, version: audioVersion });
            if (event === 'error') {
                const source = audio.src;
                setTimeout(() => {
                    if (!phoneAudio || audio.src !== source || !audio.error) return;
                    setAudioRoute(false);
                    showStatus('O áudio do celular falhou. O som voltou para a TV.');
                }, 500);
            }
        });
    }

    function reset(reason = '') {
        if (role === 'tv') onPrivateAudio(false);
        if (role === 'phone' && linked) {
            phoneAudio = false;
            stopAudioSource();
            onController(false);
        }
        linked = false;
        requested = false;
        codeExpiry = 0;
        latest = null;
        role = null;
        showStatus(reason);
        render();
    }

    function apply(message) {
        switch (message.type) {
            case 'code':
                codeExpiry = message.expires;
                get('remote-code').textContent = message.code;
                showStatus('Digite este código no celular.');
                break;
            case 'waiting':
                requested = true;
                showStatus('Confirme a conexão na TV.');
                break;
            case 'request':
                requested = true;
                showStatus('Um celular pediu para controlar esta TV.');
                if (!dialog.open) openPanel('tv');
                break;
            case 'linked':
                codeExpiry = 0;
                linked = true;
                requested = false;
                audioKey = message.audioKey;
                showStatus(role === 'tv' ? 'Controle conectado.' : 'Conectado à TV.');
                if (role === 'phone') onController(true);
                else sendState();
                break;
            case 'closed':
                reset(message.reason);
                return;
            case 'error':
                showStatus(message.reason);
                break;
            case 'state':
                latest = { ...message, received: performance.now() };
                get('remote-current').textContent = message.channel || 'TV';
                get('remote-title').textContent = message.title || '';
                get('remote-upcoming').textContent = [message.clock, message.next].filter(Boolean).join(' · ');
                syncAudio();
                break;
            case 'command': {
                const data = message.command;
                if (data.action === 'step') step(data.direction);
                else if (data.action === 'select') select(data.channel);
                else if (data.action === 'skip') skip();
                else if (data.action === 'volume') player.volume = data.volume;
                break;
            }
            case 'audio':
                if (role === 'tv') onPrivateAudio(message.enabled);
                break;
        }
        render();
    }

    function connect(action, newRole) {
        if (socket?.readyState === WebSocket.CONNECTING) return;
        role = newRole;
        endedByUser = false;
        if (socket?.readyState === WebSocket.OPEN) send(action);
        else {
            const url = new URL('/api/controle', location.href);
            url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
            const connection = new WebSocket(url);
            socket = connection;
            connection.addEventListener('open', () => {
                if (socket === connection) send(action);
            });
            connection.addEventListener('message', event => {
                if (socket === connection) apply(JSON.parse(event.data));
            });
            connection.addEventListener('close', () => {
                if (socket === connection) reset(endedByUser ? 'Controle desconectado.' : 'Conexão encerrada. Pareie de novo para usar o controle.');
            });
        }
    }

    function openPanel(which) {
        if (role && role !== which && (linked || requested || codeExpiry)) {
            section = role;
        } else section = which;
        const host = document.fullscreenElement || document.body;
        if (dialog.parentElement !== host) host.append(dialog);
        if (!dialog.open) dialog.showModal();
        render();
    }

    function sendState() {
        if (linked && role === 'tv') send({ type: 'state', ...snapshot() });
    }

    const remoteCommands = [
        ['remote-prev', { action: 'step', direction: -1 }],
        ['remote-next', { action: 'step', direction: 1 }],
        ['remote-skip', { action: 'skip' }],
    ];
    for (const [id, command] of remoteCommands) get(id).onclick = () => send({ type: 'command', command });
    get('remote-channel').onchange = event => {
        const channel = event.target.value;
        if (channel) send({ type: 'command', command: { action: 'select', channel } });
        event.target.value = '';
    };
    get('remote-volume').oninput = event => {
        const volume = Number(event.target.value) / 100;
        if (phoneAudio) audio.volume = volume;
        else send({ type: 'command', command: { action: 'volume', volume } });
    };
    offset.oninput = () => {
        get('remote-offset-value').textContent = `${Number(offset.value).toFixed(1)} s`;
    };
    offset.onchange = () => syncAudio(true);
    get('remote-generate').onclick = () => connect({ type: 'host' }, 'tv');
    get('remote-confirm').onclick = () => send({ type: 'confirm' });
    get('remote-disconnect').onclick = () => {
        endedByUser = true;
        send({ type: 'disconnect' });
        socket?.close();
        reset('Controle desconectado.');
    };
    get('remote-close').onclick = () => dialog.close();
    dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
    get('btn-pair-tv').onclick = () => openPanel('tv');
    get('btn-remote').onclick = () => openPanel('phone');
    get('tv-paired').onclick = () => openPanel('tv');
    get('btn-tv-mode').onclick = () => {
        const active = document.documentElement.classList.toggle('tv-mode');
        get('btn-tv-mode').setAttribute('aria-pressed', String(active));
        get('btn-tv-mode').textContent = active ? 'Sair do modo TV' : 'Modo TV';
    };

    form.onsubmit = event => {
        event.preventDefault();
        connect({ type: 'join', code: get('remote-input').value.trim().toUpperCase() }, 'phone');
    };
    usePhone.onclick = () => setAudioRoute(true);
    usePC.onclick = () => setAudioRoute(false);
    document.addEventListener('fullscreenchange', () => {
        if (dialog.open) dialog.close();
    });
    setInterval(() => {
        sendState();
        if (codeExpiry) {
            const seconds = Math.max(0, Math.ceil((codeExpiry - Date.now()) / 1000));
            get('remote-code-expiry').textContent = `Código válido por ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
        }
    }, 750);
    for (const event of ['playing', 'waiting', 'pause', 'emptied', 'seeked']) player.addEventListener(event, sendState);

    return {
        refreshChannels(channels) {
            get('remote-channel').replaceChildren(new Option('Escolher canal', ''),
                ...channels.map(channel => new Option(channel.nome, channel.slug)));
        },
    };
}
