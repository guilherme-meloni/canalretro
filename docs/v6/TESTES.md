# Testes v6

## Estado atual
`npm test` usa `node:test` com `ts-node/register`.

- `tests/migrations.test.ts`: schema v5 sintético, preservação das linhas antigas, criação de emissoras/associações, backup, migração v4 do scanner, duas versões e idempotência.
- `tests/station-blocks.test.ts`: calendário semanal, bloco noturno, limite final exclusivo, timezone e data especial.
- `tests/admin-stations.test.ts`: Fastify inject com DB temporário, autenticação, payload inválido, criação de emissora, associações e blocos.
- `tests/episode-identifier.test.ts`: padrões S/T/x/EP/Episódio, duplas, segmentos, temporada em diretório, filmes/especiais, números técnicos/anos, absolutos e alias Gumball.
- `tests/scanner.test.ts`: dry-run, exclusões, symlink, DB temporário, raiz indisponível, descoberta pendente, cancelamento, movimento e proteção de título manual.
- Compatibilidade scheduler: `legacy-scheduler-compat.test.ts`, `multi-station-scheduler.test.ts`.
- Última execução: `npm run build:dev`, `npm test` passou (7 arquivos, 24 casos, 0 falhas); `git diff --check` passou. Scanner real dry-run está documentado em `SCANNER-ACERVO.md`.

## Matriz planejada
Nomenclatura/coleção; varredura incremental/exclusões/disco ausente; preservação e migration; herança; múltiplas emissoras; TMDB/Gemini com mocks; fila e retomada; segmentos e Range; sincronização; fallback; compatibilidade legada; UI desktop/mobile; desempenho com dataset sintético.

Testes devem usar diretórios temporários e mídia sintética; nunca operar arquivos pessoais nem chamar APIs pagas. Fases 3+ continuam sem testes até serem implementadas.
