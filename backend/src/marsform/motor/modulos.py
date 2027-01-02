"""Los módulos de las máquinas y las mejoras del tirador (#831, §23).

Un **módulo** se construye pegado al taller de su máquina teniendo su plano, que es de su chasis, y
sube de nivel con monedas (§24). La fuerza de una máquina son sus
módulos: ya no hay nivel de taller. El **tirador** no lleva módulos: sus barras se compran con
monedas, cada nivel más caro que el anterior.

Las cifras llegan en `reglas`, el contenido de `catalogo/muralla.json`.
"""

PROPIA = 'propia'


def lista(*, reglas):
    return reglas['modulos']['lista']


def sirven(chasis, *, reglas):
    """Los módulos que le sirven a este chasis, en el orden del catálogo."""
    return [one for one in lista(reglas=reglas) if chasis in one.get('solo', [chasis])]


def nombre(chasis, modulo, *, reglas):
    """Cómo se llama este módulo en este chasis: la pieza propia tiene nombre en cada uno."""
    if modulo == PROPIA:
        return reglas['modulos']['propias'][chasis]['nombre']
    return next(one['nombre'] for one in lista(reglas=reglas) if one['key'] == modulo)


def _rinde(nivel, *, reglas):
    """Los niveles que valen de verdad: cada uno rinde algo menos que el anterior."""
    return max(0, nivel) ** reglas['modulos']['curva']


def plus(modulos, *, chasis, reglas):
    """Lo que suma cada módulo montado, `{key: fracción}`; los que no le sirven al chasis, cero."""
    valen = {one['key'] for one in sirven(chasis, reglas=reglas)}
    return {
        one['key']: (one['por_nivel'] * _rinde((modulos or {}).get(one['key'], 0), reglas=reglas)
                     if one['key'] in valen else 0)
        for one in lista(reglas=reglas)}


def propia(modulos, *, chasis, reglas):
    """Lo que suma la pieza propia del chasis a cada cifra, `{cifra: fracción}`. Vacío sin ella."""
    nivel = (modulos or {}).get(PROPIA, 0)
    if not nivel or chasis not in reglas['modulos']['propias']:
        return {}
    crece = _rinde(nivel, reglas=reglas)
    return {clave: valor * crece
            for clave, valor in reglas['modulos']['propias'][chasis].items() if clave != 'nombre'}


def menos(fraccion, *, reglas):
    """Por cuánto se multiplica algo que un módulo acorta, sin bajar del suelo."""
    return max(reglas['modulos']['suelo'], 1 - fraccion)


def efecto(chasis, modulo, nivel, *, reglas):
    """Lo que da un módulo a este nivel, en palabras."""
    if modulo == PROPIA:
        return nombre(chasis, modulo, reglas=reglas)
    one = next(one for one in lista(reglas=reglas) if one['key'] == modulo)
    return one['efecto'].format(round(one['por_nivel'] * _rinde(nivel, reglas=reglas) * 100))


def al_alcance(anillo, propios, *, bandas, inicial, reglas):
    """Los chasis de los que pueden salir planos en este anillo: el inicial, los que ya se tienen
    (`propios`) y los que tienen algún taller en una banda que empieza pronto."""
    pronto = anillo + reglas['modulos']['plano']['pronto']
    cerca = [band[2] for band in bandas if band[0] <= pronto]
    return list(dict.fromkeys([inicial, *sorted(propios), *cerca]))


def primero_los_tuyos(faltan, propios):
    """De los planos que faltan, los de las máquinas que ya se tienen; sin ninguno, todos (#974)."""
    return [one for one in faltan if one['chasis'] in propios] or faltan


