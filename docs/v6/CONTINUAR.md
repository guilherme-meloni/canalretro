# Continuidade CanalRetro v6

## Estado
Fase 1 concluída; Fase 2 aprovada e checkpoint local `34e0465 feat(v6): intelligent incremental media scanner`. Fase 3 implementada em código e validada por fixtures; falta a prévia real porque a requisição TMDB falha por rede, apesar da credencial existir. Produção foi migrada manualmente pelo usuário para `/home/servidor/projetos/TV-prod` (v5, porta 3000, DB/config independentes); não repetir nem modificar. Desenvolvimento v6 está em `/home/servidor/projetos/TV`, `.dev-v6`, porta 3001, saída `dist-dev`. Nenhum título real foi aplicado.

## Implementação concluída
- Migrations v1–v3: emissoras, memberships, blocos e `schedule.station_id` com índices; Retro legado associado ao Cartoon Network.
- Backup SQLite online via `db.backup()` antes de migrations pendentes; reaplicação idempotente.
- Admin de estações/blocos extraído para plugin Fastify com DB injetável.
- Um `MultiStationScheduler` por processo para emissoras ativas sem alias legado. Filas/histórico isolados por station_id, filtros de biblioteca/bloco e associação de bumpers/chamadas.
- Retro, Canal Filmes e canais individuais preservados nos schedulers anteriores; Retro escreve station_id Cartoon Network.
- Estado de emissoras ativas servido pelas rotas de now/catálogos web e TV.
- Reinício preserva queued; itens queued vencidos são finalizados; fila limitada a 8.
- Política padrão de transição: item atual termina; bloco novo vale a partir do item seguinte. Cortes exatos ficam na Fase 9.

## Auditoria/bugs corrigidos
As falhas de migration v3 vieram de fixtures incompletos (schedule ausente ou sem start_time/end_time), não da migration. Fixtures agora reproduzem schema v5 e as expectativas foram mantidas. A simulação encontrou queued expirados presos na contagem; scheduler agora encerra-os.

## Validação final
- `npm test`: 5 arquivos de teste passaram, 0 falharam.
- `npm run build`: passou.
- `git diff --check`: passou.
- Migrations v5→v3 e v1/v2 já aplicadas→v3, reexecução, `foreign_key_check` vazio e rejeição de FK inválida.
- Compatibilidade conjunta: Retro, Filmes, séries e scheduler multiemissora em bancos temporários.
- 24h, 5 emissoras: 315 itens; 5.152 consultas do scheduler; máximo 8 queued por emissora; heap 124.910.096 bytes; DB 245.760 bytes. Sem gap, sobreposição ou vazamento conforme asserts.
- Memória é heap global de ts-node/test runner; query count cobre scheduler instrumentado, não todo o processo. DB size é arquivo sintético isolado.

## Limitações
- Sem interface visual de emissoras/blocos (Admin API existe; UI é fase posterior).
- Filtros de categoria ainda não são efetivos porque modelo relacional de categorias pertence à fase posterior; regras de série, bumpers e chamadas funcionam.
- Scheduler compartilhado gera episódios completos e bumper/chamada configurados; sem análise IA.
- Histórico é mantido em schedule, sem retenção automática para evitar perda de histórico.
- A simulação inclui cinco emissoras genéricas ativas; compatibilidade dos schedulers legados foi validada em fixture separado, não na mesma simulação cronológica conjunta.

## Próximo passo
Aguardar validação da arquitetura. Depois iniciar exclusivamente a Fase 2 conforme `PLANO.md`.

## Preparação de ambientes (2026-12-21)
- Checkpoint local `c7ec335 feat(v6): conclude phase 1 - multi-station infrastructure`, sem push.
- `.dev-v6` criado sem copiar config/hash. `dev:setup`, `build:dev`, `dev:isolated`/`dev:status` foram exercitados; smoke test loopback 3001 encerrou normalmente.
- DB/config/session secret/cache/log/tmp/state/built output separados. `dist-dev` não sobrescreve `dist` da produção.
- Snapshot opcional `--from-db` usa `better-sqlite3` readonly + backup API; exercitado contra SQLite sintético WAL.
- Worktree v5 preparado em `/home/servidor/projetos/TV-prod`, detached `4aed99f`; dependências instaladas e build passou. Sem config/banco, sem servidor iniciado.
- Consulta final de leitura confirmou produção PID 62653/62686 ainda active, Restart=no. Não reiniciei nem alterei unit.
- Fora do commit: `retroplay.sh`, configs privadas e dados. `.env.example` contém um valor com formato de chave; `Refatorar.txt` contém hash em texto histórico. Revisar/rotacionar separadamente.

