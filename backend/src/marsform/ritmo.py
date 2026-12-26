"""El ritmo: cuánto espera el jugador que juega seguido, y por qué (`docs/diseno.md` §9).

Es el jugador conectado del simulador, con las mismas decisiones en el mismo orden, pero que actúa
**en cuanto puede**: el reloj no da pasos de más de `PASO` segundos y para justo cuando se junta el
dinero o descansa la faena. Las cifras y lo que significan, en `docs/ritmo.md`; se vuelven a sacar
con `manage.py simular --ritmo`.

### Tres lecturas de «esperar»

* `pulsar`: no hay **nada que pulsar**. Es la medida de siempre del simulador
  (`Partida.espera_de_decision`): vale cualquier obra que las reglas dejen empezar, aunque sea
  una placa solar que sobra.
* `util`: el jugador simulado **no hace nada**: no hay nada que le sirva a la colonia. Es el rato
  entre una decisión suya y la siguiente.
* `sin_faena`: lo mismo sin contar la faena, que es un toque cada media hora.

Cada espera es un rato seguido y cuenta en el tramo en el que **empieza**, entera.
"""

from collections import Counter
from dataclasses import dataclass
from statistics import median

from django.conf import settings

from . import catalogo, simulador, terrain
from .motor import construccion, faena, niebla, obra

#: El paso más largo del reloj, en segundos. Acota lo tarde que se ve una plaza que queda libre.
PASO = 30
#: Hasta qué anillo se juega, y el tope de horas si no se llega.
ANILLOS = 4
HORAS_MINIMAS = 24
HORAS_MAXIMAS = 168

LECTURAS = {
    'pulsar': 'Nada que pulsar',
    'util': 'Nada útil que hacer',
    'sin_faena': 'Nada útil, sin contar la faena',
}

#: Los tramos por horas de partida: `(nombre, desde, hasta)`. El de 0 a 5 h es el del objetivo.
VENTANAS = (('primera hora', 0, 1), ('horas 1–5', 1, 5), ('horas 5–24', 5, 24),
            ('primeras 5 horas', 0, 5))

#: A partir de cuánto una espera es larga (§9): en la primera hora y después.
LARGA_PRIMERA_HORA = 2 * 60
LARGA = 10 * 60


@dataclass
class Foto:
    """Lo que había en marcha cuando empezó una espera."""

    obras: list       # (nombre, nivel, segundos que le quedan)
    cuadrilla_libre: bool
    frentes: list     # (anillo, segundos que le quedan o None si está parada)
    exploradores: list  # segundos que les quedan
    plazas_libres: int
    plazas: int
    reconocidas_libres: int   # celdas de la frontera reconocidas y sin obra
    faena: int        # segundos de descanso, o None si no queda tierra
    monedas: int


@dataclass
class Espera:
    inicio: int
    duracion: int
    foto: Foto
    # Lo que ha pasado justo antes de poder decidir: `[(clase, detalle)]`.
    acaba: list

    @property
    def larga(self):
        return self.duracion > (LARGA_PRIMERA_HORA if self.inicio < 3600 else LARGA)


