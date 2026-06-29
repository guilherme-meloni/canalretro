#!/bin/bash
# Script para renomear arquivos seguindo o padrão S01E01

PASTA=$1

if [ -z "$PASTA" ]; then
    echo "Uso: $0 <caminho_da_pasta>"
    exit 1
fi

echo "Iniciando renomeação em: $PASTA"

find "$PASTA" -type f \( -name "*.mp4" -o -name "*.mkv" -o -name "*.avi" \) | while read -r FILE; do
    FILENAME=$(basename "$FILE")
    DIRNAME=$(dirname "$FILE")
    
    # Exemplo: procura por 1x01, s01e01, 0101, etc.
    if [[ $FILENAME =~ ([0-9]+)[xX]([0-9]+) ]]; then
        S=$(printf "%02d" "${BASH_REMATCH[1]}")
        E=$(printf "%02d" "${BASH_REMATCH[2]}")
        NEWNAME="S${S}E${E} - ${FILENAME}"
        mv "$FILE" "$DIRNAME/$NEWNAME"
        echo "Renomeado: $FILENAME -> $NEWNAME"
        ((count++))
    fi
done

# Verifica se algum arquivo foi renomeado e exibe uma mensagem apropriada.
if [ "$count" -eq 0 ]; then
    echo "Nenhum arquivo encontrado ou renomeado no formato esperado em '$PASTA'."
else
    echo "Concluído: $count arquivo(s) renomeado(s)."
fi
