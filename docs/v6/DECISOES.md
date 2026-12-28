# Decisões v6

## Fase 5 — decisões de metadados

13. Atributos editoriais permanecem normalizados em dimensões, categorias, vínculos, exceções, escalas e tabelas específicas; JSON fica restrito a evidência/snapshot de auditoria.
14. Targets legados são identificados por tipo+ID, com triggers de validação para manter integridade sem reescrever as tabelas antigas. Séries usam slug sincronizado da config. Emissoras continuam na entidade `stations` existente.
15. Herança é calculada quando consultada; exceções pertencem ao episódio e nunca removem o padrão da série. Pendências não entram no efetivo; valor ausente não vira zero.
16. Fatores de perfil são pontos percentuais relativos (100 neutro); nenhuma preferência de Fase 5 muda a grade atual. Scheduler só consome perfis na Fase 9.
17. Gemini não é instalado/chamado na Fase 5. O contrato de sugestão usa vocabulário controlado e aprovação futura.
18. A seleção em lote aplica transação e versão otimista por alvo; undo restaura snapshot e recusa conflito posterior.

1. O checkout atual é mais novo que o commit de referência informado. Não fazer reset/rebase destrutivo; começar do HEAD `6b990b82`.
2. Não alterar banco nem mídia na fase de auditoria. Toda mudança de schema será migration versionada com backup WAL consistente.
3. Manter `retro`, `/api/now` e formatos consumidos como compatibilidade; novos contratos devem ser aditivos.
4. Scanner não pode inferir episódio pelo primeiro número arbitrário. Regras locais e contexto da coleção precedem provedores externos.
5. A IA inicia em modo assistido, sem poder pago/fallback pago, e nunca participa da decisão ao vivo do scheduler.
6. Um arquivo de origem pode ter diversos segmentos virtuais. Todo intervalo usa milissegundos e semântica [início,fim).
7. Concorrência inicial para trabalho pesado: uma tarefa, com streaming prioritário.
8. Não realizar push, deploy nem alteração física em acervo.
9. Transição de bloco padrão: o item iniciado termina naturalmente; o bloco é reavaliado no horário projetado do próximo item. Cortes exatos ficam para a Fase 9.
10. TMDB nunca escolhe o primeiro resultado automaticamente nem atualiza títulos na prévia. Correspondência usa evidências heurísticas (não probabilidades); conflitos precisam de revisão.
11. Ordem de produção/absoluta não equivale à ordem por temporada. Exige uma ordem personalizada explícita ou associação manual.
12. A Fase 3 usa cache persistente e fixtures; rede indisponível impede catálogo real. Não criar títulos substitutos nem fazer correspondência presumida.
