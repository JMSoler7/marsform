"""Los módulos de las máquinas y las mejoras del tirador (#831).

Un **módulo** es el premio de conquistar una celda corriente: una pieza para un chasis, que se
monta en una máquina de ese chasis y sube de nivel al repetirse. La fuerza de una máquina son sus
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


def _tramo(tramos, anillo):
    return next(one for one in tramos if anillo <= one['hasta_anillo'])


def premio(anillo, azar, *, especial, reglas):
    """El módulo que guarda una celda de este anillo: `{chasis, modulo, niveles}`.

    `azar` es el número propio de la celda en esta partida, así que es siempre el mismo. Cerca salen
    sobre todo los chasis que se encuentran antes; lejos, todos, y valen por más niveles. La pieza
    propia solo sale desde cierto anillo. `especial`: una celda guardada o de nido, que da más.
    """
    regla = reglas['modulos']['premio']
    pesos = _tramo(regla['chasis'], anillo)['pesos']
    tira = azar % sum(pesos.values())
    for chasis, peso in pesos.items():
        if tira < peso:
            break
        tira -= peso
    azar //= 97
    propias = regla['propia']
    if anillo >= propias['desde_anillo'] and azar % propias['una_de'] == 0:
        modulo = PROPIA
    else:
        corrientes = [one['key'] for one in sirven(chasis, reglas=reglas) if one['key'] != PROPIA]
        modulo = corrientes[(azar // propias['una_de']) % len(corrientes)]
    niveles = _tramo(regla['niveles'], anillo)['niveles'] + (regla['especial'] if especial else 0)
    return {'chasis': chasis, 'modulo': modulo, 'niveles': 1 if modulo == PROPIA else niveles}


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


def efecto_de_barra(one, nivel):
    return one['efecto'].format(round(sube(one, nivel) * 100))