class PartidaRitmo(simulador.Partida):
    """Una partida del jugador conectado, apuntando las esperas."""

    def __init__(self, semilla, radio, horas=None):
        """Con `horas`, la partida se corta ahí; sin ellas, sigue hasta lo que diga `_basta`."""
        super().__init__(semilla, radio)
        self.corte = horas
        self.nombres = {
            fila['key']: fila['name']
            for fila in catalogo.leer_json(catalogo.DIRECTORIO / catalogo.EDIFICIOS)}
        self.esperas = {lectura: [] for lectura in LECTURAS}
        # Cuándo se ha decidido algo, y si era una faena: `(segundos, es_faena)`.
        self.decisiones = []

    def _actuar(self):
        """Todo lo que la política quiera hacer ahora. Devuelve `(decisiones, faenas)`."""
        compras = self.comprar()
        frentes = len(self.frentes)
        self.abrir_obras()
        salidas = self.resultado.exploraciones
        self.explorar()
        lista_en = self.planeta.faena_lista_en
        self.trabajar()
        return (compras + len(self.frentes) - frentes + self.resultado.exploraciones - salidas,
                int(self.planeta.faena_lista_en != lista_en))

    def _foto(self):
        return Foto(
            obras=[(self.nombres[p.blueprint.key], p.pending_level,
                    construccion.segundos_restantes(p, self.now)) for p in self.obras()],
            cuadrilla_libre=not construccion.sin_cuadrilla(
                self.activas(), self.obras(), self.colonos),
            frentes=[(terrain.cell_ring(f.obra.x, f.obra.y),
                      obra.eta(f.obra, f.brigada(), ajustes=settings)) for f in self.frentes],
            exploradores=[int((v - self.now).total_seconds()) for _, v in self.exploradores],
            plazas_libres=sum(m.slots - m.busy_count for m in self.maquinas),
            plazas=sum(m.slots for m in self.maquinas),
            reconocidas_libres=sum(
                1 for c in self.frontera
                if not niebla.en_la_niebla(*c, reconocidas=self.reconocidas, ajustes=settings)
                and c not in {(f.obra.x, f.obra.y) for f in self.frentes}),
            faena=self._espera_de_faena(),
            monedas=int(self.cartera.money),
        )

    def _avanzar_apuntando(self, segundos):
        """Avanzar el reloj y devolver lo que ha pasado."""
        obras = {(p.x, p.y): (p.blueprint.key, p.pending_level) for p in self.obras()}
        frentes = {(f.obra.x, f.obra.y) for f in self.frentes}
        explorando = len(self.exploradores)
        plazas = sum(m.slots - m.busy_count for m in self.maquinas)
        umbrales = len(self.resultado.umbrales)
        colonos = self.colonos
        descansaba = faena.espera(self.planeta.faena_lista_en, self.now)

        self.avanzar(segundos)

        pasado = []
        ahora = {(p.x, p.y) for p in self.obras()}
        for celda, (plano, nivel) in obras.items():
            if celda not in ahora:
                pasado.append(('obra', f'termina {self.nombres[plano]} n{nivel}'))
        for celda in frentes - {(f.obra.x, f.obra.y) for f in self.frentes}:
            pasado.append(('conquista', f'cae una celda del anillo {terrain.cell_ring(*celda)}'))
        if len(self.exploradores) < explorando:
            pasado.append(('explorador', 'vuelve un explorador'))
        if not pasado and sum(m.slots - m.busy_count for m in self.maquinas) > plazas:
            pasado.append(('plaza', 'una máquina acaba su fase'))
        if len(self.resultado.umbrales) > umbrales:
            pasado.append(('planeta', 'se cruza un umbral'))
        if self.colonos > colonos:
            pasado.append(('colonos', 'llegan colonos'))
        if descansaba and not faena.espera(self.planeta.faena_lista_en, self.now):
            pasado.append(('faena', 'descansa la faena'))
        return pasado

    def jugar_ritmo(self):
        # Desde cuándo se espera en cada lectura: `(inicio, foto)`.
        abiertas = {}
        pasado = []

        def cerrar(lectura):
            if lectura not in abiertas:
                return
            inicio, foto = abiertas.pop(lectura)
            if self._segundos() > inicio:
                self.esperas[lectura].append(Espera(
                    inicio, self._segundos() - inicio, foto,
                    pasado or [('dinero', 'se juntan monedas o reservas')]))

        while self._sigue() and not self._basta():
            if self.espera_de_decision() == 0:
                cerrar('pulsar')
            decisiones, faenas = self._actuar()
            ahora = self._segundos()
            if decisiones or faenas:
                self.decisiones += [(ahora, False)] * decisiones + [(ahora, True)] * faenas
                cerrar('util')
            if decisiones:
                cerrar('sin_faena')
            foto = self._foto()
            for lectura in ('util', 'sin_faena'):
                abiertas.setdefault(lectura, (ahora, foto))
            espera = self.espera_de_decision()
            if espera != 0:
                abiertas.setdefault('pulsar', (ahora, foto))

            siguiente = self.paso()
            esperas = [s for s in (siguiente, espera, self._espera_de_faena()) if s]
            if not esperas:
                break
            pasado = self._avanzar_apuntando(min(PASO, *esperas))

        # Las que siguen abiertas se cortan aquí.
        pasado = [('final', 'se acaba la simulación')]
        for lectura in list(abiertas):
            cerrar(lectura)
        return self

    def _basta(self):
        segundos = self._segundos()
        if self.corte is not None:
            return segundos >= self.corte * 3600
        if segundos >= HORAS_MAXIMAS * 3600:
            return True
        return segundos >= HORAS_MINIMAS * 3600 and min(ANILLOS, self.radio) in self.resultado.anillos


