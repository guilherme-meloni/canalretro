const form = document.querySelector('#server-form');
const input = document.querySelector('#server');
const status = document.querySelector('#status');
const submit = form.querySelector('button');
const player = window.Capacitor?.Plugins?.CanalPlayer;

input.value = localStorage.getItem('canalretro-server') ?? '';

async function openServer() {
    status.textContent = '';
    submit.disabled = true;
    try {
        if (!player) throw new Error('Abra esta tela no aplicativo Android.');
        const { url } = await player.open({ address: input.value.trim() });
        input.value = url;
        localStorage.setItem('canalretro-server', url);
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
