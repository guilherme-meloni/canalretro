# CanalRetro 6.0 — Plano de implementação

## Fase 0 — Auditoria e linha de base
- [x] Ler README, instruções locais, estrutura, branch/HEAD e estado Git.
- [x] Mapear schema atual, scanner, schedulers, streaming, Admin e clientes web/TV/Android.
- [x] Registrar contratos legados e validar build de referência.
- Aceitação: documentação de auditoria identifica dependências e riscos sem alterar mídia ou banco.

## Fase 1 — Migrations, metadados e emissoras
- [x] Criar runner de migrations versionadas e backup SQLite consistente com WAL.
- [x] Introduzir entidades de emissora e relações com séries, arquivos, bumpers e chamadas.
- [x] Migrar Canal Retro para Cartoon Network preservando ID/config/histórico e alias legado.
- [x] Manter novas emissoras inativas; adaptar APIs sem remover rotas existentes.
- [x] Filas/históricos isolados, scheduler compartilhado e bloco consultado na geração.
- [x] Testar convivência com schedulers legados e simulação multiemissora por 24h.
- Aceitação: migration repetível, testada em cópia temporária e sem perda de dados.

## Fase 2 — Scanner incremental
- [x] Implementar descoberta de raízes e exclusões, sem seguir symlinks externos.
- [x] Interpretar padrões de episódio e coleção com regras reutilizáveis.
- [x] Persistir estado do scan, detectar ausentes/movidos/duplicados e oferecer simulação/cancelamento.
- [x] Evitar ffprobe para arquivos inalterados e proteger metadados manuais.
- Aceitação: regressões de nomenclatura cobertas por testes e mídias intactas.

## Fase 3 — TMDB e correspondência de episódios
- [x] Converter o fluxo de `tmdb-fill-titles.ts` em serviço reutilizável, cache SQLite, idioma `pt-BR` e API administrativa autenticada.
- [x] Criar busca/localização, vínculo manual por ID, carregamento de temporadas e catálogo offline em cache.
- [x] Criar propostas com evidências, conflitos, ambiguidade, associação de múltiplos episódios, ordem customizada e revisão explícita.
- [x] Implementar aprovar/rejeitar, correção manual, lote, offsets, temporada, lock por campo, histórico e desfazer.
- [x] Executar testes isolados com fixtures/mocks; manter títulos locais intactos na prévia.
- [x] Vincular Futurama ao ID 615 e carregar catálogo real (12 temporadas/170 episódios); preview de 71 arquivos informado com 2 suggested, 58 ambiguous, 11 no_match e sem aplicar títulos.
- [ ] Repetir busca/link/refresh/preview das outras seis séries após aprovação individual dos IDs.
- [ ] Comparar/importar as ordens de produção e exibição da TMDB; o matcher atual aceita ordem customizada configurada manualmente, mas não descobre a ordem oficial automaticamente.
- Aceitação: não aplicar correspondência ambígua sem revisão.

## Fase 4 — Fundação visual do Admin
- [x] Criar navegação e identidade Gruvbox/retrô responsiva, reaproveitando `canalretro-studio.html`.
- [x] Implementar telas ligadas às APIs disponíveis: dashboard, emissoras/transmissão, biblioteca paginada, série/episódios, TMDB, scanner, programação/blocos e ajustes.
- [x] Preservar autenticação e editor avançado protegido; editor de bumpers é prévia local e Gemini permanece futuro.
- [x] Corrigir tela preta pós-login, estado de falha de renderização e feedback de credencial incorreta; regressão visual Playwright nos dois motores.
- [x] Interface visual Fase 4 aprovada e checkpoint local `a522480`; validação de stream FFmpeg end-to-end permanece pendente.
- Aceitação: operações comuns acessíveis na UI e contratos do player intactos.

## Fase 5 — Categorias e herança
- [x] Migration v6 com dimensões, categorias, sinônimos, hierarquia, associações tipadas, personagens, presets, perfis, metadados técnicos/eventos, relações narrativas e contrato de sugestões.
- [x] Serviço central com herança sob demanda, exceções, escalas, origem, locks, filtros, versões concorrentes e undo em lote.
- [x] API admin autenticada e interface Studio de organização, classificação de série e lote na página atual de episódios.
- [ ] Auditoria visual Firefox/Chromium em 1366×768, 1920×1080, 2560×1080 e 390×844; revisar lacunas funcionais em `CATEGORIZACAO.md`.
- Aceitação: alteração da série só atualiza valores herdados. Classificações reais ainda não foram aplicadas.

