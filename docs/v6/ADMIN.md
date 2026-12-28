# CanalRetro Studio — auditoria e integração administrativa

## Fase 5 — Organização

Menu `Organização` contém abas de categorias, personagens, perfis de programação e presets. A página de uma série ganhou aba `Classificação` com dimensões recolhíveis, seleção de categorias herdáveis, impacto de episódios/exceções e controles de escala. A lista de episódios oferece seleção da página atual e prévia/aplicação em lote de adição de categorias. O endpoint de lote aceita até 5.000 targets/version tokens; a UI não envia todas as páginas nem oferece “todos os resultados”.

Rotas de metadados autenticadas estão em `docs/v6/CATEGORIZACAO.md`. O servidor sincroniza slugs da configuração ao criar o plugin. A tela não mostra valores fictícios. Presets já permitem criar, editar, duplicar, aplicar com confirmação e excluir; perfis permitem editar valores gerais e regras de peso. A UI ainda não expõe todos os alvos/operações de lote nem edição de eventos/técnicos/emissoras. O perfil não altera programação vigente (Fase 9). Fase 6A adiciona a infraestrutura Gemini; Fase 6B implementa análise sob demanda e revisão explícita, ainda em validação. Ver `docs/v6/FASE-6A.md` e `docs/v6/FASE-6B.md`.

## Referência visual

O HTML aprovado foi encontrado na raiz como `canalretro-studio.html` (46 KB), embora a transferência cite `referencias/canalretro-studio.html`. Foi mantido intacto e não rastreado. O frontend em `public/admin/` reaproveita a estrutura Gruvbox, as variáveis, fontes e componentes de navegação do protótipo. As páginas são JavaScript puro, sem framework ou etapa de empacotamento.

## Mapa de telas e estado

Legenda de status: **real** significa que a tela lê ou altera contratos reais; **prévia** indica operação só no browser; **incompleta** indica função com lacuna explícita; **futura** pertence a fase posterior. Nenhum conteúdo demonstrativo do protótipo foi mantido como se fosse dado real.

| Tela | Função/componentes | Dados e endpoints | Estado / lacunas |
|---|---|---|---|
| Início | Monitor, programa atual, próximos itens, indicadores e atalhos | `GET /api/admin/summary`, `GET /api/admin/stations`, `/api/now`, `/api/canais`, `/api/admin/schedule` | Integrado. Reprodução só começa por ação do operador e inicia silenciada. Eventos sem dados mostram vazio. |
| Transmissão | Emissoras, estado atual, monitor e associação de conteúdo | `/api/admin/stations` CRUD, `/:id/library`, `/api/tv/now/:channel`, `/api/canal/:slug/now`, `/api/admin/schedule` | Integrado aos endpoints existentes. Alias legado permanece compatível. Sem controles de transcodificação que o backend não oferece. |
| Biblioteca | Pesquisa, paginação, capas/lista e indicadores | `GET /api/admin/library/series` (novo), `GET /api/admin/library/episodes` (novo) | Integrado, 40 séries por página. Dados vêm da configuração e do SQLite; não há limite fixo de sete séries. |
| Série | Identidade, temporadas, episódios, busca, metadados, bloqueios e associação TMDB | Endpoints de biblioteca acima; `GET /api/admin/library/episodes/:id/locks` (novo), `PATCH /api/admin/library/episodes/:id` (novo), `/api/admin/tmdb/*` | Integrado. Edição de metadados não altera caminho físico. Paginação de episódios e bloqueios são reais. Reprodução de arquivo local pelo browser não é disponibilizada. |
| Bumpers | Editor audiovisual local, monitor, timeline, pontos de entrada/saída e segmentos de rascunho | Nenhum endpoint de escrita | Prévia local experimental. Arquivo escolhido pelo usuário fica no browser; nada é enviado ou persistido na programação. Salvar segmentos e editor de servidor pertencem às fases 7/8. |
| Programação | Grade efetiva, itens atuais/futuros e blocos reutilizáveis | `GET /api/admin/schedule` (novo), `/api/admin/stations/:id/blocks`, `/active`, CRUD de blocos | Integrado. Grade efetiva é leitura; blocos de emissoras usam API real. Simulação avançada da Fase 9 não é apresentada como funcional. |
| Revisões IA | Estado vazio até existir fila de análises aprovada | Nenhuma análise | Indica que ainda não existem análises; não gera nem envia sugestões. |
| Correspondência | Busca/vínculo TMDB, catálogo, prévias, evidências, revisão e histórico | `/api/admin/tmdb/search`, `/series`, `/link`, `/refresh`, `/episodes`, `/preview`, `/matches`, `/approve`, `/reject`, `/batch`, `/history`, `/undo`, `/correct`, `/shift`, `/season`, `/order`, `/lock` | Integrado. Vínculo e aplicação de título exigem ação explícita. A prévia não substitui os títulos efetivos. |
| Scanner | Escopo, completo/incremental/reprocessamento, dry-run, descoberta, progresso e relatório | `/api/admin/rescan`, `/api/admin/scanner`, `/api/admin/scanner/:action`, `/api/admin/scanner/discover` | Integrado. Nenhuma varredura inicia ao abrir. Poll de progresso é limitado a uma execução ativa. |
| Ajustes | Configuração estruturada, faixas e editor JSON secundário | `GET/PATCH /api/admin/config` (novo), `/api/admin/stations` | Integrado. PATCH preserva campos desconhecidos e rejeita `admin_password_hash`; backend não devolve hash. Campos avançados dependem do formato suportado pela configuração. |

