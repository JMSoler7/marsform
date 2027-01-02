"""El jugador tipo: con qué se llega a cada anillo. Lo usa el medidor de equilibrio
(`marsform.medida`, `npm --prefix frontend run mide`); el juego no lo usa. Sin base de datos.

Recorre la conquista celda a celda con las reglas de verdad: el reparto de talleres
(`terrain.cache_map`), lo que paga una celda (`motor.toma`), su material y su plano (`motor.obras`,
`motor.modulos`) y los precios de los módulos y del tirador. **Las suposiciones**, que no son reglas del juego:

- Toma **todas** las celdas, anillo a anillo, las de un anillo en un orden que sale de la semilla.
  «Llegar al anillo N» es haber tomado todas las de los anteriores y ninguna del N. La niebla no le
  para: se da por hecho que hace las incursiones que necesita.
- Gana a la primera cada celda y no pierde ni el tiempo ni la máquina por el camino.
- Construye módulos en cuanto puede, en las celdas libres pegadas a un taller: siempre para la
  máquina con menos niveles de módulo (a igualdad, la más antigua). No construye extractores.
- Las monedas que sobran van a lo más barato entre subir una barra del tirador o un módulo.
- **Solo cobra de las celdas** (botín y cofre). No saquea: el saqueo se mide aparte.
- Sale con las máquinas de más `fuerza`; a igualdad, las de más módulos, y a igualdad, las más
  antiguas. A un saqueo o a un nido va con el primer Trípode y los dos primeros de los demás.
"""

import json

from django.conf import settings

from . import terrain
from .catalogo import CHASIS, DIRECTORIO, MURALLA, OBRAS
from .motor import modulos, muralla, niebla, obras, reservas, saqueo, toma

NOMBRES = {
    one['key']: one['name']
    for one in json.loads((DIRECTORIO / CHASIS).read_text(encoding='utf-8'))}


def niveles(maquina):
    """Cuántos niveles de módulo lleva puestos."""
    return sum(maquina['modulos'].values())


def celdas_del_anillo(anillo, semilla):
    """Las celdas de un anillo, en el orden en el que las toma el jugador tipo."""
    aterrizaje = niebla.celda_de_aterrizaje(ajustes=settings)
    celdas = [terrain.ring_cell(anillo, paso) for paso in range(8 * anillo)]
    return sorted(
        (celda for celda in celdas if celda != aterrizaje),
        key=lambda c: (terrain.cell_hash(c[0] * 31 + semilla * 1009, c[1] * 57 + semilla), c))


def barra_mas_barata(tirador):
    """`(precio, clave)` de la mejora más barata que se puede comprar, o `None` si no queda."""
    abiertas = [
        (modulos.precio(one['key'], tirador.get(one['key'], 0), reglas=MURALLA), i, one['key'])
        for i, one in enumerate(modulos.barras(reglas=MURALLA))
        if modulos.sube(one, tirador.get(one['key'], 0)) < one.get('max', float('inf'))]
    if not abiertas:
        return None
    precio, _, clave = min(abiertas)
    return precio, clave


