# Banco de dados v6

## Estado atual — migrations v6–v7 (Fase 5)

`src/db/migrations.ts` contém v1–v7. A migration v6 implementa `metadata_dimensions`, `metadata_categories`, `metadata_synonyms`, `metadata_series`, `metadata_assignments`, `metadata_exceptions`, `metadata_scale_values`, `metadata_history`, `metadata_target_versions`, tabelas de personagem, `programming_profiles` e pesos, presets, contrato `metadata_suggestions`, períodos de evento, valores técnicos, relação conteúdo/emissora e relações narrativas de episódios. A v7 cria filtros salvos e seus vínculos normalizados com categorias. v6 e v7 foram aplicadas somente ao DEV; o `foreign_key_check` está vazio. Nenhuma classificação foi atribuída aos itens reais.

Séries usam slug estável e são sincronizadas da configuração v6. IDs dos tipos de conteúdo legado são validados por triggers; categorias ligam-se a emissoras sem duplicar `stations`. Herança não gera linhas por episódio. `metadata_exceptions` registra exceção por `media.id`; categoria efetiva é calculada pelo serviço. Histórico guarda snapshots JSON de relações para reversão, enquanto as relações efetivas permanecem normalizadas.

### Mapa das dimensões iniciais

Categorias: gênero, atmosfera, temática, cenário, era visual, clima mostrado, evento especial, narrativa e função de bumper/chamada. Escalas 1–5: energia, ação, humor, suspense, terror, carga emocional e complexidade. A dimensão técnica admite propriedades consultáveis não categóricas. Ausência é NULL/linha ausente e não equivale a zero.

### Perfil e programação

Pesos são fatores relativos em `programming_profile_weights` (0–1000; 100 neutro, 200 dobra). Slots/dia/regras têm linhas próprias. Perfis ficam desligados do scheduler até a Fase 9; grade vigente não é alterada.

## Base atual
Schema criado em `src/init-db.ts`: `schedule`, `media`, `filmes`, `bumpers`, `chamadas`, `serie_channels`. WAL habilitado. Hoje a inicialização usa `CREATE TABLE IF NOT EXISTS` e uma alteração ad hoc de `schedule.canal`; não há tabela de versão. `schedule.media_id` pode apontar para `media` ou `filmes` conforme tipo/canal.

## Modelo alvo incremental
- `physical_files`: caminho canônico, tamanho, mtime, duração técnica e estado do arquivo.
- `series`, `seasons`, `episodes`: identidade editorial separada dos arquivos; episódios suportam ordem de temporada, absoluta e personalizada.
- `episode_files`: N:N entre episódios e arquivo físico, incluindo segmento quando aplicável.
- `stations`: ID estável, slug, identidade visual, timezone, ativo e configuração.
- `station_series`, `station_bumpers`, `station_calls`: relações N:N.
- `virtual_segments`: arquivo, início/fim em ms, nome, estado; intervalo inclusivo/exclusivo [início,fim).
- `categories`, associações e `characters`: dimensões relacionais e origem/herança.
- `schedule_blocks`/regras e `schedule`: emissora e segmento referenciados sem scheduler duplicado.
- `metadata_values` ou colunas controladas com proveniência, updated_at, approval, manual_lock, previous_value.
- `ai_jobs`, `ai_suggestions`, cache e estatísticas de uso persistentes.
- `scan_runs`, snapshots/erros para incrementalidade e recuperação.

## Migration e backup
Toda mudança deve ter versão explícita, transação e validação de pré-condições. Antes da migration em produção, criar backup consistente via API de backup do SQLite (`better-sqlite3` `db.backup`) para checkpoint/coordenação correta com WAL; não copiar apenas o arquivo `.db` ativo. Verificar integridade e registrar destino/data. Testar sempre em DB temporário/cópia isolada. Nunca recriar ou apagar o banco.

IDs e histórico legados devem ser preservados. A renomeação visual para Cartoon Network deve ser feita por atualização de metadados da emissora/canal e alias compatível, não por apagar/recriar registros.

## Migration v1 no código
`schema_migrations` rastreia versões. V1 cria `stations`, `station_series`, `station_bumpers`, `station_calls` e índices. `station-cartoon-network` representa o canal legado (`legacy_channel='retro'`) e inicia ativo. Nickelodeon, Disney Channel, Disney XD e TV Cultura são inativos. Séries/bumpers/chamadas existentes são associados ao Cartoon Network sem recriar registros. O backup usa `db.backup()` e fica ao lado do banco com sufixo `.pre-v6-<timestamp>.bak`.

V2 cria `station_blocks` com dias, datas especiais, horários, duração de intervalos, pesos, regras, prioridade e estado; relações `station_block_series`, `station_block_categories`, `station_block_bumpers` e `station_block_calls` representam filtros e conteúdo permitido/bloqueado. A migração só cria configuração vazia; nenhum bloco é ativado automaticamente e schedulers legados ainda não consomem esses registros.
# Migration v4 — scanner

`scanner_file_state` guarda caminho, biblioteca, tamanho, mtime, assinatura rápida, scan visto por último e estado. `scanner_pending` armazena candidatos de identificação, alterações, arquivos parciais/corrompidos e novas pastas para revisão. `scanner_runs` registra execução, progresso e relatório JSON. Nenhuma tabela substitui `media`, `filmes`, `bumpers`, `chamadas` ou `schedule`; nenhum histórico é removido. A migration é versionada e usa o backup SQLite online já existente no runner de migrations.

# Migration v5 — TMDB e revisão de episódios

- `tmdb_series_links`: vínculo explícito de slug local a ID TMDB, idioma preferencial e ordem padrão.
- `tmdb_episode_catalog`: snapshot de temporada/episódio, título em português, nome original, sinopse, data, imagem, duração e tipo de episódio. Um registro em `media` pode ter vários candidatos em `episode_match_candidates`.
- `tmdb_episode_order`: ordem alternativa configurável por série, sem presumir equivalência entre ordem absoluta/produção e temporada exibida.
- `tmdb_cache`: respostas JSON indexadas por endpoint/idioma/consulta, com expiração persistente para operação offline quando houver cache.
- `episode_match_candidates`: estado de revisão, evidências JSON, motivo, origem, ordem de associação e bloqueio. Estados: `confirmed`, `suggested`, `ambiguous`, `no_match`, `manual`, `blocked` e `rejected`.
- `episode_metadata_history` e `episode_metadata_locks`: desfazer auditável e proteção de campos corrigidos. Correção manual bloqueia os campos alterados; desfazer restaura os locks anteriores.

A migration v5 preserva tabelas e linhas legadas e usa o runner com backup online apenas no DB apontado pelo processo. Testes de schema usam bancos temporários. No ambiente atual foi exercitada em `.dev-v6`; o banco de produção não foi aberto.
