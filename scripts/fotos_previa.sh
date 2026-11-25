#!/usr/bin/env bash
# Fotos para prévias feitas à mão (ImageMagick 7: magick).
#
#   scripts/fotos_previa.sh baixar  <pasta> <urls.txt>         baixa "nome url" por linha em <pasta>/<nome>.jpg
#   scripts/fotos_previa.sh folha   <pasta>                    monta <pasta>-folha.jpg com todas as fotos (para olhar)
#   scripts/fotos_previa.sh recorte <foto.jpg> <LxA+X+Y> <saida.webp>
#                                                              recorta, reduz para 720px de largura e salva em webp
#   scripts/fotos_previa.sh conferir <pasta-webp>              monta <pasta-webp>/../conferir.jpg com os recortes
#
# Guarde os downloads fora do repositório (scratchpad); só os .webp finais vão para previas/<pasta>/img/.
set -euo pipefail

cmd=${1:-}; shift || true
case "$cmd" in
  baixar)
    dir=$1; lista=$2; mkdir -p "$dir"
    while read -r nome url; do
      [ -z "${nome:-}" ] && continue
      # baixa num temporário e só substitui a foto se deu certo: falha não estraga o que já existe
      tmp=$(mktemp "$dir/.baixando.XXXXXX"); trap 'rm -f "$tmp"' EXIT
      if ! curl -sfL -o "$tmp" "$url"; then
        echo "falhou: $nome" >&2; rm -f "$tmp"; continue
      fi
      if ! file -b --mime-type "$tmp" | grep -q '^image/'; then
        echo "não é imagem: $nome (link expirado?)" >&2; rm -f "$tmp"; continue
      fi
      mv -f "$tmp" "$dir/$nome.jpg"
    done < "$lista"
    ls "$dir" ;;
  folha)
    dir=$1
    magick montage -label '%t' "$dir"/*.jpg -tile 4x -geometry 320x320+4+4 "${dir%/}-folha.jpg"
    echo "${dir%/}-folha.jpg" ;;
  recorte)
    foto=$1; geo=$2; saida=$3; mkdir -p "$(dirname "$saida")"
    magick "$foto" -crop "$geo" +repage -resize '720x>' -quality 80 "$saida"
    echo "$saida" ;;
  conferir)
    dir=$1
    magick montage -label '%t' "$dir"/*.webp -tile 3x -geometry 320x240+4+4 "$dir/../conferir.jpg"
    echo "$dir/../conferir.jpg" ;;
  *) sed -n 2,12p "$0"; exit 1 ;;
esac
