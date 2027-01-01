"""La niebla: qué celdas se conocen y cuáles no (`docs/diseno.md` §13).

Una celda está **en la niebla**, **conocida** o **conquistada**. La niebla se despeja destruyendo
nidos (`motor.zonas`): se conocen la zona de casa, la muralla inicial (el Núcleo y la celda del
aterrizaje), las celdas de la colonia y lo que ya se había visto, que incluye las zonas despejadas.
La torre de vigía no despeja: dice qué hay en las zonas cercanas.

Casi todo se calcula, no se guarda. Lo que se apunta (`Player.recordar`) es lo que no se podría
volver a calcular: las zonas despejadas.

De las celdas de niebla pegadas a lo conocido se intuye algo: un brillo y una veta. Sin cifras ni
tipo.
"""

#: A cuántos pasos llega una torre de vigía.
ALCANCE_DE_VIGIA = 3

#: Lo que dice la torre de vigía en el catálogo de una partida con niebla.
VIGIA_CON_NIEBLA = 'Ve qué esconden los nidos cercanos'


def celda_de_aterrizaje(*, ajustes):
    """Dónde aterriza toda colonia: dos celdas debajo del Núcleo, para que los ocho huecos del
    primer taller se puedan conquistar (§24)."""
    x, y = ajustes.GAME_ORIGIN
    return x, y + 2


def celda_del_nucleo(*, ajustes):
    """La celda entre el Núcleo y el aterrizaje. La colonia empieza con ella, vacía, y así el Núcleo
    está dentro de la muralla desde el principio."""
    x, y = ajustes.GAME_ORIGIN
    return x, y + 1


def _alrededor(celdas, pasos):
    return {
        (x + dx, y + dy)
        for x, y in celdas
        for dx in range(-pasos, pasos + 1)
        for dy in range(-pasos, pasos + 1)
    }


def informa_la_vigia(vigias, celdas):
    """Si alguna torre de las plantadas en `vigias` dice con detalle qué hay en una zona con estas
    `celdas`."""
    return not _alrededor(vigias, ALCANCE_DE_VIGIA).isdisjoint(celdas)


def conocidas(*, propias, vistas, casa, ajustes):
    """Las celdas `(x, y)` que no están en la niebla.

    `propias` son las de la colonia; `vistas`, las que ya se habían apuntado, y `casa`, las de la
    zona de casa (`motor.zonas`).
    """
    muralla = (tuple(ajustes.GAME_ORIGIN), celda_de_aterrizaje(ajustes=ajustes))
    return set(vistas) | set(casa) | set(propias) | set(muralla)


def junto_a_lo_conocido(vistas):
    """Las celdas en la niebla pegadas a alguna de `vistas`: las únicas de las que se intuye algo."""
    return _alrededor(vistas, 1) - set(vistas)