class _Jugador:
    def __init__(self, semilla):
        self.semilla = semilla
        self.maquinas = []
        # Dónde está el taller de cada una, en el mismo orden.
        self.talleres = []
        self.planos = []
        self.material = dict.fromkeys(reservas.CLASES, 0)
        # Las celdas tomadas sin taller ni módulo.
        self.libres = set()
        self.tirador = {}
        self.monedas = 0
        self.colonia = {niebla.celda_de_aterrizaje(ajustes=settings)}
        self.nueva(settings.GAME_STARTING_CHASSIS, niebla.celda_de_aterrizaje(ajustes=settings))

    def nueva(self, chasis, celda):
        self.maquinas.append({'chasis': chasis, 'modulos': {}})
        self.talleres.append(celda)

    def hueco(self, i):
        """Una celda libre pegada al taller de la máquina `i`, o `None`."""
        x, y = self.talleres[i]
        return min(
            (c for c in self.libres if max(abs(c[0] - x), abs(c[1] - y)) == 1), default=None)

    def construir(self):
        """Levanta módulos mientras le quepan y le llegue para alguno."""
        while True:
            posibles = []
            for i, maquina in enumerate(self.maquinas):
                if self.hueco(i) is None:
                    continue
                for uno in modulos.sirven(maquina['chasis'], reglas=MURALLA):
                    key = uno['key']
                    plano = {'chasis': maquina['chasis'], 'modulo': key}
                    if plano not in self.planos or maquina['modulos'].get(key):
                        continue
                    coste = obras.coste_de_modulo(key, reglas=OBRAS)
                    monedas = coste.pop('money')
                    if monedas <= self.monedas and all(
                            self.material[m] >= n for m, n in coste.items()):
                        posibles.append((niveles(maquina), i, key))
            if not posibles:
                return
            _, i, key = min(posibles)
            coste = obras.coste_de_modulo(key, reglas=OBRAS)
            self.monedas -= coste.pop('money')
            for material, cantidad in coste.items():
                self.material[material] -= cantidad
            self.maquinas[i]['modulos'][key] = 1
            self.libres.remove(self.hueco(i))

    def tomar(self, x, y):
        """Toma la celda `(x, y)` y devuelve las monedas que paga."""
        assert toma.toca_colonia(x, y, self.colonia), (x, y)
        anillo, jefe = terrain.cell_ring(x, y), terrain.is_boss(x, y)
        chasis = terrain.cache_key(x, y, self.semilla)
        paga = toma.tomar(
            terrain.cell_defence(x, y), anillo=anillo, jefe=jefe,
            hay_cofre=terrain.has_chest(x, y, self.semilla),
            enterrado=None if chasis is None else toma.Enterrado(chasis, True),
            conocidos=(), ajustes=settings)
        self.colonia.add((x, y))
        if chasis is None:
            azar = terrain.cell_hash(x * 7 + self.semilla, y * 13 + self.semilla * 3)
            propios = {one['chasis'] for one in self.maquinas}
            alcance = modulos.al_alcance(
                anillo, propios, bandas=settings.GAME_CACHE_BANDS,
                inicial=settings.GAME_STARTING_CHASSIS, reglas=MURALLA)
            plano = modulos.plano(
                anillo, azar, self.planos, chasis=alcance, propios=propios, reglas=MURALLA)
            material, cantidad = obras.material_de(azar, especial=jefe, reglas=OBRAS)
            if plano and not self.planos:
                coste = obras.coste_de_modulo(plano['modulo'], reglas=OBRAS)
                self.monedas += coste.pop('money')
                (material, cantidad), = coste.items()
            if plano:
                self.planos.append(plano)
            self.material[material] += cantidad
            self.libres.add((x, y))
        else:
            self.nueva(chasis, (x, y))
        monedas = int(paga.botin + paga.cofre)
        self.monedas += monedas
        self.construir()
        self.gastar()
        return monedas

    def gastar(self):
        tope = OBRAS['modulo']['tope']
        while True:
            barra = barra_mas_barata(self.tirador)
            subidas = [
                (obras.precio_de_subir(nivel, reglas=OBRAS), i, key)
                for i, maquina in enumerate(self.maquinas)
                for key, nivel in maquina['modulos'].items()
                if nivel < tope and self.material[OBRAS['modulo']['de'][key]]
                >= obras.material_de_subir(nivel, reglas=OBRAS)]
            subida = min(subidas, default=None)
            if subida and subida[0] <= self.monedas and (not barra or subida[0] < barra[0]):
                precio, i, key = subida
                suyos = self.maquinas[i]['modulos']
                self.material[OBRAS['modulo']['de'][key]] -= obras.material_de_subir(suyos[key], reglas=OBRAS)
                suyos[key] += 1
            elif barra and barra[0] <= self.monedas:
                precio, clave = barra
                self.tirador[clave] = self.tirador.get(clave, 0) + 1
            else:
                return
            self.monedas -= precio

    def foto(self):
        siguiente = barra_mas_barata(self.tirador)
        return {
            'maquinas': [
                {'chasis': one['chasis'], 'modulos': dict(one['modulos'])} for one in self.maquinas],
            'tirador': dict(self.tirador),
            'monedas': self.monedas,
            'siguiente': siguiente and siguiente[0],
        }


def recorrer(semilla, hasta):
    """Con qué se llega a cada anillo, de 1 a `hasta`: `{anillo: foto}`. Cada foto trae las
    `maquinas`, las barras del `tirador`, las `monedas` sueltas, lo que cuesta la `siguiente`
    mejora y `paga_celda`, lo que paga de media una celda de ese anillo.
    """
    jugador = _Jugador(semilla)
    fotos = {}
    for anillo in range(1, hasta + 1):
        fotos[anillo] = jugador.foto()
        pendientes, pagas = celdas_del_anillo(anillo, semilla), []
        while pendientes:
            # La primera de su orden que toque la colonia: solo se crece por la frontera.
            celda = next(c for c in pendientes if toma.toca_colonia(*c, jugador.colonia))
            pendientes.remove(celda)
            pagas.append(jugador.tomar(*celda))
        fotos[anillo]['paga_celda'] = sum(pagas) / len(pagas)
    return fotos


def _por_fuerza(maquinas):
    """Los índices de las máquinas, de la que antes entra a la que menos."""
    fuerza = {one['key']: one['fuerza'] for one in MURALLA['automatas']}
    return sorted(
        range(len(maquinas)),
        key=lambda i: (-fuerza[maquinas[i]['chasis']], -niveles(maquinas[i]), i))


def _automata(i, maquina):
    """Como lo manda el servidor al empezar una partida."""
    chasis = maquina['chasis']
    return {
        'id': i + 1, 'soldier': i + 1, 'chasis': chasis, 'nombre': NOMBRES[chasis], 'nivel': 1,
        **muralla.estadisticas(chasis, maquina['modulos'], reglas=MURALLA)}


def escuadra(foto):
    """Los autómatas con los que entra en una conquista."""
    maquinas = foto['maquinas']
    elegidos = sorted(_por_fuerza(maquinas)[:MURALLA['escuadra']])
    return [_automata(i, maquinas[i]) for i in elegidos]


def cuadrilla_a_pie(foto, escolta=saqueo.ESCOLTA):
    """Con quién va a un saqueo o a un nido: el primer Trípode y `escolta` más."""
    maquinas = foto['maquinas']
    lider = next(i for i, one in enumerate(maquinas) if one['chasis'] == saqueo.LIDER)
    resto = [i for i in _por_fuerza(maquinas) if i != lider][:escolta]
    return [_automata(i, maquinas[i]) for i in [lider, *resto]]