## Autenticação e shell

O fluxo de primeiro acesso e login continua usando os contratos existentes (`/api/admin/check-setup`, `/admin/setup`, `/api/admin/login`). O logout foi adicionado em `POST /api/admin/logout` para destruir a sessão. APIs novas verificam sessão administrativa; `401` e `403` voltam à tela de autenticação. O cliente comum está em `public/admin/js/api.js`; páginas cancelam timers/recursos ao sair. Preferências visuais usam apenas localStorage.

## Endpoints adicionados na Fase 4

- `POST /api/admin/logout`: encerra sessão.
- `GET/PATCH /api/admin/config`: leitura sanitizada e atualização parcial protegida.
- `GET /api/admin/library/series`: séries configuradas com contagens e estado de revisão, busca e paginação.
- `GET /api/admin/library/episodes`: episódios, temporadas, busca e paginação.
- `PATCH /api/admin/library/episodes/:id`: correção auditada via `EpisodeReviewService`, com locks e histórico.
- `POST /api/admin/library/episodes/:id/lock` e `GET .../:id/locks`: bloqueio e leitura dos bloqueios de metadados.
- `GET /api/admin/summary`: contadores, execução do scanner, itens ativos e pendências.
- `GET /api/admin/schedule`: consulta limitada por intervalo para emissora/alias legado.

Não foi adicionada migration. As rotas usam o schema v5 e bancos temporários nos testes.

## Limites conhecidos e estado vigente

- Playwright foi instalado e os navegadores executados temporariamente em `/tmp`/container descartável. Chromium e Firefox foram testados nas resoluções pedidas; screenshots estão em `/tmp/canalretro-studio-repro/`. A reprodução e correção da tela preta estão em `docs/v6/CONTINUAR.md`.
- Fontes locais Barlow e IBM Plex Mono não foram encontradas no host; CSS usa famílias locais e fallback. As fontes externas do protótipo não são necessárias para operação offline, mas o host pode exibir fallback.
- As rotas existentes não expõem pausa da transmissão nem reprodução de preview por episódio; controles não foram inventados.
- O editor de bumpers não publica alterações. Gemini só recebe uma frase genérica se o administrador clicar em Testar conexão ou metadados escolhidos explicitamente para análise; abrir páginas não inicia chamadas. Configuração avançada permite editar JSON em segundo plano, com validação de estrutura principal.
- Identificadores estáveis são slugs de série configurados, não posições de array.
- A correspondência TMDB entende `E##S##`, agrupamentos, evidências de título, numeração e ordem customizada cadastrada. Não importa automaticamente as variantes oficiais de ordem de produção/exibição; essa parte está incompleta.
- Teste de navegador usou ambiente, banco e senha temporários independentes em `/tmp`; nenhuma credencial real foi alterada.

## Arquivos

Entrada `public/admin/index.html`; CSS em `public/admin/css/`; cliente, roteador e componentes em `public/admin/js/`; páginas em `public/admin/js/pages/`; rotas novas em `src/routes/admin-studio.ts`; testes em `tests/admin-studio.test.ts`.
