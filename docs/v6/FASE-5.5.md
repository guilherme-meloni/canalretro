# CanalRetro Studio — Fase 5.5

## Estado

Em validação no branch `Frajo`, sobre a base `7e223ad v5.5`; produção não foi tocada. O ambiente de desenvolvimento está ativo em `http://100.89.81.37:3001/admin`. Não fazer commit até revisão visual; não iniciar Fase 6.

## Auditoria confirmada

- Visão geral junta `/api/admin/stations` (inclui a estação Cartoon Network legada) com `/api/canais` (inclui alias `retro`): duplica Cartoon Network.
- `/api/admin/schedule` usa por padrão `from = agora - 6h`; a visão geral imprime a lista sem filtrar itens encerrados.
- Correspondência: “Aplicar títulos selecionados” chama o lote para todos os IDs marcados, mesmo propostas sem `catalog_episode_id` ou bloqueadas; uma falha aborta a transação inteira e aparece só como toast de erro.
- EPG: a grade usa min/max dos 200 itens retornados numa única faixa temporal, dá larguras muito pequenas aos itens curtos e não permite janela/zoom.
- Biblioteca de séries recebe somente `/poster/:slug`; o detalhe da série usa `details.poster_path` em cache TMDB, explicando a diferença de imagens.
- Scanner usa estados internos em inglês e o vermelho de erro depende da implementação visual atual; revisar sem alterar estados internos.
- Bumpers abre diretamente um editor vazio de arquivo local; não existe endpoint de navegação restrita para catálogo do servidor.

## Checklist

- [x] Ler continuidade e inspecionar Git/rotas/páginas; preservar alterações anteriores.
- [x] Registrar inventário inicial de ações e bugs reproduzidos por leitura de contratos.
- [x] Filtros de elegibilidade TMDB e totais de correspondência expostos para a UI; cobertura de rota e serviço.
- [x] Tokens de escala/densidade e módulo central de traduções.
- [x] Visão geral com deduplicação, janela de programação, lista/detalhe e playback sob ação.
- [x] Transmissão com cartões legíveis, modal amplo e controles ligados às rotas existentes.
- [x] Biblioteca com pôster TMDB cacheado, fallback e carregamento lazy.
- [x] Série com estado de biblioteca e classificação agrupada/compacta.
- [x] Correspondência com estados traduzidos, contagem de elegíveis e envio apenas de propostas aplicáveis.
- [x] Programação com janela temporal, navegação, zoom, marcador de agora e ações desabilitadas quando não suportadas pela API legada.
- [x] Bumpers com navegação em raízes configuradas, subpastas, stream com byte ranges e abertura no editor; codecs sem prévia direta ficam desabilitados.
- [x] Scanner com estados traduzidos, ações contextuais e descoberta limitada pelas raízes configuradas.
- [x] Build, suíte automatizada e diff checks; build passou, 13/13 arquivos de teste passaram e ambos os diff checks passaram.
- [ ] Playwright Chromium/Firefox nas quatro resoluções: dependências instaladas; rodada em andamento, concluir fluxo de lote e registrar resultado antes da revisão visual.
- [x] DEV ativo com bind Tailscale.

## Limites que já existem no backend

- Há operações de match individual/lote, revisão, rejeição, lock, correção e undo. O endpoint `approve-batch` é atômico: enviar alvos inelegíveis causa rollback do lote inteiro.
- A edição em massa de classificação aceita targets explícitos e até 5.000 itens, com prévia, versões e undo. A lista da série mantém a seleção entre páginas; a prévia/aplicação visual limita o conjunto a 5.000.
- Blocos CRUD existem somente para estações não legadas `station-*`. O alias `retro` não aceita blocos da API atual; não expor criação que retorne 400.
- Scanner `discover` exige `parentPath` e lista explícita de exclusões. O serviço restringe o caminho; o frontend não deve permitir caminho arbitrário.
- Não há biblioteca remota de bumpers nem endpoint de thumbnails de vídeo. O stream existente não garante seeking/transcoding para todos os formatos.

## Validação desta retomada — 2026-12-21

- Estado Git recuperado sem descartar alterações: 20 arquivos modificados e dois novos (`docs/v6/FASE-5.5.md`, `public/admin/js/labels.js`); nada staged. Não havia processo anterior de testes ativo.
- Os arquivos recentes de teste estão completos. `tests/admin-studio.test.ts` cobre listagem da biblioteca remota, restrição de caminhos e resposta HTTP 206 com byte range. `tests/tmdb-service.test.ts` cobre totais/paginação e locks da API usados pela elegibilidade.
- `npm run build:dev`: passou. `npm test`: 13 arquivos passaram, 0 falhas. `git diff --check` e `git diff --cached --check`: passaram.
- O roteiro temporário Playwright existe em `/tmp/canalretro-studio-repro/fase55-functional.cjs`; Chromium e Firefox estão em `/tmp/canalretro-browser-test/browsers`. Chromium não iniciou por biblioteca do sistema ausente (`libatk-1.0.so.0`), inclusive após executar fora do sandbox. Nenhuma captura específica da Fase 5.5 foi gerada nesta retomada. Capturas antigas da Fase 5 permanecem no diretório temporário documentado em `TESTES-MANUAIS.md`.
- O primeiro servidor temporário de navegador foi encerrado. O servidor experimental real foi iniciado via `npm run dev:isolated`; `npm run dev:status` confirma PID 188414 e bind `100.89.81.37:3001`.
- Não foram executadas operações de escrita no catálogo real. Os testes usaram fixtures/bancos temporários. A biblioteca física de mídia não foi alterada.

## Pendências reais

- Repetir interação visual e fluxos de ponta a ponta em Chromium e Firefox quando as bibliotecas de sistema necessárias estiverem disponíveis: login, navegação, persistência de classificação/herança/exceções, presets/lotes/undo, aprovação TMDB, seleção inelegível, pastas/preview de bumpers, editor, programação, scanner e os quatro viewports.
- Confirmar visualmente pelo usuário antes de qualquer commit. Playback de codecs reais e stream FFmpeg também não foi validado nesta retomada.

## Adendo de usabilidade — alterações implementadas

- O modal reutilizável de classificação dá suporte a adicionar, remover, substituir por dimensões escolhidas e restaurar herança; pesquisa ignora acentos; chips exibem estado atual, contagem, herança e proteção; prévia informa impacto, preservação de locks e undo.
- Episódios mostram classificações efetivas e origem na linha; existe expansão local para categorias excedentes, classificação rápida e remoção confirmada com desfazer. A leitura das categorias usa consulta agrupada, não N+1.
- A página Organização oculta as chaves técnicas, diferencia contagem direta/efetiva e abre a lista filtrável de conteúdos para gerir associações.
- O modal de metadados foi organizado com rótulos junto aos campos, campos protegidos traduzidos e informações físicas recolhíveis e somente leitura. Modais comuns receberam foco/fechamento por teclado e restauração de foco.
- Uma validação intermediária em Chromium encontrou duas regressões reais: a consulta agregada não convertia IDs texto de associações (linhas mostravam vazio apesar de contagem 36) e o botão “Concluir” do modal aplicado não estava conectado ao evento de fechar. Ambas foram corrigidas; o teste de serviço agora confere 36 categorias efetivas no retorno agrupado.
- As classificações reais permanecem intactas: consulta somente leitura ao DB `.dev-v6` encontrou 36 associações diretas de Comédia. O roteiro usa DB separado em `/tmp/canalretro-studio-repro/data/phase55-usability.db`.
