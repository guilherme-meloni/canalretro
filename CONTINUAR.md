# Continuidade

Leia [docs/v6/CONTINUAR.md](docs/v6/CONTINUAR.md) como fonte de estado detalhado e [docs/v6/PLANO.md](docs/v6/PLANO.md) para sequência de fases.

Produção v5 já está em `/home/servidor/projetos/TV-prod` por migração manual do usuário; não tocar no worktree, banco, arquivos, serviço ou processo. Desenvolvimento v6 está em `.dev-v6`, porta 3001, build `dist-dev`. Fase 2 do scanner está concluída e documentada; aguardar validação do usuário antes de iniciar Fase 3.

Comandos de validação:

```sh
npm run build:dev
npm test
git diff --check
npm run scan:dev -- full --dry-run
```

Auditoria do acervo real: `docs/v6/SCANNER-ACERVO.md`.
