# Deploy — Canal Filmes + Modo Dormir

Baseado no seu setup real:
- `WorkingDirectory=/home/servidor/projetos/TV`
- Serviço: `canalretro.service` (systemd, user `servidor`)
- Start real: `npm start` → `node dist/index.js`
- Build: `npm run build` → `tsc`

## 1. Copiar os arquivos

Da raiz deste pacote pra raiz do projeto (mantém a mesma estrutura de pastas):

```bash
# a partir da máquina onde estão esses arquivos, envie pro servidor:
scp -r src public servidor@SEU_SERVIDOR:/home/servidor/projetos/TV/
```

Ou, se você já copiou/arrastou os arquivos manualmente, só confirme que caíram exatamente em:

```
/home/servidor/projetos/TV/src/types.ts
/home/servidor/projetos/TV/src/init-db.ts
/home/servidor/projetos/TV/src/index.ts
/home/servidor/projetos/TV/src/services/scheduling-utils.ts   (novo)
/home/servidor/projetos/TV/src/services/scheduler.ts
/home/servidor/projetos/TV/src/services/movie-scheduler.ts    (novo)
/home/servidor/projetos/TV/src/services/scanner.ts
/home/servidor/projetos/TV/public/index.html
/home/servidor/projetos/TV/public/js/app.js
/home/servidor/projetos/TV/public/css/main.css
```

## 2. Editar o `canal.config.json` (manual — não sobrescreva o arquivo)

Esse arquivo tem seu `admin_password_hash` real, então NÃO substitua o arquivo inteiro.
Abra `/home/servidor/projetos/TV/canal.config.json` e adicione dentro do JSON existente:

```json
"filmes": {
    "pasta": "/nas/midia/Filmes",
    "faixas": ["manha", "tarde", "noite", "madrugada"]
}
```

E, dentro do bloco `"bumpers"` já existente, se quiser bumpers exclusivos pra filmes (opcional — sem isso, os bumpers genéricos já cobrem):

```json
"filmes": {
    "pasta": "/nas/midia/bumpers/filmes",
    "faixas": ["manha", "tarde", "noite", "madrugada"]
}
```

Crie a pasta de filmes no NAS antes de rodar o rescan:

```bash
ssh servidor@SEU_SERVIDOR
mkdir -p /nas/midia/Filmes
mkdir -p /nas/midia/bumpers/filmes   # opcional
```

Coloque um poster do canal em `public/assets/images/filmes-poster.jpg` (mesmo tamanho/estilo do `retro-poster.jpg` que já existe).

## 3. Parar o serviço, recriar o banco, buildar, subir

```bash
ssh servidor@SEU_SERVIDOR
cd /home/servidor/projetos/TV

# Para o serviço antes de mexer no banco
sudo systemctl stop canalretro.service

# ATENÇÃO: isso APAGA o schedule/media/filmes/bumpers/chamadas atuais.
# É necessário porque a tabela `schedule` ganhou colunas novas
# (bloco_id, slug_serie, seek_fim, ordem_no_bloco, canal) que o
# init-db.ts anterior não criava.
# Se quiser, faça backup antes:
cp data/canalretro.db data/canalretro.db.bak-$(date +%Y%m%d)

npx ts-node src/init-db.ts

# Build TypeScript -> dist/
npm run build

# Sobe o serviço de novo (o próprio index.ts já faz o scanMedia() no start,
# então filmes/séries/bumpers são escaneados automaticamente)
sudo systemctl start canalretro.service
```

## 4. Conferir que subiu certo

```bash
sudo systemctl status canalretro.service
sudo journalctl -u canalretro.service -f --lines=100
```

Espera ver no log algo como:
```
Filme adicionado: <nome do filme>
Server listening on http://localhost:3000
```

Teste no navegador: o canal "Canal Filmes" deve aparecer no dial/hub junto com os outros. O botão de lua (Modo Dormir) fica ao lado do botão de tela cheia, dentro do player.

## Se algo der errado

Rollback rápido pro banco antigo (perde o schedule dos canais novos, mas volta ao que funcionava):
```bash
sudo systemctl stop canalretro.service
cp data/canalretro.db.bak-AAAAMMDD data/canalretro.db
sudo systemctl start canalretro.service
```

## Nota à parte — processos FFmpeg órfãos

O `systemctl status` que você mandou antes mostrou ~30 processos `ffmpeg` rodando
ao mesmo tempo, vários duplicados do mesmo episódio, e a máquina usando 1.2G de
swap. Isso não é esperado pro tráfego normal desse serviço e sugere que o
`request.raw.on('close', ...)` que mata o ffmpeg no `/stream/:id` não está
pegando todos os casos de desconexão (ex: cliente que fecha o app sem
disparar o evento `close` corretamente, ou reconexões automáticas do player
enquanto o processo antigo ainda não morreu).

O restart do serviço nesse deploy já limpa esses processos acumulados. Se
depois de alguns dias o `systemctl status` voltar a mostrar dezenas de
`ffmpeg` simultâneos, vale investigar esse ponto separadamente — não é algo
que as mudanças deste pacote alteram.
