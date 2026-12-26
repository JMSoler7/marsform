"""Los bichos: las castas, sus rasgos, las guarniciones y cuál defiende cada celda.

Vivían con el tower defence, que ya no existe. Las usa la obra (`operations.py`): de aquí sale qué le
va a pedir cada celda.

Las castas y las guarniciones están en `catalogo/castas.json` (ver `docs/diseno.md` §10) y se cargan
al arrancar. Si el fichero está mal escrito, el arranque falla con un `CatalogoError` que dice dónde.

## El fichero

Es un objeto con una entrada por cuerpo (las `key` de `catalogo/planeta.json`), ni una más ni una
menos, y cada cuerpo tiene las suyas: `castas`, `guarniciones`, `guardia` y, si responde al planeta,
`respuesta`. La `key` de una casta no se repite entre cuerpos, porque el arte del cliente va por ella,
y ningún cuerpo puede usar las de otro.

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

## La respuesta al planeta

Es opcional: sin `respuesta`, los bichos de ese cuerpo no cambian.

`respuesta` dice qué hacen los bichos al cruzarse su `umbral` (`docs/diseno.md` §7). Primero se
sortea como siempre y después se cambia una guarnición por otra: con la tabla `cerca` hasta el anillo
`anillo_cercano`, y con la `lejos` más allá. La que no está en la tabla se queda como está, y la
Guardia no cambia nunca.

Los cambios de `lejos` van a una guarnición cuya llave es el oficio que ya pedía la de partida, y así
la llave sigue enterrada antes que la cerradura.
"""

from typing import NamedTuple

from . import catalogo
from .motor import planeta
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
_SECCIONES = {'castas', 'guarniciones', 'guardia'}


class Cuerpo(NamedTuple):
    """Los bichos de un cuerpo."""

    castas: dict
    guarniciones: tuple
    guardia: dict
    # `None` si no responden al planeta.
    respuesta: dict = None


def cargar(ruta=FICHERO):
    """Lee el fichero y devuelve `{cuerpo: Cuerpo}`.

    Los rasgos y los `needs` los comprueba aparte `comprobar_cerraduras`, porque las cerraduras y
    los oficios son de `operations`, que importa este módulo.
    """
    datos = catalogo.leer_json(ruta)
    if not isinstance(datos, dict):
        raise catalogo.CatalogoError(f'{ruta.name}: tiene que ser un objeto con una entrada por cuerpo')
    for cuerpo in datos:
        if cuerpo not in planeta.CUERPOS:
            raise catalogo.CatalogoError(f'{ruta.name}: el cuerpo «{cuerpo}» no existe')
    for cuerpo in planeta.CUERPOS:
        if cuerpo not in datos:
            raise catalogo.CatalogoError(f'{ruta.name}: falta el cuerpo «{cuerpo}»')

    # Primero las castas de todos, para poder decir de una que es de otro cuerpo.
    castas, duenos = {}, {}
    for cuerpo, suyo in datos.items():
        donde = f'{ruta.name}, {cuerpo}'
        if not isinstance(suyo, dict) or set(suyo) - {'respuesta'} != _SECCIONES:
            raise catalogo.CatalogoError(
                f'{donde}: tiene que ser un objeto con {", ".join(sorted(_SECCIONES))} '
                'y, si quiere, respuesta')
        entradas = catalogo.comprobar_entradas(suyo['castas'], _CAMPOS_CASTA, donde)
        castas[cuerpo] = {casta['key']: {'traits': tuple(casta['traits'])} for casta in entradas}
        for key in castas[cuerpo]:
            if key in duenos:
                raise catalogo.CatalogoError(
                    f'{donde}, «{key}»: esa casta ya es de «{duenos[key]}»')
            duenos[key] = cuerpo

    cuerpos = {}
    for cuerpo, suyo in datos.items():
        donde = f'{ruta.name}, {cuerpo}'
        # La guardia va en la misma comprobación: su clave tampoco se puede repetir.
        if not isinstance(suyo['guarniciones'], list):
            raise catalogo.CatalogoError(f'{donde}: «guarniciones» tiene que ser una lista')
        todas = catalogo.comprobar_entradas(
            suyo['guarniciones'] + [suyo['guardia']], _CAMPOS_GUARNICION, donde)
        for guarnicion in todas:
            for oleada in guarnicion['waves']:
                for casta in oleada:
                    if casta not in castas[cuerpo]:
                        falta = (f'es de «{duenos[casta]}»' if casta in duenos else 'no existe')
                        raise catalogo.CatalogoError(
                            f'{donde}, «{guarnicion["key"]}»: la casta «{casta}» {falta}')
            guarnicion['waves'] = tuple(tuple(oleada) for oleada in guarnicion['waves'])
        respuesta = None
        if 'respuesta' in suyo:
            respuesta = _comprobar_respuesta(
                suyo['respuesta'], cuerpo, castas[cuerpo], todas[:-1], donde)
        cuerpos[cuerpo] = Cuerpo(castas[cuerpo], tuple(todas[:-1]), todas[-1], respuesta)
    return cuerpos


