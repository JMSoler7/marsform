#!/bin/sh
# El mismo sitio con el planeta en cuatro momentos, del Marte de hoy al agua con algas, en una tira.
# Uso: bash planeta/scripts/tira.sh partida.json salida.png [vista]   (por defecto, crater)
# La partida se saca con `python backend/manage.py volcar_planeta usuario partida.json`.
# Necesita lo mismo que captura.sh.
set -eu

: "${GODOT:?falta GODOT: la ruta del ejecutable de Godot 4}"
AQUI=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PARTIDA=$1
SALIDA=$2
VISTA=${3:-crater}

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

N=0
# Hoy; con hielo en los cráteres; con agua líquida; con algas.
for momento in \
    temperatura:-60,presion:0.6,agua:0,oxigeno:0 \
    temperatura:-25,presion:4,agua:6,oxigeno:0 \
    temperatura:-4,presion:10,agua:12,oxigeno:0 \
    temperatura:8,presion:20,agua:20,oxigeno:2
do
    N=$((N + 1))
    sh "$AQUI/captura.sh" "$TMP/$N.png" "--datos=$PARTIDA" "--vista=$VISTA" \
        "--parametros=$momento"
done

"$GODOT" --headless --path "$AQUI/.." --script res://scripts/tira.gd -- \
    "$SALIDA" "$TMP/1.png" "$TMP/2.png" "$TMP/3.png" "$TMP/4.png"
echo "Tira en $SALIDA"
