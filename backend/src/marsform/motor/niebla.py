"""La niebla: qué celdas se conocen y cuáles no (`docs/diseno.md` §13).

Una celda está **en la niebla**, **reconocida** o **conquistada**, y solo se conquista una
reconocida. Lo conquistado cuenta siempre como reconocido.

Cuántas celdas se ven al empezar lo dice `GAME_NIEBLA_RADIO`: las que están a esa distancia del
Núcleo o menos, con las diagonales contando como un paso. Con `None` no hay niebla.
"""


def visible_al_empezar(x, y, *, ajustes):
    """Si (x, y) se ve desde el primer día."""
    radio = ajustes.GAME_NIEBLA_RADIO
    if radio is None:
        return True
    origen_x, origen_y = ajustes.GAME_ORIGIN
    return max(abs(x - origen_x), abs(y - origen_y)) <= radio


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
