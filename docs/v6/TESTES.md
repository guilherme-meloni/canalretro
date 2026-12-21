# Testes v6

## Estado atual
`npm test` usa `node:test` com `ts-node/register`.

## Fase 5 — novos casos e medições

`tests/categorization.test.ts` tem sete testes e usa DB temporário para migrations v6/v7, dimensões/categorias/seeds, integridade de target, hierarquia sem ciclos, herança dinâmica e exceção/restauração, lote/versionamento/undo, perfis com fator relativo, autenticação da API, escrita de metadados, merge/sinônimos e filtros persistidos. `tests/admin-studio.test.ts` cobre filtro de categoria paginado no servidor.

Dataset sintético: 2.000 linhas `media`, uma classificação no nível da série. Medição observada: 2.000 resoluções individuais ~653 ms; busca paginada ~0,75 ms; SQLite 638.976 bytes; heap do processo completo de testes ~221,5 MB. Heap inclui `node:test`/ts-node e não é memória incremental atribuível à categorização. Fixture não contém arquivos físicos nem DB real.

## REGISTRO HISTÓRICO — retomada da tela preta

12 arquivos de teste TS cobrem APIs, scanner, schedulers, TMDB, bind Tailscale e regressões do shell/login. Nesta retomada: `npm run build:dev` passou; `npm test` passou (12 arquivos, 0 falhas); `git diff --check` e `git diff --cached --check` passaram. O teste visual foi executado com Chromium e Firefox em ambiente/credencial temporários.

- `tests/migrations.test.ts`: schema v5 sintético, preservação das linhas antigas, criação de emissoras/associações, backup, migração v4 do scanner, duas versões e idempotência.
- `tests/station-blocks.test.ts`: calendário semanal, bloco noturno, limite final exclusivo, timezone e data especial.
- `tests/admin-stations.test.ts`: Fastify inject com DB temporário, autenticação, payload inválido, criação de emissora, associações e blocos.
- `tests/episode-identifier.test.ts`: padrões S/T/x/EP/Episódio, duplas, segmentos, temporada em diretório, filmes/especiais, números técnicos/anos, absolutos e alias Gumball.
- `tests/scanner.test.ts`: dry-run, exclusões, symlink, DB temporário, raiz indisponível, descoberta pendente, cancelamento, movimento e proteção de título manual.
- Compatibilidade scheduler: `legacy-scheduler-compat.test.ts`, `multi-station-scheduler.test.ts`.
- TMDB: `tmdb-service.test.ts` cobre busca pt-BR/original, cache/offline, temporada, dados localizados, conflitos, E##S##, composto, ordem customizada, correção, locks e undo. `admin-tmdb.test.ts` cobre sessão autenticada e validação.
- Validações históricas do checkpoint de Fase 3: 9 arquivos de teste, 0 falhas; superadas pelas execuções correntes abaixo.
- Fase 4: `tests/admin-studio.test.ts` cobre sessão, proteção do hash, paginação real, edição auditada sem renomear arquivo, lock e preservação de configuração desconhecida.
- Regressão do shell: `tests/admin-shell.test.ts` protege o estado inicial visível, semântica `hidden`, tratamento de senha errada e render async com fallback.
- Playwright visual: Chromium/Firefox nas 4 resoluções; ver `docs/v6/TESTES-MANUAIS.md`.
- Causa da tela preta reproduzida: `.auth-shell`/`.app` com `display:grid` sobrepunham a semântica do atributo `hidden`; em viewport 1366×768 o auth oculto seguia com altura 768, o app começava em y=768 e o hit-test central ainda era o campo Senha. Depois da regra específica `[hidden]`, auth mediu 0×0 e app começou em y=0. Erro do favicon também foi eliminado com `public/admin/favicon.svg`.
- `tests/admin-shell.test.ts` cobre a regressão de `hidden`, loading inicial, 401 de login tratado como senha inválida e `await`/fallback no router. E2E temporário confirmou login correto/incorreto, reload, logout/relogin, navegação e falha de API com retry em ambos motores e quatro viewports.
- Acesso Tailscale: `tests/dev-address.test.ts` confirma que bind unicast específico é aceito e wildcard/endereços inválidos são rejeitados. Inicialização real com bind em `100.89.81.37:3001`, localhost via proxy, HTTP de API/HTML/CSS e handshake WebSocket foram validados em 2026-12-21.
- Registro histórico anterior ao teste direto do usuário: executor reportou `EAI_AGAIN` e ausência de vínculo/cache. Esse snapshot foi superado para Futurama; estado real atual e números fornecidos pelo usuário constam no início de `TMDB-RELATORIO.md`.
- Testes TMDB usam fixtures locais; validam fluxo de serviço/revisão e não substituem integração real. Scanner real dry-run está em `SCANNER-ACERVO.md`.

## Matriz planejada
Nomenclatura/coleção; varredura incremental/exclusões/disco ausente; preservação e migration; herança; múltiplas emissoras; TMDB/Gemini com mocks; fila e retomada; segmentos e Range; sincronização; fallback; compatibilidade legada; UI desktop/mobile; desempenho com dataset sintético.

Testes devem usar diretórios temporários e mídia sintética; nunca operar arquivos pessoais nem chamar APIs pagas. Testes TMDB usam fetch fixture, sem cotas reais. A Fase 4 tem regressões de API/shell e roteiro automatizado/ manual em `TESTES-MANUAIS.md`; ainda existem lacunas funcionais explicitadas em `ADMIN.md`.
