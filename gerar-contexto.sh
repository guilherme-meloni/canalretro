#!/bin/bash

OUTPUT="codigo_completo.txt"

# Limpa o arquivo de saída caso já exista
> "$OUTPUT"

# Função para formatar o cabeçalho de identificação de cada arquivo
append_file() {
    local file=$1
    if [ -f "$file" ]; then
        echo -e "\n\n==================================================" >> "$OUTPUT"
        echo "ARQUIVO: $file" >> "$OUTPUT"
        echo "==================================================" >> "$OUTPUT"
        cat "$file" >> "$OUTPUT"
    fi
}

echo "Agrupando arquivos no $OUTPUT..."

# 1. Arquivos de configuração da raiz
append_file "package.json"
append_file "tsconfig.json"
append_file "canal.config.json"

# 2. Scripts auxiliares
append_file "scripts/renomeia-tudo.sh"

# 3. Código fonte (pasta src)
# Encontra todos os arquivos .ts e os processa
find src -type f -name "*.ts" | sort | while read -r file; do
    append_file "$file"
done

echo "Concluído! Arquivo criado com sucesso."