def plano(anillo, azar, tengo, *, chasis, reglas, propios=()):
    """El plano que guarda una celda, `{'chasis', 'modulo'}`, o `None`. Siempre es uno que falta de
    los `chasis` al alcance; sin ninguno, sale seguro y es del primero de ellos. Mientras falten de
    los `propios`, salen esos.

    `azar` es el número propio de la celda en esta partida. El de la pieza propia solo sale desde
    cierto anillo.
    """
    faltan = primero_los_tuyos(
        que_faltan(anillo, tengo, chasis=chasis, reglas=reglas), propios)
    if not faltan:
        return None
    if not tengo:
        return faltan[0]
    if not toca_plano(anillo, azar, reglas=reglas):
        return None
    return faltan[(azar // una_de(anillo, reglas=reglas)) % len(faltan)]


def una_de(anillo, *, reglas):
    """Cada cuántas celdas sale un plano en este anillo: más espaciados cuanto más lejos (#943)."""
    regla = reglas['modulos']['plano']
    return regla['una_de'] + regla['lejos'] * max(0, anillo - regla['cerca'])


def toca_plano(anillo, azar, *, reglas):
    """Si esta celda es de las que guardan plano o, cuando ya no falta ninguno, una mejora."""
    return azar % una_de(anillo, reglas=reglas) == 0


def que_faltan(anillo, tengo, *, chasis, reglas):
    """Los planos que aún no se tienen y pueden salir en este anillo."""
    regla = reglas['modulos']['plano']
    return [
        {'chasis': uno, 'modulo': one['key']}
        for uno in chasis for one in sirven(uno, reglas=reglas)
        if {'chasis': uno, 'modulo': one['key']} not in tengo
        and (one['key'] != PROPIA or anillo >= regla['propia_desde_anillo'])]


def montar(modulos, premio_):
    """Los módulos de una máquina con este premio puesto."""
    puestos = dict(modulos or {})
    puestos[premio_['modulo']] = puestos.get(premio_['modulo'], 0) + premio_['niveles']
    return puestos


# ── el tirador ───────────────────────────────────────────────────────────────

def barras(*, reglas):
    return reglas['tirador_mejoras']['barras']


def barra(clave, *, reglas):
    return next((one for one in barras(reglas=reglas) if one['key'] == clave), None)


def precio(clave, nivel, *, reglas):
    """Las monedas que cuesta pasar esta barra de `nivel` a `nivel + 1`, o `None` si no existe."""
    one = barra(clave, reglas=reglas)
    if one is None:
        return None
    return round(one['precio'] * reglas['tirador_mejoras']['crece'] ** nivel)


def sube(one, nivel):
    """La fracción que da una barra a este nivel, con su tope si lo tiene."""
    return min(one.get('max', float('inf')), one['por_nivel'] * nivel)


def tirador(niveles, *, reglas):
    """La ametralladora del jugador con sus barras compradas. Ver `motor.muralla.tirador`."""
    arma = dict(reglas['tirador'])
    da = {one['key']: sube(one, (niveles or {}).get(one['key'], 0)) for one in barras(reglas=reglas)}
    arma['dano'] = round(arma['dano'] * (1 + da['dano']), 2)
    arma['cadencia'] = round(arma['cadencia'] * (1 + da['cadencia']), 2)
    arma['calor'] = round(arma['calor'] * (1 - da['calor']), 4)
    arma['enfriado'] = round(arma['enfriado'] * (1 + da['enfriado']), 3)
    arma['radio'] = round(arma['radio'] * (1 + da['radio']), 2)
    arma['gigante'] = round(min(1, arma['gigante'] * (1 + da['gigante'])), 3)
    return arma


def tirador_a_pie(niveles, *, reglas):
    """Por cuánto multiplican esas barras tu arma en las batallas a pie (#939), donde sus cifras son
    otras (`YO`, en `incursion/peloton.js`). `radio` es el de tu carga. `gigante` tiene su propio tope:
    en la muralla solo quita el castigo de las balas contra el gigante, y a pie no lo hay.
    """
    da = {one['key']: sube(one, (niveles or {}).get(one['key'], 0)) for one in barras(reglas=reglas)}
    da['gigante'] = min(da['gigante'], reglas['tirador_mejoras']['gigante_a_pie'])
    return {clave: round(1 - da[clave] if clave == 'calor' else 1 + da[clave], 3) for clave in da}


def efecto_de_barra(one, nivel):
    return one['efecto'].format(round(sube(one, nivel) * 100))
