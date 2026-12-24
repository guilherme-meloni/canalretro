# Retomada da 6C consolidada

- Escopo original recebido depois do primeiro adendo. Checkpoint externo antes da ampliação em /home/servidor/projetos/checkpoint-6c-dssvrtXo/code.tar.gz, SHA-256 f53b1eab6c46336adc5560cbf2b8e6d3f1695982426b0aeda6ebeca329d08ee1. HEAD de referência guardado ao lado. Para recuperar, conferir sha256sum, extrair com tar -xzf em diretório vazio, comparar com a referência HEAD e preservar separadamente arquivos ignorados e configurações. Nunca extrair sobre o workspace em uso.
- Conjunto SQLite anterior em .dev-v6/data/backup-6c-ufvdo0rw/. Procedimento em FASE-6C.md. Nenhuma migration de catálogo planejada nesta ampliação.
- Base existente já validada com Chromium e 500 episódios sintéticos. Próximos passos incluem prévia agrupada, histórico, redação assistida explícita, regressões e ativação DEV. RPM automático fica reservado para 6D.
- Criados o registro de operações com captura temporária de alterações e o serviço de seleção de fontes e rascunhos por episódio. Integrar na prévia coletiva e validar em bases temporárias antes da ativação.
