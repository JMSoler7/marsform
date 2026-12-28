"""Calibra la conquista del simulador con la IA: para cada reto, anillo, número de autómatas y nivel,
cuántas partidas gana, cuánto duran y cuánto muro dejan las perdidas. Lo escribe en
`catalogo/calibracion.json`, que lee `calibracion.py`. La dificultad la da el motor y las partidas,
`frontend/scripts/muralla-juega.mjs` (hace falta Node y las dependencias del juego). Se vuelve a
pasar cuando cambien las reglas de la partida o `muralla.json`.

    python backend/manage.py calibra_muralla
"""

import json
import os
import subprocess
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from itertools import product
from pathlib import Path

from django.core.management.base import BaseCommand

from ...catalogo import CHASIS, DIRECTORIO, MURALLA, leer_json
from ...motor import muralla

ANILLOS = [1, 2, 3, 4, 6, 8, 11, 15, 20]
RETOS = ['', 'nido', 'guardia']
MAQUINAS = [1, 2, 3, 4, 6, 8]
NIVELES = [1, 3, 6, 10, 15, 20]
PARTIDAS = 12

# El parque de N máquinas, en el orden en el que se suelen juntar.
PARQUE = ['raso', 'raso', 'raso', 'cryo', 'rodillo', 'remachadora', 'mortero', 'raso']

COLUMNAS = ['gana', 'segundos_ganada', 'segundos_perdida', 'muro_perdida', 'caidos_perdida']

JUEGA = Path(__file__).resolve().parents[5] / 'frontend' / 'scripts' / 'muralla-juega.mjs'


def _juega(casos):
    hecho = subprocess.run(
        ['node', str(JUEGA)], input=json.dumps(casos), capture_output=True, text=True, check=True)
    return json.loads(hecho.stdout)


class Command(BaseCommand):
    help = 'Mide con la IA cómo acaban las partidas y escribe catalogo/calibracion.json.'

    def handle(self, *args, **options):
        crecimiento = {
            one['key']: Decimal(one['power_growth']) for one in leer_json(DIRECTORIO / CHASIS)}
        alturas = muralla.alturas_de([], reglas=MURALLA)

        claves, casos = [], []
        for reto, anillo, maquinas, nivel in product(RETOS, ANILLOS, MAQUINAS, NIVELES):
            automatas = [
                {'id': i, **muralla.estadisticas(
                    key, nivel, crecimiento[key], reglas=MURALLA)}
                for i, key in enumerate(PARQUE[:maquinas])]
            claves.append(f'{reto}|{anillo}|{maquinas}|{nivel}')
            casos.append({
                'dificultad': muralla.dificultad(
                    anillo, nido=reto == 'nido', guardia=reto == 'guardia', alturas=alturas,
                    cuadrilla=automatas, reglas=MURALLA),
                'alturas': alturas, 'automatas': automatas,
                'tirador': muralla.tirador(reglas=MURALLA), 'partidas': PARTIDAS})

        hilos = os.cpu_count() or 1
        with ThreadPoolExecutor(hilos) as grupo:
            tandas = list(grupo.map(_juega, [casos[i::hilos] for i in range(hilos)]))
        medidas = [None] * len(casos)
        for i, tanda in enumerate(tandas):
            medidas[i::hilos] = tanda

        filas = []
        for clave, medida in zip(claves, medidas, strict=True):
            fila = [
                round(medida['victorias'] / PARTIDAS, 2), medida['media'] or 0,
                medida['media_perdida'] or 0, medida['muro_perdida'], medida['caidos_perdida']]
            filas.append(f'    {json.dumps(clave)}: {json.dumps(fila)}')
        ejes = ''.join(
            f'  "{nombre}": {json.dumps(valores)},\n' for nombre, valores in (
                ('anillos', ANILLOS), ('maquinas', MAQUINAS), ('niveles', NIVELES),
                ('columnas', COLUMNAS)))
        (DIRECTORIO / 'calibracion.json').write_text(
            f'{{\n  "partidas": {PARTIDAS},\n{ejes}  "filas": {{\n'
            + ',\n'.join(filas) + '\n  }\n}\n', encoding='utf-8')
        self.stdout.write(f'calibracion.json: {len(filas)} casos')
