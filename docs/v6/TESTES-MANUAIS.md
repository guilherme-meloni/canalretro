# CanalRetro Studio — roteiro de validação manual

## Iniciar somente o desenvolvimento

```sh
cd /home/servidor/projetos/TV
npm run build:dev
npm run dev:isolated
```

Acesse `http://127.0.0.1:3001`. Consulte `npm run dev:status` para verificar estado e caminhos isolados. Não use `npm start`.

## Autenticação

1. Em banco de desenvolvimento novo, confira o primeiro acesso e criação de senha.
2. Entre com credencial administrativa e navegue entre telas.
3. Faça logout e confira que APIs administrativas exigem login novamente.
4. Deixe a sessão expirar e confira o retorno à autenticação. O hash nunca deve aparecer no JSON/HTML.

## Painel e navegação

1. Verifique Início com dados disponíveis e com emissora/grade vazia.
2. Use Ctrl+K, pesquise uma tela e navegue; repita com foco dentro de input/textarea para confirmar que o atalho não interfere na edição.
3. Abra transmissão, selecione emissoras legadas e novas, confira programa atual/próximos. A reprodução deve iniciar apenas após clique e silenciada.
4. Navegue para outra tela durante preview ao vivo e confirme que o elemento de vídeo é liberado.

## Biblioteca e revisão

1. Pesquise uma série, alterne lista/capas e use paginação.
2. Abra uma série por slug e selecione temporada, busque episódios e avance página.
3. Confirme a separação entre nome físico e título do CanalRetro.
4. Edite título/sinopse/numeração; confira que o arquivo físico não muda, o metadado fica bloqueado e a segunda alteração do mesmo campo retorna conflito.
5. Busque uma série no TMDB e escolha resultado manualmente. Atualize catálogo e gere preview; verifique que títulos efetivos permanecem iguais até aprovação explícita.
6. Aprove/rejeite item e confira histórico/undo no fluxo de correspondência. Não aprove em lote sem revisar a seleção.

## Scanner e programação

1. Apenas abrir Scanner não deve iniciar execução.
2. Faça dry-run incremental e confirme progresso/relatório; pause/retome/cancele somente uma execução de teste apropriada.
3. Confira descoberta de pastas sem cadastrá-las automaticamente.
4. Compare grade atual e futura. Crie/edite/remova bloco de teste em banco de desenvolvimento e confira que a programação efetiva se distingue da prévia.

## Configuração, bumpers e futuros

1. Altere uma faixa de programação e confirme leitura posterior. Campos desconhecidos não devem desaparecer e hash não deve ser enviado/recebido.
2. No editor de bumpers, escolha arquivo local, reproduza, marque entrada/saída e navegue para fora. A interface deve indicar “Editor experimental — marcações ainda não publicadas na programação.” Nenhum upload deve ocorrer.
3. Revisões IA deve exibir estado vazio sem propostas simuladas.

## Responsividade e estados

Compare com `canalretro-studio.html` em 1366×768, 1920×1080 e 390×844. Conferir sidebar/menu, cabeçalho, cards, timeline, diálogo, foco, rolagem horizontal, texto cortado e contraste. Simular falha de rede/401 e conferir mensagem legível e retorno à autenticação.

## Testes automatizados visuais executados

Em 2026-12-21, Playwright temporário com Chromium e Firefox executou login incorreto e correto, dashboard com banco vazio, reload autenticado, logout/relogin, navegação e falha HTTP simulada em `/api/admin/stations` com estado de erro e botão Recarregar. Viewports: 1366×768, 1920×1080, 2560×1080 e 390×844. Screenshots e dados de geometria ficam em `/tmp/canalretro-studio-repro/`; o ambiente/senha eram temporários e não tocaram `.dev-v6`.

A validação automatizada confirma o shell e o fallback de erro. Ainda cabe ao usuário conferir no Firefox real pelo Tailscale os recursos audiovisuais/player, o stream e fluxos administrativos com escrita no DB experimental.
