import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import fs from 'node:fs';

const html = fs.readFileSync('public/admin/index.html', 'utf8');
const css = fs.readFileSync('public/admin/css/layout.css', 'utf8');
const api = fs.readFileSync('public/admin/js/api.js', 'utf8');
const router = fs.readFileSync('public/admin/js/router.js', 'utf8');

test('admin shell starts with visible feedback and hidden app/auth containers leave layout', () => {
    assert.match(html, /id="auth" class="auth-shell"[^>]*>[\s\S]*?role="status"[\s\S]*?Verificando sessão/);
    assert.match(html, /id="app" hidden/);
    assert.match(css, /#auth\[hidden\],#app\[hidden\]\{display:none!important\}/);
});

test('login rejection remains a credential error and does not trigger expired-session navigation', () => {
    assert.match(api, /authenticationRoute = path === '\/api\/admin\/login'/);
    assert.match(api, /if \(!authenticationRoute\) window\.dispatchEvent/);
    assert.match(api, /Senha incorreta\./);
});

test('async page rendering is awaited so failures produce a visible retry state', () => {
    assert.match(router, /const page = pages\.find/);
    assert.match(router, /if \(!page\)[\s\S]*Tela não encontrada/);
    assert.match(router, /let routeGeneration = 0/);
    assert.match(router, /generation !== routeGeneration/);
    assert.match(router, /catch \(error\)[\s\S]*Não foi possível abrir esta tela[\s\S]*data-retry/);
});

test('AI review navigation targets the registered settings route and focused section', () => {
    const reviews = fs.readFileSync('public/admin/js/pages/reviews.js', 'utf8');
    const settings = fs.readFileSync('public/admin/js/pages/settings.js', 'utf8');
    assert.match(reviews, /href="#ajustes\?section=ia"/);
    assert.match(settings, /get\('section'\)==='ia'/);
    assert.match(settings, /<details id="ai-settings" \$\{focusAI\?'open':''\}>/);
});