## Estado atualizado e scanner Fase 2
- Produção já está em TV-prod por ação manual do usuário. Nenhuma ação posterior pode repetir migração, tocar TV-prod ou systemd.
- `.dev-v6` verificado existente/parado sem executar setup. DB/config/session/cache/log/tmp/state independentes.
- Ler AGENTS.md e PLANO.md. A inspeção do acervo deve limitar-se às roots sob `/nas/midia` presentes na configuração autorizada e a metadados de filesystem/ffprobe, nunca conteúdo pessoal.

## Scanner Fase 2 (execução 2026-12-21)
- Scanner implementado em `src/services/scanner.ts`; identificador em `src/services/episode-identifier.ts`; migration v4 cria `scanner_file_state`, `scanner_pending` e `scanner_runs`.
- CLI: `npm run scan:dev -- full|incremental|series|reprocess [--series SLUG] [--dry-run]`. Descoberta de pastas sob raiz autorizada: `npm run scan:dev -- discover --root /nas/midia --exclude nome1,nome2`. API autenticada: `POST /api/admin/rescan`, `GET /api/admin/scanner`, `POST /api/admin/scanner/:action` (pause/resume/cancel), `POST /api/admin/scanner/discover`.
- `.dev-v6` recebeu configuração isolada das sete bibliotecas autorizadas via `npm run dev:import-libraries`; não copia hash de administrador. Banco legado já importado readonly/backup para o banco v6 isolado.
- Validação dry-run completa: 14 raízes, 7 séries, `seriesFiles=1.712`, 1.736 arquivos, 1.683 episódios identificados, 3 ambíguos, 25 sem identificação, 7 candidatos a filme e `otherMedia=18` bumpers/chamadas. Partição exata: 1683+3+25+7+18=1736. 0 ausentes, 0 movidos, 0 candidatos a duplicata, 0 corrompidos, 0 parciais, 0 chamadas FFprobe. 1.729 itens correspondem a caminho conhecido, 7 candidatos a arquivo novo (inclui itens de biblioteca não episódicos). Tempo 712 ms. RSS iniciou em 116.035.584 bytes e terminou/pico em 123.621.376 bytes.
- Por série: Apenas um Show 123 (120/2/0 + 1 filme); Hora de Aventura 294 (290/1/3); Os Simpsons 506 (506/0/0); A Grande Família 485 (485/0/0); Gumball 36 (36, ordem absoluta); Pica-Pau 197 (197, ordem absoluta); Futurama 71 (49 identificados, 22 pendentes). Métricas entre parênteses são identificados/ambíguos/sem identificação.
- Casos registrados: `Gumball 01 - Lokendo` agora vira candidato absoluto e coleção sequencial define episódio 1; `000 Pica Pau - Ataca Novamente` vira ordem absoluta 0; `Apenas Um Show O Filme 2015 720p...` vira candidato a filme; `13E14E15E16 - Venha Comigo` continua pendente em vez de inventar associação; `s03e1-19` em nome de pasta não vira episódio 1.
- Testes finais: `npm run build:dev` passou; `npm test` passou (7 arquivos, 24 casos de teste, 0 falhas); `git diff --check` passou. Dry-run final concluído sem erros.
- Limitações conhecidas: detecção de duplicatas é conservadora (mesmo tamanho + assinatura rápida derivada de mtime; sem hash completo); arquivos legados pré-existentes só são reprocessados para revisão, metadados do usuário não são sobrescritos; descoberta de pastas é apenas imediata e exige lista explícita de exclusões; itens existentes não foram reprobeados, por isso zero FFprobe não demonstra integridade técnica de todo o acervo. Títulos/temporadas sem evidência permanecem pendentes.
- Próxima tarefa original: auditar diff/status e arquivos sensíveis, confirmar documentação da Fase 2; Fase 2 foi então commitada como `34e0465`, sem push.

