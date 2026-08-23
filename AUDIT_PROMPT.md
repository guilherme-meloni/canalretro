Audite este projeto Node.js/TypeScript (Fastify + better-sqlite3 + fluent-ffmpeg,
servidor de streaming "pseudo-live TV" rodando 24/7 num i5-661 com pouca RAM)
procurando especificamente por causas de crescimento de memória/handles ao longo
de dias/semanas de uptime contínuo (não crashes imediatos - degradação lenta).

Já identificamos e corrigimos:
1. `fs.createReadStream` em warm-up de disco (src/index.ts) que nunca era
   consumido nem destruído -> vazava file descriptors a cada troca de conteúdo.
2. 4 conexões SQLite separadas pro mesmo arquivo (uma por módulo) -> consolidadas
   em src/db.ts com checkpoint WAL periódico.
3. @fastify/session sem `maxAge` -> MemoryStore padrão acumulando sessões pra sempre.

Procure especificamente por:

- Todo `fs.createReadStream`, `fs.createWriteStream`, `fs.open` ou qualquer
  handle de arquivo: confirme que SEMPRE é consumido (`.pipe()`, `.on('data')`)
  OU destruído/fechado explicitamente em todos os caminhos de erro e sucesso,
  incluindo quando o cliente desconecta no meio.
- Todo `setInterval`/`setTimeout`: confirme que não há acúmulo de closures
  referenciando objetos grandes (schedule items, buffers, config) que nunca
  são liberados; confirme que não há setInterval duplicado se o módulo for
  importado mais de uma vez.
- Processos filho (`ffmpeg`, `fluent-ffmpeg`, `child_process`): confirme que
  TODOS os event listeners (`.on('error')`, `.on('end')`, `.on('close')`) são
  removidos ou que o processo é sempre killed/reaped em timeout, erro,
  desconexão do cliente E finalização normal. Procure por processos zumbis
  (defunct) não colhidos com `.on('exit')`.
- EventEmitters do Fastify/Node: handlers registrados dentro de route handlers
  (`request.raw.on('close', ...)`) que se acumulam se o mesmo request object
  for reutilizado, ou se listeners não forem removidos com `.off()`/`.removeListener()`
  após o uso.
- better-sqlite3: prepared statements sendo recriados desnecessariamente em
  loops quentes (ex: dentro de `.map()`/`.filter()` chamados a cada 5s pelo
  scheduler) ao invés de preparados uma vez fora do loop.
- Estruturas em memória que só crescem: Maps, Sets, Arrays module-level sem
  limite de tamanho ou expiração (ex: caches informais, logs em memória,
  contadores por sessão/IP).
- Streams do Node em geral: backpressure ignorado (`.pipe()` sem tratar
  'error' do destino), streams órfãos quando o response já foi finalizado.
- Uso de `require()`/`import()` dinâmico repetido em rotas quentes (ex:
  `await import('bcrypt')` a cada login) - não deveria vazar mas confirme
  que o módulo é cacheado corretamente pelo Node e não há efeito colateral
  cumulativo.
- Configuração do ffmpeg: `-threads 0` deixa o FFmpeg usar todos os cores
  disponíveis livremente; num i5-661 (4 threads) rodando várias transcodificações
  simultâneas isso pode causar contenção de CPU/memória. Avalie se vale
  limitar explicitamente.

Para cada problema encontrado, entregue:
1. Arquivo e trecho exato do código.
2. Por que isso causa crescimento de memória/handles ao longo de dias (não
   só teoricamente - explique o mecanismo).
3. Severidade estimada (alto/médio/baixo) considerando uso doméstico moderado
   (poucos clientes simultâneos, mas uptime de semanas).
4. Patch sugerido, mantendo compatibilidade com PRESERVE.md (não alterar
   contrato de nenhum endpoint listado nele: /api/canais, /api/now,
   /api/canal/:slug/now, /stream/:id, /stream/canal/:slug/:media_id, /api/skip).

Não sugira reescrever a arquitetura nem trocar bibliotecas - o objetivo é
caçar vazamentos pontuais, não refatorar.
