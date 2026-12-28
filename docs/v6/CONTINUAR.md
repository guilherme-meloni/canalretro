# Continuidade CanalRetro v6

## 6C • Adendo de 24/12/2026

Ver [aprovação, reversão, sinopses, backup e testes](FASE-6C.md). Implementação no workspace e build dist-dev. Sem mudança de esquema ou aplicação no catálogo real. O processo DEV não foi reiniciado. Conferir trabalhos ativos e obter autorização antes de reiniciar. Preservar o conjunto de três bancos e todas as alterações locais. As decisões para fases posteriores estão apenas registradas no PLANO.md. O pedido original da 6C não apareceu no histórico disponível, conferir eventual escopo adicional.

## 6B.2 • Auditoria e qualidade em 24/12/2026

Central 6B.1 aprovada visualmente. Manter as cinco abas. DEV 3001 com validação 6B.2.1 e prévias locais de recuperação e de associação TMDB separadas. Ver [relatório e roteiro](FASE-6B.2.md). Trabalho 7 com 36 episódios de A Grande Família preservado. Somente em cópia temporária, 73 de 311 propostas passaram a 204 de 311 disponíveis para revisão. As 131 recuperações e 34 correspondências elegíveis aguardam decisão do usuário. Não aplicar ao catálogo real nem iniciar Gemini sem autorização. Backups verificados em .dev-v6/data/backup-6b2-yc4vvz4s/. Sem alteração estrutural. Build DEV, 11 testes de análise, suíte completa de 16 arquivos e Playwright com banco temporário passaram. Sem commit ou push. Permanecer na 6B.2.

## 6B.1 • Refinamento da Central de IA em 23/12/2026

DEV 3001 serve a Central em cinco abas, iniciando em Para revisar. Na conferência havia cinco trabalhos concluídos e uma análise parcial aguardando decisão (uma categoria e duas intensidades). O resultado 5 só preserva o total de sete descartes. A auditoria individual começa nas novas respostas e acompanha o cache novo, sem reconstrução de registros anteriores.

As marcas de arquivo e lixeira ficam em canalretro.db.reviews.sqlite, junto ao banco DEV. Preservar esse arquivo junto com o banco em backups e restaurações. A exclusão definitiva é separada e restrita a registros descartados sem aplicação, decisão ou revisão pendente. Limpezas genéricas preservam trabalhos ativos e propostas pendentes. A contabilização diária continua em ai_usage_events.

Build DEV, 23 testes direcionados e Chromium com 500 trabalhos simulados passaram. Verificados paginação, integridade SQLite, prévia, restauração e proteção do consumo e das aplicações. Sem análise real, exclusão de dados do usuário, commit ou push. Aguardando revisão manual da interface.

## 6B.1 • Entrega 5 e ponto de retomada em 23/12/2026

DEV 3001 atualizado com classification-v2.1. Ver [diagnóstico, integrações, limitações e roteiro](FASE-6B.1.md). Fontes opcionais em Ajustes e série, pesquisa e identificação auxiliar, revisão parcial, edição auditada e nova análise pelo modal. Histórico v1 preservado. Build DEV, suíte completa de 16 arquivos, sintaxe dos módulos, diff e teste direcionado Chromium com respostas simuladas passaram. Rotas verificadas no DEV com API protegida (401) e módulo JS disponível (200). APIs públicas exercitadas sem Gemini. Próxima validação é uma análise explícita do usuário. Não iniciar Fase 7. IMDb apenas por referência. Permissões de wikis candidatas e fornecedor oficial JSON continuam pendentes.


## Estado atual — Fase 6B em implementação local (2026-12-23)

A Fase 6A foi validada pelo usuário. O teste real de conexão previamente autorizado concluiu com 1 requisição, 12 tokens e 0 falhas; a credencial já existe no ambiente DEV e não deve ser solicitada, exibida ou alterada. A implementação da Fase 6B tem migrations 9 e 10, serviço estruturado, cache/fila, monitor persistente, rotas autenticadas, botão com confirmação e central de revisão; consulte `docs/v6/FASE-6B.md`. O diagnóstico encontrou a assistência desativada (`assistance_enabled=0`); a tentativa chegou ao backend e recebeu 409, sem job nem chamada ao Gemini. O modal agora exibe esse estado antes do envio. Build e suíte final passaram (15/15). Nenhuma análise real foi iniciada.

