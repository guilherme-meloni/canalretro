# Fase 5 — categorização e metadados

## Estado

Implementação da Fase 5 no código, sem commit até aprovação visual. Migrations v6–v7 foram cobertas com banco temporário e aplicadas ao `.dev-v6` (17 dimensões, 151 categorias, foreign_key_check vazio). Nenhuma classificação manual foi aplicada ao acervo real. Gemini não é chamado. A programação existente não lê os perfis: seu consumo pelo scheduler pertence à Fase 9.

## Modelo

- `metadata_dimensions` define vocabulário, tipo, herança, cardinalidade e escala opcional.
- `metadata_categories` guarda categorias hierárquicas por dimensão; `metadata_synonyms` guarda aliases normalizados.
- `metadata_assignments` liga série, episódio, filme, bumper ou chamada a categorias com origem, aprovação, bloqueio e evidência. IDs dos itens legados são validados por triggers; séries são registradas por slug em `metadata_series`.
- `metadata_exceptions` registra inclusão ou exclusão pontual de uma categoria herdada pelo episódio. Herança é resolvida em consulta e não duplica associações para milhares de episódios.
- `metadata_scale_values` armazena dimensões 1–5; valor ausente significa desconhecido.
- `metadata_characters`, `metadata_character_synonyms`, `metadata_series_characters` e `metadata_content_characters` separam elenco da série de aparição efetiva no item.
- `metadata_episode_relations` associa sequência, crossover, relação e parte, com ordem opcional.
- `metadata_content_stations` referencia as entidades `stations` existentes e distingue `origin` de `authorized`.
- `metadata_technical_values` guarda propriedades técnicas detectadas ou editoriais em linhas consultáveis. Não roda FFprobe automaticamente.
- `metadata_event_windows` associa datas ou recorrências a categorias de evento.
- `programming_profiles`, `programming_profile_stations` e `programming_profile_weights` armazenam preferências e regras. Os fatores são multiplicadores relativos: 100 é neutro e 200 dobra o peso. Não são probabilidades.
- `metadata_presets` e tabelas de vínculo guardam conjuntos reutilizáveis.
- `metadata_suggestions` define o contrato de sugestão futura e estados de revisão. Nenhuma integração Gemini é executada.
- `metadata_history` e `metadata_target_versions` suportam snapshots, desfazer de lotes e detecção de edições concorrentes.

## Dimensões iniciais

Gênero, atmosfera, temática, cenário, era visual, clima mostrado, evento especial, característica narrativa, função de bumper/chamada e escalas de energia, ação, humor, suspense, terror, emoção e complexidade. O vocabulário inicial pode ser editado e ampliado. Categorias não são vinculadas a uma emissora por duplicação; relação editorial/origem e permissão de exibição apontam para `stations`.

Clima mostrado e horário recomendado são dados distintos. Os perfis possuem faixas de horário e dias da semana; as janelas de evento aceitam períodos datados ou recorrência de mês/dia. Não há API meteorológica.

## Herança e prioridade

`effectiveCategories({type:'episode', id})` combina categorias diretas aprovadas com categorias diretas da série cuja dimensão permite herança. A associação direta do episódio prevalece e `metadata_exceptions` pode excluir somente aquele episódio. Restaurar herança remove a exceção. Séries não sobrescrevem associações do episódio. Escalas consultam valor direto antes do valor herdável.

Metadados pendentes não entram nas consultas efetivas. Locks são armazenados por associação/valor técnico. Fontes aceitas: manual, herdada, scanner, TMDB, Gemini (reservada), importação e preset.

## API administrativa autenticada

- `GET /api/admin/metadata/dimensions`
- `GET /api/admin/metadata/categories?dimension=&q=&limit=&offset=`
- `POST /api/admin/metadata/categories`, `PATCH/DELETE /api/admin/metadata/categories/:id`, `POST .../:id/merge`
- `GET/PUT /api/admin/metadata/content`, `POST /api/admin/metadata/content/remove`
- `POST /api/admin/metadata/content/:id/restore-inheritance`
- `GET /api/admin/metadata/series/:slug/impact`, `POST .../restore-inheritance`
- `GET/PUT /api/admin/metadata/scales`
- `POST /api/admin/metadata/filter`
- `GET/POST/DELETE /api/admin/metadata/filters` para listar, salvar e remover filtros favoritos.
- `GET /api/admin/library/series?mode=&dimension=&categoryIds=` aplica categoria e paginação no servidor.
- `POST /api/admin/metadata/bulk/preview`, `POST .../apply`, `POST .../:batchId/undo`
- `GET/POST /api/admin/metadata/presets`, duplicar, prévia, aplicação e exclusão sob `/presets/:id/*`
- `GET/POST /api/admin/metadata/profiles`, `POST /profiles/:id/resolve`
- `GET/POST /api/admin/metadata/characters`, `/characters/:id/series`, `/characters/:id/appearance`
- `GET/PUT /api/admin/metadata/technical`, `PUT /metadata/stations`
- `POST /api/admin/metadata/events/windows`, `/metadata/relations`

O lote recebe targets explícitos, limites até 5.000 itens, versão otimista por item e transação única. A prévia retorna até dez exemplos e tokens de versão de todos os alvos; locks são preservados. `undo` rejeita se uma versão tiver mudado depois do lote.

## Contrato de sugestões futuras

`metadata_suggestions` contém target, dimensão/categoria, valor anterior e proposto, evidências, justificativa, fonte, versão analisada e estados `pending`, `approved`, `rejected`, `ignored`, `applied` ou `conflict`. Gemini permanece desligado; sugestões não aprovadas nunca alteram valores efetivos.

## Exemplo

```ts
const service = new CategorizationService(db);
service.assign({ type: 'series', id: 'coragem-o-cao-covarde' }, [comediaId, terrorId]);
service.remove({ type: 'episode', id: 42 }, [terrorId]); // cria exceção à herança
const effective = service.effectiveCategories({ type: 'episode', id: 42 });
```

## Limites conhecidos desta entrega

- A UI oferece manutenção de categorias, elenco/personagens e vínculos de série/aparição, criação/edição/aplicação/duplicação/exclusão de presets, edição de perfis e regras/pesos, classificação de série, escalas e seleção em lote na página atual de episódios. Ainda não oferece edição completa de datas de eventos, associações de emissora e propriedades técnicas.
- A biblioteca filtra/pagina séries no servidor e permite criar, selecionar e excluir filtros favoritos. A seleção visual é de uma categoria por vez; combinação de múltiplas categorias (all/any) está disponível no endpoint, mas não no construtor atual. A herança série→episódio é resolvida pelo serviço, porém não é projetada como filtro herdado na busca geral.
- Lotes pela interface só selecionam a página atual de episódios e fazem adição de categorias. Seleção de todos os resultados, temporadas/série completas, remoção, aplicação de preset e desfazer continuam disponíveis no serviço/API conforme o contrato, mas não estão todos expostos na UI.
- Merge tem endpoints e integração das relações; deve ser conferido visualmente antes de usar em banco real.
- Perfil não altera grade vigente. Fase 9 deverá conectar o `resolveProfile` ao scheduler e tratar limites obrigatórios em conjunto.
- Migração e testes usam SQLite temporário; esta entrega não classificou itens reais do acervo.
