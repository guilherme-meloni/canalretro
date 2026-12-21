#!/usr/bin/env bash
set -uo pipefail
trap 'printf "\n  Interrompido.\n"; exit 130' INT
gold='' aqua='' green='' dim='' end='' red=''
if [[ -t 1 && -z ${NO_COLOR:-} ]]; then
 gold=$'\e[1;38;5;214m'; aqua=$'\e[38;5;108m'; green=$'\e[38;5;142m'
 dim=$'\e[38;5;245m'; red=$'\e[38;5;203m'; end=$'\e[0m'
fi
ask(){ printf '  %s›%s %s ' "$gold" "$end" "$1"; IFS= read -er reply || exit 0; }
warn(){ printf '  %s! %s%s\n' "$red" "$1" "$end"; }
rule(){ printf '  %s──────────────────────────────────────────────%s\n' "$dim" "$end"; }
printf '\n  %s▐ ▶ ▌  R E T R O P L A Y%s    %sYouTube  /  01%s\n' "$gold" "$end" "$aqua" "$end"
rule
for dep in yt-dlp ffmpeg python3 deno; do
 if ! command -v "$dep" >/dev/null; then
  warn "Falta $dep. No Arch Linux, execute"
  echo '  sudo pacman -S --needed yt-dlp ffmpeg python deno'
  exit 1
 fi
done
cfg="${XDG_CONFIG_HOME:-$HOME/.config}/retroplay"
dest="$HOME/Vídeos/YouTube"
if command -v xdg-user-dir >/dev/null; then
 base=$(xdg-user-dir VIDEOS)
 [[ -n $base ]] && dest="$base/YouTube"
fi
if [[ -s $cfg/destino ]]; then IFS= read -r dest < "$cfg/destino"; fi
folder(){
 while :; do
  printf '\n  %sPASTA%s  %s\n' "$aqua" "$end" "$dest"
  ask 'Enter mantém • Tab completa • ou digite outra pasta'
  path=${reply:-$dest}
  case "$path" in
   '~') path=$HOME ;;
   '~/'*) path="$HOME/${path:2}" ;;
  esac
  if mkdir -p -- "$path" && [[ -w $path && -x $path ]]; then
   dest=$(cd -- "$path" && pwd -P) || continue
   (umask 077; mkdir -p -- "$cfg" && tmp=$(mktemp "$cfg/.dest.XXXXXX") &&
    printf '%s\n' "$dest" > "$tmp" && mv -fT -- "$tmp" "$cfg/destino") ||
    warn 'Não consegui guardar a pasta para a próxima sessão.'
   return
  fi
  warn 'Escolha uma pasta com permissão de escrita.'
 done
}
yt=(yt-dlp --ignore-config --no-playlist)
while :; do
 printf '\n  %s◈%s  %s\n' "$aqua" "$end" "$dest"
 ask 'Cole o link  •  P pasta  •  Q sair'
 case "$reply" in
  q|Q) exit 0 ;;
  p|P) folder; continue ;;
  '') continue ;;
 esac
 url=$reply
 if [[ ! $url =~ ^https?://([a-zA-Z0-9-]+\.)*(youtube\.com|youtu\.be|youtube-nocookie\.com)/ ]]; then
  warn 'Cole o endereço completo do YouTube com https://'; continue
 fi
 printf '  %s◌  Consultando qualidades…%s\n' "$dim" "$end"
 if ! data=$("${yt[@]}" -J -- "$url" | python3 -c '
import sys,json
try: d=json.load(sys.stdin)
except ValueError: sys.exit(1)
print("".join(c for c in d.get("title","Vídeo") if c.isprintable()))
sizes=set()
for f in d.get("formats") or []:
 w,h=f.get("width"),f.get("height")
 if w and h and f.get("vcodec") not in (None,"none") and not f.get("has_drm"):
  sizes.add((w,h))
for w,h in sorted(sizes,key=lambda s:(min(s),max(s)),reverse=True):
 print(w,h)
'); then warn 'Falha ao consultar o vídeo.'; continue; fi
 mapfile -t rows <<< "$data"
 if (( ${#rows[@]} < 2 )); then warn 'Sem resoluções disponíveis.'; continue; fi
 rule
 printf '  %s%s%s\n\n' "$gold" "${rows[0]}" "$end"
 for ((i=1;i<${#rows[@]};i++)); do
  read -r w h <<< "${rows[i]}"
  label=''; ((i==1)) && label='◆ máxima'
  printf '  %s%2d%s    %4dp   %s%4d × %-4d%s  %s%s%s\n' "$gold" "$i" "$end" "$((w<h?w:h))" "$dim" "$w" "$h" "$end" "$green" "$label" "$end"
 done
 rule
 while :; do
  ask 'Número da opção  •  Enter máxima  •  0 voltar'
  n=${reply:-1}
  [[ $n =~ ^(0|[1-9][0-9]{0,3})$ ]] && ((n<${#rows[@]})) && break
  warn 'Digite o número à esquerda da resolução.'
 done
 ((n)) || continue
 read -r w h <<< "${rows[n]}"
 folder
 filter="[width=$w][height=$h]"
 printf '\n  %s▼  Baixando  •  %s × %s%s\n' "$aqua" "$w" "$h" "$end"
 if "${yt[@]}" --progress --no-overwrites --no-simulate -P "$dest" \
  -o '%(title).150B [%(id)s] - %(width)sx%(height)s.%(ext)s' \
  -f "bv$filter+ba/b$filter" --print 'after_move:filepath' -- "$url"; then
  printf '  %s✓  Concluído%s\n' "$green" "$end"
 else warn 'Download incompleto. Confira a mensagem acima e tente novamente.'; fi
 rule
done
