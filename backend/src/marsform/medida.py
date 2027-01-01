"""Lo que el motor le da al medidor de equilibrio (`frontend/scripts/mide.mjs`): el jugador tipo de
cada anillo y, de cada partida que hay que jugar, lo mismo que mandaría el servidor al empezarla.
Todas las cifras salen de aquí: el guion de Node solo juega y cuenta.

Por la entrada, `{modos, anillos, semillas, partidas: {modo: n}}`; por la salida,
`{jugador, casos}`. En `jugador`, por anillo, la foto de cada semilla con la `escuadra` (chasis) que
saca. Sin base de datos.

    echo '{...}' | python -m marsform.medida
"""

import json
import os
import random
import sys
from types import SimpleNamespace

import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'marsform.settings.development')
django.setup()

from . import jugador_tipo, serializers, terrain, views  # noqa: E402
from .catalogo import INCURSION, MURALLA, ORUGA, PILONES, SAQUEO  # noqa: E402
from .motor import incursion, modulos, muralla, oruga, pilones, planeta, reservas, saqueo  # noqa: E402

# Cuántas máquinas siguen al primer Trípode del jugador tipo en un saqueo o en un nido (en el nido
# van hasta `incursion.ESCOLTA`, contándolo).
ESCOLTAS = {'nido': incursion.ESCOLTA - 1, 'saqueo': saqueo.ESCOLTA}


# Lo más que admite el servidor por partida, en segundos: la que llega ahí cuenta como perdida.
LIMITES = {
    'muralla': MURALLA['duracion']['maxima'], 'pilones': PILONES['duracion']['maxima'],
    'oruga': ORUGA['duracion']['maxima'], 'nido': INCURSION['duracion']['maxima'],
    'saqueo': SAQUEO['duracion']['maxima'],
}


def celda_al_azar(anillo, semilla, azar):
    celdas = jugador_tipo.celdas_del_anillo(anillo, semilla)
    return azar.choice(celdas)


def conquista(modo, anillo, foto, semilla, azar):
    """Lo que manda `conquista/empezar/` para una celda de este anillo, jugada en este modo."""
    x, y = celda_al_azar(anillo, semilla, azar)
    automatas = jugador_tipo.escuadra(foto)
    datos = {'semilla': terrain.cell_hash(x + semilla, y + semilla * 7), 'automatas': automatas}
    if modo == 'muralla':
        alturas = muralla.alturas_de(
            [], serializers.forma_de_celda(x, y, semilla), reglas=MURALLA)
        datos.update(
            alturas=alturas, tirador=muralla.tirador(foto['tirador'], reglas=MURALLA),
            dificultad=serializers.dificultad_de_muralla(
                anillo, nido=terrain.is_boss(x, y), guardia=terrain.is_guarded(x, y, semilla),
                alturas=alturas, cuadrilla=automatas,
                azar=serializers.azar_de_celda(x, y, semilla)))
    elif modo == 'pilones':
        datos.update(
            tirador=modulos.tirador_a_pie(foto['tirador'], reglas=MURALLA),
            dificultad=pilones.dificultad(
                anillo, azar=serializers.azar_de_celda(x, y, semilla), cuadrilla=automatas,
                reglas=PILONES),
            reglas={clave: PILONES[clave] for clave in ('reglas', 'pilon', 'respira')})
    else:
        datos.update(
            tirador=modulos.tirador_a_pie(foto['tirador'], reglas=MURALLA),
            dificultad=oruga.dificultad(
                anillo, azar=serializers.azar_de_celda(x, y, semilla), cuadrilla=automatas,
                reglas=ORUGA),
            reglas={clave: ORUGA[clave] for clave in ('reglas', 'descarga')})
    return datos


def nido(anillo, foto, semilla, azar, *, primera=False):
    """Lo que manda `incursion/empezar/` para un nido de este anillo."""
    x, y = celda_al_azar(anillo, semilla, azar)
    nivel = incursion.nivel(anillo)
    return {
        'semilla': terrain.cell_hash(x + semilla, y + semilla * 13), 'nivel': nivel,
        'tuneles': incursion.tuneles(nivel, reglas=INCURSION), 'sellados': [], 'primera': primera,
        'tirador': modulos.tirador_a_pie(foto['tirador'], reglas=MURALLA),
        'pista': None, 'automatas': jugador_tipo.cuadrilla_a_pie(foto, ESCOLTAS['nido'])}


def saqueo_de(anillo, foto, semilla, partida, hechos):
    """Lo que manda `saqueo/empezar/`. Los tres destinos van por turnos."""
    automatas = jugador_tipo.cuadrilla_a_pie(foto, ESCOLTAS['saqueo'])
    destino = saqueo.destinos(
        semilla=semilla, cuerpo=planeta.MARTE, hechos=hechos, clases=reservas.CLASES,
        reglas=SAQUEO)[partida % 3]
    destino['recurso'] = saqueo.MONEDAS
    nivel = saqueo.nivel(anillo, arriba=destino['arriba'], reglas=SAQUEO)
    valores = saqueo.valores(
        destino, nivel=nivel, mejora_monedas=views._paga_de_saqueo(SimpleNamespace(tirador=foto['tirador'])),
        mejora_material=0, reglas=SAQUEO)
    return {
        'semilla': destino['semilla'], 'tipo': destino['tipo'], 'recurso': destino['recurso'],
        'nivel': nivel, **valores, 'pica': SAQUEO['pica'], 'salva': SAQUEO['salva'],
        'pleno': SAQUEO['pleno'], 'primeros': False, 'automatas': automatas}


def casos(fotos, *, modos, anillos, semillas, partidas):
    """Las partidas que hay que jugar. La partida `k` de un modo y un anillo es siempre la misma."""
    salida = []
    for modo in modos:
        for anillo in anillos:
            # El nido, desde el anillo 2; en el 2 se mide aparte el primero de todos, que es más fácil.
            variantes = [False]
            if modo == 'nido':
                variantes = [] if anillo < 2 else [False, True] if anillo == 2 else [False]
            for primera in variantes:
                for k in range(partidas[modo]):
                    semilla = semillas[k % len(semillas)]
                    foto = fotos[semilla][anillo]
                    azar = random.Random(f'{modo}:{anillo}:{semilla}:{k}')
                    if modo == 'saqueo':
                        datos = saqueo_de(anillo, foto, semilla, k, 1 + k // len(semillas))
                    elif modo == 'nido':
                        datos = nido(anillo, foto, semilla, azar, primera=primera)
                    else:
                        datos = conquista(modo, anillo, foto, semilla, azar)
                    salida.append({
                        'modo': modo, 'anillo': anillo, 'primera': primera,
                        'limite': LIMITES[modo], 'datos': datos})
    return salida


def main():
    pedido = json.load(sys.stdin)
    semillas, anillos = pedido['semillas'], pedido['anillos']
    fotos = {semilla: jugador_tipo.recorrer(semilla, max(anillos)) for semilla in semillas}
    def foto(semilla, anillo):
        suya = fotos[semilla][anillo]
        return {**suya, 'escuadra': [one['chasis'] for one in jugador_tipo.escuadra(suya)]}

    json.dump({
        'jugador': {
            str(anillo): [foto(semilla, anillo) for semilla in semillas] for anillo in anillos},
        'casos': casos(fotos, **pedido),
    }, sys.stdout)


if __name__ == '__main__':
    main()
