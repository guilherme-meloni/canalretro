const { isIPv4 } = require('node:net');
const { spawnSync } = require('node:child_process');

function validBindAddress(value) {
    if (!isIPv4(value) || value === '0.0.0.0' || value === '255.255.255.255') return false;
    const first = Number(value.split('.')[0]);
    return first > 0 && first < 224;
}

function tailscaleAddress() {
    try {
        const result = spawnSync('tailscale', ['ip', '-4'], { encoding: 'utf8', timeout: 2500, stdio: ['ignore', 'pipe', 'ignore'] });
        const address = result.status === 0 ? result.stdout.trim().split(/\s+/)[0] : '';
        return validBindAddress(address) && /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(address) ? address : null;
    } catch { return null; }
}

function resolveDevAddress(env = process.env) {
    const override = (env.CANALRETRO_DEV_HOST || '').trim();
    if (override) {
        if (!validBindAddress(override)) throw new Error('CANALRETRO_DEV_HOST precisa ser um IPv4 unicast específico; 0.0.0.0 não é permitido.');
        return { host: override, source: 'environment', tailscaleIP: tailscaleAddress() };
    }
    const tailscaleIP = tailscaleAddress();
    return tailscaleIP
        ? { host: tailscaleIP, source: 'tailscale', tailscaleIP }
        : { host: '127.0.0.1', source: 'localhost-fallback', tailscaleIP: null };
}

module.exports = { resolveDevAddress, validBindAddress, tailscaleAddress };
