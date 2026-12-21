# Validação do modo TV

## Executado
- `npm run build` (TypeScript): concluído sem erros após os ajustes finais.
- `node --check public/tv/tv.js`: concluído sem erros.
- `git diff --check`: concluído sem erros.
- Inspeção estática de rotas e player: API e streams permanecem na mesma origem.

## Pendente
- `npm test`: executado; falhou pelo placeholder “no test specified” em package.json, sem suíte configurada.
- Testar simulação de wheel (deltaY positivo/negativo, deltaMode 0/1/2), click e XF86PlayBack/keyCode 10252 em navegador desktop.
- Verificar range 206, sincronização, troca rápida e reconexão com mídia disponível.
- Testar nas viewports 1280×720, 1366×768, 1536×864, 1920×1080 e 3840×2160.
- Validação física Samsung CU7700 pendente; nenhum teste físico foi realizado nesta sessão.

## Procedimento físico
1. Abrir `http://192.168.12.3:3000/tv`.
2. Pressionar Iniciar transmissão e permitir fullscreen se desejado.
3. Abrir Configurações → Configurar controle remoto e observar CH+, CH−, Play/Pause e OK.
4. Ajustar/inverter CH quando necessário; verificar troca de um canal por toque.
5. Conferir Canal Retro, Canal Filmes e cada série mostrada pela API.
6. Abrir Séries para sob demanda e Modo Filme para assistir a um filme cadastrado.
7. Consultar Diagnóstico para conferir evento, estado do vídeo e viewport.