Nota de preservação: leitura somente do `.dev-v6/data/canalretro.db` encontrou 36 episódios `gumball`, mas 0 associações `Comédia` na tabela `metadata_assignments`; há 1 associação manual de `Humor absurdo` no episódio “Gumball 01 - Lokendo RMZ”. Não alterar nem tentar reconstruir essas classificações sem esclarecimento.

## Estado atual — Fase 6A em implementação local (2026-12-21)

Fase 5.5 foi aprovada pelo usuário; esta etapa implementa somente infraestrutura de IA. Ver `FASE-6A.md`. Migration 8 acrescenta configuração local, métricas e tabela preparada para cache. A integração usa o SDK oficial `@google/genai` e modelo inicial `gemini-3.1-flash-lite`; nenhum segredo está cadastrado e nenhum conteúdo real foi enviado.

Cadastro de chave: `npm run ai:setup` no terminal do DEV. A tela Configurações mostra credencial apenas como estado booleano e oferece teste manual genérico. Sem chamada automática, sem fallback pago e com repetição do SDK desligada. Migration 8 aplicada somente ao banco DEV. Build passou, suíte completa passou com 14 arquivos/0 falhas, testes direcionados da IA 7/7 e diff checks limpos. DEV ativo em PID 207195 na porta 3001; GET `/admin` retorna 200 e `/api/admin/ai/status` sem sessão retorna 401. Não há chave configurada nem teste real ao Gemini. A verificação visual autenticada ainda depende do usuário; não foi automatizado o login do administrador.

Arquivos principais: `src/services/ai-assistant.ts`, `src/services/gemini-provider.ts`, `src/routes/admin-ai.ts`, `scripts/ai-setup.js`, `public/admin/js/pages/settings.js`, `tests/ai-assistant.test.ts`. O estado DEV/porta/Tailscale deve ser consultado com `npm run dev:status`; após compilar, reiniciar somente pelo `npm run dev:isolated` se necessário. Não executar `dev:setup`.

## RETOMADA FASE 5.5 — validação local 2026-12-21

### Atualização pós-instalação de dependências (posterior às notas abaixo)

O usuário instalou `at-spi2-core`; Chromium e Firefox iniciam corretamente com Playwright em `/tmp/canalretro-browser-test/browsers`, sem dependências compartilhadas ausentes. `npm run dev:status` confirma o DEV ativo em PID 188414, bind `100.89.81.37:3001` e DB `.dev-v6`; não foi reiniciado. A primeira rodada browser descobriu e corrigiu duas regressões no lote de classificação (IDs texto na leitura agrupada e ação Concluir não fechava o modal). O teste de serviço agora verifica a presença efetiva de Comédia nos 36 episódios sintéticos. O Playwright completo ainda está em andamento; veja o estado atualizado em `FASE-5.5.md` antes de declarar a fase pronta.

O DB real foi consultado em modo somente leitura e mantém exatamente 36 associações diretas de Comédia. Nenhum teste de escrita foi executado nele. O DB sintético, usuário e sessão Playwright ficam exclusivamente sob `/tmp`.

Este registro é mais recente que o estado abaixo. A auditoria de código confirmou as entregas já implementadas descritas em `FASE-5.5.md`; não foi necessário reescrever componentes. O estado Git preserva 20 arquivos modificados e dois novos, sem staged/commit. `npm run build:dev` passou, `npm test` passou em 13/13 arquivos e `git diff --check`/`git diff --cached --check` passaram.

A rodada Playwright da Fase 5.5 não pôde iniciar: Chromium e Firefox estão instalados em `/tmp/canalretro-browser-test/browsers`, mas Chromium termina por falta de `libatk-1.0.so.0`, inclusive fora do sandbox. Portanto os fluxos visuais/interativos e screenshots Fase 5.5 continuam pendentes. Capturas anteriores da Fase 5 não comprovam essa rodada. O roteiro temporário está em `/tmp/canalretro-studio-repro/fase55-functional.cjs`.

O DEV foi iniciado com `npm run dev:isolated`; status observado: PID 188414, bind Tailscale `100.89.81.37:3001`, DB/config isolados em `.dev-v6`. Não fazer commit antes da aprovação visual, não iniciar Fase 6 e não usar o DB experimental para testes destrutivos. Ver pendências detalhadas em `FASE-5.5.md`.

