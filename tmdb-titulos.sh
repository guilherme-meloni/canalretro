#!/bin/bash
# Preenche os nomes reais dos episódios de uma série usando o TMDB.
# Uso: ./tmdb-titulos.sh <slug_do_canal.config.json> "Nome da Série"
# Ex:  ./tmdb-titulos.sh grandefamilia "A Grande Família"
#
# Precisa de um arquivo .env na raiz do projeto com: TMDB_API_KEY=sua_chave

set -e
cd "$(dirname "$0")"

if [ -z "$1" ] || [ -z "$2" ]; then
    echo "Uso: ./tmdb-titulos.sh <slug_do_config> \"Nome da Série\""
    echo 'Ex:  ./tmdb-titulos.sh grandefamilia "A Grande Família"'
    exit 1
fi

if [ ! -f .env ]; then
    echo "Arquivo .env não encontrado na raiz do projeto."
    echo "Crie um com: TMDB_API_KEY=sua_chave"
    exit 1
fi

SLUG="$1"
NOME="$2"

echo "Buscando \"$NOME\" no TMDB..."
echo ""

OUTPUT=$(npx ts-node src/scripts/tmdb-fill-titles.ts --auto "$NOME" --slug "$SLUG")
echo "$OUTPUT" | grep -v "^TMDB_ID="

TMDB_ID=$(echo "$OUTPUT" | grep "^TMDB_ID=" | cut -d'=' -f2)

if [ -z "$TMDB_ID" ]; then
    echo ""
    echo "Não encontrei nenhum resultado no TMDB para \"$NOME\"."
    exit 1
fi

echo ""
read -p "Aplicar essas mudanças pro canal '$SLUG'? (s/n): " CONFIRM

if [ "$CONFIRM" = "s" ] || [ "$CONFIRM" = "S" ]; then
    echo ""
    npx ts-node src/scripts/tmdb-fill-titles.ts --slug "$SLUG" --tmdb-id "$TMDB_ID"
    echo ""
    echo "Pronto! Os títulos já estão no banco — não precisa reiniciar o serviço."
else
    echo "Cancelado, nada foi gravado no banco."
fi
