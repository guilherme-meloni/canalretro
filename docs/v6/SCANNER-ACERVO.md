# Auditoria dry-run do acervo — 2026-12-21

Execução: `npm run scan:dev -- full --dry-run`, com `.dev-v6` e as sete bibliotecas autorizadas. Não houve alteração de arquivos de mídia nem gravação do resultado do scan no SQLite. O processo abriu os caminhos configurados e leu nomes/estrutura, tamanho/mtime; não leu conteúdo de vídeo.

## Totais

| Medida | Resultado |
|---|---:|
| Raízes configuradas | 14 |
| Séries | 7 |
| Arquivos de mídia descobertos | 1.736 |
| Arquivos nas sete bibliotecas de séries | 1.712 |
| Identificados como episódio | 1.683 |
| Ambíguos | 3 |
| Sem identificação | 25 |
| Candidatos a filme | 7 |
| Inalterados já conhecidos | 1.729 |
| Novos candidatos | 7 |
| Modificados / movidos / ausentes | 0 / 0 / 0 |
| Candidatos a duplicata | 0 |
| Corrompidos / parciais | 0 / 0 |
| Chamadas FFprobe | 0 |
| Tempo | 712 ms |
| RSS inicial / pico | 116.035.584 / 123.621.376 bytes |

Zero FFprobe significa que os caminhos reconhecidos já constavam no catálogo importado ou eram pendências; não é uma certificação técnica completa dos vídeos. FFprobe é invocado para novos itens identificados quando uma varredura real os cadastra.

## Por série

| Série / chave | Arquivos | Identificados | Ambíguos | Sem identificação | Filmes | Regra coletiva |
|---|---:|---:|---:|---:|---:|---|
| Apenas um Show (`apenasumshow`) | 123 | 120 | 2 | 0 | 1 | temporada |
| Hora de Aventura (`horadeaventura`) | 294 | 290 | 1 | 3 | 0 | temporada |
| Os Simpsons (`ossimpsons`) | 506 | 506 | 0 | 0 | 0 | temporada |
| A Grande Família (`grandefamilia`) | 485 | 485 | 0 | 0 | 0 | temporada |
| Gumball (`gumball`) | 36 | 36 | 0 | 0 | 0 | absoluta |
| Pica-Pau (`picapau`) | 197 | 197 | 0 | 0 | 0 | absoluta |
| Futurama (`futurama`) | 71 | 49 | 0 | 22 | 0 | temporada |

Os 24 itens além das sete séries pertencem às outras roots configuradas: seis filmes na biblioteca Filmes e 18 arquivos de bumpers/chamadas; não entram na contagem episódica.

## Fechamento das contagens

O total de séries (1.712) já inclui o arquivo do filme de Apenas um Show localizado dentro da pasta da série. As sete sugestões de filme são seis arquivos da root Filmes mais esse arquivo misturado. As 18 entradas de bumpers/chamadas eram a lacuna no resumo anterior: foram descobertas, mas não pertencem às classes episódicas.

Agora o relatório explicita `seriesFiles=1712` e `otherMedia=18`. A partição geral é **1.683 identificados + 3 ambíguos + 25 sem identificação + 7 candidatos a filme + 18 outros itens = 1.736**. Dentro das séries, a partição é **1.683 + 3 + 25 + 1 filme misturado = 1.712**. Não há arquivos sem classe; a discrepância era somente uma métrica omitida no relatório.

## Casos reais

- `S01E01 - A Força.mkv` → temporada 1, episódio 1, título proposto `A Força`.
- `Gumball 01 - Lokendo RMZ.mkv` → coleção absoluta, episódio 1, título proposto `Lokendo`.
- `000 Pica Pau - Ataca Novamente.avi` → coleção absoluta, episódio 0, título `Pica Pau - Ataca Novamente`.
- `Apenas Um Show O Filme 2015 720p WEB-DL...mp4` → candidato a filme; não episódio 2015 nem 720.
- `13E14E15E16 - Venha Comigo...mkv` → pendente, não identificado como episódio 13 automaticamente.
- Pastas `s03e1-19` e `s4` são tratadas como evidência de pasta/temporada, nunca como episódio 1 ou 4 de todos os arquivos.
- `Ben 10`, anos, 1080p/720p, codecs e extensão não viram número de episódio.

## Limitações

- Duplicatas usam evidência rápida de tamanho/mtime e são candidatos, não prova. Não há hash de vídeo.
- As 22 entradas sem numeração suficiente de Futurama e 3 de Hora de Aventura permanecem pendentes. Correspondência de catálogo/TMDB é Fase 3.
- Descoberta lista apenas subpastas imediatas de um parent explicitamente autorizado e exige exclusões adicionais no pedido. Não atravessa conteúdo nem cadastra a série.
- O relatório não foi derivado de leitura de pixels/áudio e não valida integridade completa dos arquivos legados.
