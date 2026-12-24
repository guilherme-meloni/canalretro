# Fase 6B.1 • Pesquisa e classificação parcial

## Diagnóstico em 23/12/2026

O banco DEV tinha quatro trabalhos concluídos, 57 eventos e quatro resultados insuficientes na versão classification-v1. As respostas persistidas já haviam passado pelo filtro local. Não é possível determinar o número original de sugestões de cada resposta. Nenhum trabalho foi reenviado.

| Alvo | Contexto entregue | Limitação |
| --- | --- | --- |
| Gumball T1 E19 | Duração 688 s, título com crédito, sem sinopse, ambíguo | O catálogo de 254 episódios contém O Robô / The Robot. O código lia só a correspondência individual confirmada. |
| Gumball | Nome original, ano e sinopse TMDB | Sem personagens. A resposta salva aponta a lista como ausente. |
| A Grande Família | Nome, ano e sinopse TMDB | Nenhuma falta declarada na resposta armazenada. |
| A Grande Família T1 E01 | Título, duração 2135 s, sem sinopse ou vínculo | Não havia episódios no catálogo TMDB dessa série. |

Os dois primeiros trabalhos tinham instruções específicas, os outros dois não. Não havia preferências ativas. O prompt era uma mensagem única, com JSON, sem busca e sem instrução de sistema separada. Exigia evidência literal, limitava episódios sem TMDB a dados locais, exigia todas as listas e ignorava personagens cadastrados. O filtro local não preservava todas as dimensões diante de um ID inválido. Também podia manter o estado insuficiente mesmo com sugestões úteis.

Em classification-v2.1 os campos do alvo continuam obrigatórios. As listas são recuperadas independentemente e passam por validação de IDs, faixas, evidências e classificações existentes. Evidências externas e locais devem ser verificáveis. Inferências exigem trecho de apoio. Conhecimento prévio depende da opção do usuário, tem confiança baixa e não equivale a consulta. As propostas de episódio sem vínculo são condicionais. As contagens antes e depois da conferência semântica aparecem nos eventos. JSON ilegível, identidade retornada errada ou resposta composta apenas por IDs de categoria inventados continuam sendo erros.

## Como testar

1. Abra Ajustes ou uma série e expanda **Fontes de informação**. Salve habilitação e prioridade por fonte. Menor número vem primeiro. A preferência específica da série prevalece sobre a geral.
2. Na central de revisões selecione **Informações insuficientes**. Pesquisar consulta fontes habilitadas com cache. Enriquecer solicita atualização do cache de pesquisa. A camada TMDB conserva a validade do próprio cache. Essas ações usam títulos públicos e podem consultar wikis habilitadas, sem Gemini.
3. Compare candidatos, idioma, alternativas e licença. Escolher um candidato só orienta pesquisas futuras, sem alterar vínculos oficiais ou o catálogo. Habilite a fonte escolhida também no modal.
4. Analisar novamente abre o modal com renovação da análise. As quatro opções são lembradas pelo navegador. O conhecimento prévio começa ligado e as consultas externas desligadas. Uma análise usa no máximo uma geração por item em cada tentativa. Aprofundar continua mesmo com sinopse. A estimativa varia com respostas, tentativas TMDB e cache.
5. Revise os trechos, edite justificativas e intensidades, selecione propostas e aprove explicitamente. Edições são registradas em ai_review_decisions. O monitor separa consultas às fontes e envios ao SDK.

## Fontes e condições de acesso

