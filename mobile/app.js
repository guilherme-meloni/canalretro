const form = document.querySelector('#server-form');
const input = document.querySelector('#server');
const status = document.querySelector('#status');
const submit = form.querySelector('button');
const player = window.Capacitor?.Plugins?.CanalPlayer;

async function openServer() {
    status.textContent = '';
    submit.disabled = true;
    try {
        if (!player) throw new Error('Abra esta tela no aplicativo Android.');
        const { url } = await player.open({ address: input.value.trim() });
        input.value = url;
    } catch (error) {
        status.textContent = error.message || 'Não foi possível abrir o servidor.';
    } finally {
        submit.disabled = false;
    }
}

form.addEventListener('submit', event => {
    event.preventDefault();
    void openServer();
});

async function restoreServer() {
    if (!player) return;
    submit.disabled = true;
    try {
        const { url, autoOpen } = await player.savedServer();
        // Migra endereços salvos pelo APK antigo para as preferências do Android.
        input.value = url || localStorage.getItem('canalretro-server') || '';
        if (autoOpen && input.value) await openServer();
    } catch (error) {
        status.textContent = error.message || 'Não foi possível recuperar o servidor salvo.';
    } finally {
        submit.disabled = false;
    }
}

void restoreServer();