## Fase 6 — Gemini e revisão
- [x] Fase 6A: consultar documentação oficial, usar SDK oficial, modelo configurável, credencial local DEV, teste manual explícito e limites locais sem fallback pago.
- [x] Fase 6A: métricas persistentes, validação JSON local, timeout, sem repetição automática, APIs autenticadas e painel sanitizado.
- [~] Fase 6B: migration 9, fila/cache persistentes, contexto mínimo e análise sob demanda implementados; validação final de browser e checks pendente.
- [~] Fase 6B: central de revisão, aprovação parcial, rejeição, ignorar, desfazer e modelos/preferências implementados; confirmar UX autenticada. Nenhuma alteração efetiva sem aprovação explícita.
- Aceitação: sem chave/IA o serviço e a transmissão funcionam; testes usam mocks.

Detalhes da etapa concluída em `FASE-6A.md`.

## Fase 6C — Aprovação e aplicação local

- [x] Processar propostas independentes com prévia confirmada, seleção entre páginas e reversão por lote. Ver [escopo e validação](FASE-6C.md).
- [x] Oferecer aplicação de sinopses já armazenadas com vínculo confirmado, respeitando dados locais e bloqueios.
- [x] Retomar espera por RPM local antes do envio, preservando pausas manuais.

## Fase 7 — Bumpers virtuais e streaming

Decisão editorial registrada na 6C, para implementação futura. Coletâneas longas são fontes de edição virtual. Não transmitir a coletânea integralmente em intervalos automáticos.

- [ ] Distinguir arquivo de origem, coletânea, bumper individual, bumper virtual, chamada, comercial e identificação de emissora.
- [ ] Configurar duração máxima por tipo. Somente trechos publicados e elegíveis poderão entrar na programação automática. Validar os arquivos de até 95 minutos identificados na auditoria.
- [ ] Criar segmentos com intervalos [início, fim), mantendo arquivos legados como segmento completo.
- [ ] Atualizar todos os schedulers/rotas para referenciar segmento e calcular offset absoluto.
- [ ] Implementar Range e transcode respeitando limite final sem confundir segundos e bytes.
- Aceitação: entrada no meio do bumper e transição no fim corretas, compatíveis com clientes.

## Fase 8 — Editor de trechos e detecção
- [ ] Criar editor temporal com atalhos, rascunho, desfazer/refazer e classificação posterior.
- [ ] Adicionar geração sob demanda de candidatos locais FFmpeg em baixa prioridade.
- [ ] Deixar cortes automáticos como sugestões revisáveis.
- Aceitação: marcar vários trechos sem recodificar nem alterar fonte.

## Fase 9 — Programação multiemissora

Preservar as faixas vazias de A Grande Família (485 episódios) e Os Simpsons (506). Os 991 episódios ficam fora do sorteio principal até decisão editorial explícita por emissora. Classificação, atualização do catálogo e migração não constituem essa autorização.
- [ ] Adicionar blocos configuráveis e prévia de grade independente por emissora.
- [ ] Generalizar scheduler sem processo/tabela duplicados por emissora.
- [ ] Implementar filtros, pontuação, variedade e fallback seguro.
- Aceitação: grade isolada por emissora e compatibilidade dos canais legados.

## Fase 10 — Diagnóstico e refinamento
- [ ] Adicionar métricas reais, saúde de biblioteca, tarefas e pendências.
- [ ] Revisar consultas/índices, limites de recursos e responsividade.
- Aceitação: desempenho adequado em banco sintético com 1.500 episódios.

## Fase 11 — Validação e documentação final

### Bloqueadores de lançamento identificados em 24/12/2026

Registro de planejamento. Nenhuma mudança operacional autorizada pela Fase 6C.

- [ ] Desvincular a habilitação de serviços de IA do modo DEV e a localização das credenciais da estrutura DEV.
- [ ] Ensaiar migração e reversão em cópias. Incluir banco principal, revisões e fontes em backups e restaurações coordenadas. Conferir histórico, decisões, lixeira, arquivo, cotas e configurações.
- [ ] Reconciliar os IDs divergentes de arquivos entre ambientes por identidade e caminho. Evitar somar contadores de históricos com origem comum.
- [ ] Resolver a elegibilidade de bumpers de até 95 minutos conforme Fase 7 e os IDs de mídia incorretos exibidos nos intervalos.
- [ ] Limitar transcodificações globalmente, tratar indisponibilidade do NAS e validar FFmpeg em operação real e simultânea no hardware de destino.
- [ ] Revisar segurança das sessões administrativas e separar ações administrativas dos controles de espectadores.

- [ ] Rodar testes, build, migração simulada e verificações desktop/mobile.
- [ ] Corrigir regressões e atualizar documentação operacional.
- [ ] Registrar com precisão tudo que não foi executado.
- Aceitação: critérios da definição de sucesso verificados; nenhum dado de produção alterado.

## Dependências e limites
Fases 1–3 são fundação de dados; 4–6 dependem dos contratos administrativos; 7–8 dependem de segmentos; 9 depende de emissoras e categorias. A implementação prossegue fase a fase sem deploy/push, sem chamadas pagas e sem operações físicas em mídia.
