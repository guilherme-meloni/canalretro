# CanalRetro 6.0 — Progresso

- [x] Início da Fase 0: leitura do README e levantamento inicial.
- [x] Confirmado branch `Frajo`, HEAD `6b990b82b65827332d743665dcb9fa8dccdafcda`, árvore limpa.
- [x] Mapeados schema inicial, scanner e endpoints principais.
- [x] Auditoria detalhada de contratos de API, clientes e streaming; build de referência.
- [x] Fase 1 (fundação): runner de migrations, backup WAL via online backup, emissoras e relações N:N iniciais.
- [x] Exibir Cartoon Network nos catálogos mantendo `retro` como identificador.
- [x] Adicionar endpoints administrativos autenticados para listar/criar/editar identidade de emissoras.
- [x] Listar e substituir associações de séries, bumpers e chamadas com validação e transação.
- [x] Migration v2 para blocos de programação reutilizáveis e relacionamentos de regras.
- [x] Endpoints autenticados para consultar/criar/editar/remover blocos por emissora.
- [x] Resolver bloco ativo por horário local da emissora, inclusive atravessando meia-noite, e disponibilizar prévia administrativa.
- [x] Criar suíte TypeScript inicial para migrations e resolução temporal; `npm test` executa os testes.
- [x] Extrair rotas de emissoras/blocos para plugin Fastify com DB injetável e cobrir contratos HTTP com `inject`.
- [ ] Fase 1: integrar programação persistida e biblioteca por emissora.
- [ ] Fases 3–11 conforme `PLANO.md`.

## Estado
Fase 1 concluída em código; migrations foram exercitadas somente em bancos temporários. O README cita `4aed99f...` como referência histórica, mas o checkout mais recente foi preservado.

## Checklist final da Fase 1
- [x] Migrations v1→v3 e v1/v2→v3, reexecução e integridade FK.
- [x] Filas/históricos por station_id e conteúdos isolados.
- [x] Scheduler compartilhado único para emissoras novas; canais legados Retro/Filmes/séries continuam disponíveis.
- [x] Bumpers/chamadas permitidos por emissora/bloco.
- [x] Emissora inativa/vazia; reinicialização sem apagar fila ou duplicar itens.
- [x] Transição no próximo item sem corte abrupto.
- [x] Simulação de 24h/5 estações e métricas registradas em `CONTINUAR.md`.
- [x] Testes/build/diff check final executados.
- [x] Fase 1 concluída; produção v5 isolada em TV-prod pelo usuário.

## Fase 2 — Scanner inteligente
- [x] Migration v4 com estado incremental, pendências de revisão e execuções.
- [x] Parser de SxxExx, TxExx, NxNN, EP/Episódio, temporadas por pasta, duplas, segmentos, especiais, filmes, títulos sem número e candidatos absolutos por análise coletiva.
- [x] Scanner limitado a roots configuradas, exclusão de ocultos/Backup/dados pessoais conhecidos e symlinks, sem tocar mídia.
- [x] Scan completo/incremental/por série/reprocessamento/dry-run; pausável, retomável e cancelável; progresso e erros em API/CLI autenticada/isolada.
- [x] Estado de tamanho/mtime, alteração, ausência segura, candidatos a movimento/duplicata, inválido/parcial; não apagar mídia, histórico ou metadados manuais.
- [x] Sugestões de novas pastas sem cadastro automático e candidates de filmes separados.
- [x] Dry-run real de 7 séries e roots configuradas; métricas e problemas em `CONTINUAR.md` e `SCANNER-ACERVO.md`.
- [x] Build, suíte de testes, diff check e dry-run real concluídos; relatório documentado. Fase 2 concluída.

## Fase 3 — TMDB e correspondência
- [x] Serviço TMDB reutilizável, pt-BR, vínculo manual, temporadas/episódios, cache persistente e modo offline com cache.
- [x] Correspondência com normalização/título/números/ordem/duração auxiliar e preservação de conflitos/ambiguidade para revisão.
- [x] Aprovação explícita, rejeição, correção manual, associações múltiplas, offsets, temporada, ordem, locks e histórico/desfazer.
- [x] CLI e API admin autenticada, sem UI (Fase 4), sem Gemini e sem escrita de títulos pela prévia.
- [x] Fixtures/mocks cobrem API e revisão; presença da credencial confirmada sem exibir valor.
- [x] Integração real de Futurama confirmada pelo usuário e em leitura readonly do DB dev: TMDB 615, 12 temporadas, 170 episódios; prévia informada 2 suggested/58 ambiguous/11 no_match para 71 arquivos, sem aplicar título.
- [ ] Associar e revisar as demais seis séries com aprovação de seus IDs.
- [ ] Importar/comparar ordens de produção e exibição do TMDB; atualmente só há suporte a ordem customizada manual.

Estado Fase 3: implementação local validada por fixtures, além da integração real informada para Futurama. O registro antigo de falha de rede descreve o executor durante a primeira validação e está superado para Futurama; não é evidência de que as seis outras séries estejam ligadas.

## Fase 4 — CanalRetro Studio (implementada, sem commit)
- [x] Auditoria do protótipo e mapa de telas/endpoints em `ADMIN.md`.
- [x] Extrair HTML/CSS/JS do protótipo para `public/admin/`, preservar identidade e organizar módulos sem framework.
- [x] Cliente central de API, autenticação/login/setup/logout e navegação/atalhos.
- [x] Integrar início, transmissão, biblioteca paginada, série/episódios, correspondência TMDB, scanner, grade/blocos, configurações.
- [x] Preservar editor local de bumpers como prévia experimental sem upload/salvamento; revisões Gemini permanecem vazias até Fase 6.
- [x] Adicionar rotas mínimas para logout, resumo, biblioteca/episódios, locks, configuração sanitizada e grade; API de edição usa revisão/histórico existente.
- [x] Testes de API novos cobrem autenticação, segredo, paginação, edição/lock e atualização parcial de configuração.
- [x] Reproduzir/corrigir tela preta com Playwright temporário em Chromium e Firefox: 1366×768, 1920×1080, 2560×1080 e 390×844; login errado/correto, reload autenticado, logout/relogin, navegação e falha de API.
- [ ] Teste manual do usuário no Firefox pelo Tailscale, incluindo player/stream real e fluxos administrativos que escrevem dados.
- [ ] Revisão visual do usuário antes de qualquer commit da interface.

Estado atual: Playwright Chromium e Firefox passaram em 4 viewports; `npm run build:dev` passou; `npm test` passou (12 arquivos, 0 falhas); diff checks passaram. A interface continua sem commit. Usuário ainda deve conferir playback/stream real e operações que escrevem no DB pelo Firefox via Tailscale. Não avançar para Fase 5.
