# Fase 3 — auditoria de títulos e TMDB

## Estado vigente — 2026-12-21

O usuário confirmou que, no terminal do servidor, Futurama está associada ao TMDB `615`, e que o catálogo carregado tem 12 temporadas e 170 episódios. A prévia mais recente informada pelo usuário cobriu 71 arquivos: 2 `suggested`, 58 `ambiguous`, 11 `no_match`. Essa soma confere com os 71 arquivos locais. Uma leitura somente leitura do DB experimental nesta retomada confirmou link e contagem do catálogo; a tabela `episode_match_candidates` não contém essas propostas, consistente com a prévia ter sido executada em modo dry-run.

O matcher implementado reconhece `E##S##`, conflitos de título, grupos/duplas, números locais e ordens customizadas cadastradas manualmente. Há fixture específica de Futurama para o padrão invertido. Não foi implementada importação/comparação automática de ordens de produção e exibição do TMDB; esse refinamento permanece pendente. A prévia não aplica títulos. Estado das outras seis séries não foi reconsultado nesta retomada.

## Registro histórico — primeiro diagnóstico do executor

Data: 2026-12-21. Consultas locais foram feitas somente em `.dev-v6/data/canalretro.db`; nomes/temporadas/durações vieram de metadados autorizados de `/nas/midia`. Nenhum título foi aplicado, e nenhum arquivo de mídia foi alterado. As conclusões de conectividade/cache abaixo são um registro histórico anterior ao teste do usuário e foram substituídas pelo estado vigente acima.

## Acesso ao catálogo

O projeto tem uma configuração `TMDB_API_KEY` presente (seu conteúdo não foi lido para a saída nem registrado). A execução `npm run tmdb:dev -- search futurama Futurama` tentou consulta autenticada pela aplicação e terminou com `TMDB network request unavailable`. Portanto, não foi possível obter uma resposta real do catálogo nem gerar sugestões oficiais. `remoteCatalogAvailable=false`: nenhuma das sete séries tem ID TMDB associado e não há episódios TMDB em cache. Não se escolheu ID por conta própria.

O serviço segue o fluxo da API oficial: busca de séries por nome traduzido/original e detalhes de temporada com idioma `pt-BR`; as respostas são validadas e armazenadas em cache SQLite. O cache permite consulta offline somente para respostas que tenham sido obtidas antes. [Busca de séries](https://developer.themoviedb.org/reference/search-tv) · [Detalhes da temporada](https://developer.themoviedb.org/reference/tv-season-details).

### Reteste na transferência (2026-12-21)

- `npm run tmdb:dev -- report` confirmou `credentialConfigured=true`, `remoteCatalogAvailable=false`, sem vínculos TMDB nas sete séries e sem episódios no catálogo local.
- Resolução DNS de `api.themoviedb.org` falhou com `EAI_AGAIN`. Uma requisição HTTPS sem credencial ao endpoint público de configuração também falhou com `EAI_AGAIN`, antes de qualquer status HTTP. A autenticação da chave permanece sem validação porque o DNS impediu alcançar a API.
- Nenhum vínculo, catálogo remoto ou título foi escrito/aplicado nesta validação. Os testes locais continuam usando fixtures e comprovam somente o comportamento local/offline.
- `npm run build:dev`, `npm test` (9 arquivos, 0 falhas), `git diff --check` e `git diff --cached --check` passaram.

### Continuidade após teste de conectividade do usuário (2026-12-21)

O usuário confirmou que no terminal do servidor DNS, HTTPS, Node.js e a credencial funcionam, e informou resultado da busca autenticada de Futurama: TMDB ID `615`, nome Futurama, estreia `1999-03-28`, sinopse pt-BR e poster. Neste ambiente de execução, contudo, a tentativa autorizada `npm run tmdb:dev -- link futurama 615` terminou com `TMDB network request unavailable` antes de criar o vínculo. Por isso, `refresh` e preview ainda não foram executados. As seis buscas autenticadas abaixo também falharam neste ambiente; nenhuma associação foi gravada para elas:

```sh
npm run tmdb:dev -- search apenasumshow Regular Show
npm run tmdb:dev -- search horadeaventura Adventure Time
npm run tmdb:dev -- search ossimpsons The Simpsons
npm run tmdb:dev -- search grandefamilia 'A Grande Familia'
npm run tmdb:dev -- search gumball 'The Amazing World of Gumball'
npm run tmdb:dev -- search picapau 'The New Woody Woodpecker Show'
```

Referências públicas para IDs candidatos (não são resultados da API autenticada desta instalação e ainda precisam ser confirmadas pela CLI e pelo usuário):

| Coleção local | Candidato | ID | Confiança/observação |
|---|---|---:|---|
| Apenas Um Show | Regular Show | 31132 | Forte para a série homônima. [Referência de ID TMDB](https://www.wikidata.org/wiki/Q19581508). |
| Hora de Aventura | Adventure Time | 15260 | Forte para a série homônima. [Referência de ID TMDB](https://www.dejavu.org/cgi-bin/get.cgi?url=https%3A%2F%2Fwww.wikidata.org%2Fwiki%2FSpecial%3AEntityPage%2FQ53093&ver=95). |
| Os Simpsons | The Simpsons | 456 | Forte para a série homônima. [Referência de ID TMDB](https://thesubtitledb.org/tv/456-the-simpsons/season/36). |
| A Grande Família | A Grande Família (2001) | 16183 | Forte para a série brasileira de 2001. [Referência de ID TMDB](https://www.wikidata.org/wiki/Q4657150). |
| Gumball | The Amazing World of Gumball | 37606 | Forte para a série original. [Referência de ID TMDB](https://www.wikidata.org/wiki/Q124222134). |
| Pica-Pau | The New Woody Woodpecker Show (1999) | 9980 | Baixa: é uma série identificável, mas o acervo parece conter curtas clássicos numerados; não aprovar sem comparar episódios/duração. [Referência de ID TMDB](https://mooveedb.com/tv/1999/the-new-woody-woodpecker-show-9980). |

Após o usuário executar `link` e `refresh` em sua sessão com conectividade, a atualização esperada no banco experimental inclui temporadas/episódios e cache. Só então `preview futurama --dry-run` poderá fornecer totais de correspondência, ambiguidades e exemplos reais. Ainda não há contagem real de seguros/ambíguos, nem título sugerido desta etapa. Não foi executada alteração em `media`.

Comandos exatos para executar no terminal do servidor (somente `.dev-v6`):

```sh
cd /home/servidor/projetos/TV
npm run tmdb:dev -- link futurama 615
npm run tmdb:dev -- refresh futurama
npm run tmdb:dev -- preview futurama --dry-run
npm run tmdb:dev -- report
```

Para cada uma das outras séries, execute a busca acima, confira nome/ano/sinopse e só depois peça aprovação do ID antes de rodar `npm run tmdb:dev -- link <slug> <id>` e `refresh <slug>`. O dry-run não aplica títulos. A cobertura offline via fixtures é exercitada por `tests/tmdb-service.test.ts`; a leitura offline de respostas reais ainda não foi verificada porque esta tentativa não populou o cache.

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

## Limitação registrada no diagnóstico inicial (histórico; estado atual no início deste documento)

Para uma prévia autêntica é preciso permitir que o processo de desenvolvimento alcance `api.themoviedb.org` e depois selecionar manualmente os IDs corretos de cada série. Até isso ocorrer, títulos PT-BR, ordem de exibição, 22 itens Futurama, final de Hora de Aventura, Gumball, Pica-Pau e auditoria de títulos existentes seguem pendentes. A ferramenta não deve aplicar automaticamente esses candidatos.
