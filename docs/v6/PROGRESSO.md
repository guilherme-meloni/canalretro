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
- [ ] Catálogo real/preview de sete séries: bloqueado por falha de rede para `api.themoviedb.org`; nenhum ID TMDB ou título remoto aplicado.

Estado Fase 3: implementação local concluída e testada com dados sintéticos; validação do catálogo real pendente. Não avançar para Fase 4 até resolver a validação remota.
