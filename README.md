<div align="center">

# 📺 CanalRetro

**Canal de TV pseudo-live para sua biblioteca de mídia**

Roda seus episódios como televisão de verdade — grade horária, bumpers, chamadas e sincronização matemática. Você abre e já tá passando, do mesmo minuto que qualquer outra pessoa.

---

![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-5.x-000000?style=for-the-badge&logo=fastify&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-WAL-003B57?style=for-the-badge&logo=sqlite&logoColor=white)
![FFmpeg](https://img.shields.io/badge/FFmpeg-Range%20%2B%20Transcode-007808?style=for-the-badge&logo=ffmpeg&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-d79921?style=for-the-badge)

</div>

---

## O que é isso?

CanalRetro simula um canal de TV ao vivo rodando na sua rede local ou via Tailscale. Você aponta para uma pasta com episódios, bumpers e chamadas — o sistema monta uma grade horária automática, divide os episódios em blocos com intervalos no meio, e qualquer pessoa que abrir o endereço vai ver exatamente o mesmo segundo do episódio, como se fosse TV de verdade.

Sem play/pause. Sem controle de progresso. É um canal.

A inspiração é a era **Cartoon Network City** — aquele estilo onde tinha horário, tinha intervalo, tinha chamada pro próximo programa.

---

## Como funciona

### Sincronização por matemática de timestamp

O coração do sistema não é websocket nem streaming contínuo. É aritmética pura:

```
seek_segundos = (agora - start_time_do_item) / 1000 + seek_inicio_do_arquivo
```

O backend pré-calcula a grade horária em milliseconds absolutos e guarda no SQLite. Quando você abre o player, ele pergunta `/api/now`, recebe o segundo exato onde o vídeo deveria estar, e posiciona o `<video>` lá. Qualquer pessoa que abrir naquele momento vai estar no mesmo segundo — sem coordenação entre clientes, sem websocket, só matemática.

### Dois modos de canal

**Modo 1 — Canal Retro (principal)**
Grade horária com episódios de séries diferentes intercaladas com bumpers e chamadas. Cada episódio é dividido em 4 partes com intervalo entre elas. O scheduler escolhe o próximo episódio por score ponderado com bônus de diversidade para não repetir a mesma série em sequência.

**Modo 2 — Canais de série**
Cada série tem seu próprio canal independente, rodando episódios em shuffle infinito. Ao terminar todos, embaralha de novo garantindo que o primeiro da nova ordem não é o último da anterior.

### HTTP Range Requests

Para arquivos nativos (`.mp4`, `.webm`), o servidor responde `206 Partial Content` com o byte range exato que o browser pediu. O `<video>` faz seek diretamente por offset de bytes — sem reencoding, sem buffer extra. Para formatos não-nativos (`.mkv`, `.avi`), o FFmpeg transcodifica on-the-fly com `-preset ultrafast` piped direto para a resposta HTTP.

### Disco Warm-up

30 segundos antes do próximo item da fila, o servidor abre um `ReadStream` de 1KB no arquivo para tirar do cache frio do sistema operacional. Quando o browser de fato pedir, o inode já está no page cache do kernel e a leitura é instantânea.

---

## Stack

| Camada | Tecnologia |
|---|---|
| Servidor | Fastify 5 + TypeScript |
| Banco | SQLite com WAL via better-sqlite3 |
| Streaming | HTTP Range Requests nativos |
| Transcoding | FFmpeg on-the-fly (fluent-ffmpeg) |
| Frontend | Vanilla JS + CSS Gruvbox Dark |
| Auth | bcrypt + sessão por cookie |

---

## Estrutura do projeto

```
canalretro/
├── src/
│   ├── index.ts                  ← servidor, endpoints, stream handler
│   ├── init-db.ts                ← criação das tabelas SQLite
│   ├── types.ts                  ← interfaces TypeScript
│   └── services/
│       ├── scanner.ts            ← scan da biblioteca via ffprobe
│       ├── scheduler.ts          ← grade do Canal Retro (modo 1)
│       └── series-scheduler.ts   ← canais de série (modo 2)
├── public/
│   ├── index.html                ← hub de seleção de canais
│   ├── admin/index.html          ← painel administrativo
│   ├── css/
│   │   ├── tokens.css            ← variáveis Gruvbox Dark
│   │   └── main.css              ← estilos globais
│   └── js/
│       └── app.js                ← player e hub (Vanilla JS)
├── scripts/
│   └── renomeia-tudo.sh          ← renomeia arquivos para S01E01
├── PRESERVE.md                   ← documentação do núcleo intocável do frontend
├── canal.config.example.json     ← exemplo de configuração
├── package.json
└── tsconfig.json
```

---

## Pré-requisitos

- Node.js 22+
- FFmpeg instalado e no PATH (`ffmpeg` e `ffprobe`)
- Biblioteca de mídia organizada

---

## Instalação

```bash
git clone https://github.com/seu-usuario/canalretro.git
cd canalretro
npm install
```

Inicializar o banco:

```bash
npx ts-node src/init-db.ts
```

---

## Configuração

```bash
cp canal.config.example.json canal.config.json
```

Edite o `canal.config.json` apontando para suas pastas de mídia:

```json
{
  "faixas": {
    "manha":     { "inicio": "06:00", "fim": "12:00" },
    "tarde":     { "inicio": "12:00", "fim": "18:00" },
    "noite":     { "inicio": "18:00", "fim": "00:00" },
    "madrugada": { "inicio": "00:00", "fim": "06:00" }
  },
  "series": {
    "horadeaventura": {
      "slug": "horadeaventura",
      "nome": "Hora de Aventura",
      "pasta": "/sua/midia/Hora-De-Aventura",
      "faixas": ["manha", "tarde"]
    }
  },
  "bumpers": {
    "genericos": {
      "pasta": "/sua/midia/bumpers/genericos",
      "faixas": ["manha", "tarde", "noite", "madrugada"]
    }
  },
  "chamadas_path": "/sua/midia/chamadas"
}
```

### Organização dos arquivos de mídia

**Episódios** precisam ter o padrão `S01E01` no nome. Use o script se necessário:

```bash
bash scripts/renomeia-tudo.sh /caminho/para/sua/serie
```

**Bumpers** — qualquer arquivo de vídeo nas pastas configuradas. O sistema escaneia tudo automaticamente.

**Chamadas** — organize em subpastas com o slug da série anunciada:

```
chamadas/
  horadeaventura/                  ← chamada genérica de Hora de Aventura
  ossimpsons/
  horadeaventura-ossimpsons/       ← chamada específica de HA anunciando Simpsons
```

**Pôster** — coloque `poster.jpg`, `folder.jpg` ou os equivalentes em JPEG, PNG e WebP na raiz da pasta da série. Sem arte disponível, a grade mostra as iniciais do canal.

---

## Executando

```bash
# Desenvolvimento
npm run dev

# Produção
npm run build && npm start
```

Sobe em `http://localhost:3000`. No primeiro acesso ao painel `/admin`, você define a senha.

---

## Endpoints

| Método | Endpoint | Descrição |
|---|---|---|
| `GET` | `/api/canais` | Lista todos os canais |
| `GET` | `/api/now` | Estado atual do Canal Retro |
| `GET` | `/api/canal/:slug/now` | Estado atual de canal de série |
| `GET` | `/stream/:id` | Stream HTTP Range do item da grade |
| `GET` | `/stream/canal/:slug/:media_id` | Stream HTTP Range de série |
| `GET` | `/poster/:slug` | Poster da série |
| `POST` | `/api/skip` | Pula item atual `{ channel: 'retro' \| slug }` |
| `GET` | `/api/admin/status` | Status da grade (autenticado) |
| `POST` | `/api/admin/rescan` | Re-scan da biblioteca (autenticado) |
| `POST` | `/api/admin/config` | Atualiza config (autenticado) |

---

## O Scheduler em detalhe

Cada episódio do Canal Retro é dividido em **4 partes iguais** com conteúdo entre elas:

```
Parte 1 → Bumper → Parte 2 → Bumper → Parte 3 → Chamada → Bumper Genérico → Parte 4
```

A seleção usa **Weighted Reservoir Sampling** com dois critérios:

- **Recência** — episódios que passaram nas últimas 24h têm score reduzido proporcionalmente ao tempo decorrido
- **Diversidade** — séries ausentes nas últimas 2 entradas da grade recebem bônus de 2x no score

Bumpers com `peso_serie_slug` configurado têm score dobrado quando a série correspondente está no ar.

---

## Servidor doméstico

O projeto roda num **i5-661 com 6GB de RAM**. Para acesso remoto via Tailscale, confirme que a conexão está em modo direto:

```bash
tailscale status
# procura "direct" no peer — se mostrar "relay" a latência vai ser alta
```

Para melhorar streaming em conexões lentas, pré-converta a biblioteca:

```bash
ffmpeg -i episodio.mkv \
  -c:v libx264 -crf 28 -vf scale=854:480 \
  -c:a aac -b:a 96k \
  -movflags +faststart \
  episodio_web.mp4
```

---

## Frontend

Player em Vanilla JS puro, sem dependências externas além do Google Fonts. Design em **Gruvbox Dark** ao longo de toda a interface.

O arquivo `PRESERVE.md` documenta as partes críticas que não podem ser alteradas sem quebrar a sincronização.

---

## Licença

[MIT](LICENSE)


## App Android

O APK carrega o site do próprio servidor via Tailscale. Abra o app e informe o IP ou o nome MagicDNS do servidor. Endereços HTTP sem porta usam a porta 3000. Depois da primeira conexão,
o Android abre automaticamente o servidor salvo. Use Voltar fora da tela
cheia ou do modo janela para voltar à configuração.

Para compilar com Node.js 22+, JDK 21 e Android SDK API 36:

```bash
npm ci
npm run android:sync
cd android
./gradlew :app:testDebugUnitTest :app:assembleDebug
```

O APK de teste fica em `android/app/build/outputs/apk/debug/app-debug.apk`. Com um
vídeo tocando, use o botão de janela ou a ação Início do Android para abrir
Picture-in-Picture em dispositivos compatíveis.

O Modo Dormir permite salvar até três listas no navegador ou app, cada uma com
até cinco itens. O card do Modo Dormir permite voltar à sessão ativa no
mesmo aparelho. A fila segue o horário do servidor enquanto você estiver fora.

No Android, ative **Apagar tela ao terminar** no Modo Dormir e confirme
a permissão do sistema para bloquear o aparelho. Com uma sessão do Modo
Dormir ativa no player, o app bloqueia a tela quando a fila acaba. Toque
na opção de novo para desativar a permissão.

Para ouvir com o telefone bloqueado no Android, abra **Canais** durante a
reprodução e ative **Áudio com tela desligada**. Use **Parar áudio** na
notificação para encerrar a reprodução em segundo plano.

No PC, use as setas laterais para trocar de canal e as verticais para ajustar
o volume. `Shift+N` pula o item atual, `M` silencia, `F` alterna tela cheia,
`P` abre o vídeo em janela quando disponível e `C` abre o seletor de canais.


## Controle remoto e escuta privada

Abra o CanalRetro no PC e no celular pelo mesmo servidor, inclusive via
Tailscale. No PC, escolha **Parear TV** e gere um código. No celular, abra
**Controle** e informe o código. Confirme o pedido na TV para liberar os
comandos. O código expira em três minutos.

Use **Modo TV** para ampliar o vídeo no PC. O controle permite trocar de
canal, pular o item atual e ajustar o volume. Em **Som no celular**, o áudio
é sincronizado à posição informada pela TV. Use **Ajuste do áudio** para
compensar diferenças de atraso. Ao desconectar, o som volta para a TV.