## ESTADO ATUAL — 2026-12-21 — Fase 5 implementada, validação final

Esta seção prevalece sobre os registros abaixo. A Fase 4 foi commitada localmente em `a522480`. Branch `Frajo`; sem commit/push da Fase 5 e sem avanço para a Fase 6. Produção permanece separada em `TV-prod` e não foi tocada. O usuário confirmou que acessa o Studio pelo Tailscale e que a interface abre; não investigar o HTTP 000 do sandbox nem mexer em rede.

- Fase 5 implementada no código e em validação. Migrations v6 `relational_metadata_categories_and_profiles` e v7 `saved_metadata_filters`; service `src/services/categorization.ts`, rotas autenticadas `src/routes/admin-categorization.ts`, UI `public/admin/js/pages/organization.js` e aba Classificação na série.
- v6 já estava aplicada ao banco experimental quando a migration v7 foi adicionada; após reiniciar o DEV, versões 1–7 confirmadas, 17 dimensões/151 categorias, `foreign_key_check` vazio e zero associações salvas. Nenhuma classificação foi aplicada ao catálogo real.
- Escopo implementado: dimensões/categorias/sinônimos/hierarquia/merge, atribuição N:N com origem e lock, herança série→episódio resolvida em consulta, exceções e restauração, escalas, personagem/elenco/aparições, relações de episódio, metadados técnicos/eventos, relação editorial e permissão por emissora, presets, perfis de programação, filtros paginados, sugestões futuras e lotes com versão/undo.
- UI funcional atual: gerência de categorias/personagens, presets (criar/editar/aplicar/duplicar/excluir), perfis (editar, pesos por contexto), classificação e escalas de série, filtros da biblioteca com paginação no servidor e favoritos, seleção de episódios da página e lote de adição. Limites de operações em massa e campos ainda não expostos estão listados em `CATEGORIZACAO.md`.
- `npm run build:dev` passou; `npm test` passou 13 arquivos/0 falhas, incluindo filtro persistido e paginação filtrada no servidor. `git diff --check` e `git diff --cached --check` passaram. Benchmark sintético registrado em `TESTES.md`.
- Chromium e Firefox foram verificados em quatro viewports, sem erros JS ou overflow horizontal. Fluxo de filtro não classificado + favorito testado em Chromium a 1366×768 e 390×844, listando uma série. Screenshots em `/tmp/canalretro-studio-repro/fase5-{chromium,firefox}-*.png`; browser tests usaram usuário/DB temporários e não alteraram as credenciais `.dev-v6`.
- `npm run dev:status`: ativo PID 171952, bind Tailscale `100.89.81.37:3001`, localhost `127.0.0.1:3001`. O usuário já validou pessoalmente o acesso remoto. APIs administrativas continuam autenticadas.
- Rodada visual final pós-colapso passou em Chromium e Firefox, quatro viewports, sem pageerror ou overflow horizontal. Capturas em /tmp/canalretro-studio-repro/fase5-*.png.
- A interface ainda tem operações de lote/campos avançados disponíveis só via serviço/API, listados em `CATEGORIZACAO.md`.
- Após as verificações, próximo passo é validação manual do usuário de categorias/herança/lotes e revisão visual. Não fazer commit antes da aprovação visual e não iniciar Fase 6.

## Registro histórico — estado antes da conclusão da Fase 4

Os itens abaixo documentam a retomada anterior e foram superados pela seção ESTADO ATUAL acima.

