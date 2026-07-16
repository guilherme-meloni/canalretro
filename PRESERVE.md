# PRESERVE.md — Núcleo Intocável do CanalRetro

> Leia este arquivo antes de qualquer modificação no frontend.
> Ele documenta por que o player funciona tão bem e o que vai quebrá-lo se for alterado.

---

## O que faz o player rodar "liso liso"

O CanalRetro simula uma TV ao vivo com sincronização baseada em matemática de timestamp,
não em websocket nem em streaming contínuo. O backend pré-calcula toda a grade horária
em milliseconds absolutos (Unix timestamp). O frontend só precisa:

1. Perguntar "o que está passando agora?"
2. Receber `seek_segundos` (já calculado pelo servidor)
3. Setar `video.currentTime = seek_segundos` e dar play

Nenhuma outra parte do sistema importa para o smooth. Tudo que vai interferir
nesse ciclo vai travar o player.

---

## Regras de Preservação — NUNCA VIOLE ESTAS REGRAS

### REGRA 1 — O elemento `<video>` não pode ter pai com filter ou backdrop-filter

```css
/* ❌ PROIBIDO — qualquer coisa assim em ancestral do <video> */
.player-container { filter: brightness(1.1); }
.player-wrapper  { backdrop-filter: blur(4px); }

/* ✅ PERMITIDO — aplicar em pseudo-elemento irmão ou filho */
.player-container::after { content: ''; /* scanlines aqui */ }
```

`filter` e `backdrop-filter` em qualquer ancestral do `<video>` forçam o browser
a criar um novo stacking context e recompositar o frame do vídeo a cada paint.
Num i5-661, isso é o suficiente para causar stuttering visível.

---

### REGRA 2 — O atributo `src` do `<video>` só pode ser trocado quando `item_id` muda

```javascript
// ✅ CORRETO — só troca src se o item realmente mudou
if (data.item_id !== currentItemId) {
    currentItemId = data.item_id;
    video.src = data.caminho;
    video.currentTime = data.seek_segundos;
    video.play();
}

// ❌ PROIBIDO — setar src toda vez que o sync rodar
video.src = data.caminho; // fora do if — reseta buffer, recomeça download
```

Setar `.src` destrói o buffer do `<video>` e força uma nova requisição HTTP do zero.
Como o backend serve com HTTP Range (206 Partial Content), o browser estava no meio
do arquivo — setar `.src` joga fora todo esse progresso.

---

### REGRA 3 — O `setInterval` de sync não pode ser menor que 2000ms

```javascript
// ✅ SEGURO
setInterval(syncPlayer, 5000); // recomendado: 5s
setInterval(syncPlayer, 2000); // mínimo aceitável: 2s

// ❌ PERIGOSO
setInterval(syncPlayer, 500);  // 2 requests/s competindo com o FFmpeg
setInterval(syncPlayer, 1000); // ainda pesado demais para o i5-661
```

O servidor roda num i5-661. Quando há arquivos MKV/AVI, o FFmpeg faz transcoding
on-the-fly com `-preset ultrafast`. Requests frequentes competem com o processo
ffmpeg por CPU, causando drop de frames no transcoding, que aparece como travamento
no player.

**Melhoria recomendada para quem for refatorar:**
```javascript
// Pausar polling quando a aba não está visível
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) syncPlayer(); // resync imediato ao voltar
});
setInterval(syncPlayer, 5000); // 5s é mais que suficiente
```

---

### REGRA 4 — Drift correction só age acima de 2 segundos

```javascript
// ✅ CORRETO
const drift = Math.abs(video.currentTime - data.seek_segundos);
if (drift > 2) {
    video.currentTime = data.seek_segundos; // só corrige se necessário
}

// ❌ PROIBIDO
video.currentTime = data.seek_segundos; // sempre — causa micro-stutter constante
```

Corrigir `currentTime` mesmo com 0.1s de drift interrompe o decode pipeline do codec.
Em H.264, o decoder precisa reposicionar no keyframe anterior antes de avançar,
causando um flash/freeze visível.

---

### REGRA 5 — Para vídeos transcodificados (MKV/AVI), NUNCA fazer seek manual

```javascript
// O backend detecta se o arquivo precisa de transcoding.
// Se o caminho contém '?t=', é transcoding on-the-fly via FFmpeg pipe.
const isTranscoded = data.caminho.includes('?t=');

// ✅ CORRETO — para transcoding, não mexer no currentTime
if (!isTranscoded) {
    video.currentTime = data.seek_segundos;
}

// ❌ PROIBIDO — fazer seek em stream transcoded mata o pipe FFmpeg no servidor
if (isTranscoded) {
    video.currentTime = data.seek_segundos; // encerra o pipe, trava o player
}
```

Para arquivos transcodificados, o servidor abre um pipe FFmpeg apontando para o
segundo correto (`-ss seekInput`). Fazer seek no `<video>` tentaria um novo Range
Request em byte offset, mas o conteúdo é um fragmentado MP4 gerado em tempo real —
o browser recebe dados corrompidos e trava.

---

### REGRA 6 — Os endpoints de API não podem ser alterados nem removidos

O backend expõe estes endpoints. O frontend depende deles exatamente como estão:

| Endpoint | Uso |
|---|---|
| `GET /api/canais` | Lista de canais com slug, nome, poster |
| `GET /api/now` | Estado atual do Canal Retro (modo 1) |
| `GET /api/canal/:slug/now` | Estado atual de canal de série (modo 2) |
| `GET /stream/:id` | Stream com HTTP Range para item do schedule |
| `GET /stream/canal/:slug/:media_id` | Stream com HTTP Range para episódio de série |
| `POST /api/skip` | Pular item atual `{ channel: 'retro' \| slug }` |

**Não renomear, não mover, não adicionar prefixos.**

---

### REGRA 7 — `contain: content` nos cards do hub é obrigatório

```css
/* ✅ MANTER SEMPRE */
.hub-card {
    contain: content; /* isola reflow — impede que hover num card recalcule toda a grid */
}
```

Sem `contain: content`, um hover ou animação em qualquer card da grid dispara
recálculo de layout em toda a página, incluindo o `<video>`. Com 20+ cards visíveis,
isso é suficiente para causar jank.

---

## O que PODE ser alterado livremente

- Cores, fontes, espaçamentos, bordas — desde que não violem as regras acima
- Estrutura HTML (divs, classes, layout) — desde que não coloque `filter`/`backdrop-filter` em pai do `<video>`
- Animações CSS em elementos fora do `<video>` e seus ancestrais
- Adicionar novos elementos de UI (botões, badges, textos informativos)
- Reorganizar o layout do hub (grid, sidebar, drawer)
- Estilos da sidebar/drawer
- O painel `/admin` tem estilos inline próprios — pode ignorar

## O que NÃO pode ser alterado

- A função `syncPlayer` / `sync` — lógica central de sincronização
- O guard `if (data.item_id !== currentItemId)` — proteção contra reset de buffer
- O guard `if (drift > 2)` — proteção contra micro-stutter
- O guard `if (!isTranscoded)` antes de qualquer `currentTime` assignment
- O `setInterval` abaixo de 2000ms
- Os endpoints de API chamados pelo frontend
- O atributo `playsinline` no `<video>` (necessário para iOS não abrir fullscreen automático)
- O atributo `muted` no `<video>` (necessário para autoplay funcionar sem interação do usuário)

---

## Resumo em uma frase

> O player é liso porque o servidor faz o trabalho pesado (matemática de timestamp, fila antecipada, Range Requests) e o frontend só executa — qualquer coisa que atrapalhe essa execução, mesmo que pareça inofensiva, vai travar.
