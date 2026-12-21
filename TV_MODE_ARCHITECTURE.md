# Arquitetura do modo TV

## Rotas e API
- `GET /tv`: documento estático isolado em `public/tv`.
- `GET /api/tv/catalog`: canais e metadados de episódios do catálogo existente.
- `GET /api/tv/now/:channelId`: estado do Canal Retro, grade linear Canal Filmes ou canal de série existente.
- Modo Filme consulta `GET /api/filmes/catalogo` e reproduz por `/stream/filme/:id`.
- Streams reaproveitam `/stream/:id` e `/stream/canal/:slug/:media_id`, mantendo suporte existente a Range/transcodificação.

## Programação
- Família 24H consulta o item com `start_time <= agora < end_time` em `schedule` onde `canal='retro'`. Posição considera `seek_inicio`. A rota é somente leitura.
- Canais de séries vêm diretamente de `config.series` e consultam o estado mantido pelo SeriesScheduler em `serie_channels`.
- Canal Filmes usa o schedule existente. Filmes sob demanda usam o catálogo e stream existentes.
- Sem migração SQLite nesta fase.

## Cliente
- `tv.js` mantém um único elemento video e controla carga por contador de geração, HUD/painel, reconexão, wheel, teclado, catálogo e preferências.
- Preferências: chave local `canal24h.tv.preferences.v1`, separada das preferências convencionais.
- Não há favoritos no modo TV nesta versão; o catálogo existente permanece acessível.
- Horário visual usa America/Sao_Paulo; posição e programação usam timestamp do servidor.

## Adicionar canal
Adicionar definição a `tvChannelDefs`, implementar filtro/playlist em `tvPlaylist`, expor disponibilidade e stream compatível pelo endpoint. Para listas editoriais compartilhadas, projetar migração incremental com backup e política de snapshot de playlist.

## Limitações
- Não há modelo de rádio/áudio nem favoritos/perfis na aplicação web existente.
- A grade visual EPG inicial lista canais e horários de referência, mas ainda não renderiza blocos anteriores/atuais/futuros com durações reais.
- Pausa nativa congela o player do cliente; não há DVR/time-shift do servidor. Voltar ao vivo recarrega o item atual.
