# Canal24H — contexto do modo TV

- Projeto: Canal24H / CanalRetro, servidor doméstico com Fastify, TypeScript e SQLite.
- Acesso esperado na TV: `http://192.168.12.3:3000/tv`. Recursos usam a mesma origem e caminhos relativos.
- Televisão alvo: Samsung UN50CU7700GXZD, Tizen, linha CU7700 2023; navegador Samsung Internet. O CSS usa dimensões fluidas e não pressupõe viewport 4K.
- Rede existente: notebook Arch Linux encaminha a porta 3000 para o servidor via Tailscale/socat. Este trabalho não altera a rede.
- Controle observado: setas movem cursor e disparam mousemove; OK gera click; Play/Pause gera keyup XF86PlayBack/keyCode 10252; CH+/- geram wheel, sentido ainda não medido.
- Identidade: Gruvbox dark, vídeo em contain por padrão, foco visível, interface horizontal.
- Estado Git inicial: branch Frajo, ahead 1; já existiam alterações do usuário em .gitignore, public/css/main.css, public/index.html, public/js/app.js, src/index.ts e diretório android-native. Preservadas.
- Decisão técnica: o modo TV usa os mesmos canais reais do backend (Canal Retro, Canal Filmes e config.series), sem inventar nomes ou mudar o schedule. O catálogo e os streams de Modo Filme também são os existentes.
- Não há favoritos persistidos identificados na aplicação web; a TV apresenta o catálogo real e não cria canal favorito artificial.
