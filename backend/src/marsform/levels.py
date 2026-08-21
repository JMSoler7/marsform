"""El nivel del jugador: una sola cifra que resume cuánto ha jugado.

Existe por una razón concreta, no por adorno: el asedio necesitaba un **presupuesto**, y un
presupuesto necesita algo de lo que salir. Si saliera del dinero de la colonia, cada asedio
competiría con los edificios y perder dos seguidos dejaría al jugador sin nada que hacer; si
fuera fijo, el jugador veterano tendría exactamente las mismas opciones tácticas que el que
acaba de aterrizar. Sale del nivel, así que jugar abre el abanico y una derrota no cuesta
dinero de la colonia - cuesta tiempo, como antes.

**El nivel no se almacena.** Se almacena la experiencia, y el nivel se deriva. Una cifra que se
puede recalcular no puede desincronizarse de la otra, que es el tipo de error que aparece meses
después y no hay forma de arreglar hacia atrás.

**La curva.** Subir de `L` a `L+1` cuesta `GAME_XP_STEP * L`, así que el coste acumulado hasta
`L` es `STEP * (L-1) * L / 2`: un escalón lineal sobre un total cuadrático. Es la curva más
simple que hace lo que hace falta - los primeros niveles caen rápido, los últimos cuestan - y
tiene forma cerrada en las dos direcciones, así que no hay tablas que mantener.
"""

from django.conf import settings


def step_cost(level):
    """Experiencia para pasar de `level` a `level + 1`."""
    return settings.GAME_XP_STEP * max(1, level)


def total_for(level):
    """Experiencia acumulada con la que se **alcanza** `level`. Cero para el nivel 1."""
    if level <= 1:
        return 0
    return settings.GAME_XP_STEP * (level - 1) * level // 2


def level_for(xp):
    """Nivel que corresponde a esta experiencia, con techo en `GAME_XP_MAX_LEVEL`.

    Un bucle y no la fórmula inversa. El techo son cincuenta niveles, así que son cincuenta
    sumas en el peor caso: la raíz cuadrada de un discriminante ahorraría microsegundos que
    nadie va a notar y pagaría con una línea que hay que verificar a mano cada vez que se lea.
    """
    level = 1
    while level < settings.GAME_XP_MAX_LEVEL and xp >= total_for(level + 1):
        level += 1
    return level


def progress(xp):
    """Dónde está el jugador dentro de su nivel, para la barra de la barra superior.

    Devuelve `(nivel, dentro, hace_falta)`. Al tope, `hace_falta` es cero: la barra se pinta
    llena y no hay que inventar un «∞» que el diseño tendría que resolver.
    """
    level = level_for(xp)
    if level >= settings.GAME_XP_MAX_LEVEL:
        return level, 0, 0
    floor = total_for(level)
    return level, xp - floor, step_cost(level)


def siege_funds(level):
    """Con cuánto dinero empieza un asedio alguien de este nivel.

    Lineal en el nivel a propósito. Lo que abre el nivel es **cuántas piezas caben en el
    tablero**, y eso es una suma, no un producto: con un presupuesto exponencial el veterano
    llenaría el tablero de morteros y la colocación - que es el juego - dejaría de ser una
    decisión. Así cada nivel compra aproximadamente media unidad más.
    """
    return (settings.GAME_SIEGE_FUNDS_BASE
            + settings.GAME_SIEGE_FUNDS_PER_LEVEL * (max(1, level) - 1))