- Branch `Frajo`, HEAD `d3887cc`; Fase 4 implementada e ainda sem commit. Não fazer commit da interface nem avançar para Fase 5.
- Produção está em `/home/servidor/projetos/TV-prod`, ativa em 3000, systemd habilitado com `Restart=on-failure`; não alterar produção/systemd.
- Desenvolvimento `.dev-v6` está ativo via Tailscale em `100.89.81.37:3001`; localhost também funciona em `127.0.0.1:3001`. Consultar `npm run dev:status` antes de qualquer ação; não reiniciar se estiver ativo.
- TMDB real: por confirmação do usuário, Futurama está ligada ao ID 615 no DB experimental, com 12 temporadas e 170 episódios em catálogo. A última prévia conhecida dos 71 arquivos foi 2 `suggested`, 58 `ambiguous`, 11 `no_match`. Nenhum desses números foi recalculado nesta retomada.
- Algoritmo atual reconhece padrão invertido `E##S##`, compostos, títulos normalizados, numeração local e ordem customizada gravada manualmente. Não há implementação que importe/compare automaticamente ordens de produção e exibição do TMDB. O refinamento para divergência dessas ordens está incompleto; as propostas atuais exigem revisão e não aplicam títulos pela prévia.
- Causa da tela preta: `.auth-shell` e `.app` definiam `display:grid`, prevalecendo sobre `hidden`; a auth escondida seguia no fluxo com `min-height:100vh` e ficava sobre/antes do painel. Em Playwright Chromium o documento media 1536 px em viewport 768 px e o elemento no centro era o formulário, mesmo após login. Corrigido em `layout.css` com regra específica para `#auth[hidden]` e `#app[hidden]`.
- Correções adicionais: 401 de senha inválida não dispara evento de sessão expirada; router aguarda render async e apresenta estado de erro/retry; shell tem estado inicial visível de carregamento; favicon próprio evita 404.
- Regressão automatizada em `tests/admin-shell.test.ts`. Testes visuais temporários com Playwright e credencial/banco próprios em `/tmp`; nenhum dado de autenticação do `.dev-v6` foi alterado.
- Testes Playwright concluídos em Firefox e Chromium nos 4 viewports. Em ambos: senha incorreta mostrou erro sem sair da tela; login correto, reload, logout/relogin, navegação e API HTTP 500 simulada com retry passaram. `pageerror` ficou vazio. Screenshots pós-correção: `/tmp/canalretro-studio-repro/{chromium,firefox}-{1366x768,1920x1080,2560x1080,390x844}.png`.
- Geometria confirmada: antes do fix Chromium 1366×768 tinha `body=1536`, auth visível por CSS mesmo com hidden, app a y=768 e hit-test central no campo Senha. Depois `auth display=none`, rect 0×0, app em y=0, body=814 pelo conteúdo real. Firefox deu body=815; em 1920×1080/2560×1080 body=1080, sem viewport extra; mobile 390×844 ficou 1023 pelo conteúdo real, sem auth invisível.
- `npm run build:dev` passou. `npm test`: 12 arquivos, 0 falhas. `git diff --check` e `git diff --cached --check` passaram.
- Dev status após validação: ativo, PID 155114, bind em Tailscale `100.89.81.37:3001`, localhost proxy `127.0.0.1:3001`; não reiniciar.
- Próxima ação: usuário validar manualmente Firefox pelo Tailscale, em especial reprodução/player/stream real e operações admin que escrevem no banco. Nenhuma senha `.dev-v6` foi usada no teste automatizado; a correção de shell não está commitada.

### Matriz da Fase 4 (estado vigente)

- **Integrado ao backend:** início/dashboard, transmissão, emissoras, biblioteca paginada, detalhe/episódios, revisão TMDB, scanner, grade/blocos, ajustes.
- **Prévia local:** editor de bumpers; as marcações não são salvas nem publicadas.
- **Vazio por fase futura:** Gemini/revisões de IA (Fase 6), segmentos e publicação de bumpers (Fases 7/8), programação avançada (Fase 9), categorias/herança (Fase 5).
- **Incompleto:** comparação/importação automática de ordens TMDB de produção/exibição; validação real do catálogo das outras seis séries; reprodução FFmpeg end-to-end em navegador durante esta retomada.
- **Teste visual já realizado:** Chromium e Firefox em 1366×768, 1920×1080, 2560×1080 e 390×844, login incorreto/correto, reload, logout/relogin, navegação e falha simulada de API.

## Registro histórico — estado antes da validação de fases posteriores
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

## Registro histórico — preparação inicial de ambientes (2026-12-21)
- Checkpoint local `c7ec335 feat(v6): conclude phase 1 - multi-station infrastructure`, sem push.
- `.dev-v6` criado sem copiar config/hash. `dev:setup`, `build:dev`, `dev:isolated`/`dev:status` foram exercitados; smoke test loopback 3001 encerrou normalmente.
- DB/config/session secret/cache/log/tmp/state/built output separados. `dist-dev` não sobrescreve `dist` da produção.
- Snapshot opcional `--from-db` usa `better-sqlite3` readonly + backup API; exercitado contra SQLite sintético WAL.
- Worktree v5 preparado em `/home/servidor/projetos/TV-prod`, detached `4aed99f`; dependências instaladas e build passou. Sem config/banco, sem servidor iniciado.
- Consulta final de leitura confirmou produção PID 62653/62686 ainda active, Restart=no. Não reiniciei nem alterei unit.
- Fora do commit: `retroplay.sh`, configs privadas e dados. `.env.example` contém um valor com formato de chave; `Refatorar.txt` contém hash em texto histórico. Revisar/rotacionar separadamente.

