# Regras locais de trabalho — CanalRetro

## Separação obrigatória dos ambientes
- O diretório atual (`/home/servidor/projetos/TV`, branch `Frajo`) é desenvolvimento v6 e usa `.dev-v6`, porta 3001 e `dist-dev`.
- Produção estável está em `/home/servidor/projetos/TV-prod`, commit v5 `4aed99f`, banco/configuração independentes e porta 3000. Não alterar arquivos, banco, worktree, dependências, serviço systemd ou processo de produção sem pedido explícito.
- Não executar `dev:setup` se `.dev-v6` já existe. Não usar o banco de produção como banco de testes. Migrations e testes usam exclusivamente cópias/bancos temporários.
- Compilar desenvolvimento com `npm run build:dev`, nunca escrever a saída v6 em `dist/`.

## Mídia
- A biblioteca sob `/nas/midia` é somente leitura. Não mover, renomear, remover, gravar, recodificar ou criar mídia nela.
- Inspeções autorizadas limitam-se a nomes, estrutura, tamanho, datas e metadados técnicos. Ignorar diretórios ocultos, Backup, `.Trash-1000`, dados pessoais e raízes não configuradas. Não seguir symlinks para fora das raízes autorizadas.
- Dry-run antes de qualquer escrita de catálogo; não aplicar scans no DB de produção.

## Continuidade
- Ler `docs/v6/PLANO.md`, `docs/v6/CONTINUAR.md` e `docs/v6/AMBIENTES.md` antes de retomar trabalho.
- Produção já foi migrada manualmente para `TV-prod`; não repetir a migração nem alterar systemd.
- Fase 1 concluída; Fase 2 aprovada e commit local `34e0465 feat(v6): intelligent incremental media scanner` (sem push).
- Fase 3: Futurama está vinculada no banco dev ao ID 615 (12 temporadas/170 episódios); última prévia informada: 2 suggested, 58 ambiguous, 11 no_match, sem títulos aplicados. O refinamento que importa ordens de produção/exibição automaticamente permanece pendente. Consulte `docs/v6/TMDB-RELATORIO.md`.
- Fase 4 foi checkpointada localmente em `a522480`; não alterar a referência original `canalretro-studio.html` nem `retroplay.sh`.
- Fase 5 está em implementação/validação neste momento. Usar somente banco temporário nos testes, não classificar o acervo real sem pedido explícito e não integrar Gemini. Ver `docs/v6/CATEGORIZACAO.md` e `docs/v6/CONTINUAR.md`.
- A tela preta foi corrigida; Fase 4 visual aprovada e checkpointada. Playback FFmpeg real ainda não foi validado. Fase 5 só pode ser commitada após validação visual explícita do usuário; nunca incluir `canalretro-studio.html` nem `retroplay.sh`.
