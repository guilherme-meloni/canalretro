# Fase 3 — auditoria de títulos e TMDB

Data: 2026-12-21. Consultas locais foram feitas somente em `.dev-v6/data/canalretro.db`; nomes/temporadas/durações vieram de metadados autorizados de `/nas/midia`. Nenhum título foi aplicado, e nenhum arquivo de mídia foi alterado.

## Acesso ao catálogo

O projeto tem uma configuração `TMDB_API_KEY` presente (seu conteúdo não foi lido para a saída nem registrado). A execução `npm run tmdb:dev -- search futurama Futurama` tentou consulta autenticada pela aplicação e terminou com `TMDB network request unavailable`. Portanto, não foi possível obter uma resposta real do catálogo nem gerar sugestões oficiais. `remoteCatalogAvailable=false`: nenhuma das sete séries tem ID TMDB associado e não há episódios TMDB em cache. Não se escolheu ID por conta própria.

O serviço segue o fluxo da API oficial: busca de séries por nome traduzido/original e detalhes de temporada com idioma `pt-BR`; as respostas são validadas e armazenadas em cache SQLite. O cache permite consulta offline somente para respostas que tenham sido obtidas antes. [Busca de séries](https://developer.themoviedb.org/reference/search-tv) · [Detalhes da temporada](https://developer.themoviedb.org/reference/tv-season-details).

### Reteste na transferência (2026-12-21)

- `npm run tmdb:dev -- report` confirmou `credentialConfigured=true`, `remoteCatalogAvailable=false`, sem vínculos TMDB nas sete séries e sem episódios no catálogo local.
- Resolução DNS de `api.themoviedb.org` falhou com `EAI_AGAIN`. Uma requisição HTTPS sem credencial ao endpoint público de configuração também falhou com `EAI_AGAIN`, antes de qualquer status HTTP. A autenticação da chave permanece sem validação porque o DNS impediu alcançar a API.
- Nenhum vínculo, catálogo remoto ou título foi escrito/aplicado nesta validação. Os testes locais continuam usando fixtures e comprovam somente o comportamento local/offline.
- `npm run build:dev`, `npm test` (9 arquivos, 0 falhas), `git diff --check` e `git diff --cached --check` passaram.

## Resultado do inventário local

O scanner encontrou 1.736 arquivos no total, sendo 1.712 nas sete coleções de séries. A Fase 2 particionou corretamente o total: 1.683 identificados + 3 ambíguos + 25 sem identificação + 7 candidatos a filme + 18 bumpers/chamadas. Isso não é um total de correspondências TMDB: o catálogo remoto não estava disponível.

| Série | Arquivos | Situação local observada | Ação segura proposta |
|---|---:|---|---|
| Futurama | 71 | 22 arquivos `E01S03` a `E22S03`; os registros locais aparecem como temporada 1, episódios 1–22. Nos primeiros 9 há títulos reaproveitados do primeiro conjunto; nos demais há nome de arquivo como título. | Interpretar o padrão invertido como candidatos S03E01–S03E22, mas não confirmar ordem de exibição ou título sem catálogo. Revisar cada correspondência. |
| Hora de Aventura | 294 | `13E14E15E16 - Venha Comigo...` tem 2.687,832 s (~44m48s), mas registro local S01E13. Dois arquivos “Curta” duram ~171 s e ~168 s e constam como S01E01/E02. | Tratar o final como provável arquivo composto de quatro partes; associação múltipla manual após identificar temporada/catálogo. Manter curtas ambíguos/sem correspondência comum. |
| Pica-Pau | 197 | Série numerada `000`–`196`; 13 títulos estão como `Episódio n`, enquanto o restante contém nomes de arquivo. Todos os números locais foram colocados em temporada 1. | Exigir ordem personalizada/associação manual; o índice da coleção não demonstra ordem oficial TMDB. |
| Gumball | 36 | Arquivos `Gumball 01`–`36 - Lokendo RMZ`; títulos de banco repetem o rótulo/arquivo. | Obter catálogo e escolher ordem; não inferir temporada/episódio exibido a partir do índice absoluto. |
| Apenas Um Show | 123 | Um filme de 4.119,49 s está na pasta da série e aparece em `media` como S01E2015, com o nome técnico no título. | Manter como candidato a filme separado; não mapear como episódio. |
| Os Simpsons | 506 | Títulos existentes são majoritariamente legíveis; um caso `S04E23 - Simpsons` parece rótulo de arquivo. | Revisar esse caso. Sem catálogo, a auditoria não confirma nem invalida os demais títulos. |
| A Grande Família | 485 | Títulos existentes são legíveis; nomes de arquivo em muitos casos são apenas SxxExx. | Não há divergência demonstrada sem catálogo; preservar os dados até comparar por temporada. |

“Parece incorreto” é triagem heurística por título genérico/técnico ou nome de arquivo, não um veredito. As 3 ambiguidades e os 25 itens sem identificação são contagens do scanner; a prévia detalhada da Fase 3 não pôde ser gerada sem catálogo. A tabela acima descreve casos reais confirmados por leitura do DB isolado e nomes/metadados de arquivos, e separa inferência de confirmação.

### Exemplos de antes e sugestão

- `Futurama.E01S03.DVDRip.by.dark.avi`: atual `temporada=1`, `episódio=1`, título “Fry no Ano 3000”; interpretação lexical candidata `temporada=3`, `episódio=1`. O título e a ordem da temporada ficam sem confirmação TMDB.
- `Futurama.E10S03.DVDRip.by.dark.avi`: atual S01E10 e o próprio nome técnico como título; candidato numérico S03E10, título ainda sem sugestão oficial.
- `13E14E15E16 - Venha Comigo...mkv`: atual S01E13 “Venha Comigo - Final”; candidato a um único arquivo composto por quatro episódios. Não foram inventados quatro IDs.
- `001 Pica Pau - Biruta.avi`: atual S01E01 “Episódio 1”; número de coleção 001 não foi usado para presumir o episódio da ordem de exibição.
- `Apenas Um Show O Filme 2015...mp4`: atual S01E2015 com nome técnico; identificado como filme candidato, sem aplicar mudança.

## Contratos implementados

- CLI no banco de desenvolvimento: `npm run tmdb:dev -- search <slug> [nome original]`, `link <slug> <id>`, `refresh <slug>`, `preview <slug> [--dry-run]`, `report`, `approve <candidate-id> --apply=title,overview`, `reject`, `associate`, `shift`, `season`, `order` e `undo`.
- API em `/api/admin/tmdb/*` exige sessão administrativa. Inclui status sem expor segredo, busca, vínculo explícito, temporada/catálogo, prévia, paginação de propostas, aprovação individual/lote, rejeição, correção, associação múltipla, mudanças de temporada/índice, bloqueio e desfazer.
- A prévia não altera `media`. Aplicar catálogo exige lista explícita de campos. Correções manuais bloqueiam somente os campos alterados; ordem/IDs de episódios de outra série são recusados.
- Cache/serviço tolera ausência de rede quando existe resposta armazenada. Timeout, erro HTTP e 429 são tratados; nenhum modelo pago ou Gemini está envolvido.

## Limitação para fechar a validação real

Para uma prévia autêntica é preciso permitir que o processo de desenvolvimento alcance `api.themoviedb.org` e depois selecionar manualmente os IDs corretos de cada série. Até isso ocorrer, títulos PT-BR, ordem de exibição, 22 itens Futurama, final de Hora de Aventura, Gumball, Pica-Pau e auditoria de títulos existentes seguem pendentes. A ferramenta não deve aplicar automaticamente esses candidatos.