## Registro histórico — estado e scanner Fase 2
- Produção já está em TV-prod por ação manual do usuário. Nenhuma ação posterior pode repetir migração, tocar TV-prod ou systemd.
- `.dev-v6` verificado existente/parado sem executar setup. DB/config/session/cache/log/tmp/state independentes.
- Ler AGENTS.md e PLANO.md. A inspeção do acervo deve limitar-se às roots sob `/nas/midia` presentes na configuração autorizada e a metadados de filesystem/ffprobe, nunca conteúdo pessoal.

## Registro histórico — scanner Fase 2 (execução 2026-12-21)
- Scanner implementado em `src/services/scanner.ts`; identificador em `src/services/episode-identifier.ts`; migration v4 cria `scanner_file_state`, `scanner_pending` e `scanner_runs`.
- CLI: `npm run scan:dev -- full|incremental|series|reprocess [--series SLUG] [--dry-run]`. Descoberta de pastas sob raiz autorizada: `npm run scan:dev -- discover --root /nas/midia --exclude nome1,nome2`. API autenticada: `POST /api/admin/rescan`, `GET /api/admin/scanner`, `POST /api/admin/scanner/:action` (pause/resume/cancel), `POST /api/admin/scanner/discover`.
- `.dev-v6` recebeu configuração isolada das sete bibliotecas autorizadas via `npm run dev:import-libraries`; não copia hash de administrador. Banco legado já importado readonly/backup para o banco v6 isolado.
- Validação dry-run completa: 14 raízes, 7 séries, `seriesFiles=1.712`, 1.736 arquivos, 1.683 episódios identificados, 3 ambíguos, 25 sem identificação, 7 candidatos a filme e `otherMedia=18` bumpers/chamadas. Partição exata: 1683+3+25+7+18=1736. 0 ausentes, 0 movidos, 0 candidatos a duplicata, 0 corrompidos, 0 parciais, 0 chamadas FFprobe. 1.729 itens correspondem a caminho conhecido, 7 candidatos a arquivo novo (inclui itens de biblioteca não episódicos). Tempo 712 ms. RSS iniciou em 116.035.584 bytes e terminou/pico em 123.621.376 bytes.
- Por série: Apenas um Show 123 (120/2/0 + 1 filme); Hora de Aventura 294 (290/1/3); Os Simpsons 506 (506/0/0); A Grande Família 485 (485/0/0); Gumball 36 (36, ordem absoluta); Pica-Pau 197 (197, ordem absoluta); Futurama 71 (49 identificados, 22 pendentes). Métricas entre parênteses são identificados/ambíguos/sem identificação.
- Casos registrados: `Gumball 01 - Lokendo` agora vira candidato absoluto e coleção sequencial define episódio 1; `000 Pica Pau - Ataca Novamente` vira ordem absoluta 0; `Apenas Um Show O Filme 2015 720p...` vira candidato a filme; `13E14E15E16 - Venha Comigo` continua pendente em vez de inventar associação; `s03e1-19` em nome de pasta não vira episódio 1.
- Testes finais: `npm run build:dev` passou; `npm test` passou (7 arquivos, 24 casos de teste, 0 falhas); `git diff --check` passou. Dry-run final concluído sem erros.
- Limitações conhecidas: detecção de duplicatas é conservadora (mesmo tamanho + assinatura rápida derivada de mtime; sem hash completo); arquivos legados pré-existentes só são reprocessados para revisão, metadados do usuário não são sobrescritos; descoberta de pastas é apenas imediata e exige lista explícita de exclusões; itens existentes não foram reprobeados, por isso zero FFprobe não demonstra integridade técnica de todo o acervo. Títulos/temporadas sem evidência permanecem pendentes.
- Próxima tarefa original: auditar diff/status e arquivos sensíveis, confirmar documentação da Fase 2; Fase 2 foi então commitada como `34e0465`, sem push.

