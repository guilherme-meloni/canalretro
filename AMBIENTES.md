# Ambientes CanalRetro

- **Produção estável:** `/home/servidor/projetos/TV-prod`, commit `4aed99f` (v5), porta 3000. Migração manual já realizada e validada pelo usuário. Não repetir, alterar worktree, banco, arquivos ou systemd.
- **Desenvolvimento v6:** `/home/servidor/projetos/TV`, branch `Frajo`, ambiente `.dev-v6`, porta 3001, SQLite/config/cache/log/tmp próprios e compilação em `dist-dev`.
- **Biblioteca:** `/nas/midia` somente leitura para inspeção e reprodução. Scanner limitado às raízes configuradas no `.dev-v6/canal.config.json`; não seguir symlinks. Nunca executar scan com banco `TV-prod`.
- **Banco experimental:** `.dev-v6/data/canalretro.db`, snapshot do banco legado `TV/data/canalretro.db`, importado com `better-sqlite3 backup()` em modo readonly. A origem não foi modificada. O ambiente atual tem sete séries configuradas para o scanner.
- **Fase 3/TMDB (estado atual):** o usuário confirmou e a leitura readonly de `.dev-v6/data/canalretro.db` confirmou Futurama vinculada ao ID 615, com 12 temporadas/170 episódios. A última prévia informada foi 2 `suggested`, 58 `ambiguous` e 11 `no_match`, sem títulos aplicados. Históricos de falha `EAI_AGAIN` abaixo em documentos antigos descrevem uma tentativa anterior do executor, não o estado atual.
- **Fase 4/Studio:** não commitada. Tela preta foi reproduzida em Playwright e corrigida; Firefox/Chromium e os testes estão registrados em `docs/v6/CONTINUAR.md`/`docs/v6/TESTES.md`. Desenvolvimento ativo em `100.89.81.37:3001` e `127.0.0.1:3001`; não reiniciar se `npm run dev:status` indicar `running: true`.

Comandos: `npm run dev:status`; build: `npm run build:dev`; scanner: `npm run scan:dev -- full --dry-run`; servidor experimental: `npm run dev:isolated`.
