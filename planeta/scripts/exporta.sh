#!/bin/sh
# Exporta el planeta a web en planeta/dist/, con index.html como entrada.
# Se puede llamar desde cualquier carpeta. Necesita $GODOT con las plantillas web.
set -eu

: "${GODOT:?falta GODOT: la ruta del ejecutable de Godot 4}"
PROYECTO=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)

# Se exporta aparte y solo se cambia dist/ si sale bien: lo que se está sirviendo
# no desaparece por una exportación fallida.
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

"$GODOT" --headless --path "$PROYECTO" --import
"$GODOT" --headless --path "$PROYECTO" --export-release Web "$TMP/index.html"

# Godot puede acabar con código 0 sin haber exportado todo.
for f in index.html index.js index.wasm index.pck; do
    if [ ! -s "$TMP/$f" ]; then
        echo "exporta.sh: la exportación no ha generado $f" >&2
        exit 1
    fi
done

rm -rf "$PROYECTO/dist"
mkdir -p "$PROYECTO/dist"
cp -R "$TMP"/. "$PROYECTO/dist/"
# mktemp crea la carpeta solo para su dueño; el servidor web tiene que leerla.
chmod -R a+rX "$PROYECTO/dist"
# Para que Godot no importe lo exportado como si fuera parte del proyecto.
touch "$PROYECTO/dist/.gdignore"

echo "Exportado a $PROYECTO/dist"
