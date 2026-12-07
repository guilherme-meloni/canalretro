# Alterações — reescrita do README (branch `Frajo`)

Data: 2026-12-07
Base: branch `Frajo`, commit `b8f735ae` ("Keep the mobile channel guide visible under playback").

## O que mudou

Reescrita completa do `README.md`, mantendo a estrutura e as informações corretas do anterior e corrigindo o que estava desatualizado ou errado. Nenhum arquivo de código, configuração ou outro arquivo do repositório foi alterado — só o README, este arquivo e os prints em `docs/prints/`.

## Correções

- **URL do clone errada:** o README antigo trazia `https://github.com/seu-usuario/canalretro.git` (placeholder). Agora é o endereço real do repositório.
- **Badge do TypeScript desatualizado:** dizia `TypeScript 5.x`, mas o `package.json` usa TypeScript `^6.0.3`. Corrigido para `6.x`.
- **`canal.config.example.json` não existe no repo:** o README antigo mandava copiar esse arquivo, mas ele não está versionado. O README novo traz o exemplo completo do `canal.config.json` inline (faixas, séries, filmes, bumpers, chamadas e `admin_password_hash`) e avisa que o arquivo precisa ser criado manualmente — e que o arquivo do servidor contém o hash real da senha e nunca deve ser subido ao Git.
- **Licença:** o `package.json` diz `ISC`, mas o arquivo `LICENSE` é MIT. O README mantém o badge MIT, que é o que vale pelo arquivo de licença.

## Conteúdo novo

- **Tabela de canais** (Retro, Filmes, séries e Modo Dormir) logo no início, para quem nunca viu o projeto entender em 10 segundos.
- **Prints** da versão web (desktop) e mobile em `docs/prints/`, com referência ao deploy final.
- **Canal Filmes documentado de verdade:** divisão em partes de ~35 minutos, de 2 a 6 partes, score de recência de 48h e o comportamento quando não há bumper disponível (o filme segue sem corte). Antes o README só cobria o Canal Retro.
- **Modo Dormir documentado:** fila de 1 a 5 itens, até 3 listas salvas, parada automática ao fim da fila e o comportamento no Android (apagar tela ao terminar).
- **Controle remoto e escuta privada:** passo a passo do pareamento (código de 6 letras, expira em 3 minutos), ajuste de atraso do áudio e o WebSocket `/api/controle`.
- **App Android:** como conectar via Tailscale/MagicDNS, como compilar o APK e os recursos de Picture-in-Picture e áudio com a tela desligada.
- **Deploy final no servidor:** seção própria explicando que a produção roda no `servidor` na porta 3000 (`http://100.89.81.37:3000/` via Tailscale), com o fluxo de atualização (`git pull` + `npm ci` + `npm run build` + `systemctl restart canalretro.service`) e como conferir o log. O uso local/dev continua documentado separadamente.
- **Tabela de endpoints completa:** entraram `/api/sono/catalogo`, `/api/sono/iniciar`, `/api/controle`, `/api/admin/check-setup`, `POST /admin/setup` e `POST /api/admin/login`, que não estavam no README antigo. Inclui exemplo real de resposta do `/api/now`.
- **Banco de dados:** tabela com o papel de cada tabela do SQLite (`schedule`, `media`, `filmes`, `bumpers`, `chamadas`, `serie_channels`) e o comportamento de limpeza da fila ao iniciar.
- **Organização da mídia detalhada:** padrão `S01E01` e o fallback numérico do scanner, `serie-info.json`, `filme-info.json`, regras de escolha das chamadas (transição exata → genérica da próxima → genérica) e formatos aceitos (nativos vs. transcodificados).
- **Estrutura do projeto atualizada:** entraram `movie-scheduler.ts`, `series-scheduler.ts`, `scheduling-utils.ts`, `remote.ts`, `tmdb-fill-titles.ts`, `mobile/`, `android/`, `canalretro.service` e `DEPLOY.md`.
- **Atalhos de teclado** e **`.env` do TMDB** documentados.

## Pendente

- **Prints (`docs/prints/desktop.png` e `docs/prints/mobile.png`):** o README já referencia os dois arquivos, mas as capturas reais ainda precisam ser feitas a partir do deploy final em `http://100.89.81.37:3000/` (o site não estava acessível a partir desta VM no momento do trabalho) e enviadas para `docs/prints/` na branch `Frajo`. Até lá, as imagens do README ficarão quebradas.
