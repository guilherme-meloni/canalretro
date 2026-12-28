# Fase 6B.2 — Qualidade e revisão local

## Escopo e preservação

Em 24/12/2026 o trabalho 7 reunia os 36 episódios da primeira temporada de A Grande Família. O trabalho 4 é uma tentativa anterior do episódio 1, anterior à auditoria individual. Foi inspecionado e excluído do denominador para não contar o mesmo episódio duas vezes. Trabalhos da série como um todo também ficam fora desta amostra.

Foram feitas cópias pela API de backup SQLite do banco principal e dos dois auxiliares em `.dev-v6/data/backup-6b2-yc4vvz4s/`. Os três retornaram `ok` em integrity_check e nenhuma violação em foreign_key_check. Não houve mudança de esquema. Os testes de recuperação e confirmação foram executados sobre cópias descartáveis, sem aplicar nada ao acervo DEV. Nenhuma chamada Gemini.

## Causa

O enriquecimento salva trechos em facts com origem, URL e vínculo ao candidato. O prompt v2.1 solicitava external para esses dados. O modelo frequentemente devolvia confirmed_tmdb. O verificador olhava exclusivamente para item.confirmed_tmdb, preenchido somente depois do vínculo individual. O catálogo local TMDB da série estava vazio e os 36 episódios tinham estado no_match, embora a pesquisa tivesse obtido candidatos. A comparação já normalizava caixa, acentos e pontuação. A falha dominante era buscar no campo errado. Em contraste, 68 das 73 sugestões mantidas usavam conhecimento prévio e cinco usavam inferência. A antiga validação aceitava conhecimento prévio para identidade provável sem conferir um trecho do episódio.

Em T1 E2 o título, a temporada, a numeração e a data (05/04/2001) coincidem entre TMDB e TVmaze. Os 1.902 segundos locais estão próximos dos 33 minutos TMDB. Os 45 minutos TVmaze divergem. A correspondência é de alta confiança e continua dependendo de confirmação explícita. Família e Trabalho têm apoio textual. A data para Anos 2000 e o trecho de irritação para Engraçado são inferências que pedem avaliação humana. Almeidinha está mencionado, sem comprovação automática de presença ou protagonismo. Humor 5 e Ação 1 repetem a herança. Cotidiano e Carga emocional 3 eram as duas propostas anteriores, ambas do modelo. Com a prévia local, sete das nove ficam disponíveis para revisão.

## Medição sobre cópia

| Dimensão | Recebidas | Mantidas antes | Descartadas antes | Recuperáveis | Disponíveis após |
|---|---:|---:|---:|---:|---:|
| Ação | 14 | 0 | 14 | 0 | 0 |
| Complexidade narrativa | 2 | 1 | 1 | 0 | 1 |
| Carga emocional | 29 | 9 | 20 | 16 | 25 |
| Gênero | 3 | 1 | 2 | 1 | 2 |
| Humor | 35 | 0 | 35 | 0 | 0 |
| Atmosfera | 32 | 15 | 17 | 6 | 21 |
| Característica narrativa | 3 | 2 | 1 | 0 | 2 |
| Personagens | 74 | 19 | 55 | 45 | 64 |
| Evento especial | 2 | 0 | 2 | 2 | 2 |
| Temática | 89 | 23 | 66 | 42 | 65 |
| Era e identidade visual | 24 | 0 | 24 | 18 | 18 |
| Clima mostrado | 4 | 3 | 1 | 1 | 4 |
| **Total** | **311** | **73** | **238** | **131** | **204** |

O aproveitamento para revisão sobe de 23,47% para 65,59%, acréscimo de 42,12 pontos percentuais. A comparação preserva as 73 propostas antigas. Não mede precisão nem simula uma resposta nova do modelo. Houve mudança em 31 episódios. O número de resultados pendentes passou de 28 para 35, e insuficientes de oito para um. A nova execução sem mudanças retornou zero recuperações. As 34 associações elegíveis foram testadas só na cópia. Restaram dois casos ambíguos e nenhuma violação de chave estrangeira.

- Dos 238 descartes, 187 tinham motivo de evidência, 50 eram classificados como presentes e um identificador de personagem não estava na lista. Nenhuma categoria inexistente identificada.
- Dos 50 presentes, 43 eram duplicatas legítimas por herança (28 Humor 5, 14 Ação 1 e uma Comédia). Sete eram divergências de Humor 4 contra Humor 5 herdado. Nenhuma dessas sete foi aplicada ou recuperada como valor novo.
- Dos 187 descartes por evidência, 129 falsos descartes de correspondência textual têm suporte normalizado conferido em dados do episódio, sendo 111 trechos e 18 datas. Dois adicionais são recuperáveis por trechos parciais ordenados. Das 131, 126 tinham rótulo confirmed_tmdb e cinco local_metadata. A origem verificada foi o TMDB. Os grupos somam 45 propostas fundamentadas, 41 inferências e 45 menções. Esse critério não comprova o mérito editorial de cada sugestão.
- Os 56 restantes incluem 31 referências apenas à série, três ao conhecimento do modelo e 22 ao TMDB sem apoio elegível, incluindo nove em episódios com conflito de identidade. E11 e E13 também têm homônimos em outras temporadas no TVmaze. Exigem revisão manual.
- Dos 55 descartes de personagens, 54 eram nomes propostos e um era um ID inválido. Os nomes descartados foram Lineu (11), Nenê (9), Bebel (8), Agostinho (6), Agostinho Carrara (3), Seu Flor (3), Beiçola (2), Almeidinha (2), Tuco (2), Lineu Silva (2), Gilmar, Nenê Silva, Otávio, Maria Tereza, Selma e Marina (um cada). Repetição entre episódios não é duplicidade dentro do mesmo episódio.
- Consumo registrado no trabalho 7 de 97.977 tokens de entrada e 37.633 de saída, total de 135.610 e média de 3.766,94 por episódio. Nenhum token adicional na revalidação.

## Uso

Abra Revisões de IA, expanda a análise e a auditoria. Em Precisam de confirmação, uma proposta pode ser revalidada individualmente. Revalidar análise examina os descartes do episódio. Para um lote use a seleção da página. Revalidar temporada considera a análise visível mais recente de cada episódio, inclusive os resultados insuficientes. A prévia não faz alterações. Recuperar para revisão exige confirmação, guarda versão e índices recuperados e mantém o descarte histórico. A confirmação TMDB é separada e usa o serviço de associação manual, com prévia e proteção contra mapeamentos existentes, bloqueios e ambiguidades. Nenhuma das ações inicia geração. Analisar novamente continua sendo uma ação distinta com Gemini.

O histórico antigo só reteve a primeira evidência sanitizada de cada descarte, sem a confiança original. Faltando nome, trecho, dimensão, valor necessário ou identificação confiável, não se reconstrói informação. A recuperação automática de propostas históricas é restrita a categorias cadastradas, escalas válidas e menções nominais verificáveis. Conhecimento prévio anterior continua rotulado. A confirmação de um personagem exige ação humana. Apelidos dependem de sinônimos cadastrados e a série deve coincidir. A versão da verificação local é 6B.2.1.
