# Ambientes CanalRetro

- **Produção estável:** `/home/servidor/projetos/TV-prod`, commit `4aed99f` (v5), porta 3000. Migração manual já realizada e validada pelo usuário. Não repetir, alterar worktree, banco, arquivos ou systemd.
- **Desenvolvimento v6:** `/home/servidor/projetos/TV`, branch `Frajo`, ambiente `.dev-v6`, porta 3001, SQLite/config/cache/log/tmp próprios e compilação em `dist-dev`.
- **Biblioteca:** `/nas/midia` somente leitura para inspeção e reprodução. Scanner limitado às raízes configuradas no `.dev-v6/canal.config.json`; não seguir symlinks. Nunca executar scan com banco `TV-prod`.
- **Banco experimental:** `.dev-v6/data/canalretro.db`, snapshot do banco legado `TV/data/canalretro.db`, importado com `better-sqlite3 backup()` em modo readonly. A origem não foi modificada. O ambiente atual tem sete séries configuradas para o scanner.
- **Fase 3/TMDB:** migration v5 e ferramentas aplicadas somente em `.dev-v6`. A variável `TMDB_API_KEY` está configurada, mas a consulta do processo a `api.themoviedb.org` falhou por rede. O DB não tem séries TMDB vinculadas nem catálogo em cache; nenhum título foi aplicado. Não usar `TV-prod` para tentar novamente.

Comandos: `npm run dev:status`; build: `npm run build:dev`; scanner: `npm run scan:dev -- full --dry-run`; servidor experimental: `npm run dev:isolated`.
