"""Los bichos: las castas, sus rasgos, las guarniciones y cuál defiende cada celda.

Vivían con el tower defence, que ya no existe. Las usa la obra (`operations.py`): de aquí sale qué le
va a pedir cada celda.

Las castas y las guarniciones están en `catalogo/castas.json` (ver `docs/diseno.md` §10) y se cargan
al arrancar. Si el fichero está mal escrito, el arranque falla con un `CatalogoError` que dice dónde.

## El fichero

`castas` es una lista de castas, cada una con su `key` y sus `traits`. Las claves son las mismas que
las del arte del cliente (render/fighters.js: CASTES), que es lo que hace que el jugador pueda *ver*
lo que viene.

`guarniciones` es una lista, y **su orden importa**: el sorteo es por índice y el cliente
(`frontend/src/game/locks.js`) lo repite. `guardia` es una guarnición más, aparte.

Cada guarnición tiene tres oleadas (`waves`), y cada oleada es una **bolsa**: una lista de castas en
la que repetir una es su peso. Todas las castas que aparecen en ellas ponen sus rasgos a la celda
(ver `operations.roster_forces`).

`min_ring` es el anillo desde el que sale, y `needs` el oficio que pide el nido, o `null`.

## Las reglas de las guarniciones

1. **La Horda no pide nada** y no tiene anillo mínimo: siempre hay por dónde empujar aunque te
   falten chasis. La Avanzada, en el anillo 3, tampoco, porque ahí la colonia solo tiene Trípodes.
2. **La llave se desentierra antes que la cerradura.** Cada `min_ring` está detrás de la banda de
   `GAME_CACHE_BANDS` donde cae la máquina que la abre.
3. **La Guardia no pide nada**, aunque sea la más dura. Defiende las celdas con hallazgo —las que
   *contienen* las llaves— así que ponerle una puerta sería cerrar con llave la caja de las llaves.
   No entra en el sorteo: se asigna (ver `terrain.is_guarded`).
"""

from . import catalogo
from .terrain import cell_hash

FICHERO = catalogo.DIRECTORIO / 'castas.json'


# ---------------------------------------------------------------- los rasgos

# **Una casta con rasgo es una cerradura, y el rasgo dice qué llave la abre.** Las cerraduras están
# en `operations.LOCKS`, y un rasgo del fichero que no tenga la suya no se carga.
VEIL = 'velo'
PLATE = 'coraza'
BROOD = 'prole'
# Cuántas crías lleva una nodriza, y de qué casta. La ayuda del cliente dice la cifra.
BROOD_COUNT = 2
BROOD_CASTE = 'corredor'


# ---------------------------------------------------------------- la carga

_CAMPOS_CASTA = {'key', 'traits'}
_CAMPOS_GUARNICION = {'key', 'name', 'min_ring', 'needs', 'note', 'waves'}


def cargar(ruta=FICHERO):
    """Lee el fichero y devuelve (CASTES, ROSTERS, GUARD).

    Los rasgos y los `needs` los comprueba aparte `comprobar_cerraduras`, porque las cerraduras y
    los oficios son de `operations`, que importa este módulo.
    """
    datos = catalogo.leer_json(ruta)
    secciones = {'castas', 'guarniciones', 'guardia'}
    if not isinstance(datos, dict) or set(datos) != secciones:
        raise catalogo.CatalogoError(
            f'{ruta.name}: tiene que ser un objeto con {", ".join(sorted(secciones))}')

    castas = catalogo.comprobar_entradas(datos['castas'], _CAMPOS_CASTA, ruta.name)
    castes = {casta['key']: {'traits': tuple(casta['traits'])} for casta in castas}

    # La guardia va en la misma comprobación: su clave tampoco se puede repetir.
    if not isinstance(datos['guarniciones'], list):
        raise catalogo.CatalogoError(f'{ruta.name}: «guarniciones» tiene que ser una lista')
    todas = catalogo.comprobar_entradas(
        datos['guarniciones'] + [datos['guardia']], _CAMPOS_GUARNICION, ruta.name)
    for guarnicion in todas:
        for oleada in guarnicion['waves']:
            for casta in oleada:
                if casta not in castes:
                    raise catalogo.CatalogoError(
                        f'{ruta.name}, «{guarnicion["key"]}»: la casta «{casta}» no existe')
        guarnicion['waves'] = tuple(tuple(oleada) for oleada in guarnicion['waves'])

    return castes, tuple(todas[:-1]), todas[-1]


def comprobar_cerraduras(castes, guarniciones, cerraduras, oficios):
    """Que cada rasgo tenga su cerradura y cada `needs` sea un oficio."""
    for key, casta in castes.items():
        for rasgo in casta['traits']:
            if rasgo not in cerraduras:
                raise catalogo.CatalogoError(
                    f'{FICHERO.name}, «{key}»: el rasgo «{rasgo}» no tiene cerradura en '
                    'operations.LOCKS')
    for guarnicion in guarniciones:
        needs = guarnicion['needs']
        if needs is not None and needs not in oficios:
            raise catalogo.CatalogoError(
                f'{FICHERO.name}, «{guarnicion["key"]}»: «{needs}» no es un oficio')


CASTES, ROSTERS, GUARD = cargar()


# ---------------------------------------------------------------- el sorteo

def traits_of(caste):
    """Los rasgos de una casta, como tupla. Vacía si no tiene ninguno."""
    return CASTES.get(caste, {}).get('traits', ())


def _cell_pick(x, y, salt, count):
    """Una elección estable por celda, independiente de las otras elecciones de esa celda.

    `cell_hash` no lleva semilla a propósito - es la función que el cliente recalcula para
    pintar el terreno, y tiene que dar exactamente el mismo número - así que en vez de salarla,
    se la muestrea en otro punto del campo. Dos salt distintos son dos casillas distintas del
    mismo hash, y para repartir entre tres o cinco cosas eso es tan bueno como dos hashes.
    """
    return cell_hash(x + salt, y + salt * 7) % count


def pick_roster(x, y, ring, guarded=False):
    """Qué guarnición defiende esta celda. Determinista y estable para siempre.

    Del hash de la celda, no de la oleada ni del reloj: una celda que te echó vuelve a echarte
    con lo mismo, que es lo que permite volver con otra colocación en vez de con otra suerte.

    Una celda **guardada** no sortea: le toca la Guardia. Y `min_ring` no la filtra, porque el
    primer hallazgo está en el anillo dos y tiene que llevar reina igual que el último — si la
    guarnición del jefe dependiera del anillo, los tres primeros premios del juego serían celdas
    normales con un dibujo distinto.
    """
    if guarded:
        return GUARD
    eligible = [r for r in ROSTERS if ring >= r['min_ring']] or [ROSTERS[0]]
    return eligible[_cell_pick(x, y, 907, len(eligible))]
