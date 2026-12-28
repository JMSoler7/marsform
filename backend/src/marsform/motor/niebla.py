"""La niebla: qué celdas se conocen y cuáles no (`docs/diseno.md` §13).

Una celda está **en la niebla**, **conocida** o **conquistada**. No se explora: ganar terreno
despeja. Se conoce lo que está a `GAME_NIEBLA_VECINAS` pasos (las diagonales cuentan como uno) de la
muralla inicial (el Núcleo y la celda del aterrizaje) o de una celda de la colonia, lo que está a
`ALCANCE_DE_VIGIA` pasos de una torre de vigía en pie y lo que ya se había visto. Casi todo se
calcula, no se guarda: solo lo que ha visto una vigía se apunta, porque la torre se puede mudar.

De las celdas de niebla pegadas a lo conocido se intuye algo: un brillo y una veta. Sin cifras ni
tipo.
"""

#: A cuántos pasos despeja una torre de vigía.
ALCANCE_DE_VIGIA = 3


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
    """Las celdas que despejan las torres de vigía plantadas en `vigias`."""
    return _alrededor(vigias, ALCANCE_DE_VIGIA)


def conocidas(*, propias, vistas, vigias, ajustes):
    """Las celdas `(x, y)` que no están en la niebla.

    `propias` son las de la colonia; `vistas`, las que ya se habían apuntado, y `vigias`, donde hay
    una torre de vigía en pie.
    """
    muralla = (tuple(ajustes.GAME_ORIGIN), celda_de_aterrizaje(ajustes=ajustes))
    return (
        set(vistas)
        | _alrededor((*muralla, *propias), ajustes.GAME_NIEBLA_VECINAS)
        | a_la_vista_de_las_vigias(vigias))


def junto_a_lo_conocido(vistas):
    """Las celdas en la niebla pegadas a alguna de `vistas`: las únicas de las que se intuye algo."""
    return _alrededor(vistas, 1) - set(vistas)