## Registro histórico — implementação inicial da Fase 3 (2026-12-21)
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
- Atualização posterior do usuário: no terminal do servidor, a busca autenticada de Futurama funcionou e retornou ID 615, data 1999-03-28 e metadados pt-BR. Neste ambiente da sessão, `link futurama 615` voltou a falhar com `TMDB network request unavailable`, antes de gravar vínculo; as buscas das outras seis séries também falharam. Nenhum refresh/cache real/preview ocorreu nesta sessão. O estado pode divergir entre o terminal do usuário e o executor.
- Arquivos F3 modificados/adicionados: `package.json`, `src/db/migrations.ts`, `src/index.ts`, `tests/migrations.test.ts`, `src/services/tmdb-service.ts`, `src/services/episode-review.ts`, `src/routes/admin-tmdb.ts`, `scripts/tmdb-v6.js`, `tests/tmdb-service.test.ts`, `tests/admin-tmdb.test.ts`, `docs/v6/PLANO.md`, `PROGRESSO.md`, `ARQUITETURA.md`, `BANCO-DE-DADOS.md`, `DECISOES.md`, `TESTES.md`, `CONTINUAR.md`, `TMDB-RELATORIO.md`, `AGENTS.md`, `AMBIENTES.md`.
- Pendência externa real: permitir egress para `api.themoviedb.org`; então buscar IDs candidatos, selecioná-los manualmente, sincronizar temporadas e executar `preview --dry-run` por série. Não atualizar títulos antes da revisão. Esta é a próxima tarefa exata após os checks finais.

## Comandos registrados no checkpoint inicial (referência histórica)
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

## Registro histórico — primeira entrega da Fase 4 antes da correção visual
- O usuário autorizou a Fase 4. O protótipo original foi localizado na raiz como `canalretro-studio.html` (não no caminho citado `referencias/`); permanece intacto e não rastreado.
- Frontend organizado em `public/admin/`: HTML, CSS modular, cliente API, router/state/atalhos e módulos por tela. Sem framework ou dependência nova. Design Gruvbox foi extraído do protótipo.
- Telas integradas: Início, Transmissão/emissoras, Biblioteca paginada, detalhes/episódios, revisão TMDB, Scanner, Programação/blocos, Ajustes. Bumpers mantém editor local experimental sem upload ou publicação; Revisões IA é estado vazio até Fase 6.
- Rotas novas em `src/routes/admin-studio.ts`: logout; config GET/PATCH protegida e sem hash; summary; library series/episodes; PATCH de episódio com histórico/locks; endpoints de lock; schedule por intervalo. Não há migration.
- Um erro 500 ao editar metadado bloqueado foi corrigido: a API agora retorna HTTP 409. Teste de rota confirma edição auditada, lock e caminho físico intacto.
- Validação: `npm test` passou (10 arquivos, 0 falhas); `npm run build:dev` passou; sintaxe de módulos JS verificada; diff checks passaram. `npm run dev:status`: desenvolvimento configurado e parado, `127.0.0.1:3001`, DB `.dev-v6` e saída `dist-dev`.
- Teste visual automatizado não executado: sem browser/Playwright/Puppeteer disponível. O usuário deve revisar visualmente usando `docs/v6/TESTES-MANUAIS.md`. Não fazer commit definitivo da interface antes dessa revisão.
- `docs/v6/ADMIN.md` contém auditoria tela a tela, rotas e limitações. `docs/v6/TESTES-MANUAIS.md` contém roteiro desktop/mobile.
- Nenhum commit foi criado nesta etapa. Preservar alterações preexistentes, a referência `canalretro-studio.html` e o pessoal `retroplay.sh`; não tocar produção.
- Próxima ação: inspeção do diff/rotas e revisão visual do usuário; corrigir discrepâncias observadas e reexecutar `npm run build:dev`, `npm test`, `git diff --check` e `git diff --cached --check`. Não iniciar Fase 5.