# ── las cifras ────────────────────────────────────────────────────────────


def tramos(partida):
    """Los tramos de una partida: `(nombre, desde, hasta)` en segundos."""
    fin = partida._segundos()
    lista = [(n, a * 3600, b * 3600) for n, a, b in VENTANAS]
    anterior = 0
    for anillo in range(1, min(ANILLOS, partida.radio) + 1):
        hasta = partida.resultado.anillos.get(anillo)
        if hasta is None:
            break
        # Un anillo entero antes que el anterior dura cero.
        lista.append((f'anillo {anillo}', anterior, max(anterior, hasta)))
        anterior = max(anterior, hasta)
    return [(n, a, min(b, fin)) for n, a, b in lista]


def medir(partida):
    """`{tramo: {...}}` de una partida ya jugada."""
    cifras = {}
    for nombre, desde, hasta in tramos(partida):
        horas = (hasta - desde) / 3600
        dentro = [d for d in partida.decisiones if desde <= d[0] < hasta]
        fila = {
            'horas': horas,
            'decisiones_por_hora': len(dentro) / horas if horas else None,
            'sin_faena_por_hora': (
                sum(1 for _, es_faena in dentro if not es_faena) / horas if horas else None),
        }
        for lectura, esperas in partida.esperas.items():
            duraciones = [e.duracion for e in esperas if desde <= e.inicio < hasta]
            fila[lectura] = {
                'mediana': median(duraciones) if duraciones else 0,
                'maxima': max(duraciones, default=0),
            }
        cifras[nombre] = fila
    return cifras


def causas(partida, lectura):
    """Las esperas largas de una lectura, resumidas por lo que las acaba y lo que había.

    Devuelve dos `Counter`: segundos por clase de final y segundos por cada estorbo que había al
    empezar (varios pueden darse a la vez).
    """
    finales, estorbos = Counter(), Counter()
    for espera in partida.esperas[lectura]:
        if not espera.larga:
            continue
        foto = espera.foto
        finales[espera.acaba[0][0]] += espera.duracion
        estorbos['total'] += espera.duracion
        for nombre, hay in (
                ('cuadrilla', not foto.cuadrilla_libre),
                ('plazas', foto.plazas_libres == 0),
                ('explorando', bool(foto.exploradores)),
                ('niebla', foto.reconocidas_libres == 0),
                ('faena', foto.faena != 0)):
            if hay:
                estorbos[nombre] += espera.duracion
    return finales, estorbos


def jugar(semillas, radio, horas=None):
    return [PartidaRitmo(semilla, radio, horas).jugar_ritmo() for semilla in semillas]


def resumir(partidas):
    """El resumen de varias partidas: en cada tramo, la mediana entre ellas y la peor espera."""
    medidas = [medir(p) for p in partidas]
    nombres = max((list(m) for m in medidas), key=len)
    resumen = {'partidas': len(partidas), 'semillas': [p.semilla for p in partidas], 'tramos': {}}
    for nombre in nombres:
        filas = [m[nombre] for m in medidas if nombre in m]
        horas = [f['horas'] for f in filas]
        tramo = {'partidas': len(filas), 'horas': median(horas)}
        for clave in ('decisiones_por_hora', 'sin_faena_por_hora'):
            valores = [f[clave] for f in filas if f[clave] is not None]
            tramo[clave] = median(valores) if valores else None
        for lectura in LECTURAS:
            tramo[lectura] = {
                'mediana': median(f[lectura]['mediana'] for f in filas),
                'maxima': median(f[lectura]['maxima'] for f in filas),
                'peor': max(f[lectura]['maxima'] for f in filas),
            }
        resumen['tramos'][nombre] = tramo
    resumen['causas'] = {}
    for lectura in LECTURAS:
        finales, estorbos = Counter(), Counter()
        for partida in partidas:
            f, e = causas(partida, lectura)
            finales += f
            estorbos += e
        total = estorbos.pop('total', 0)
        resumen['causas'][lectura] = {
            'horas_en_esperas_largas': total / 3600 / len(partidas),
            'la_acaba': {k: 100 * v / total for k, v in finales.most_common()},
            'habia': {k: 100 * v / total for k, v in estorbos.most_common()},
        }
    return resumen


