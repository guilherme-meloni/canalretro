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
- O usuário autorizou iniciar a Fase 4 em 2026-12-21; a implementação deve manter o ambiente dev isolado, preservar `canalretro-studio.html` como referência e aguardar validação visual antes do commit da interface. Ver `docs/v6/ADMIN.md`, `docs/v6/CONTINUAR.md` e `docs/v6/TESTES-MANUAIS.md`.
- A tela preta pós-login foi corrigida e validada em Chromium/Firefox; Playwright temporário e credencial temporária ficaram em `/tmp`, sem alterar credenciais `.dev-v6`. Manter a sessão do Studio visualmente validada, sem commit até revisão explícita do usuário.
