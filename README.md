<div align="center">

# 📺 CanalRetro

**Canal de TV pseudo-live para a sua biblioteca de mídia**

Roda os seus episódios e filmes como televisão de verdade — grade horária, bumpers, chamadas e sincronização matemática. Você abre e já está passando, no mesmo minuto que qualquer outra pessoa.

Sem play/pause. Sem barra de progresso. É um canal.

---

![TypeScript](https://img.shields.io/badge/TypeScript-6.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-5.x-000000?style=for-the-badge&logo=fastify&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-WAL-003B57?style=for-the-badge&logo=sqlite&logoColor=white)
![FFmpeg](https://img.shields.io/badge/FFmpeg-Range%20%2B%20Transcode-007808?style=for-the-badge&logo=ffmpeg&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-d79921?style=for-the-badge)

</div>

---

## O que é isso?

O CanalRetro simula um canal de TV ao vivo rodando na sua rede local ou via Tailscale. Você aponta para pastas com episódios, filmes, bumpers e chamadas — o sistema monta uma grade horária automática, divide os programas em blocos com intervalos no meio, e qualquer pessoa que abrir o endereço vai ver exatamente o mesmo segundo do programa, como se fosse TV de verdade.

A inspiração é a era **Cartoon Network City** — aquele estilo em que tinha horário, tinha intervalo e tinha chamada para o próximo programa.

### Canais

| Canal | O que passa |
|---|---|
| **Canal Retro** | Grade com episódios de séries diferentes, intercalados com bumpers e chamadas |
| **Canal Filmes** | Filmes inteiros, divididos em partes com intervalos comerciais entre elas |
| **Canais de série** | Um canal por série, com episódios em shuffle infinito |
| **Modo Dormir** | Uma fila que você mesmo monta (até 5 itens) para assistir antes de dormir |

## Prints

### Versão web (desktop)

![CanalRetro no desktop](docs/prints/desktop.png)

### Versão mobile

![CanalRetro no celular](docs/prints/mobile.png)

> Os prints acima são do deploy final, rodando no servidor (`http://100.89.81.37:3000/` via Tailscale).

---

## Como funciona

### Sincronização por matemática de timestamp

O coração do sistema não é websocket nem streaming contínuo. É aritmética pura:

```
seek_segundos = (agora - start_time_do_item) / 1000 + seek_inicio_do_arquivo
```

O backend pré-calcula a grade horária em milissegundos absolutos e guarda no SQLite. Quando você abre o player, ele pergunta `/api/now`, recebe o segundo exato onde o vídeo deveria estar e posiciona o `<video>` lá. Qualquer pessoa que abrir naquele momento vai estar no mesmo segundo — sem coordenação entre clientes, sem websocket, só matemática.

### O Canal Retro em detalhe

Cada episódio é dividido em **4 partes iguais**, com conteúdo entre elas:

```
Parte 1 → Bumper → Parte 2 → Bumper → Parte 3 → Chamada → Bumper → Parte 4
```

A escolha do próximo episódio usa **Weighted Reservoir Sampling** com dois critérios:

- **Recência** — episódios que passaram nas últimas 24h têm o score reduzido proporcionalmente ao tempo decorrido
- **Diversidade** — séries ausentes nas últimas 2 entradas da grade recebem bônus de 2x no score

Bumpers com `peso_serie_slug` configurado têm o score dobrado quando a série correspondente está no ar. O scheduler mantém sempre 8 itens na fila e roda a cada 5 segundos.

### O Canal Filmes em detalhe

O filme é dividido em partes de ~35 minutos, com um bumper de intervalo entre elas — de 2 partes no mínimo a 6 no máximo. Um filme de 90 minutos gera 2 intervalos; um de 150, gera 4. Se não houver bumper disponível para a faixa horária, o filme simplesmente continua sem corte. A fila mantém 4 itens e o score penaliza filmes que passaram nas últimas 48h (e o filme que acabou de passar).

### Canais de série (modo shuffle)

Cada série tem seu próprio canal independente, rodando episódios em shuffle infinito (Fisher-Yates). Ao terminar todos, embaralha de novo — garantindo que o primeiro episódio da nova ordem nunca é o último da anterior.

### Modo Dormir

Você monta uma fila de até 5 itens (filmes e/ou episódios) pelo catálogo em `/api/sono/catalogo`. A fila toca em sequência e para sozinha quando acaba — nada reabastece o canal. Dá para salvar até 3 listas no navegador ou no app e voltar à sessão ativa no mesmo aparelho. No Android, dá para ativar **Apagar tela ao terminar** e o app bloqueia o aparelho quando a fila acaba.

### HTTP Range Requests

Para arquivos nativos (`.mp4`, `.m4v`, `.webm`), o servidor responde `206 Partial Content` com o byte range exato que o navegador pediu. O `<video>` faz seek diretamente por offset de bytes — sem reencoding, sem buffer extra. Para formatos não-nativos (`.mkv`, `.avi`, `.mov`, `.ts`), o FFmpeg transcodifica on-the-fly com `-preset ultrafast` e joga direto na resposta HTTP.

### Disco warm-up

30 segundos antes do próximo item da fila, o servidor abre um `ReadStream` de 1 KB no arquivo para tirá-lo do cache frio do sistema operacional. Quando o navegador de fato pedir, o inode já está no page cache do kernel e a leitura é instantânea.

---

## Stack

| Camada | Tecnologia |
|---|---|
| Servidor | Fastify 5 + TypeScript 6 |
| Banco | SQLite com WAL via better-sqlite3 |
| Streaming | HTTP Range Requests nativos |
| Transcoding | FFmpeg on-the-fly (fluent-ffmpeg) |
| Frontend | Vanilla JS + CSS Gruvbox Dark |
| Auth | bcrypt + sessão por cookie |
| App Android | Capacitor 8 (webDir `mobile/`) |

## Estrutura do projeto

```
canalretro/
├── src/
│   ├── index.ts                  ← servidor, endpoints, stream handler
│   ├── init-db.ts                ← criação das tabelas SQLite
│   ├── types.ts                  ← interfaces TypeScript e formato do config
│   ├── scripts/
│   │   └── tmdb-fill-titles.ts   ← preenche títulos de episódios via TMDB (CLI)
│   ├── services/
│   │   ├── scanner.ts            ← scan da biblioteca via ffprobe
│   │   ├── scheduler.ts          ← grade do Canal Retro
│   │   ├── movie-scheduler.ts    ← grade do Canal Filmes
│   │   ├── series-scheduler.ts   ← canais de série (shuffle)
│   │   ├── scheduling-utils.ts   ← faixas, sorteio ponderado, bumpers
│   │   └── remote.ts             ← controle remoto via WebSocket
│   └── utils/
│       └── random.ts             ← aleatoriedade com crypto
├── public/                       ← frontend web (hub, player, admin)
│   ├── index.html
│   ├── admin/index.html          ← painel administrativo
│   ├── css/                      ← tokens e estilos Gruvbox Dark
│   ├── js/
│   │   ├── app.js                ← player e hub
│   │   └── remote.js             ← controle remoto e áudio privado
│   └── assets/images/            ← posters dos canais Retro e Filmes
├── mobile/                       ← versão usada pelo app Android (Capacitor)
├── android/                      ← projeto Android gerado pelo Capacitor
├── scripts/
│   └── renomeia-tudo.sh          ← renomeia arquivos para o padrão S01E01
├── canalretro.service            ← unit systemd do deploy no servidor
├── DEPLOY.md                     ← passo a passo do deploy no servidor
├── PRESERVE.md                   ← partes críticas do frontend que não podem mudar
├── .env.example                  ← exemplo de .env (chave do TMDB)
├── package.json
└── tsconfig.json
```

---

## Pré-requisitos

- **Node.js 22+**
- **FFmpeg instalado e no PATH** (`ffmpeg` e `ffprobe`)
- Biblioteca de mídia organizada em pastas (veja abaixo)

---

## Instalação (uso local / desenvolvimento)

```bash
git clone https://github.com/guilherme-meloni/canalretro.git
cd canalretro
npm install
```

O banco é criado automaticamente na primeira execução (`data/canalretro.db`). Se preferir criar as tabelas manualmente antes:

```bash
npx ts-node src/init-db.ts
```

### Rodando

```bash
# Desenvolvimento (recarrega ao mudar arquivos em src/)
npm run dev

# Produção
npm run build && npm start
```

O servidor sobe em `http://localhost:3000`. Na primeira execução ele faz uma varredura completa da biblioteca e monta a grade.

No primeiro acesso ao painel `/admin`, você define a senha de administrador. Ela é salva como hash bcrypt no `canal.config.json`.

---

## Configuração

O servidor lê o arquivo `canal.config.json` na raiz do projeto. Ele **não vem no repositório** — crie o seu a partir do exemplo abaixo:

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
      "faixas": ["manha", "tarde"],
      "tmdb_id": 15260
    }
  },
  "filmes": {
    "pasta": "/sua/midia/Filmes",
    "faixas": ["manha", "tarde", "noite", "madrugada"]
  },
  "bumpers": {
    "genericos": {
      "pasta": "/sua/midia/bumpers/genericos",
      "faixas": ["manha", "tarde", "noite", "madrugada"]
    },
    "filmes": {
      "pasta": "/sua/midia/bumpers/filmes",
      "faixas": ["manha", "tarde", "noite", "madrugada"]
    }
  },
  "chamadas_path": "/sua/midia/chamadas",
  "admin_password_hash": ""
}
```

| Campo | O que é |
|---|---|
| `faixas` | Os 4 blocos do dia; cada série, filme e bumper diz em quais faixas pode passar |
| `series` | Uma entrada por série: `slug`, nome de exibição, pasta dos episódios, faixas permitidas e `tmdb_id` opcional |
| `filmes` | Pasta do catálogo de filmes e as faixas em que podem passar |
| `bumpers` | Pastas de intervalos; `peso_serie_slug` opcional dá prioridade ao bumper quando aquela série está no ar |
| `chamadas_path` | Pasta das chamadas ("a seguir, ...") |
| `admin_password_hash` | Hash bcrypt da senha do admin — preenchido sozinho no primeiro acesso a `/admin` |

> ⚠️ O `canal.config.json` do servidor contém o hash real da senha de admin. Nunca suba esse arquivo para o Git nem o substitua por acidente durante um deploy.

### Arquivo `.env` (opcional)

Só é necessário se você for usar o script de títulos do TMDB:

```bash
cp .env.example .env
# edite o .env e coloque sua chave gratuita de https://www.themoviedb.org/settings/api
TMDB_API_KEY=sua_chave_aqui
```

---

## Organização da mídia

### Episódios

O padrão principal é `S01E01` no nome do arquivo:

```
Hora-De-Aventura/
  Hora de Aventura S01E01 - O Enquirídio!.mp4
  Hora de Aventura S01E02 - Problemas na Terra do Caroço.mp4