## Fase 3 — TMDB e correspondência (2026-12-21)
- Migration v5 criada e aplicada somente ao `.dev-v6` por `initDb()`; testes de migration mantêm DBs temporários.
- Serviço `src/services/tmdb-service.ts`: busca de séries em pt-BR/original, vínculo explícito, seasons/episodes, cache persistente, leitura offline do cache, validação de resposta, timeout/retry/backoff. Não loga segredo.
- Matching `EpisodeMatcher`: normalização de acentos/pontuação, título aproximado, temporada/episódio, E##S##, compostos, ordem absoluta/customizada, conflito explícito e score rotulado como heurístico (não probabilidade).
- Revisão `EpisodeReviewService`: preview sem update de `media`, aplicar campos explicitamente, aprovar/rejeitar/lote, corrigir, associar múltiplos episódios, shift/season/order, locks, histórico e undo. Correção manual bloqueia só os campos mudados; associação a episódio de outro TMDB ID é recusada.
- CLI `npm run tmdb:dev -- ...` e rotas autenticadas `/api/admin/tmdb/*` registrados em `src/index.ts`. Não há UI, conforme limite de não iniciar Fase 4.
- Inspeção de `.dev-v6`: 7 séries, 1.712 arquivos de série dentro do total scanner 1.736; sem série ligada a TMDB, catálogo/cache sem dados remotos. `credentialConfigured=true`; `npm run tmdb:dev -- search futurama Futurama` terminou em `TMDB network request unavailable`. Valor da chave não foi exibido/logado.
- Casos reais documentados em `docs/v6/TMDB-RELATORIO.md`: 22 Futurama em padrão `E##S03` e dados locais S01E##; final de Hora de Aventura `13E14E15E16` (~44m48s); dois curtas (~171s/~168s); Pica-Pau 000–196 sem prova de ordem exibida; 36 Gumball em ordem numérica sem catálogo; filme Apenas Um Show com E2015; um rótulo suspeito em Simpsons. A Grande Família está sem correspondência oficial verificada.
- Nenhum título foi aplicado; nenhum arquivo de mídia foi modificado; `TV-prod`, systemd e banco de produção não foram acessados.
- Validação final 2026-12-21: `npm run build:dev` passou; `npm test` passou (9 arquivos, 0 falhas); `git diff --check` e `git diff --cached --check` passaram. Nenhum processo anterior de teste estava ativo ao retomar.
- Diagnóstico externo: presença da credencial confirmada sem ler seu valor; DNS e HTTPS falham com `EAI_AGAIN` antes de resposta HTTP. Autenticação não pôde ser avaliada. `tmdb:dev report` confirma zero vínculos e zero episódios em cache; nenhum título foi alterado.
- Arquivos F3 modificados/adicionados: `package.json`, `src/db/migrations.ts`, `src/index.ts`, `tests/migrations.test.ts`, `src/services/tmdb-service.ts`, `src/services/episode-review.ts`, `src/routes/admin-tmdb.ts`, `scripts/tmdb-v6.js`, `tests/tmdb-service.test.ts`, `tests/admin-tmdb.test.ts`, `docs/v6/PLANO.md`, `PROGRESSO.md`, `ARQUITETURA.md`, `BANCO-DE-DADOS.md`, `DECISOES.md`, `TESTES.md`, `CONTINUAR.md`, `TMDB-RELATORIO.md`, `AGENTS.md`, `AMBIENTES.md`.
- Pendência externa real: permitir egress para `api.themoviedb.org`; então buscar IDs candidatos, selecioná-los manualmente, sincronizar temporadas e executar `preview --dry-run` por série. Não atualizar títulos antes da revisão. Esta é a próxima tarefa exata após os checks finais.

## Comandos de continuação
```sh
npm run build:dev
npm test
git diff --check
npm run tmdb:dev -- report
# após rede disponível e seleção manual de ID:
npm run tmdb:dev -- search futurama Futurama
npm run tmdb:dev -- link futurama <tmdb-id-selecionado>
npm run tmdb:dev -- refresh futurama
npm run tmdb:dev -- preview futurama --dry-run
```

## Checkpoint de transferência após validação final
- A implementação local da Fase 3 está validada pelos testes com fixtures e pelo build, mas a integração externa segue pendente por falha de resolução DNS (`EAI_AGAIN`). Não avançar para a Fase 4.
- Estado Git encontrado: branch `Frajo`, HEAD `34e0465`; alterações da Fase 3 já estavam staged. `retroplay.sh` também estava staged, mas é arquivo pessoal e deve permanecer fora do commit. Criar commit local somente com os arquivos pertinentes da Fase 3/documentação e não fazer push.
- Ambiente de desenvolvimento parado; `npm run dev:status` reportou `.dev-v6` configurado em `127.0.0.1:3001`. Produção permanece separada em `/home/servidor/projetos/TV-prod`, sem acesso nesta validação.
- Próxima ação exata: concluir revisão do diff sensível, registrar o resultado da integração no relatório, fazer commit local `feat(v6): TMDB integration and episode metadata review` sem `retroplay.sh` e sem push. Depois, aguardar liberação de DNS/HTTPS para validar a API real, escolher IDs manualmente e rodar previews dry-run; nenhuma aplicação automática de títulos.
