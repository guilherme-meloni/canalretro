# CanalRetro Studio — roteiro de validação manual

## Fase 5.5 — interface de classificação

- Em banco sintético, abrir os 36 episódios da série de teste, selecionar entre páginas, adicionar uma categoria pela prévia, recarregar e conferir chips/contagens.
- Remover uma categoria individual, remover cinco em lote, desfazer e confirmar contagem no banco e em Organização. Testar herança da série, exceção individual, restauração e locks.
- Em Organização, abrir contagens diretas e efetivas, combinar filtros e remover associações sem excluir a categoria global.
- Conferir fechar/Escape, foco, rolagem interna e rodapé dos modais; verificar que os campos protegidos de metadados estão próximos dos rótulos e o caminho físico permanece somente leitura.
- Validar Chromium e Firefox em 1366×768, 1920×1080, 2560×1080 e 390×844. Capturas automatizadas específicas da Fase 5.5 ficam em `/tmp/canalretro-studio-repro/fase55-*.png`.

## Fase 5 — organização e classificação

1. Acesse `Organização` e confira as dimensões iniciais; pesquise por gênero, atmosfera e sinônimo. Crie e edite categoria, cor e pai; tente fazer ciclo e duplicar sinônimo na mesma dimensão.
2. Abra uma série e sua aba `Classificação`. Associe categorias herdáveis, confirme quantidade de episódios/exceções e confira um episódio efetivo via API. Remova uma categoria num episódio, altere o padrão da série e verifique que a exceção persiste; restaure a herança.
3. Ajuste uma escala de série e abra novamente para conferir valor/origem; valores desconhecidos devem continuar sem classificação. Compare temporada/episódio e não renomeie arquivos físicos.
4. Na lista paginada, marque alguns episódios e use classificação em lote. Confira os exemplos, conflitos e locks na prévia. Aplique e use undo via API enquanto a versão não mudar; simule edição concorrente e confirme HTTP 409.
5. Crie personagem, associe série e registre aparição somente em episódio(s) escolhido(s). Elenco de série não deve virar aparição automática.
6. Crie um preset em modo adicionar/substituir e um perfil com fator 200 em slot noturno. Confira que a prévia do perfil explica os fatores e que a grade vigente não muda.
7. Valide categorias de bumper/chamada, origem e autorização por emissora, períodos de evento, propriedades técnicas e relações narrativas pelas rotas autenticadas. Não execute FFprobe em lote.
8. Verifique que sugestões futuras estão vazias, Gemini não é chamado e mudanças aguardam confirmação.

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

## Registro visual Fase 5

## Retomada Fase 5.5 — 2026-12-21

Build v6 passou; suíte passou em 13/13 arquivos; diff checks passaram. A validação Playwright Fase 5.5 ficou bloqueada antes de abrir o navegador: a instalação temporária está presente, mas Chromium requer `libatk-1.0.so.0`, ausente no host, inclusive em execução fora do sandbox. Não foram criadas capturas da Fase 5.5 nesta rodada. As capturas Fase 5 abaixo são históricas e não substituem a validação nova. Roteiro temporário: `/tmp/canalretro-studio-repro/fase55-functional.cjs`.

Em 2026-12-21, Chromium e Firefox passaram nas quatro resoluções para Organização, abas e Classificação da série. A biblioteca com filtro não classificado, criação/seleção/exclusão de favorito foi testada em Chromium a 1366×768 e 390×844, sem overflow; retornou uma série no DB sintético. Acesso Tailscale foi confirmado pessoalmente pelo usuário.

Chromium e Firefox em 1366×768, 1920×1080, 2560×1080 e 390×844 abriram Organização (categorias, personagens, perfis, presets) e a aba Classificação de uma série sintética. Não houve `pageerror` nem rolagem horizontal. Screenshots `fase5-chromium-*` e `fase5-firefox-*` em `/tmp/canalretro-studio-repro/`. O banco/usuário temporários ficaram em `/tmp/canalretro-fase5-browser`; nenhum segredo ou hash de credencial real foi lido/imprimido.
