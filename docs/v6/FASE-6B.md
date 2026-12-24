# Fase 6B — classificação inteligente com Gemini

## Estado de continuidade — 2026-12-23

Implementação incremental em andamento. Nenhum pedido da Fase 6B foi enviado ao Gemini nesta sessão. A chave da Fase 6A permaneceu intacta e não foi lida para documentação ou resposta. O único teste de conexão real já registrado pelo usuário continua sendo o anterior: uma requisição, 12 tokens e zero falhas.

### Entregas implementadas até aqui

- Migration 9 adiciona fila persistente, itens, resultados, aplicações reversíveis, decisões, preferências e dez modelos iniciais editáveis. A migration foi aplicada ao banco DEV pela inicialização normal do ambiente.
- Serviço de análise consulta dimensões, categorias, sinônimos, classificações efetivas, escalas, personagens, contexto da série e preferências relevantes. O prompt trata metadados como dados não confiáveis, exige evidência textual literal e não envia caminhos absolutos.
- Resposta estruturada validada no backend; IDs e escalas desconhecidos são rejeitados. A identidade de episódio não confirmada reduz confiança e não aceita evidência geral da série como evidência específica.
- Fila serial, limite local verificado pela camada 6A, cache SQLite persistente, pausa/retomada/cancelamento, estado desconhecido após reinício e controles administrativos autenticados.
- Interface de análise explícita na biblioteca e na página da série: analisar série, episódio, seleção acumulada e episódios sem classificação. O diálogo informa fontes, requisições estimadas, modelo, dimensões e política de dados; abrir o diálogo não chama o provedor.
- Central de revisões com filtros por série, tipo, temporada, estado, confiança, categoria e período; evidências, fontes, classificações atuais, aprovação parcial, rejeição, ignorar e desfazer.
- Cadastro/associação/rejeição explícitos de novas categorias e personagens; modelos e preferências podem ser administrados localmente.
- Aprovação só acrescenta associações. Classificações manuais, protegidas, herdadas e existentes não são substituídas; conflitos aparecem para revisão. Desfazer verifica a versão dos metadados.

### Validação já executada

- `npm run build:dev`: passou após corrigir a ordem de inicialização para construir o serviço de IA depois das migrations.
- `npm test`: 15 arquivos passaram, zero falhas (resultado registrado antes dos últimos ajustes de filtros/personagens; repetir ao final).
- Testes direcionados novos de análise: 3/3 passaram; testes da infraestrutura 6A: 10/10 passaram. Sem Gemini real.
- JavaScript dos módulos novos e modificados passou pela verificação sintática.
- O servidor respondeu HTTP 200 em `http://127.0.0.1:3001/admin`; migration 9 consta no banco. A ferramenta `dev:status` ainda reporta `running:false` apesar de listeners observados na porta 3001; revisar a coordenação do runner sem alterar produção.

### Pendências

- Teste autenticado de ponta a ponta no navegador ainda não foi feito. Nenhuma senha administrativa foi lida ou alterada.
- Repetir suíte completa e `git diff --check` depois dos ajustes finais. Confirmar Chromium direcionado e guardar captura se a sessão existente permitir autenticação sem revelar credenciais.
- Confirmar com leitura somente que o estado das classificações de Comédia de Gumball corresponde ao informado. A consulta atual ao `.dev-v6/data/canalretro.db` encontrou 36 episódios, mas nenhuma associação Comédia em `metadata_assignments`; encontrou uma associação manual de Humor absurdo no episódio “Gumball 01 - Lokendo RMZ”. Nenhum dado foi alterado. Não executar teste nem tentar reconstruir classificações reais.
- O limite local atual da Fase 6A informa saída de 128 tokens por chamada. O serviço respeita o limite configurado, portanto o administrador deve aumentar esse limite em Configurações antes de usar respostas estruturadas maiores; não alterar esse valor automaticamente.
- A revisão de equivalência semântica ainda é conservadora e depende de nomes/sinônimos cadastrados; não é uma garantia de deduplicação semântica.
- Não fazer análise real de Gumball nem de qualquer conteúdo até o clique explícito do usuário. Experimento inicial recomendado: escolher exatamente três episódios.