# ── en Markdown ───────────────────────────────────────────────────────────


def duracion(segundos):
    if segundos is None:
        return '—'
    if segundos < 60:
        return f'{segundos:.0f} s'
    if segundos < 3600:
        return f'{segundos / 60:.0f} min'
    return f'{segundos / 3600:.1f} h'


def _tabla(cabecera, filas):
    lineas = ['| ' + ' | '.join(cabecera) + ' |', '|' + ' --- |' * len(cabecera)]
    lineas += ['| ' + ' | '.join(str(c) for c in fila) + ' |' for fila in filas]
    return '\n'.join(lineas)


def texto(resumen):
    partes = [f'{resumen["partidas"]} partidas, semillas {resumen["semillas"][0]} a '
              f'{resumen["semillas"][-1]}. Cada celda es «mediana / más larga (peor semilla)».']
    partes.append(_tabla(
        ['tramo', 'dura', *LECTURAS.values(), 'decisiones/h (sin faena)'],
        [[nombre, duracion(t['horas'] * 3600),
          *(f'{duracion(t[lec]["mediana"])} / {duracion(t[lec]["maxima"])} '
            f'({duracion(t[lec]["peor"])})' for lec in LECTURAS),
          '—' if t['decisiones_por_hora'] is None else
          f'{t["decisiones_por_hora"]:.0f} ({t["sin_faena_por_hora"]:.0f})']
         for nombre, t in resumen['tramos'].items()]))
    for lectura, datos in resumen['causas'].items():
        partes.append(
            f'**{LECTURAS[lectura]}** — esperas largas: '
            f'{datos["horas_en_esperas_largas"]:.1f} h por partida. '
            'La acaba: ' + ', '.join(f'{k} {v:.0f} %' for k, v in datos['la_acaba'].items())
            + '. Al empezar había: '
            + ', '.join(f'{k} {v:.0f} %' for k, v in datos['habia'].items()) + '.')
    return '\n\n'.join(partes)


def _en_marcha(foto):
    partes = [f'{n} n{nivel} ({duracion(q)})' for n, nivel, q in foto.obras]
    if foto.cuadrilla_libre:
        partes.append('cuadrilla libre')
    if foto.frentes:
        partes.append('conquistas ' + ', '.join(
            f'r{a} ({"parada" if q is None else duracion(q)})' for a, q in foto.frentes))
    if foto.exploradores:
        partes.append('explorando ' + ', '.join(duracion(q) for q in foto.exploradores))
    partes.append(f'plazas {foto.plazas_libres}/{foto.plazas}')
    partes.append(f'reconocidas libres {foto.reconocidas_libres}')
    partes.append(
        'sin tierra para faena' if foto.faena is None else f'faena {duracion(foto.faena)}')
    partes.append(f'{foto.monedas} monedas')
    return '; '.join(partes)


def detalle(partida, lectura, horas=HORAS_MINIMAS):
    """Las esperas largas de una partida que empiezan antes de `horas`, una por fila."""
    return _tabla(
        ['empieza', 'dura', 'en marcha al empezar', 'la acaba'],
        [[f'{e.inicio / 3600:.2f} h', duracion(e.duracion), _en_marcha(e.foto),
          ', '.join(dict.fromkeys(d for _, d in e.acaba))]
         for e in partida.esperas[lectura] if e.larga and e.inicio < horas * 3600])
