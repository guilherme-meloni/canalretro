# Progresso do modo TV

## Fase atual
Implementação inicial integrada; fases 1–5 e partes de 6–9 implementadas. Fase 10 em validação.

## Concluído
- [x] Auditoria de stack, entrada, player, scheduler, schema SQLite, endpoints e Git.
- [x] Rota independente `/tv`, sem redirecionamento da interface existente.
- [x] API de catálogo e consulta de programação por canal.
- [x] Canal 01 preserva consulta da programação `retro` existente; nenhuma migração de banco.
- [x] Canais alinhados com o backend existente: Canal Retro, Canal Filmes e cada série de config.series.
- [x] Interface TV Gruvbox, vídeo único, HUD, banner, canais das séries, guia inicial, catálogo e configurações.
- [x] Modo Filme sob demanda integrado ao catálogo e stream existentes.
- [x] Wheel CH, normalização de deltaMode, intervalo anti-repetição e inversão configurável.
- [x] Play/Pause XF86PlayBack, atalhos desktop, tela cheia com detecção e reconexão limitada.
- [x] Diagnóstico local e tela de calibração com captura básica e inversão de CH.

## Canais
- 01 Canal Retro: grade original `retro`.
- 02 Canal Filmes: grade linear existente `filmes`.
- Canais seguintes: uma entrada por série real em `config.series`, nome e slug preservados, usando `serie_channels` e os streams existentes.
- Modo Filme: catálogo sob demanda separado, acessível pelo botão da interface TV.

## Arquivos
- Criados: public/tv/index.html, public/tv/tv.css, public/tv/tv.js, TV_MODE_CONTEXT.md, TV_MODE_PROGRESS.md, TV_MODE_ARCHITECTURE.md, TV_MODE_TESTS.md.
- Modificado: src/index.ts.
- Não houve alteração de schema ou conteúdo do banco.

## Pendências e próxima tarefa
- Melhorar EPG para mostrar blocos anteriores/atuais/futuros com proporção real e paginação temporal.
- Completar calibração com inferência automática de direção, contagem e intervalo (a captura atual é básica).
- Criar persistência editorial/configuração de canais no backend somente mediante migração incremental e backup, quando necessário.
- Testar manualmente em Samsung CU7700: wheel real, play/pause, codecs e fullscreen.
- Corrigir problemas apontados por validação real.
