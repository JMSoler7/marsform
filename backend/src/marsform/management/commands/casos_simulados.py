"""Las partidas que juega `make simula`: una por línea, con lo que mandaría el servidor al empezarla.

No toca la base de datos. Con qué máquinas y mejoras se llega a cada anillo sale del jugador tipo
(`jugador_tipo.py`); la dificultad, de las mismas funciones que usa el servidor.
"""
import json
import random

from django.core.management.base import BaseCommand

from ... import jugador_tipo, serializers, terrain
from ...catalogo import INCURSION, MURALLA, ORUGA, PILONES, SAQUEO
from ...motor import incursion, modulos, muralla, oruga, pilones, saqueo

MODOS = ('muralla', 'nido', 'oruga', 'incursion', 'saqueo')


def _caso(modo, azar, fotos):
    semilla = azar.randrange(1, 2 ** 31)
    anillo = azar.randrange(1 if modo in ('muralla', 'saqueo') else 2, max(fotos) + 1)
    # El jugador tipo lo conquista todo y llega muy fuerte. Se sortea con lo de qué anillo se llega,
    # del primero al de la celda, para cubrir también al que ha crecido deprisa y va corto.
    foto = fotos[azar.randint(1, anillo)]
    x, y = terrain.ring_cell(anillo, azar.randrange(8 * anillo))
    meta = {
        'modo': modo, 'anillo': anillo, 'torpe': round(azar.random(), 2),
        'modulos': sum(jugador_tipo.niveles(one) for one in foto['maquinas']),
        'tirador': sum(foto['tirador'].values()),
        'nivel': pilones.nivel_de(anillo, reglas=PILONES)['key'],
    }

    if modo == 'incursion':
        nivel = incursion.nivel(anillo)
        meta['nivel'] = f'n{nivel}'
        return meta, {
            'semilla': semilla, 'nivel': nivel, 'sellados': [], 'primera': False,
            'tuneles': incursion.tuneles(nivel, reglas=INCURSION),
            'tirador': modulos.tirador_a_pie(foto['tirador'], reglas=MURALLA),
            'automatas': jugador_tipo.cuadrilla_a_pie(foto)}

    if modo == 'saqueo':
        cuadrilla = jugador_tipo.cuadrilla_a_pie(foto)
        arriba = azar.random() < 0.3
        destino = {
            'tipo': azar.choice(sorted(SAQUEO['tipos'])), 'arriba': arriba,
            'recurso': azar.choice([saqueo.MONEDAS, 'material'])}
        nivel = saqueo.nivel(anillo, arriba=arriba, reglas=SAQUEO)
        meta['nivel'] = f'n{nivel}'
        precio = foto['siguiente'] or 0
        return meta, {
            'semilla': semilla, 'tipo': destino['tipo'], 'recurso': destino['recurso'],
            'nivel': nivel, 'pica': SAQUEO['pica'], 'salva': SAQUEO['salva'],
            'pleno': SAQUEO['pleno'], 'primeros': False, 'automatas': cuadrilla,
            **saqueo.valores(
                destino, nivel=nivel, mejora_monedas=precio, mejora_material=precio, reglas=SAQUEO)}

    escuadra = jugador_tipo.escuadra(foto)
    de_la_celda = serializers.azar_de_celda(x, y, semilla)
    datos = {'semilla': semilla, 'automatas': escuadra}
    if modo in ('nido', 'oruga'):
        datos['tirador'] = modulos.tirador_a_pie(foto['tirador'], reglas=MURALLA)
    if modo == 'nido':
        datos['dificultad'] = pilones.dificultad(
            anillo, azar=de_la_celda, cuadrilla=escuadra, reglas=PILONES)
        datos['reglas'] = {clave: PILONES[clave] for clave in ('reglas', 'pilon', 'respira')}
    elif modo == 'oruga':
        datos['dificultad'] = oruga.dificultad(
            anillo, azar=de_la_celda, cuadrilla=escuadra, reglas=ORUGA)
        datos['reglas'] = {clave: ORUGA[clave] for clave in ('reglas', 'descarga')}
    else:
        alturas = muralla.alturas_de(
            None, serializers.forma_de_celda(x, y, semilla), reglas=MURALLA)
        datos['dificultad'] = serializers.dificultad_de_muralla(
            anillo, nido=terrain.is_boss(x, y), guardia=terrain.is_guarded(x, y, semilla),
            alturas=alturas, cuadrilla=escuadra, azar=de_la_celda)
        datos['alturas'] = alturas
        datos['tirador'] = muralla.tirador(foto['tirador'], reglas=MURALLA)
    return meta, datos


class Command(BaseCommand):
    help = 'Escribe, una por línea en JSON, las partidas que tiene que jugar el jugador simulado.'
    requires_system_checks = []

    def add_arguments(self, parser):
        parser.add_argument('--partidas', type=int, default=200)
        parser.add_argument('--modo', choices=MODOS, help='Solo un modo.')
        parser.add_argument('--anillo-max', type=int, default=10)
        parser.add_argument('--semilla', type=int, help='Para repetir la misma tanda.')

    def handle(self, *args, partidas, modo, anillo_max, semilla, **options):
        azar = random.Random(semilla)
        # Unos pocos jugadores tipo distintos: recorrer el mapa es lo caro.
        jugadores = [
            jugador_tipo.recorrer(azar.randrange(1, 10 ** 6), max(anillo_max, 2)) for _ in range(3)]
        modos = [modo] if modo else MODOS
        for i in range(partidas):
            meta, datos = _caso(modos[i % len(modos)], azar, azar.choice(jugadores))
            self.stdout.write(json.dumps({'meta': meta, 'datos': datos}))