### Como testar manualmente quando o fluxo estiver liberado

1. Em Configurações → Inteligência artificial, habilitar a assistência e revisar os limites locais. Não mudar modelo ou credencial.
2. Na página da série, abrir Episódios, selecionar três episódios e escolher **Analisar selecionados com IA**.
3. Conferir dimensões e fontes; clicar em **Iniciar análise** somente quando quiser enviar aqueles metadados ao provedor.
4. Em Revisões de IA, revisar confiança, evidências e classificação atual; desmarcar sugestões que não deseja aplicar e clicar em **Aprovar selecionadas**.
5. Para reverter, filtrar por **Aprovadas** e usar **Desfazer alterações aprovadas**, desde que o conteúdo não tenha sido alterado depois.

Não iniciar Fase 6C/7 nem autonomia automática nesta entrega.

## Diagnóstico de envio e monitoramento — 2026-12-23

A tentativa do usuário chegou a `POST /api/admin/ai/jobs` e recebeu HTTP 409. A causa foi a preferência local `assistance_enabled=0`. O serviço corretamente não criou fila nem chamou o provedor; as leituras do banco confirmam 0 jobs, 0 eventos de análise e 0 operações `json`/`text`. Os únicos eventos de consumo continuam sendo duas verificações explícitas de conexão, com 23 tokens no total. O erro não apareceu porque o formulário HTML com `method=dialog` fechava o modal antes de o `await` receber a resposta.

Correções desta continuação:

- O formulário agora bloqueia cliques duplicados, mostra “Enviando solicitação…”, mantém a tela aberta em erros e só confirma após receber a resposta HTTP 202 do backend.
- Com assistência desligada, chave ausente ou limites locais esgotados, a opção de iniciar fica indisponível e o modal aponta Configurações.
- Após aceite real, mostra ID, quantidade em fila e ações para acompanhar/continuar.
- Preview local calcula cache, sinopses, TMDB confirmado, conteúdo sem evidência e limites restantes sem chamar o Gemini.
- Migration 10 registra progresso, consumo por item e eventos reais de fila sem prompt ou credencial. A revisão exibe barra baseada no trabalho persistido, estado atual, tempo, uso, falhas e histórico após recarga.
- O indicador global abre Revisões de IA e informa fila, espera do Gemini, sugestões, pausa, erro, desativação ou disponibilidade.
- Teste Playwright com rotas simuladas confirmou payload de três alvos, confirmação do job e bloqueio com assistência desligada. Capturas: `/tmp/canalretro-ai-submit-confirmation.png` e `/tmp/canalretro-ai-disabled.png`.
- A suíte final passou: build, 15/15 arquivos de teste, `git diff --check` e `git diff --cached --check`.

O DEV permanece com assistência desligada, como estava. Para iniciar a primeira análise real, o administrador precisa habilitá-la explicitamente em Configurações → Inteligência artificial, selecionar três episódios e iniciar. Nenhum job real foi reenviado nem criado nesta investigação.

A leitura local posterior mostrou limite de saída configurado em 128 tokens. O modal agora bloqueia início com saída abaixo de 512 tokens locais e orienta ajuste em Configurações; 512 é uma recomendação local para a resposta JSON, não uma cota publicada pelo Google. O usuário precisa revisar esse limite antes da primeira análise.

No estado observado no banco, o limite local diário é 3 requisições e duas chamadas de teste de conexão já estão registradas; resta uma requisição no dia local. O limite atual é 1 requisição por minuto. A análise de três episódios será pausada quando atingir um desses limites, conforme configuração; o modal agora mostra essa previsão. A cota do Google não foi consultada nem inferida.