```

Arquivos numerados sem o padrão `SxxExx` (ex.: `Gumball 01 - ...`, `000 Pica Pau - ...`) também funcionam: o scanner usa o primeiro número do nome como episódio da temporada 1. Arquivos sem nenhum número são ignorados.

Para renomear uma pasta inteira para o padrão `S01E01`:

```bash
bash scripts/renomeia-tudo.sh /caminho/para/sua/serie
```

**Metadados por episódio (opcional):** um `serie-info.json` na raiz da pasta da série com títulos e sinopses por temporada/episódio. Sem ele, o título usado é o nome do arquivo. Para preencher os títulos reais via TMDB:

```bash
./tmdb-titulos.sh grandefamilia "A Grande Família"
```

### Filmes

Qualquer arquivo de vídeo na pasta configurada entra no catálogo. Metadados opcionais num `filme-info.json` na mesma pasta do arquivo (título, sinopse, thumb).

### Bumpers

Qualquer arquivo de vídeo nas pastas configuradas. O sistema escaneia tudo automaticamente e respeita as faixas de cada pasta.

### Chamadas

Organize em subpastas com o slug da série anunciada:

```
chamadas/
  horadeaventura/                 ← chamada genérica de Hora de Aventura
  ossimpsons/
  horadeaventura-ossimpsons/      ← chamada de HA anunciando Simpsons
