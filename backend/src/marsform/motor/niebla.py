"""La niebla: qué celdas se conocen y cuáles no (`docs/diseno.md` §13).

Una celda está **en la niebla**, **conocida** o **conquistada**. Hay **dos formas de despejar**, y
cada partida tiene puesta una (`Player.con_incursiones`, el interruptor de los ajustes). **Todo lo
que cambia entre las dos se decide en este módulo**: para quitar una, se quita su rama de aquí.

* **Con incursiones:** la niebla se despeja destruyendo nidos (`motor.zonas`). Se conocen la zona de
  casa, las celdas de la colonia y lo que ya se había visto, que incluye las zonas despejadas.
* **Sin incursiones:** ganar terreno despeja. Se conoce lo que está a `GAME_NIEBLA_VECINAS` pasos (las
  diagonales cuentan como uno) de la muralla inicial (el Núcleo y la celda del aterrizaje) o de una
  celda de la colonia, lo que está a `ALCANCE_DE_VIGIA` pasos de una torre de vigía en pie y lo que
  ya se había visto.

Casi todo se calcula, no se guarda. Lo que se apunta (`Player.recordar`) es lo que no se podría
volver a calcular: lo que ha visto una vigía, las zonas despejadas y, al cambiar de forma, todo lo
que se veía, para que cambiar no tape nunca nada.

De las celdas de niebla pegadas a lo conocido se intuye algo: un brillo y una veta. Sin cifras ni
tipo.
"""

#: A cuántos pasos llega una torre de vigía.
ALCANCE_DE_VIGIA = 3

#: Lo que dice la torre de vigía en el catálogo cuando hay incursiones.
VIGIA_CON_INCURSIONES = 'Ve qué esconden los nidos cercanos'


def celda_de_aterrizaje(*, ajustes):
    """Dónde aterriza toda colonia: justo debajo del Núcleo."""
    x, y = ajustes.GAME_ORIGIN
    return x, y + 1


def _alrededor(celdas, pasos):
    return {
        (x + dx, y + dy)
        for x, y in celdas
        for dx in range(-pasos, pasos + 1)
        for dy in range(-pasos, pasos + 1)
    }


def a_la_vista_de_las_vigias(vigias):
    """Las celdas a las que llegan las torres de vigía plantadas en `vigias`."""
    return _alrededor(vigias, ALCANCE_DE_VIGIA)


def despejan_las_vigias(vigias, *, incursiones):
    """Las celdas que despejan las torres: con incursiones, ninguna."""
    return set() if incursiones else a_la_vista_de_las_vigias(vigias)


def informa_la_vigia(vigias, celdas, *, incursiones):
    """Si alguna torre dice con detalle qué hay en una zona con estas `celdas`."""
    return incursiones and not a_la_vista_de_las_vigias(vigias).isdisjoint(celdas)


def descripcion_de_vigia(de_siempre, *, incursiones):
    return VIGIA_CON_INCURSIONES if incursiones else de_siempre


def conocidas(*, propias, vistas, vigias, casa, incursiones, ajustes):
    """Las celdas `(x, y)` que no están en la niebla.

    `propias` son las de la colonia; `vistas`, las que ya se habían apuntado; `vigias`, donde hay
    una torre de vigía en pie, y `casa`, las de la zona de casa (`motor.zonas`).
    """
    muralla = (tuple(ajustes.GAME_ORIGIN), celda_de_aterrizaje(ajustes=ajustes))
    if incursiones:
        return set(vistas) | set(casa) | set(propias) | set(muralla)
    return (
        set(vistas)
        | _alrededor((*muralla, *propias), ajustes.GAME_NIEBLA_VECINAS)
        | despejan_las_vigias(vigias, incursiones=False))


def junto_a_lo_conocido(vistas):
    """Las celdas en la niebla pegadas a alguna de `vistas`: las únicas de las que se intuye algo."""
    return _alrededor(vistas, 1) - set(vistas)
