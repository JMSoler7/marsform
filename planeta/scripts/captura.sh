#!/bin/sh
# Saca un PNG de la escena principal sin monitor, para mirarlo.
# Uso: planeta/scripts/captura.sh [salida.png [argumentos]]   (por defecto, /tmp/planeta.png)
# Los argumentos llegan a la escena (ver codigo/principal.gd), por ejemplo:
#   planeta/scripts/captura.sh /tmp/fuera.png --datos=/tmp/partida.json --vista=fuera
# La partida se saca con `python backend/manage.py volcar_planeta usuario /tmp/partida.json`.
# Necesita $GODOT y amb-pantalla (--headless no pinta nada).
set -eu

: "${GODOT:?falta GODOT: la ruta del ejecutable de Godot 4}"
PROYECTO=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
SALIDA=${1:-/tmp/planeta.png}
[ $# -gt 0 ] && shift

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

"$GODOT" --headless --path "$PROYECTO" --import
amb-pantalla "$GODOT" --path "$PROYECTO" --rendering-driver opengl3 \
    --write-movie "$TMP/fotograma.png" --quit-after 5 -- "$@"

# Godot escribe un PNG numerado por fotograma: vale el último.
ULTIMO=$(ls "$TMP"/fotograma*.png 2>/dev/null | tail -n 1)
if [ -z "$ULTIMO" ]; then
    echo "captura.sh: Godot no ha escrito ningún fotograma" >&2
    exit 1
fi
cp "$ULTIMO" "$SALIDA"

echo "Captura en $SALIDA"
