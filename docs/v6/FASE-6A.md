# Fase 6A — infraestrutura da inteligência artificial

## Escopo

Preparar a integração com Google Gemini sem classificar conteúdo, sem processar a biblioteca e sem transmitir dados do acervo automaticamente. O único fluxo externo nesta etapa é o botão **Testar conexão**, que envia uma frase genérica após clique explícito do administrador.

## Provedor e modelo

- Provedor: Google Gemini Developer API por meio do SDK oficial `@google/genai`.
- Modelo inicial: `gemini-3.1-flash-lite`, configurável na tabela local `ai_assistant_settings`.
- A chamada usa Interactions API, desativa continuação e repetição automática e tem timeout de 20 segundos.
- Verificar disponibilidade e limites efetivos no AI Studio do projeto. Os limites locais do CanalRetro são proteções conservadoras configuráveis e não representam cotas do Google nem confirmam o nível de faturamento.
- No nível gratuito, o Google publica políticas próprias de tratamento dos dados enviados. Não enviar dados do acervo nesta fase.

## Credencial DEV

Executar `npm run ai:setup` em terminal interativo no servidor DEV. A entrada fica oculta sem echo, não é aceita como argumento e é salva em `.dev-v6/secrets/gemini-api-key`, com pasta `0700` e arquivo `0600`. O formato é validado sem depender de prefixo ou comprimento: formatos atuais `AQ…` e legados `AIza…` são aceitos, espaços externos são removidos, entradas vazias e caracteres de controle são rejeitados. A autenticidade é confirmada somente no teste explícito com o provedor. O script recusa executar fora de ambiente DEV inicializado e não altera TMDB, produção ou systemd. Nenhuma chave real foi usada nos testes.

## Controles locais

Migration 8 cria configuração, histórico resumido e tabela preparada para cache futuro. Valores iniciais: 1 solicitação/minuto, 3/dia, 2.048 tokens estimados de entrada por solicitação, 128 tokens de saída e 4.096 tokens/dia. O sistema registra somente data, modelo, tipo, estado, uso informado e código de falha; não guarda chave, prompt nem resposta. HTTP 429 encerra a chamada sem repetição automática.

## Painel

Configurações mostra estado sanitizado, métricas, limites locais e botão de teste. A assistência permanece desativada por padrão. Revisões de IA informa que ainda não há análises. As rotas são restritas à sessão administrativa. A chave nunca é retornada à interface.

## Validação

Testes automatizados usam provedor simulado e não chamam a API real. Cobrem ausência e formato inválido de chave, conexão simulada, 429, timeout, DNS, modelo indisponível, limite local, persistência, resposta JSON inválida, sanitização e autenticação. Resultado: `npm run build:dev` passou; `npm test` passou (14 arquivos, 0 falhas); `git diff --check` e `git diff --cached --check` passaram. Migration 8 foi aplicada exclusivamente ao banco DEV. O servidor DEV responde em `http://100.89.81.37:3001/admin`; status confirma PID ativo. A rota de status sem autenticação retorna 401. Nenhuma credencial real foi cadastrada e nenhuma chamada externa foi feita. A revisão visual autenticada fica com o usuário.

## Fora desta etapa

Fila, classificação automática, análise dos arquivos, identificação de personagens/eventos, autonomia, cache ativo e aprovação de sugestões ficam para etapas posteriores. Nenhum item de mídia é enviado nem modificado na Fase 6A.


## Validação posterior pelo usuário

A conexão real foi confirmada pelo usuário com `gemini-3.1-flash-lite`: 1 requisição, 12 tokens, 0 falhas. A credencial está cadastrada no DEV. Não registrar nem solicitar o valor da chave. A Fase 6B reutiliza essa integração sem testar novamente a API real.
