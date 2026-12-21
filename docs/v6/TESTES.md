# Testes v6

## Estado atual
`npm test` usa `node:test` com `ts-node/register`.

- `tests/migrations.test.ts`: schema v5 sintético, preservação das linhas antigas, criação de emissoras/associações, backup, migração v4 do scanner, duas versões e idempotência.
- `tests/station-blocks.test.ts`: calendário semanal, bloco noturno, limite final exclusivo, timezone e data especial.
- `tests/admin-stations.test.ts`: Fastify inject com DB temporário, autenticação, payload inválido, criação de emissora, associações e blocos.
- `tests/episode-identifier.test.ts`: padrões S/T/x/EP/Episódio, duplas, segmentos, temporada em diretório, filmes/especiais, números técnicos/anos, absolutos e alias Gumball.
- `tests/scanner.test.ts`: dry-run, exclusões, symlink, DB temporário, raiz indisponível, descoberta pendente, cancelamento, movimento e proteção de título manual.
- Compatibilidade scheduler: `legacy-scheduler-compat.test.ts`, `multi-station-scheduler.test.ts`.
- TMDB: `tmdb-service.test.ts` cobre busca pt-BR/original, cache/offline, temporada, dados localizados, conflitos, E##S##, composto, ordem customizada, correção, locks e undo. `admin-tmdb.test.ts` cobre sessão autenticada e validação.
- Validação final em 2026-12-21: `npm run build:dev` passou; `npm test` passou (9 arquivos, 0 falhas); `git diff --check` e `git diff --cached --check` passaram.
- Relatório isolado `npm run tmdb:dev -- report`: credencial presente, catálogo remoto indisponível, sete séries sem vínculo e sem episódios em cache. Diagnóstico separado: DNS retornou `EAI_AGAIN`; a tentativa HTTPS também falhou em resolução (`EAI_AGAIN`), antes de resposta HTTP. Assim, autenticação da chave não pôde ser validada. Nenhuma consulta autenticada concluiu, nenhum vínculo foi criado e nenhum título foi alterado.
- Testes TMDB usam fixtures locais; validam fluxo de serviço/revisão e não substituem integração real. Scanner real dry-run está em `SCANNER-ACERVO.md`.

## Matriz planejada
Nomenclatura/coleção; varredura incremental/exclusões/disco ausente; preservação e migration; herança; múltiplas emissoras; TMDB/Gemini com mocks; fila e retomada; segmentos e Range; sincronização; fallback; compatibilidade legada; UI desktop/mobile; desempenho com dataset sintético.

Testes devem usar diretórios temporários e mídia sintética; nunca operar arquivos pessoais nem chamar APIs pagas. Testes TMDB usam fetch fixture, sem cotas reais. Fases 4+ continuam sem testes até serem implementadas.