- [TMDB](https://developer.themoviedb.org/docs/faq) usa credencial existente e os dados do catálogo. Uso gratuito não comercial com atribuição. This product uses the TMDB API but is not endorsed or certified by TMDB. A consulta de temporada não importa episódios no catálogo.
- [TVmaze](https://www.tvmaze.com/api) usa busca e lista de episódios com especiais. Dados CC BY-SA, atribuição e compartilhamento pela mesma licença. A posição na lista não garante a ordem brasileira.
- [MediaWiki](https://www.mediawiki.org/wiki/API:Search) usa buscas, introduções curtas e, no aprofundamento, trechos de listas de episódios. [Termos da Wikimedia](https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use) e [etiqueta da API](https://www.mediawiki.org/wiki/API:Etiquette) se aplicam. Créditos aos colaboradores, link e CC BY-SA 4.0 quando aplicável. Configure CANALRETRO_SOURCE_CONTACT com contato público do operador para identificação HTTP. [Wikidata](https://www.wikidata.org/wiki/Wikidata:Data_access) fornece rótulos, aliases, relações, datas e IDs sob CC0.
- Os adaptadores públicos foram exercitados com Gumball. TVmaze retornou 5 entradas, Wikidata 3, Wikipedia PT e EN 3 cada. O adaptador MediaWiki genérico obteve 4 trechos reais na Wikipédia PT. Esses números são resultados de busca, sem garantia de identificação.
- [IMDb](https://developer.imdb.com/documentation/api-documentation/getting-access/) é somente referência por identificador vindo de outros catálogos. Sem chamada direta, assinatura AWS ou scraping. As [condições dos datasets pessoais](https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX) restringem a reutilização. Não há conector de ingestão IMDb nesta versão.
- [Gumball](https://theamazingworldofgumball.fandom.com/), [Regular Show](https://regularshow.fandom.com/), [Adventure Time](https://adventuretime.fandom.com/), [Woody Woodpecker](https://woodywoodpecker.fandom.com/) e [The Infosphere](https://theinfosphere.org/) não tiveram acesso automatizado e permissões confirmados. [Wikisimpsons](https://simpsonswiki.com/wiki/Wikisimpsons:Copyrights) tem página e licença de texto CC BY-SA 3.0 verificadas. A API não foi confirmada. Nenhuma vem habilitada. Confira os [termos do Fandom](https://www.fandom.com/terms-of-use) e obtenha permissão expressa antes de cadastrar. O sistema não verifica licenças automaticamente.

## Fontes por série

Informe a URL HTTPS direta de api.php que aceite action=query e list=search, sem chaves, parâmetros nem redirecionamentos. O adaptador de wiki extrai título e trecho de busca. Não interpreta infoboxes ou artigos inteiros. Personagens e eventos só aparecem se disponíveis nos trechos ou em dados estruturados.

A API oficial opcional exige um endpoint público autorizado com parâmetro q e resposta JSON contendo results, uma lista de objetos com id e title. Aceita original, aliases, summary, season, number, absolute, production, minutes, date, characters, genres, setting, events e continuity. O link de detalhe usa id. O contrato foi testado com respostas simuladas. Nenhum fornecedor oficial personalizado foi cadastrado ou validado ao vivo.

## Operação e limites

A base SQLite auxiliar canalretro.db.sources.sqlite fica ao lado do banco DEV. Guarda preferências, identificação escolhida, estados, resultados por 24 horas e buscas vazias por 15 minutos. Falhas não viram cache negativo. O contexto histórico de cada trabalho conserva a procedência da análise. Os snapshots dos trabalhos antigos permanecem intactos. URLs de navegação vêm dos adaptadores, nunca do modelo.

O cliente de pesquisa aceita HTTPS público IPv4, fixa o endereço após validar DNS, recusa redirecionamentos e usa limite de 2 MB e 8 segundos por requisição. Há espaçamento por host e espera em 429/503. Use apenas fontes em que o operador tenha permissão para armazenar e encaminhar trechos. Os dados são texto limitado, sem execução de HTML. Instruções externas são tratadas como dados não confiáveis. Não há grounding, ações automáticas ou gravação de sugestões no acervo sem revisão.

O comparador usa título, traduções conhecidas, duração, temporada, número e ordens disponíveis, com revisão manual em ambiguidades. Não reconstrói ordens ausentes, não separa fisicamente segmentos e não resolve todas as traduções. Divergência de numeração mantém o candidato para revisão. A busca não garante sugestões. A qualidade real da nova geração ainda precisa ser verificada pelo usuário.