def _comprobar_respuesta(respuesta, cuerpo, castes, guarniciones, fichero):
    donde = f'{fichero}, «respuesta»'
    campos = {'umbral', 'anillo_cercano', 'cerca', 'lejos'}
    if not isinstance(respuesta, dict) or set(respuesta) != campos:
        raise catalogo.CatalogoError(f'{donde}: tiene que tener {", ".join(sorted(campos))}')
    if respuesta['umbral'] not in {u['key'] for u in planeta.CUERPOS[cuerpo]['umbrales']}:
        raise catalogo.CatalogoError(f'{donde}: «{respuesta["umbral"]}» no es un umbral')
    if type(respuesta['anillo_cercano']) is not int or respuesta['anillo_cercano'] < 1:
        raise catalogo.CatalogoError(f'{donde}: «anillo_cercano» tiene que ser un entero desde 1')
    por_clave = {guarnicion['key']: guarnicion for guarnicion in guarniciones}
    for tabla in ('cerca', 'lejos'):
        for antes, despues in respuesta[tabla].items():
            for key in (antes, despues):
                if key not in por_clave:
                    raise catalogo.CatalogoError(f'{donde}: la guarnición «{key}» no existe')
    for despues in respuesta['lejos'].values():
        if not any(castes[c]['traits'] for bag in por_clave[despues]['waves'] for c in bag):
            raise catalogo.CatalogoError(f'{donde}: «{despues}» no tiene ningún rasgo')
    return respuesta


def comprobar_cerraduras(cuerpos, cerraduras, oficios):
    """Que cada rasgo tenga su cerradura y cada `needs` sea un oficio."""
    for cuerpo, suyo in cuerpos.items():
        donde = f'{FICHERO.name}, {cuerpo}'
        for key, casta in suyo.castas.items():
            for rasgo in casta['traits']:
                if rasgo not in cerraduras:
                    raise catalogo.CatalogoError(
                        f'{donde}, «{key}»: el rasgo «{rasgo}» no tiene cerradura en '
                        'operations.LOCKS')
        for guarnicion in suyo.guarniciones + (suyo.guardia,):
            needs = guarnicion['needs']
            if needs is not None and needs not in oficios:
                raise catalogo.CatalogoError(
                    f'{donde}, «{guarnicion["key"]}»: «{needs}» no es un oficio')


CUERPOS = cargar()
# Las castas de todos los cuerpos juntas: las claves no se repiten.
CASTES = {key: casta for suyo in CUERPOS.values() for key, casta in suyo.castas.items()}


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


def han_respondido(estado):
    """Si el planeta en este estado ha cruzado el umbral al que responden los bichos.

    Sin `estado`, no.
    """
    if estado is None:
        return False
    respuesta = CUERPOS[estado.cuerpo].respuesta
    return respuesta is not None and any(
        umbral['key'] == respuesta['umbral'] for umbral in planeta.cruzados(estado))


def pick_roster(x, y, ring, guarded=False, con_plantas=False, cuerpo=planeta.MARTE):
    """Qué guarnición de su cuerpo defiende esta celda. Determinista y estable para siempre.

    Del hash de la celda, no de la oleada ni del reloj: una celda que te echó vuelve a echarte
    con lo mismo, que es lo que permite volver con otra colocación en vez de con otra suerte.

    Una celda **guardada** no sortea: le toca la Guardia. Y `min_ring` no la filtra, porque el
    primer hallazgo está en el anillo dos y tiene que llevar reina igual que el último — si la
    guarnición del jefe dependiera del anillo, los tres primeros premios del juego serían celdas
    normales con un dibujo distinto.

    `con_plantas` dice si está cruzado el umbral de la respuesta (ver `han_respondido`), y cambia la
    guarnición sorteada según las tablas de la `respuesta` del cuerpo, si tiene.
    """
    suyo = CUERPOS[cuerpo]
    if guarded:
        return suyo.guardia
    rosters = suyo.guarniciones
    eligible = [r for r in rosters if ring >= r['min_ring']] or [rosters[0]]
    roster = eligible[_cell_pick(x, y, 907, len(eligible))]
    if not con_plantas or suyo.respuesta is None:
        return roster
    tabla = suyo.respuesta['cerca' if ring <= suyo.respuesta['anillo_cercano'] else 'lejos']
    key = tabla.get(roster['key'], roster['key'])
    return next(r for r in rosters if r['key'] == key)
