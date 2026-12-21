# Continuidade CanalRetro v6

## Estado
Fase 1 concluída em código e validada em bancos temporários. Fase 2 não iniciada. Branch `Frajo`; nenhum banco/serviço de produção, mídia, deploy ou push foi tocado.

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
