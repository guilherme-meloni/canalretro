# CanalRetro 6.0 — Progresso

## Fase 6A — infraestrutura da IA (implementada e validada localmente; revisão visual disponível)
- [x] SDK oficial `@google/genai`; Gemini Developer API e modelo inicial `gemini-3.1-flash-lite`, seleção por configuração local.
- [x] Credencial somente no backend DEV por arquivo oculto; comando interativo `npm run ai:setup`, sem argumento de chave, permissões 0700/0600.
- [x] Configuração administrativa autenticada e sanitizada, limites locais, estado de teste manual e Revisões de IA sem resultados fictícios.
- [x] Migration 8 para configurações, métricas persistentes resumidas e tabela preparada para cache; chamadas sem repetição automática e sem processamento de acervo.
- [x] Testes com provedor simulado cobrem ausência/erros, limites, JSON, persistência e autenticação; build passou e `npm test` passou em 14 arquivos, 0 falhas.
- [x] Migration 8 aplicada apenas ao DEV; diff checks limpos; DEV ativo em `100.89.81.37:3001`, `/admin` HTTP 200 e API de IA sem sessão HTTP 401.
- [ ] Revisão visual autenticada pelo usuário; credencial não cadastrada e API real não chamada.

Fase 6B em implementação: consulte `docs/v6/FASE-6B.md`. Fluxo de análise explícita, fila/cache e revisão estão no código; ainda falta validação final autenticada no navegador. Nenhuma análise real foi iniciada.

## Fase 5 — categorização relacional (implementada; aguarda revisão visual do usuário)
- [x] Migrations v6–v7 em fixtures temporárias: dimensões iniciais, categorias editáveis, sinônimos, hierarquia e filtros favoritos persistidos.
- [x] Serviço central de atribuições, herança série→episódio sob demanda, exceções, escalas, locks, origem, presets, personagens, perfis e histórico/undo de lote com versionamento concorrente.
- [x] Rotas administrativas protegidas, filtros paginados, período de evento, associação a emissoras, dados técnicos e relações narrativas.
- [x] Studio: seção Organização (categorias/personagens/perfis/presets), aba de classificação de séries, filtros de biblioteca paginados no servidor e seleção/lote de adição na página atual de episódios.
- [x] `npm run build:dev` e `npm test`: 13 arquivos de teste, 0 falhas; regressão da paginação filtrada coberta por `admin-studio.test.ts`.
- [x] Benchmark em banco temporário com 2.000 episódios: 2.000 resoluções ~653 ms, busca ~0,75 ms, SQLite 638.976 B, heap completo do runner ~221,5 MB.
- [x] UI verificada em Chromium e Firefox, quatro resoluções, sem exceção JS nem overflow horizontal; screenshots em `/tmp/canalretro-studio-repro/fase5-*.png`.
- [x] Migration v6 aplicada somente ao `.dev-v6`: versões 1–6, 17 dimensões/151 categorias, `foreign_key_check` vazio. Usuário confirmou acesso pelo Tailscale em 100.89.81.37:3001.
- [x] Migrations v6/v7 aplicadas somente ao DEV; 17 dimensões, 151 categorias, 0 atribuições reais e `foreign_key_check` vazio.
- [ ] Não fazer commit até aprovação visual; não iniciar Fase 6.

Ver `docs/v6/CATEGORIZACAO.md` para o schema/API e lacunas funcionais atuais.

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

## Fase 4 — CanalRetro Studio (checkpoint a522480; registros de validação manual abaixo)
- [x] Auditoria do protótipo e mapa de telas/endpoints em `ADMIN.md`.
- [x] Extrair HTML/CSS/JS do protótipo para `public/admin/`, preservar identidade e organizar módulos sem framework.
- [x] Cliente central de API, autenticação/login/setup/logout e navegação/atalhos.
- [x] Integrar início, transmissão, biblioteca paginada, série/episódios, correspondência TMDB, scanner, grade/blocos, configurações.
- [x] Preservar editor local de bumpers como prévia experimental sem upload/salvamento; revisões Gemini permanecem vazias até Fase 6.
- [x] Adicionar rotas mínimas para logout, resumo, biblioteca/episódios, locks, configuração sanitizada e grade; API de edição usa revisão/histórico existente.
- [x] Testes de API novos cobrem autenticação, segredo, paginação, edição/lock e atualização parcial de configuração.
- [x] Reproduzir/corrigir tela preta com Playwright temporário em Chromium e Firefox: 1366×768, 1920×1080, 2560×1080 e 390×844; login errado/correto, reload autenticado, logout/relogin, navegação e falha de API.
- [x] Revisão visual aprovada pelo usuário e checkpoint local a522480, sem push.
- [ ] Playback FFmpeg/stream end-to-end ainda requer validação manual.

Registro da validação prévia ao checkpoint: Playwright Chromium e Firefox passaram em 4 viewports; build e 12 arquivos de teste passaram. O estado vigente Fase 5 está no início deste documento.
