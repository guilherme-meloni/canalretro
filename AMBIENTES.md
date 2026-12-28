# Ambientes CanalRetro

- **Produção estável:** `/home/servidor/projetos/TV-prod`, commit `4aed99f` (v5), porta 3000. Migração manual já realizada e validada pelo usuário. Não repetir, alterar worktree, banco, arquivos ou systemd.
- **Desenvolvimento v6:** `/home/servidor/projetos/TV`, branch `Frajo`, ambiente `.dev-v6`, porta 3001, SQLite/config/cache/log/tmp próprios e compilação em `dist-dev`.
- **Biblioteca:** `/nas/midia` somente leitura para inspeção e reprodução. Scanner limitado às raízes configuradas no `.dev-v6/canal.config.json`; não seguir symlinks. Nunca executar scan com banco `TV-prod`.
- **Banco experimental:** `.dev-v6/data/canalretro.db`, snapshot do banco legado `TV/data/canalretro.db`, importado com `better-sqlite3 backup()` em modo readonly. A origem não foi modificada. O ambiente atual tem sete séries configuradas para o scanner.
- **Fase 3/TMDB (estado atual):** o usuário confirmou e a leitura readonly de `.dev-v6/data/canalretro.db` confirmou Futurama vinculada ao ID 615, com 12 temporadas/170 episódios. A última prévia informada foi 2 `suggested`, 58 `ambiguous` e 11 `no_match`, sem títulos aplicados. Históricos de falha `EAI_AGAIN` abaixo em documentos antigos descrevem uma tentativa anterior do executor, não o estado atual.
- **Fase 4/Studio:** checkpoint local `a522480`, sem push. Fase 5 implementada, aguardando revisão visual final. DEV ativo via Tailscale `100.89.81.37:3001` e localhost proxy `127.0.0.1:3001`; sempre confira `npm run dev:status` antes de reiniciar.
- **Migrations v6/v7:** aplicadas ao DB experimental; dimensões/categorias iniciais (17/151), filtros favoritos, foreign_key_check vazio. Zero associações classificatórias no acervo real.

Comandos: `npm run dev:status`; build: `npm run build:dev`; scanner: `npm run scan:dev -- full --dry-run`; servidor experimental: `npm run dev:isolated`. O runner fixa porta 3001 e bind Tailscale; se o proxy loopback não puder abrir a porta, mantém o servidor no bind Tailscale e registra `localhostProxy=false`. Gemini não é chamado. Fase 5 alterou somente o schema experimental, sem classificar itens reais.
