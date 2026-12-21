# Testes v6

## Estado atual
`npm test` usa `node:test` com `ts-node/register`.

- `tests/migrations.test.ts`: schema v5 sintético, preservação das linhas antigas, criação de emissoras/associações, backup, duas versões e idempotência.
- `tests/station-blocks.test.ts`: calendário semanal, bloco noturno, limite final exclusivo, timezone e data especial.
- `tests/admin-stations.test.ts`: Fastify inject com DB temporário, autenticação, payload inválido, criação de emissora, associações e blocos.
- Última execução: 3 arquivos passaram, 0 falhas; `npm run build` e `git diff --check` passaram.

## Matriz planejada
Nomenclatura/coleção; varredura incremental/exclusões/disco ausente; preservação e migration; herança; múltiplas emissoras; TMDB/Gemini com mocks; fila e retomada; segmentos e Range; sincronização; fallback; compatibilidade legada; UI desktop/mobile; desempenho com dataset sintético.

Testes devem usar diretórios temporários e mídia sintética; nunca operar arquivos pessoais nem chamar APIs pagas. Ainda faltam testes para filtros de conteúdo por bloco e integração do scheduler.