```

Arquivos soltos na raiz da pasta de chamadas viram chamadas genéricas. A escolha segue a ordem: transição exata (`atual → próxima`) → genérica da próxima série → totalmente genérica.

### Pôster

Coloque `poster.jpg`, `folder.jpg` (ou os equivalentes em `.jpeg`, `.png` e `.webp`) na raiz da pasta da série. Sem arte disponível, a grade mostra as iniciais do canal.

### Formatos aceitos

`.mp4`, `.m4v` e `.webm` tocam direto via HTTP Range. `.mkv`, `.avi`, `.mov` e `.ts` são transcodificados on-the-fly pelo FFmpeg.

---

## Deploy final no servidor

O deploy de produção do projeto roda no servidor doméstico do autor (`servidor`), na **porta 3000**, servido pelo systemd:

- Serviço: `canalretro.service` — `WorkingDirectory=/home/servidor/projetos/TV`, `ExecStart=npm start`
- Acesso na rede local / Tailscale: **http://100.89.81.37:3000/**

### Atualizar o deploy

```bash
cd /home/servidor/projetos/TV
git pull origin Frajo        # ou a branch que estiver em uso no servidor
npm ci --include=dev
npm run build
mkdir -p data
sudo systemctl restart canalretro.service
```

### Conferir que subiu certo

```bash
sudo systemctl status canalretro.service
sudo journalctl -u canalretro.service -f --lines=100
```

No log, espere ver algo como:

```
Filme adicionado: <nome do filme>
Server listening on http://localhost:3000
```

### Acesso remoto via Tailscale

Para acesso fora da rede local, confirme que a conexão com o servidor está em modo direto:

```bash
tailscale status
# procura "direct" no peer — se mostrar "relay", a latência vai ser alta
```

Para melhorar o streaming em conexões lentas, pré-converta a biblioteca:

```bash
ffmpeg -i episodio.mkv \
  -c:v libx264 -crf 28 -vf scale=854:480 \
  -c:a aac -b:a 96k \
  -movflags +faststart \
  episodio_web.mp4
