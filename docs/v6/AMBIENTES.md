# Ambientes v6 e produção estável

## Checkpoint de desenvolvimento
Commits locais: `c7ec335 feat(v6): conclude phase 1 - multi-station infrastructure` e `e0e3633 chore(dev): isolate v6 runtime from stable production`. Sem push. `retroplay.sh` e arquivos sensíveis preexistentes não foram adicionados.

## Desenvolvimento isolado
`npm run dev:setup` cria `.dev-v6` recusando sobrescrita. Contém `data/canalretro.db`, `canal.config.json`, `session.secret`, `cache/`, `logs/`, `tmp/` e `state/`, com permissões privadas. Não copia configuração/hash de produção. `npm run dev:isolated` compila em `dist-dev`, inicia host loopback na porta 3001, injeta DB/config/secret/dirs independentes e grava logs em `.dev-v6/logs/server.log`. O processo de desenvolvimento deve consumir a biblioteca configurada apenas para leitura; não há função para editar/mover arquivos de mídia. `npm run dev:status` mostra PID e caminhos.

Para um snapshot consistente do banco em execução, execute `npm run dev:setup -- --from-db /caminho/canalretro.db`. O script abre a origem `readonly`, executa `better-sqlite3` `backup()` para o DB novo e fecha a conexão; não migra nem grava na origem. A cópia recebe migrations apenas ao iniciar o ambiente isolado. Para configurar outra raiz de mídia: `CANALRETRO_LIBRARY_ROOT=/nas/midia npm run dev:setup`.

Builds experimentais não gravam em `dist/`; usam `dist-dev/`. O `npm start` e serviço não foram alterados. A compilação do worktree v5 grava somente `TV-prod/dist`.

## Produção estável v5 — estado atualizado pelo usuário
O usuário realizou a migração manual após a preparação: produção já funciona em `/home/servidor/projetos/TV-prod`, commit `4aed99f4347aa70ad6b9fdb40484f92ce7eeff35`, porta 3000, com banco/configuração independentes e systemd apontado para esse diretório. Backup foi realizado e validado pelo usuário. Não repetir a migração, não alterar o worktree, seu banco, arquivos ou systemd. A preparação anterior verificou dependências/build; não foi iniciada uma segunda instância.

### Troca futura, em janela de manutenção
1. Não executar com o serviço antigo ativo: primeiro preparar config v5 compatível em arquivo privado e conferir todos os caminhos de mídia.
2. Fazer backup online consistente do banco com `better-sqlite3 backup()` para destino fora do diretório estável; validar `PRAGMA integrity_check` e cópia.
3. Agendar janela e então parar a unit antiga (ação futura explícita, não feita nesta preparação).
4. Escolher uma estratégia sem mover a origem: (a) configurar o serviço v5 para consumir o DB original existente depois de validar schema/compatibilidade; ou (b) apontar para uma cópia validada. Não usar o mesmo DB simultaneamente por dois serviços escritores.
5. Configurar a unit para `WorkingDirectory=/home/servidor/projetos/TV-prod`, copiar apenas config necessária com permissões privadas, revisar porta, usuário e raízes de mídia; não versionar credenciais.
6. Só após backup conferido, executar build, iniciar a unit em manutenção e validar logs/rotas. Rollback: parar a unit v5 e restaurar a configuração anterior; nunca sobrescrever o banco sem backup.

## Estado observado
O estado anterior (PIDs `62653/62686`, `WorkingDirectory=TV`) ficou obsoleto após a migração manual informada pelo usuário. Não usar esses PIDs como estado atual. `TV-prod` permanece worktree v5 e deve ser tratado como produção. O ambiente `.dev-v6` foi verificado como existente e parado; setup não foi repetido.

O `dev:setup` real foi executado em `.dev-v6`; `build:dev` passou. Também validei os três comandos em sandbox descartável `/tmp`: o servidor respondeu na porta 3001 e foi encerrado; `dev:status` voltou a `running:false`. O snapshot WAL foi validado com banco sintético e a origem foi aberta `readonly`. O worktree v5 está limpo e `npm run build` passou depois de instalar as dependências localmente.

O DB experimental foi posteriormente inicializado com snapshot consistente de `TV/data/canalretro.db` via `npm run dev:import-db`, com cópia de segurança do DB experimental anterior. A configuração independente foi preenchida apenas com roots de biblioteca sob `/nas/midia` por `npm run dev:import-libraries`; hash administrativo não foi copiado. A configuração atual lista sete séries e roots de filmes/bumpers/chamadas.

O scanner usa `npm run scan:dev -- full --dry-run`, limita roots à raiz autorizada e nunca escreve mídia. Ver `SCANNER-ACERVO.md` para a última auditoria.

## Segurança
Há um valor com formato de API key em `.env.example` e um hash administrativo em `Refatorar.txt`, ambos fora do checkpoint; não reproduzi esses valores nem os alterei. Recomenda-se revisar/redigir em trabalho separado, com rotação da chave se ela for válida. Não compartilhar `.dev-v6` ou arquivos gerados.
