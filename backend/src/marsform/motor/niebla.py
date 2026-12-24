"""La niebla: qué celdas se conocen y cuáles no (`docs/diseno.md` §13).

Una celda está **en la niebla**, **reconocida** o **conquistada**, y solo se conquista una
reconocida. Lo conquistado cuenta siempre como reconocido.

Al empezar se ven la muralla (el Núcleo y la celda del aterrizaje) y sus vecinas, hasta
`GAME_NIEBLA_VECINAS` pasos, con las diagonales contando como uno. Lo demás no se descubre solo al
crecer la colonia, y lo reconocido no vuelve a la niebla.
"""


def celda_de_aterrizaje(*, ajustes):
    """Dónde aterriza toda colonia: justo debajo del Núcleo."""
    x, y = ajustes.GAME_ORIGIN
    return x, y + 1


def visible_al_empezar(x, y, *, ajustes):
    """Si (x, y) se ve desde el primer día."""
    muralla = (ajustes.GAME_ORIGIN, celda_de_aterrizaje(ajustes=ajustes))
    return any(
        max(abs(x - mx), abs(y - my)) <= ajustes.GAME_NIEBLA_VECINAS for mx, my in muralla)


def en_la_niebla(x, y, *, reconocidas, ajustes):
    """Si de (x, y) solo se sabe que existe.

    `reconocidas` son las celdas `(x, y)` que se han reconocido o conquistado.
    """
    return (x, y) not in reconocidas and not visible_al_empezar(x, y, ajustes=ajustes)


def se_puede_reconocer(x, y, *, reconocidas, ajustes):
    """Si (x, y) está en la niebla y es vecina de una celda que no lo está."""
    if not en_la_niebla(x, y, reconocidas=reconocidas, ajustes=ajustes):
        return False
    return any(
        not en_la_niebla(x + dx, y + dy, reconocidas=reconocidas, ajustes=ajustes)
        for dx in (-1, 0, 1)
        for dy in (-1, 0, 1)
        if dx or dy
    )
