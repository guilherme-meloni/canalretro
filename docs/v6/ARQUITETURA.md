# Auditoria e arquitetura alvo v6

## Fase 5 — classificação

Migration v6 e `CategorizationService` oferecem vocabulário relacional, herança por consulta, exceções por episódio, escalas, revisão futura, histórico/versionamento, perfis e presets. As rotas Fastify são plugin autenticado separado. A UI Studio mantém HTML/CSS/JS aprovado e adiciona Organização/Classificação. O scheduler não consome perfil ainda. Detalhes e contratos em `CATEGORIZACAO.md`.

## Estado encontrado
- Servidor: Fastify em `src/index.ts`; serviços instanciados no processo principal.
- Banco: `data/canalretro.db`, better-sqlite3, WAL. `src/init-db.ts` cria `schedule`, `media`, `filmes`, `bumpers`, `chamadas`, `serie_channels`; não há migrations versionadas. As tabelas não têm integridade referencial abrangente.
- Configuração: `canal.config.json` contém faixas, séries e diretórios; Admin retorna e edita a configuração como JSON.
- Scanner: `src/services/scanner.ts`, varredura sequencial com ffprobe para novos arquivos. Episódio usa SxxExx ou primeiro número do basename; existentes atualizam somente faixas. Recursão usa `statSync`, sem exclusões/symlink controlado e sem estado de scan.
- Programação: `Scheduler`, `MovieScheduler` e `SeriesScheduler` separados; scheduler retro compartilha `schedule` via coluna `canal`; execução periódica a cada 5 segundos.
- Streaming: `/api/now`, `/api/canal/:slug/now`, endpoints `/stream/*` e `/stream-audio/*`. Itens usam `seek_inicio`/`seek_fim`; APIs calculam offset com timestamp. Bumpers selecionados em utilitário compartilhado; confirmar cada caminho ao implementar segmentos.
- Clientes: player em `public/js/app.js`, modo TV em `public/tv`, frontend Android/Capacitor em `mobile` e projeto nativo adicional em `android-native`. `PRESERVE.md` documenta restrições de sincronização.
- TMDB: `src/scripts/tmdb-fill-titles.ts` é CLI e atualiza títulos diretamente por temporada/episódio.
- Testes: package.json não define suíte (script placeholder); Android tem teste Java/Kotlin.
- `/api/canais` e o catálogo TV geram o canal principal pelo alias `retro`; canais individuais vêm de `config.series`. Web, TV e Android consomem contratos de streaming compartilhados.
- `/stream/:id` resolve a linha da grade; Range nativo opera em bytes e transcode recebe `?t=` em segundos. `PRESERVE.md` registra guardas do player que devem ser mantidas.
- O modo TV possui canais virtuais/editoriais além de Retro/Filmes; não equivale à futura grade persistida por emissora.

## Direção
Adotar banco como fonte relacional progressiva, sem apagar tabelas legadas. `media` deve ser tratado como registro de episódio compatível durante transição; introduzir arquivo físico separado e entidades de série/temporada/episódio gradualmente, com chaves estáveis e relações N:N. Emissoras, programação, revisão de metadados e segmentos devem ser tabelas compartilhadas, não schemas por canal.

Todas as tarefas de scan/IA/análise devem ser persistentes, canceláveis e de baixa prioridade. Streaming e scheduler mantêm operação local independente de internet. Arquivos físicos permanecem no lugar.

## Implementado até agora
Migration v1 adiciona `stations` e relações N:N com séries, bumpers e chamadas. Migration v2 adiciona blocos e relações N:N para séries, categorias, bumpers e chamadas. Ambas usam backup online do SQLite quando pendentes. Cartoon Network usa ID estável `station-cartoon-network` e alias legado `retro`; as demais emissoras iniciam inativas. Catálogos exibem Cartoon Network mantendo esse ID. As rotas administrativas estão isoladas em `src/routes/admin-stations.ts`, plugin que recebe a conexão SQLite; são testadas via Fastify inject com DB temporário. `/api/admin/stations/:id/blocks` consulta/cria e `/:blockId` edita/remove; `/blocks/active?at=` pré-visualiza o bloco ativo. `src/services/station-blocks.ts` resolve horários no fuso da emissora. Ainda não há UI nem scheduler lendo esses blocos; a grade ativa segue o comportamento legado.

## Riscos de compatibilidade
- Rotas e formato JSON do player são consumidos por web, TV e Android; adicionar novos campos é mais seguro que substituir.
- Canal Retro precisa manter alias `retro` em rotas e dados existentes enquanto a UI passa a mostrar Cartoon Network.
- O streaming nativo usa Range por bytes; offsets virtuais são tempo e exigem conversão pelo navegador/FFmpeg, nunca podem ser usados como offsets de bytes.
- Migrações precisam considerar WAL e cópia consistente antes de qualquer alteração em produção.

## Fechamento da Fase 1
Migration v3 adiciona `schedule.station_id`, índices e associa linhas Retro existentes a `station-cartoon-network`. A classe única `MultiStationScheduler` processa emissoras ativas sem alias legado; Retro/Filmes/séries mantêm os schedulers compatíveis, com uma única instância de cada no processo. Filas/históricos independem por canal/estação. Episódios obedecem `station_series` e regras de série do bloco; bumpers/chamadas são selecionados somente das associações permitidas pela estação/bloco. O bloco é consultado pelo início projetado do próximo item, sem cortar o atual. API now/catálogos e modo TV incluem emissoras ativas. O schedule preserva queued no restart. Fase 1 validada por testes em bancos temporários; sem alteração de produção.

## Fase 3 — catálogo e revisão TMDB
`TmdbService` centraliza busca `/search/tv`, vínculo administrativo por ID, detalhes de temporadas, nomes localizados pt-BR, nomes originais quando disponíveis, sinopses, datas, imagens, duração e cache SQLite. A camada de matching compara títulos normalizados e combina nome, numeração, ordem configurada e duração auxiliar; conflitos vão para revisão. Arquivos compostos podem ter vários candidatos de catálogo sem duplicar `media`. `EpisodeReviewService` aplica somente campos explicitamente escolhidos, preserva histórico/locks manuais e permite desfazer. API e CLI usam o DB de `.dev-v6`; TMDB não participa do scheduler nem da transmissão.

O teste real do endpoint foi tentado com credencial configurada, mas a rede deste processo retornou falha indisponível. O banco experimental não tem série vinculada nem catálogo TMDB em cache. Matching real e preenchimento PT-BR seguem pendentes de acesso de rede; fixtures/mocks cobrem os contratos e nenhum título real foi sobrescrito.
# Scanner v6

O scanner trabalha em uma fila sequencial no processo Node para limitar concorrência em hardware modesto. Roots vêm da configuração isolada; a caminhada não segue links simbólicos e ignora nomes ocultos e diretórios de exclusão. Comparação incremental usa tamanho e mtime, sem hash completo. FFprobe é executado somente para mídia nova que será cadastrada, com timeout de 20 s e argumentos separados. Identificação incerta é salva em `scanner_pending` para revisão, sem criar episódio com numeração inventada. O startup mantém uma varredura incremental compatível com o ponto de entrada legado.

CLI e API iniciam os mesmos serviços; API exige sessão administrativa. Dry-run não grava o resultado do scan, enquanto a inicialização pode aplicar migrations pendentes apenas no DB indicado pelo processo. Canais de produção usam outro diretório, processo e banco.