```

O projeto roda num **i5-661 com 6 GB de RAM** — por isso o streaming usa Range direto sempre que possível e só transcodifica quando o formato exige.

> O passo a passo completo desse deploy (incluindo o Canal Filmes e o Modo Dormir) está em [DEPLOY.md](DEPLOY.md).

---

## Usando

Abra o endereço do servidor no navegador e escolha um canal no hub. O vídeo já começa no ponto exato da grade — não há play/pause nem barra de progresso.

### Atalhos de teclado (no PC)

| Tecla | Ação |
|---|---|
| `←` / `→` | Trocar de canal |
| `↑` / `↓` | Ajustar o volume |
| `Shift+N` | Pular o item atual |
| `M` | Silenciar |
| `F` | Tela cheia |
| `P` | Abrir o vídeo em janela (Picture-in-Picture) |
| `C` | Abrir o seletor de canais |

### Controle remoto e escuta privada

Abra o CanalRetro no PC e no celular pelo mesmo servidor, inclusive via Tailscale:

1. No PC, escolha **Parear TV** e gere um código de 6 letras.
2. No celular, abra **Controle** e informe o código.
3. Confirme o pedido na TV para liberar os comandos. O código expira em 3 minutos.

O controle permite trocar de canal, pular o item atual e ajustar o volume. Em **Som no celular**, o áudio é sincronizado à posição informada pela TV — use **Ajuste do áudio** para compensar diferenças de atraso. Ao desconectar, o som volta para a TV. A comunicação é por WebSocket (`/api/controle`).

### App Android

O APK carrega o site do próprio servidor via Tailscale. Abra o app e informe o IP ou o nome MagicDNS do servidor. Endereços HTTP sem porta usam a porta 3000. Depois da primeira conexão, o Android abre automaticamente o servidor salvo. Use Voltar fora da tela cheia ou do modo janela para voltar à configuração.

Para compilar (Node.js 22+, JDK 21, Android SDK API 36):

```bash
npm ci
npm run android:sync
cd android
./gradlew :app:testDebugUnitTest :app:assembleDebug
```

O APK fica em `android/app/build/outputs/apk/debug/app-debug.apk`. Com um vídeo tocando, use o botão de janela ou a ação Início do Android para abrir Picture-in-Picture em dispositivos compatíveis. Para ouvir com o telefone bloqueado, abra **Canais** durante a reprodução e ative **Áudio com tela desligada** (use **Parar áudio** na notificação para encerrar a reprodução em segundo plano).

### Painel admin

Em `/admin` (senha definida no primeiro acesso) dá para ver o que está tocando, a fila dos próximos itens, forçar um re-scan da biblioteca e editar a configuração.

---

## Endpoints da API

| Método | Endpoint | Descrição |
|---|---|---|
| `GET` | `/api/canais` | Lista todos os canais (Retro, Filmes e séries) |
| `GET` | `/api/now` | Estado atual do Canal Retro (item, seek, próximo) |
| `GET` | `/api/canal/:slug/now` | Estado atual de um canal de série, Filmes ou Dormir |
| `GET` | `/stream/:id` | Stream HTTP Range do item da grade |
| `GET` | `/stream/canal/:slug/:media_id` | Stream HTTP Range de um episódio de série |
| `GET` | `/poster/:slug` | Pôster da série |
| `POST` | `/api/skip` | Pula o item atual — `{ "channel": "retro" \| "filmes" \| "dormir" \| "<slug>" }` |
| `GET` | `/api/sono/catalogo` | Catálogo de filmes e episódios para o Modo Dormir |
| `POST` | `/api/sono/iniciar` | Inicia uma sessão do Modo Dormir (1 a 5 itens) |
| `GET` | `/api/controle` | WebSocket do controle remoto (pareamento TV ↔ celular) |
| `GET` | `/api/admin/check-setup` | Informa se a senha de admin já foi definida |
| `POST` | `/admin/setup` | Define a senha de admin (só no primeiro acesso) |
| `POST` | `/api/admin/login` | Login do admin (sessão por cookie) |
| `GET` | `/api/admin/status` | Grade atual e config (autenticado) |
| `POST` | `/api/admin/rescan` | Re-scan da biblioteca (autenticado) |
| `POST` | `/api/admin/config` | Atualiza a config (autenticado) |

Exemplo — o que está passando agora no Canal Retro:

```bash
curl http://100.89.81.37:3000/api/now
```

```json
{
  "item_id": 42,
  "tipo": "episodio_parte",
  "caminho": "/stream/42",
  "seek_segundos": 312.5,
  "duracao_restante": 480,
  "serie": { "nome": "A Grande Família" },
  "episodio": { "temporada": 1, "numero": 27, "titulo": "Mamãe Subiu No Telhado" }
}
```

---

## Banco de dados

SQLite (`data/canalretro.db`, modo WAL) com as tabelas:

| Tabela | Conteúdo |
|---|---|
| `schedule` | Grade pré-calculada: blocos, itens, horários absolutos e canal (`retro`, `filmes` ou `dormir`) |
| `media` | Episódios escaneados, com duração, faixas e contadores de exibição |
| `filmes` | Catálogo de filmes |
| `bumpers` | Intervalos, com faixas e peso por série |
| `chamadas` | Chamadas, com slug da série atual e da próxima |
| `serie_channels` | Estado de cada canal de série (episódio atual e shuffle restante) |

Ao iniciar, o servidor limpa os itens `queued` (exceto o Modo Dormir) e regenera a grade a partir da configuração atual.

---

## Frontend

Player em Vanilla JS puro, sem dependências externas além do Google Fonts. Design em **Gruvbox Dark** em toda a interface.

O arquivo [PRESERVE.md](PRESERVE.md) documenta as partes críticas que não podem ser alteradas sem quebrar a sincronização — leia antes de mexer no player.

---

## Contribuindo

1. Faça um fork e crie uma branch para a sua mudança.
2. Não commite direto na `main`.
3. Rode `npm run build` e confira que o servidor sobe e a grade monta antes de abrir o PR.
4. Se mexer no player, confira o [PRESERVE.md](PRESERVE.md) antes.

---

## Licença

[MIT](LICENSE.md)

Este produto usa a API do TMDB, mas não é endossado nem certificado pelo TMDB. *(This product uses the TMDB API but is not endorsed or certified by TMDB.)*