## Registro histórico — primeira validação de acesso Tailscale (2026-12-21)
- `npm run dev:isolated` agora consulta `tailscale ip -4` e usa esse IPv4 específico como bind, sempre na porta 3001. Não usa `0.0.0.0` nem altera firewall/roteador/Funnel.
- `CANALRETRO_DEV_HOST=<IPv4>` sobrescreve o endereço de bind. O endereço deve ser IPv4 unicast específico; wildcard é recusado.
- Quando o bind é remoto, o runner mantém `127.0.0.1:3001` por proxy TCP local, que também transporta WebSocket e streaming sem abrir a interface pública. Se Tailscale não estiver disponível, faz fallback para localhost.
- `npm run dev:status` informa `primaryURL`, `tailscaleURL`, `localhostURL`, bind e origem.
- APIs, streams e assets do Studio usam URLs relativas; os WebSockets existentes validam Origin contra o Host da própria requisição.
- Consultar `npm run dev:status` para endereços e `docs/v6/TESTES-MANUAIS.md` para uso geral. Não configurar produção/systemd.
- Validação executada: `tailscale ip -4` confirmou `100.89.81.37`; `npm run dev:status` mostra o bind `100.89.81.37:3001` e localhost. `GET /api/admin/check-setup`, HTML e CSS retornaram HTTP 200 via Tailscale; handshake WebSocket `/api/controle` retornou 101 e mensagem de pareamento. A consulta `/api/tv/now/retro` retornou programa e caminho relativo `/stream/...`; o fluxo não foi aberto para evitar iniciar transcodificação durante o smoke test. O ambiente ficou iniciado.
- Build e suíte após a alteração: `npm run build:dev` passou; `npm test` passou com 11 arquivos/0 falhas (incluindo teste unitário do bind). Nenhum firewall, roteador, Funnel ou produção foi alterado.

## Registro histórico — checkpoint de transferência anterior à Fase 4
- A implementação local da Fase 3 está validada pelos testes com fixtures e pelo build, mas a integração externa segue pendente por falha de resolução DNS (`EAI_AGAIN`). Não avançar para a Fase 4.
- Estado Git final: branch `Frajo`, commit local `4461330 feat(v6): TMDB integration and episode metadata review`, sobre `34e0465`. `retroplay.sh` permanece staged, pessoal e fora do commit. Não houve push.
- Ambiente de desenvolvimento parado; `npm run dev:status` reportou `.dev-v6` configurado em `127.0.0.1:3001`. Produção permanece separada em `/home/servidor/projetos/TV-prod`, sem acesso nesta validação.
- Build e suíte passaram: npm run build:dev; npm test 13 arquivos, 0 falhas. Diff checks passaram. Mudanças Fase 5 permanecem sem stage/commit; canalretro-studio.html e retroplay.sh continuam não rastreados.
- Próxima ação: validação manual do usuário das categorias, herança, lotes e telas de organização. Não fazer commit antes da aprovação visual e não iniciar Fase 6.

## 6B.1 • Entrega 1
Quatro resultados v1 insuficientes. Os dois episódios tinham sinopse vazia e vínculo não confirmado. As séries tinham sinopse e nenhuma lista de personagens. O catálogo de Gumball contém O Robô, mas o prompt não o usava. A resposta bruta não foi guardada. Corrigidos o filtro de personagens, o descarte integral por listas ausentes e a exigência de classificação global. Prompt classification-v2 com evidências independentes. Build DEV e seis testes de análise passaram em bancos temporários. Sem chamada real ou reprocessamento.

## 6B.1 • Entrega 2
DEV 3001 atualizado. Pesquisa opcional no catálogo TMDB e APIs públicas, cache SQLite adjacente ao banco DEV, isolamento de erros e opções no modal. Consultas públicas reais com Gumball retornaram TVmaze 5, Wikidata 3, Wikipedia PT 3 e EN 3. Testes de enriquecimento e análise passaram. A resposta do Gemini v2 ainda depende de teste explícito do usuário.

## 6B.1 • Entrega 3
Adaptadores para busca MediaWiki por trechos e JSON oficial por contrato, ambos opcionais por série, com licença e permissão declaradas. Três testes de enriquecimento passaram. Fandom e Infosphere inacessíveis para verificação. Wikisimpsons tem licença de texto CC BY-SA 3.0, API não validada. Nenhuma dessas wikis vem ativa. Não presumir autorização.

## 6B.1 • Entrega 4
IMDb somente como referência por ID IMDb de Wikidata/TVmaze. Não há consulta direta, importação nem credencial. A API oficial depende de assinatura AWS, incompatível com o escopo gratuito atual. Autorização de uso pessoal de arquivos não permite criar catálogo derivado indiscriminadamente.
