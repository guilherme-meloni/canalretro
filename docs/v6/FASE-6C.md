# Fase 6C — Aprovação parcial e sinopses armazenadas

O histórico de planejamento disponível terminava na 6B.2. Este registro cobre o adendo de 24/12/2026 e as correções operacionais relacionadas da auditoria.

## Revisões de IA

Em Para revisar, filtrar pela série. Para todos os episódios de uma temporada, escolher Episódios e informar a temporada. Limpar os demais filtros se a intenção for revisar todo o conjunto. Usar Selecionar todos os filtrados para aprovação, desmarcar análises ou propostas em qualquer página e selecionar Conferir aprovação. As outras ações continuam limitadas à página. Mudanças de filtro reiniciam a seleção.

A prévia lista aplicações e motivos de exclusão em páginas de 25 análises. Indica confiança baixa e identificação condicional. Criação, associação ou rejeição de novas categorias e personagens exigem decisões individuais. Propostas já aprovadas ficam identificadas. Propostas não decididas mantêm o resultado aberto. Duplicatas não sobrescrevem dados e podem ser rejeitadas como remanescentes.

A rota administrativa POST /api/admin/ai/approval tem URL própria para que versões antigas do servidor não interpretem a solicitação de prévia como aprovação. Usa o filtro validado de reviews e a visibilidade de ai_visible. A consulta percorre 32 análises por vez, com cursor por alvo e ID. A confirmação recalcula a seleção em transação imediata, valida a assinatura e verifica se os dados aplicados correspondem à prévia. Conflitos editoriais conhecidos são separados antes da escrita. Uma falha inesperada de gravação reverte a transação. O histórico registra batch_id comum em ai_review_applications.

Para reverter, abrir um resultado aplicado e usar Desfazer lote. A prévia verifica a disponibilidade e a versão dos alvos. Alterações posteriores, reversão individual anterior ou resultados indisponíveis podem impedir a reversão integral. Criações decididas individualmente ficam fora do lote.

## Sinopses locais

Em Biblioteca → série → Episódios, usar Conferir sinopses salvas. A seleção considera a série ou temporada, até 100 registros por vez. Somente conteúdo TMDB já armazenado com associação manual ou confirmada única, compatível com a série, campo vazio e sem bloqueio. Conferir antes de salvar. Para mais de 100, repetir a prévia. Sem associação, revisar primeiro as correspondências. O processo não associa candidatos automaticamente.

O campo media.sinopse alimenta a biblioteca, o contrato de grade e as respostas de reprodução de episódios. A operação stored_overview em episode_metadata_history permite desfazer a sinopse sem restaurar outros campos. Não altera arquivos, números, títulos, faixas nem critérios de programação.

## Consumo e preservação

A espera por RPM local antes do envio usa a janela móvel de 60 segundos. Pausa manual e cancelamento prevalecem. Após reinício durante essa espera, retomar explicitamente. Limites diários, erros externos e envios incertos não recebem essa repetição automática.

Sem migration. Backup coordenado em .dev-v6/data/backup-6c-ufvdo0rw/ com leitura SQLite por snapshot, controle de data_version nos três arquivos, integrity_check e foreign_key_check. Em eventual restauração, recuperar juntos canalretro.db, canalretro.db.reviews.sqlite e canalretro.db.sources.sqlite do mesmo conjunto em diretório isolado, sem reutilizar WAL ou SHM de outro estado. Conferir chaves, consumo, histórico, decisões, flags e fontes antes de qualquer promoção.

## Evidências em dados sintéticos

- tests/ai-analysis.test.ts cobre 500 episódios, 991 aplicações elegíveis, decisões em entidades novas, campos desmarcados, conflitos, exclusão lógica, arquivo, revalidação da prévia, idempotência, reversão e espera por RPM com provedor falso.
- tests/tmdb-service.test.ts cobre vínculo, bloqueio, alteração da prévia, sinopse local preservada, gravação e reversão.
- Chromium com Playwright, SQLite em memória, rotas Fastify locais e 500 episódios. De 1.000 propostas, ficaram desmarcados um episódio inteiro e duas propostas em episódios de páginas diferentes. A prévia mostrou 996 e três análises continuaram pendentes. Zero eventos de consumo.

A ativação do backend compilado depende de reinício autorizado do DEV. Não reiniciar durante trabalhos ativos. Bloqueadores de lançamento e decisões editoriais futuras estão no PLANO.md.
