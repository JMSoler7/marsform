"""El simulador: una partida entera en memoria, jugada sobre el motor.

Ver `docs/diseno.md` §10. Aquí hay una
colonia con su semilla, sus parcelas y sus máquinas, y el reloj avanza llamando a las
reglas de `motor/`. Lo único que se decide aquí es **qué hace el jugador**; el resto es cargar,
cobrar y guardar, que en el juego hacen las vistas.

### El jugador

Hay dos políticas, y las dos deciden lo mismo y en el mismo orden; cambia **cuándo** pueden hacerlo.
La de siempre está conectada todo el rato: sostiene el caudal, sube talleres mientras la próxima
partida no esté clara y juega la conquista de la celda más cercana. Las monedas salen solo de las
celdas: los saqueos no se simulan.

### La conquista

Cada celda es una partida (`docs/diseno.md` §18). El jugador entra con todos sus autómatas libres,
de una en una, y el reloj corre lo que dura; mientras, no compra nada. Cómo acaba lo dice la tabla
medida con la IA (`calibracion.py`), y sale de un azar propio de la semilla, la celda y el intento.
Perdida, la celda guarda lo levantado, que mejora el siguiente intento, y los caídos quedan
averiados. Juega la celda más cercana que dé al menos `GANA_BASTA` de ganar y, si no hay ninguna, la
más probable. Sube talleres mientras la próxima no llegue a `GANA_TRANQUILO`.

### Las reservas

Si la subida de algún taller pide
una reserva que no le llega, pone una
perforadora sobre un yacimiento de esa clase (una por clase); y si pide más de lo que cabe, otra
nave de acopio. No las busca de antemano. Lo que no perfora lo pone, mientras puede, fuera de los
yacimientos.

De cada partida se apunta lo que hay de cada reserva al cumplirse las `MARCAS_RESERVAS`, antes de
que el jugador gaste nada a esa hora. Una partida que acaba antes de una marca no la tiene.

### La población

Lo primero, levanta módulos de vivienda, uno cada vez, en cuanto puede pagar el siguiente
(cada uno cuesta más). La gente llega al terminarse, con las reglas de `motor/poblacion.py`; de cada
partida se apunta cuándo llega el primer colono y cuántos hay al acabar. Los colonos forman mecánicos, que
acortan las averías.

### Cuánto dura

La partida acaba al tomar todo el mapa, o cuando no queda nada que hacer. Con `dias` no
acaba antes de ese día: el reloj sigue y el jugador hace lo que pueda.

### El jugador por sesiones

Con `cada`, el jugador solo aparece cada tantas horas, empezando por el aterrizaje: compra, juega
partidas durante `MINUTOS_DE_SESION` y se va (`docs/diseno.md` §9). Entre sesiones el reloj sigue
—terminan las construcciones y sacan las perforadoras, como en el juego—, pero no se decide nada.
En vez del rato sin decisiones se cuentan las sesiones, y en cuántas de ellas no
había nada que decidir al llegar. También en cuántas se llega con alguna reserva en el
techo, mirado antes de comprar, y cuándo se llena un almacén por primera vez (con el margen de un
paso del reloj).

La partida se atasca si en una sesión no empieza nada, no queda nada en marcha y esperar no lo
arregla: ahorrar de una sesión a otra no es estar atascado.

### El rato sin decisiones (jugador conectado)

El tiempo en el que el jugador **no puede** levantar ni subir nada, ni jugar una partida, mirado con las reglas del motor y no con lo que decide el jugador simulado: un
almacén que nunca compraría también es una decisión. Jugar una
partida no es rato sin decisiones.

### Anillo a anillo

De los `ANILLOS_MEDIDOS` primeros anillos se apunta además su **tramo** (`Tramo`): desde que se
completa el anterior (o desde el aterrizaje) hasta que se completa él. Los tramos van seguidos, sin
huecos: lo que se tome de fuera mientras tanto cuenta como celda tomada, y si un anillo queda entero
antes que el anterior, su tramo dura cero. De cada uno se apunta lo que dura, el rato más largo sin
tomar ninguna celda y, según la política, el tramo más largo sin decisiones (recortado a los bordes
del tramo) o las sesiones que caen dentro y cuántas no tenían nada que decidir. Una sesión que
coincide con el paso en el que se cierra un tramo ya es del siguiente. Un anillo sin completar no
tiene tramo.

### Lo que no se simula

* **Las cocheras**: el jugador no las construye, así que sus autómatas van sin mejoras.
* **La IA que calibra es sencilla**: quien juega de verdad gana más.
* **Los saqueos**, ni el tope de las perforadoras desde la última partida
  (`saqueo.tope_de_perforadoras`).
"""

from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from decimal import ROUND_UP, Decimal
from random import Random
from statistics import median
from types import SimpleNamespace

from django.conf import settings

from . import bootstrap, calibracion, catalogo, support, terrain
from .models import Player
from .motor import (construccion, economia, muralla, planeta, planos, poblacion,
                    reservas, talleres, toma, zonas)

ZERO = Decimal('0')

#: La hora a la que empieza toda partida. Fija, para que el resultado no dependa del reloj real.
INICIO = datetime(2027, 1, 1, tzinfo=timezone.utc)

#: El paso más largo del reloj, en segundos.
PASO_MAXIMO = 600
# Lo que dura una incursión, contada de juego.
SEGUNDOS_DE_INCURSION = 150

#: Los planos de las reservas: el que las saca y el que les sube el techo.
PERFORADORA = 'perforadora'
ACOPIO = 'acopio'

#: La probabilidad de ganar con la que el jugador se atreve, y con la que deja de subir talleres.
GANA_BASTA = 0.6
GANA_TRANQUILO = 0.9

#: Lo que dura una sesión de juego del que vuelve cada tantas horas, en minutos.
MINUTOS_DE_SESION = 30

#: De cuántos anillos, contando desde la muralla, se mide el tramo. Ver `Tramo`.
ANILLOS_MEDIDOS = 3

#: Las horas de partida a las que se apunta lo que hay de cada reserva.
MARCAS_RESERVAS = (24, 72, 168)


@dataclass
class Parcela:
    """Una celda de la colonia, con lo que el motor le pide."""

    x: int
    y: int
    blueprint: planos.Plano = None
    level: int = 0
    pending_level: int = 0
    ready_at: datetime = None
    obra_segundos: int = 0
    attached_to: object = None
    attached_to_id: int = None
    stored: Decimal = ZERO

    @property
    def blueprint_id(self):
        return None if self.blueprint is None else self.blueprint.key


@dataclass(frozen=True)
class Chasis:
    """Lo que el motor le pide a un chasis."""

    role: str
    reach: str
    cadence: int
    splash: str
    milestones: dict


@dataclass
class Maquina:
    """Un taller y su autómata."""

    pk: int
    soldier_type: Chasis
    parcela: Parcela
    busy_count: int = 0

    @property
    def slots(self):
        """Las plazas que dan los hitos de su chasis al nivel del taller."""
        return talleres.abilities_at(self.soldier_type, self.parcela.level)['slots']


@dataclass
class EnJuego:
    """La partida que se está jugando: cómo va a acabar y cuándo."""

    celda: tuple
    acaba: datetime
    ganada: bool
    # Si se pierde: lo que queda levantado, de 0 (intacta) a 1, y las máquinas caídas.
    avance: float
    caidos: list
    # En una incursión, la zona que despeja (`motor.zonas`); en una conquista, `None`.
    zona: int = None


@dataclass
class Cartera:
    money: Decimal
    last_tick_at: datetime


class Planeta:
    """El estado que pide `motor.reservas`: un valor por reserva, y hasta cuándo está contado."""

    def __init__(self, avanzado_en):
        # El simulador juega solo en Marte.
        self.cuerpo = planeta.MARTE
        self.__dict__.update(dict.fromkeys(reservas.CLASES, ZERO))
        self.avanzado_en = avanzado_en


@dataclass
class Tramo:
    """Lo que se tarda en completar un anillo, desde que se completa el anterior. En segundos."""

    segundos: int
    # El rato más largo sin tomar ninguna celda.
    sin_celda: int
    # Con el jugador conectado, el tramo más largo sin decisiones (`None` por sesiones).
    sin_decisiones: int = None
    # Por sesiones, cuántas ha habido y en cuántas no había nada que decidir (`None` si conectado).
    sesiones: int = None
    sesiones_sin_decision: int = None


@dataclass
class Resultado:
    """Lo que ha pasado en una partida. Los tiempos, en segundos desde el aterrizaje."""

    semilla: int
    radio: int
    incursiones: int = 0
    # Cuándo quedó entero cada anillo, y cuándo se encontró cada chasis.
    anillos: dict = field(default_factory=dict)
    # El tramo de cada uno de los primeros anillos completados: `{anillo: Tramo}`.
    tramos: dict = field(default_factory=dict)
    chasis: dict = field(default_factory=dict)
    # Lo que había de cada reserva en cada marca alcanzada: `{horas: {clase: cantidad}}`.
    reservas: dict = field(default_factory=dict)
    celdas: int = 0
    completada: bool = False
    segundos: int = 0
    # Qué se acabó teniendo en pie: `{plano: [niveles]}`.
    edificios: dict = field(default_factory=dict)
    # El rato sin decisiones: en total, y su tramo seguido más largo.
    sin_decisiones: int = 0
    tramo_sin_decisiones: int = 0
    # Solo con el jugador por sesiones: cada cuántas horas vuelve (`None` si está conectado todo el
    # rato), cuántas sesiones ha habido y en cuántas no había nada que decidir.
    cada: float = None
    sesiones: int = 0
    sesiones_sin_decision: int = 0
    # También solo por sesiones: en cuántas se llegó con alguna reserva en el techo, y cuándo se
    # llenó un almacén por primera vez (`None` si nunca).
    sesiones_almacen_lleno: int = 0
    primer_almacen_lleno: int = None
    # La conquista: cuántas partidas se han jugado, cuántas se han ganado y lo que han durado.
    partidas: int = 0
    ganadas: int = 0
    segundos_jugando: int = 0
    # La población: cuándo llegó el primer colono (`None` si ninguno) y cuántos han llegado, sin la
    # tripulación del aterrizaje.
    primer_colono: int = None
    colonos: int = 0

    @property
    def anillo_atascado(self):
        """El primer anillo sin completar de una partida atascada, o `None`."""
        if self.completada:
            return None
        return next(a for a in range(1, self.radio + 1) if a not in self.anillos)


@dataclass
class Silencios:
    """La cuenta del rato sin decisiones, intervalo a intervalo."""

    total: int = 0
    mas_largo: int = 0
    seguido: int = 0

    def decision(self):
        """Ahora mismo hay algo que decidir: se acaba el tramo."""
        self.seguido = 0

    def pasa(self, duracion, espera):
        """Pasan `duracion` segundos, y la primera decisión llega a los `espera` (o `None`)."""
        sin = duracion if espera is None else min(duracion, espera)
        self.total += sin
        self.seguido += sin
        self.mas_largo = max(self.mas_largo, self.seguido)
        if sin < duracion:
            self.decision()


@dataclass
class TramoEnCurso:
    """La cuenta del tramo que se está jugando."""

    anillo: int = 1
    inicio: int = 0
    ultima_toma: int = 0
    sin_celda: int = 0
    silencios: Silencios = field(default_factory=Silencios)
    sesiones: int = 0
    sesiones_sin_decision: int = 0


class Partida:
    """La colonia simulada."""

    def __init__(self, semilla, radio, cada=None, dias=None):
        self.cada = cada
        # Solo se juega lo que se ha despejado (`motor.niebla`).
        self.mapa = zonas.reparto(semilla, radio)
        self.despejadas = set()
        self.vistas = set(self.mapa.zonas[zonas.CASA].celdas)
        self.hasta = None if dias is None else INICIO + timedelta(days=dias)
        self.semilla = semilla
        self.radio = radio
        self.now = INICIO
        self.planos = planos.leer()
        self.planeta = Planeta(INICIO)
        chasis = {
            fila['key']: Chasis(
                fila['role'], fila['reach'], fila['cadence'], fila['splash'], fila['milestones'])
            for fila in catalogo.leer_json(catalogo.DIRECTORIO / catalogo.CHASIS)
        }
        # Qué chasis monta cada taller.
        self.talleres = {
            fila['key']: chasis[fila['soldier_type']]
            for fila in catalogo.leer_json(catalogo.DIRECTORIO / catalogo.EDIFICIOS)
            if fila['soldier_type']
        }
        self.cartera = Cartera(Player._meta.get_field('money').default, INICIO)
        self.parcelas = {}
        self.maquinas = []
        self.conocidos = []
        self.en_juego = None
        # Lo levantado en las celdas perdidas, y cuántas veces se ha intentado cada una.
        self.avances = {}
        self.intentos = Counter()
        # Las averías: `(máquina, hasta cuándo)`.
        self.averias = []
        # Las celdas libres que tocan la colonia.
        self.frontera = set()
        self.colonos = 0
        self.quedan = {anillo: 8 * anillo for anillo in range(1, radio + 1)}
        self.resultado = Resultado(semilla, radio, cada=cada)
        self.silencios = Silencios()
        self.tramo = TramoEnCurso()
        # Lo que aporta al margen un edificio de cada tipo y nivel.
        self._aportes = {}
        # La defensa de cada celda, que no cambia y se pregunta a cada paso.
        self._defensas = {}
        # Y lo que hay debajo.
        self._yacimientos = {}
        self._cambio()

        x, y = bootstrap.find_landing_cell()
        parcela = self._anexionar(x, y)
        parcela.blueprint = self.planos[bootstrap.STARTING_POST]
        parcela.level = 1
        self._montar(parcela)
        self._cambio()

    # ── la colonia ────────────────────────────────────────────────────────

    def _cambio(self):
        """Algo se ha construido o ha cambiado: olvidar lo calculado sobre las parcelas."""
        self._activas = None
        self._obras = None
        self._margen = None
        self._precios = None
        self._situacion = None

    def activas(self):
        if self._activas is None:
            self._activas = [p for p in self.parcelas.values() if p.level >= 1]
        return self._activas

    def obras(self):
        if self._obras is None:
            self._obras = [p for p in self.parcelas.values() if construccion.en_marcha(p)]
        return self._obras

    def margen(self):
        """El margen de `economia.headroom`, sumado por tipo de edificio y nivel.

        Pedírselo al motor con todas las parcelas crece con el cuadrado de la colonia (cada una
        busca depuradoras a su lado). Aquí no hay ninguna, ni construida ni enterrada, así que
        cada edificio consume y produce lo mismo esté donde esté.
        """
        if self._margen is None:
            margen = economia.headroom(
                [],
                pending=[construccion.consumo_pendiente(p) for p in self.obras()],
                origin_power=settings.GAME_ORIGIN_POWER,
                origin_parts=settings.GAME_ORIGIN_PARTS,
            )
            iguales = {}
            for parcela in self.activas():
                assert parcela.blueprint.key != support.PURIFIER
                clave = (parcela.blueprint.key, parcela.level)
                iguales.setdefault(clave, []).append(parcela)
            for clave, grupo in iguales.items():
                if clave not in self._aportes:
                    self._aportes[clave] = economia.headroom(
                        grupo[:1], origin_power=ZERO, origin_parts=ZERO)
                for recurso, cantidad in self._aportes[clave].items():
                    margen[recurso] += cantidad * len(grupo)
            self._margen = margen
        return self._margen

    def libres(self):
        """Las parcelas en las que se puede levantar algo."""
        return (p for p in self.parcelas.values() if p.blueprint is None)

    def _anexionar(self, x, y):
        parcela = self.parcelas[(x, y)] = Parcela(x, y)
        anillo = terrain.cell_ring(x, y)
        if anillo in self.quedan:
            self.quedan[anillo] -= 1
            if not self.quedan[anillo]:
                self.resultado.anillos[anillo] = self._segundos()
        self._apuntar_toma()
        self.frontera.discard((x, y))
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                celda = (x + dx, y + dy)
                if (celda != tuple(settings.GAME_ORIGIN) and celda not in self.parcelas
                        and terrain.cell_ring(*celda) <= self.radio):
                    self.frontera.add(celda)
        return parcela

    def _apuntar_toma(self):
        """Se ha tomado una celda: cerrar los tramos de los anillos que hayan quedado enteros."""
        tramo, ahora = self.tramo, self._segundos()
        tramo.sin_celda = max(tramo.sin_celda, ahora - tramo.ultima_toma)
        tramo.ultima_toma = ahora
        while (tramo.anillo <= min(self.radio, ANILLOS_MEDIDOS)
               and tramo.anillo in self.resultado.anillos):
            conectado = self.cada is None
            self.resultado.tramos[tramo.anillo] = Tramo(
                segundos=ahora - tramo.inicio,
                sin_celda=tramo.sin_celda,
                sin_decisiones=tramo.silencios.mas_largo if conectado else None,
                sesiones=None if conectado else tramo.sesiones,
                sesiones_sin_decision=None if conectado else tramo.sesiones_sin_decision)
            tramo = self.tramo = TramoEnCurso(tramo.anillo + 1, ahora, ahora)

    def _montar(self, parcela):
        chasis = self.talleres[parcela.blueprint.key]
        self.maquinas.append(Maquina(len(self.maquinas) + 1, chasis, parcela))
        self.conocidos.append(parcela.blueprint.key)

    def _segundos(self):
        return int((self.now - INICIO).total_seconds())

    def objetivos(self):
        """La frontera, de lo más cercano y blando a lo más lejano y duro."""
        return sorted(
            (c for c in self.frontera if c in self.vistas),
            key=lambda c: (terrain.cell_ring(*c), self.defensa(*c), c))

    def nido(self):
        """La zona en la que toca hacer incursión, o `None`: la más cercana a tiro."""
        cubiertas = self.despejadas | {
            i for i, zona in enumerate(self.mapa.zonas) if zona.celdas <= self.vistas}
        tiro = zonas.a_tiro(self.mapa, despejadas=cubiertas, conocidas=self.vistas)
        return min(tiro, key=lambda i: (zonas.anillo(*self.mapa.zonas[i].nido), i), default=None)

    def defensa(self, x, y):
        if (x, y) not in self._defensas:
            self._defensas[(x, y)] = terrain.cell_defence(x, y)
        return self._defensas[(x, y)]

    # ── sostener el caudal ────────────────────────────────────────────────

    def yacimiento(self, parcela):
        celda = (parcela.x, parcela.y)
        if celda not in self._yacimientos:
            self._yacimientos[celda] = terrain.yacimiento(*celda, self.semilla, self.planeta.cuerpo)
        return self._yacimientos[celda]

    def _solar_para(self, plano, clase=None):
        """La celda libre donde iría este plano, o `None`.

        Una perforadora va sobre un yacimiento (de `clase`, si se dice); lo demás los deja libres
        mientras quede otro sitio.
        """
        if plano.extrae_por_hora:
            return next(
                (p for p in self.libres()
                 if self.yacimiento(p) is not None and clase in (None, self.yacimiento(p))), None)
        return next(
            (p for p in self.libres() if self.yacimiento(p) is None), next(self.libres(), None))

    def _existencias(self):
        return {clase: getattr(self.planeta, clase) for clase in reservas.CLASES}

    def situacion(self):
        """El techo y lo que se extrae por hora. Ver `reservas.situacion`."""
        if self._situacion is None:
            self._situacion = reservas.situacion(
                [p for p in self.parcelas.values() if p.blueprint is not None], self.now,
                semilla=self.semilla, origin_power=settings.GAME_ORIGIN_POWER,
                origin_parts=settings.GAME_ORIGIN_PARTS)
        return self._situacion

    def _levantar(self, plano, vistos=(), clase=None):
        """Levantar este plano en una celda libre. Devuelve si se ha empezado algo.

        Si no se sostiene, se empieza por lo que le falta.
        """
        parcela = self._solar_para(plano, clase)
        if parcela is None or construccion.puede_levantar(
                parcela, plano, activas=self.activas(), obras=self.obras(),
                sabe=self._sabe(plano), yacimiento=self.yacimiento(parcela)):
            return False
        precio = construccion.precio_de_levantar(
            plano, monedas=self.cartera.money, margen=self.margen(),
            existencias=self._existencias(), ya_hay=self._modulos())
        if isinstance(precio, construccion.Rechazo):
            if precio.motivo == construccion.SIN_CAUDAL:
                return self._sostener(precio.faltas, vistos)
            return False
        self._pagar(precio)
        construccion.levantar(parcela, plano, now=self.now)
        self._cambio()
        return True

    def _subir(self, parcela, vistos=()):
        """Subir un nivel. Devuelve si se ha empezado algo."""
        if construccion.puede_subir(parcela):
            return False
        precio = construccion.precio_de_subir(
            parcela, monedas=self.cartera.money, margen=self.margen(),
            existencias=self._existencias())
        if isinstance(precio, construccion.Rechazo):
            if precio.motivo == construccion.SIN_CAUDAL:
                return self._sostener(precio.faltas, vistos)
            return False
        self._pagar(precio)
        construccion.subir(parcela)
        self._cambio()
        return True

    def _sostener(self, faltas, vistos):
        """Más producción de lo que falta: otra fuente o, sin sitio, subir una."""
        for recurso in sorted(faltas):
            if recurso in vistos:
                continue
            fuente = next(
                (p for p in self.planos.values() if p.produces == recurso), None)
            if fuente is None or not self._sabe(fuente):
                continue
            camino = (*vistos, recurso)
            if next(self.libres(), None) is not None:
                if self._levantar(fuente, camino):
                    return True
                continue
            subibles = sorted(
                (p for p in self.activas()
                 if p.blueprint.key == fuente.key and p.level < fuente.max_level),
                key=lambda p: (p.level, p.x, p.y))
            if subibles and self._subir(subibles[0], camino):
                return True
        return False

    def _sabe(self, plano):
        return talleres.sabe(plano, self.conocidos, ajustes=settings)

    # ── el jugador ────────────────────────────────────────────────────────

    def _pagar(self, precio):
        self.cartera.money -= Decimal(precio.coste.get(economia.MONEY, 0))
        for clase in reservas.CLASES:
            setattr(self.planeta, clase,
                    getattr(self.planeta, clase) - Decimal(precio.coste.get(clase, 0)))

    def _extraer(self):
        """Poner lo que haga falta para pagar las subidas de taller que piden reservas."""
        return self._abastecer([
            m.parcela.blueprint.cost_at(m.parcela.level) for m in self.maquinas
            if m.parcela.level < m.parcela.blueprint.max_level])

    def _abastecer(self, pedidos):
        """Poner una perforadora o una nave de acopio para poder pagar estos costes. Devuelve si se
        ha empezado algo."""
        faltan = {
            clase for coste in pedidos
            for clase in construccion.reservas_que_faltan(coste, self._existencias())}
        if not faltan:
            return False
        perforadas = {
            self.yacimiento(p) for p in self.parcelas.values()
            if p.blueprint is not None and p.blueprint.key == PERFORADORA}
        for clase in sorted(faltan - perforadas):
            if self._levantar(self.planos[PERFORADORA], clase=clase):
                return True
        techo, _ = self.situacion()
        no_cabe = any(
            coste.get(clase, 0) > techo for coste in pedidos for clase in reservas.CLASES)
        ampliando = any(p.blueprint.key == ACOPIO for p in self.obras())
        return no_cabe and not ampliando and self._levantar(self.planos[ACOPIO])

    def _cuellos(self):
        """Los talleres a subir antes que nada, del más barato al más caro: ninguno si la próxima
        partida ya está clara."""
        celda, gana = self._objetivo()
        if celda is None or gana >= GANA_TRANQUILO:
            return []
        subibles = [
            m.parcela for m in self.maquinas
            if m.parcela.level < m.parcela.blueprint.max_level]
        return sorted(
            subibles,
            key=lambda p: (p.blueprint.cost_at(p.level)[economia.MONEY], p.x, p.y))

    # ── la población ──────────────────────────────────────────────────────

    def _modulos(self):
        # `altas` cuenta los que están en pie y los que están en obra.
        return len(poblacion.altas(self.parcelas.values()))

    def _alojar(self):
        """Levantar otro módulo, uno cada vez, si llega para pagarlo. Devuelve si lo ha empezado."""
        if any(p.blueprint.key == poblacion.VIVIENDA for p in self.obras()):
            return False
        return self._levantar(self.planos[poblacion.VIVIENDA])

    def _comprar_una(self):
        """Una compra, por orden: alojar, las reservas y el cuello de botella."""
        if self._alojar() or self._extraer():
            return True
        for parcela in self._cuellos():
            if self.cartera.money >= parcela.blueprint.cost_at(parcela.level)[economia.MONEY]:
                if self._subir(parcela):
                    return True
        return False

    def comprar(self):
        """Comprar todo lo que la política quiera. Devuelve cuántas compras han sido."""
        compras = 0
        while self._comprar_una():
            compras += 1
        return compras

    def _libres_para_jugar(self):
        """Una máquina por plaza libre."""
        return [m for m in self.maquinas for _ in range(max(0, m.slots - m.busy_count))]

    def _escuadra(self):
        """Las que entran en una partida de la muralla: las libres, hasta el tope."""
        libres = self._libres_para_jugar()
        return [libres[i] for i in muralla.proponer(
            [None] * len(libres), None, reglas=catalogo.MURALLA)]

    def _avance(self, x, y):
        return self.avances.get((x, y), 0.0)

    def pronostico(self, x, y, brigada):
        """La probabilidad de ganar (x, y) con estas máquinas y el `Pronostico` medido. Lo que ya
        está levantado sube la probabilidad en proporción."""
        medido = calibracion.pronostico(
            terrain.cell_ring(x, y), nido=terrain.is_boss(x, y),
            guardia=terrain.is_guarded(x, y, self.semilla), maquinas=len(brigada),
            nivel=sum(m.parcela.level for m in brigada) / len(brigada))
        return medido.gana + (1 - medido.gana) * self._avance(x, y), medido

    def _objetivo(self):
        """La celda que toca jugar y su probabilidad, o `(None, 0)`. Con las máquinas libres."""
        brigada = self._escuadra()
        if not brigada:
            return None, 0
        mejor, probabilidad = None, -1
        for x, y in self.objetivos():
            gana, _ = self.pronostico(x, y, brigada)
            if gana >= GANA_BASTA:
                return (x, y), gana
            if gana > probabilidad:
                mejor, probabilidad = (x, y), gana
        return mejor, max(0, probabilidad)

    def empezar_partida(self):
        """Entrar a jugar la celda que toca. Devuelve si se ha empezado."""
        if self.en_juego is not None:
            return False
        celda, _ = self._objetivo()
        if celda is None:
            return self._empezar_incursion()
        brigada = self._escuadra()
        gana, medido = self.pronostico(*celda, brigada)
        self.intentos[celda] += 1
        azar = Random(f'{self.semilla}:{celda}:{self.intentos[celda]}')
        ganada = azar.random() < gana
        avance = self._avance(*celda)
        iniciales = muralla.alturas_de([], reglas=catalogo.MURALLA)
        base = sum(iniciales) / len(iniciales)
        caidos = []
        if ganada:
            segundos = medido.segundos_ganada or medido.segundos_perdida
            segundos *= 1 - avance / 2
        else:
            segundos = medido.segundos_perdida or medido.segundos_ganada
            levantado = max(0.0, (medido.muro_perdida - base) / (1 - base))
            avance = min(0.9, avance + (1 - avance) * levantado / 2)
            caidos = azar.sample(brigada, min(len(brigada), round(medido.caidos_perdida)))
        segundos = max(1, int(segundos))
        self.en_juego = EnJuego(
            celda, self.now + timedelta(seconds=segundos), ganada, avance, caidos)
        self.resultado.partidas += 1
        self.resultado.segundos_jugando += segundos
        return True

    def _empezar_incursion(self):
        """Sin celda que jugar, se despeja: la incursión se da por ganada."""
        zona = self.nido() if self._libres_para_jugar() else None
        if zona is None:
            return False
        self.en_juego = EnJuego(
            self.mapa.zonas[zona].nido, self.now + timedelta(seconds=SEGUNDOS_DE_INCURSION), True,
            0.0, [], zona)
        self.resultado.incursiones += 1
        self.resultado.segundos_jugando += SEGUNDOS_DE_INCURSION
        return True

    def _acabar_partida(self):
        juego, self.en_juego = self.en_juego, None
        if juego.zona is not None:
            self.despejadas.add(juego.zona)
            self.vistas |= self.mapa.zonas[juego.zona].celdas
            self._cambio()
            return
        if juego.ganada:
            self.resultado.ganadas += 1
            self.avances.pop(juego.celda, None)
            self._tomar(*juego.celda)
            return
        self.avances[juego.celda] = juego.avance
        hasta = self.now + timedelta(seconds=muralla.segundos_de_averia(
            terrain.cell_ring(*juego.celda), reglas=catalogo.MURALLA,
            factor=support.factor_averias(self.activas(), self.colonos)))
        for maquina in juego.caidos:
            maquina.busy_count += 1
            self.averias.append((maquina, hasta))

    def _reparar(self):
        for averia in list(self.averias):
            maquina, hasta = averia
            if hasta <= self.now:
                maquina.busy_count -= 1
                self.averias.remove(averia)

    # ── lo que el jugador puede decidir ───────────────────────────────────

    def espera_de_decision(self):
        """Segundos hasta que el jugador puede levantar, subir o jugar algo.

        Cero si ya puede. `None` si esperando no basta: hace falta que termine una obra o una avería. Entre dos
        pasos del reloj solo cambian las reservas, así que la espera es la de juntar lo que cuesta lo
        que antes se pueda pagar de lo que no tiene otro impedimento.
        """
        if self._precios is None:
            self._precios = self._precios_posibles()
        esperas = []
        for coste in self._precios:
            espera = self._espera_de(coste)
            if espera == 0:
                return 0
            if espera is not None:
                esperas.append(espera)
        if self._puede_jugar():
            return 0
        return min(esperas, default=None)

    def _espera_de(self, coste):
        """Segundos hasta juntar este precio, o `None` si esperando no se junta."""
        segundos = ZERO
        # Las monedas no entran solas.
        if Decimal(coste.get(economia.MONEY, 0)) > self.cartera.money:
            return None
        for clase, falta in construccion.reservas_que_faltan(coste, self._existencias()).items():
            techo, por_hora = self.situacion()
            if coste[clase] > techo or not por_hora[clase]:
                return None
            segundos = max(segundos, falta * 3600 / por_hora[clase])
        return int(segundos.to_integral_value(rounding=ROUND_UP))

    def _puede_jugar(self):
        return (self.en_juego is None and any(m.slots > m.busy_count for m in self.maquinas)
                and bool(self.objetivos() or self.nido() is not None))

    def _precios_posibles(self):
        """Los precios de lo que se podría levantar o subir teniendo con qué pagarlo."""
        activas, obras = self.activas(), self.obras()
        # Sin límite de dinero ni de reservas: aquí solo interesa si las demás reglas dejan.
        sobrado = Decimal('Infinity')
        de_sobra = dict.fromkeys(reservas.CLASES, sobrado)
        precios = []

        # Para las reglas, todas las celdas libres son iguales, y también todos los edificios del
        # mismo tipo y nivel: basta con preguntar por uno. La cochera queda fuera: además tiene
        # que tocar un taller, y el jugador no las construye.
        # La perforadora es la excepción: pide una libre con yacimiento.
        for plano in self.planos.values():
            libre = self._solar_para(plano)
            if libre is None or plano.key == support.GARAGE or construccion.puede_levantar(
                    libre, plano, activas=activas, obras=obras, sabe=self._sabe(plano),
                    yacimiento=self.yacimiento(libre)):
                continue
            precios.append(construccion.precio_de_levantar(
                plano, monedas=sobrado, margen=self.margen(), existencias=de_sobra,
                ya_hay=self._modulos()))

        iguales = {
            (p.blueprint.key, p.level): p for p in activas if not construccion.en_marcha(p)}
        for parcela in iguales.values():
            if not construccion.puede_subir(parcela):
                precios.append(construccion.precio_de_subir(
                    parcela, monedas=sobrado, margen=self.margen(), existencias=de_sobra))

        return [p.coste for p in precios if isinstance(p, construccion.Precio)]

    # ── el reloj ──────────────────────────────────────────────────────────

    def _tomar(self, x, y):
        clave = terrain.cache_key(x, y, self.semilla)
        premio = toma.tomar(
            terrain.cell_defence(x, y),
            anillo=terrain.cell_ring(x, y),
            jefe=terrain.is_boss(x, y),
            hay_cofre=terrain.has_chest(x, y, self.semilla),
            enterrado=None if clave is None else toma.Enterrado(clave, clave in self.talleres),
            conocidos=self.conocidos,
            ajustes=settings,
        )
        parcela = self._anexionar(x, y)
        self.cartera.money += premio.botin + premio.cofre
        if premio.levanta:
            parcela.blueprint = self.planos[clave]
            parcela.level = 1
            if premio.aprende:
                self._montar(parcela)
                self.resultado.chasis[clave] = self._segundos()
        self._cambio()

    def paso(self):
        """Cuántos segundos faltan para lo siguiente que pasa, o `None` si no va a pasar nada."""
        esperas = [construccion.segundos_restantes(p, self.now) for p in self.obras()]
        esperas += [int((hasta - self.now).total_seconds()) for _, hasta in self.averias]
        if self.en_juego is not None:
            esperas.append(int((self.en_juego.acaba - self.now).total_seconds()))
        if not esperas:
            return None
        return max(1, min(PASO_MAXIMO, *esperas))

    def avanzar(self, segundos):
        """Poner la colonia al día, en el mismo orden que el juego: obras y conquista."""
        antes = self.now
        self.now += timedelta(seconds=segundos)
        # Antes de cerrar las obras: el motor parte el intervalo donde termina cada una.
        self._avanzar_reservas()
        self._avanzar_poblacion(antes)
        for parcela in list(self.obras()):
            if parcela.ready_at <= self.now:
                construccion.terminar(parcela)
                self._cambio()

        self._reparar()
        if self.en_juego is not None and self.en_juego.acaba <= self.now:
            self._acabar_partida()

        self.cartera.last_tick_at = self.now
        if self.cada is not None:
            if self.resultado.primer_almacen_lleno is None and self._almacen_lleno():
                self.resultado.primer_almacen_lleno = self._segundos()

    def _avanzar_poblacion(self, antes):
        despues = poblacion.avanzar(
            self.colonos, antes, self.now, altas=poblacion.altas(self.parcelas.values()))
        self.colonos = despues.colonos
        if despues.llegadas and self.resultado.primer_colono is None:
            self.resultado.primer_colono = int(
                (despues.llegadas[0].cuando - INICIO).total_seconds())

    def _avanzar_reservas(self):
        parcelas = [p for p in self.parcelas.values() if p.blueprint is not None]
        self._apuntar_reservas(parcelas)
        reservas.avanzar(
            self.planeta, parcelas, self.planeta.avanzado_en, self.now, semilla=self.semilla,
            cuerpo=self.planeta.cuerpo,
            origin_power=settings.GAME_ORIGIN_POWER, origin_parts=settings.GAME_ORIGIN_PARTS)
        self.planeta.avanzado_en = self.now

    def _apuntar_reservas(self, parcelas):
        """Apuntar las reservas de las marcas que caen en el paso que se está dando.

        Se calculan sobre una copia: partir el paso en la marca cambiaría la partida.
        """
        for horas in MARCAS_RESERVAS:
            marca = INICIO + timedelta(hours=horas)
            if not self.planeta.avanzado_en < marca <= self.now:
                continue
            copia = SimpleNamespace(**self._existencias())
            reservas.avanzar(
                copia, parcelas, self.planeta.avanzado_en, marca, semilla=self.semilla,
                cuerpo=self.planeta.cuerpo,
                origin_power=settings.GAME_ORIGIN_POWER, origin_parts=settings.GAME_ORIGIN_PARTS)
            self.resultado.reservas[horas] = {
                clase: float(getattr(copia, clase)) for clase in reservas.CLASES}

    def _almacen_lleno(self):
        """Si alguna reserva está en el techo."""
        techo, _ = self.situacion()
        return any(cantidad >= techo for cantidad in self._existencias().values())

    # ── las dos políticas ─────────────────────────────────────────────────

    def _entera(self):
        return len(self.parcelas) == (2 * self.radio + 1) ** 2 - 1

    def _por_delante(self):
        """Si todavía no ha llegado el día hasta el que hay que jugar."""
        return self.hasta is not None and self.now < self.hasta

    def _sigue(self):
        return not self._entera() or self._por_delante()

    def _jugar_conectado(self):
        while self._sigue():
            # Se mira antes de que el jugador gaste: si algo se podía, el tramo se corta.
            if self.espera_de_decision() == 0:
                self.silencios.decision()
                self.tramo.silencios.decision()
            self.comprar()
            if self.empezar_partida():
                self.silencios.decision()
                self.tramo.silencios.decision()
                self._correr_hasta(self.en_juego.acaba)
                continue
            segundos = self.paso()
            if segundos is None:
                if not self._por_delante():
                    break
                segundos = PASO_MAXIMO
            espera = self.espera_de_decision()
            self.silencios.pasa(segundos, espera)
            # Antes de avanzar: si el paso cierra el tramo, este rato todavía es suyo.
            self.tramo.silencios.pasa(segundos, espera)
            self.avanzar(segundos)

    def _jugar_por_sesiones(self):
        intervalo = timedelta(seconds=round(self.cada * 3600))
        sesion = self.now
        while self._sigue():
            self.resultado.sesiones += 1
            self.tramo.sesiones += 1
            # Antes de comprar, que es lo que vacía los almacenes.
            if self._almacen_lleno():
                self.resultado.sesiones_almacen_lleno += 1
            if self.espera_de_decision() != 0:
                self.resultado.sesiones_sin_decision += 1
                self.tramo.sesiones_sin_decision += 1
            fin = self.now + timedelta(minutes=MINUTOS_DE_SESION)
            hecho = self.comprar()
            while self.now < fin and self._sigue() and self.empezar_partida():
                hecho += 1
                self._correr_hasta(self.en_juego.acaba)
                hecho += self.comprar()
            if (not hecho and not self._por_delante() and self.paso() is None
                    and self._esperar_no_sirve()):
                break
            sesion += intervalo
            self._correr_hasta(sesion)

    def _correr_hasta(self, hora):
        """Dejar correr el reloj sin jugador, hasta `hora` o hasta que la partida acabe."""
        while self.now < hora and self._sigue():
            queda = int((hora - self.now).total_seconds())
            # Nunca más de un paso, aunque no haya nada en marcha: las perforadoras siguen sacando.
            paso = self.paso()
            self.avanzar(min(PASO_MAXIMO if paso is None else paso, queda))

    def _esperar_no_sirve(self):
        """Sin nada en marcha, si por más sesiones que pasen no se va a poder empezar nada."""
        if self.espera_de_decision() is None:
            return True
        # Mientras entren reservas, esperar puede abrir una compra. Monedas no entran.
        techo, por_hora = self.situacion()
        return not any(
            por_hora[c] and getattr(self.planeta, c) < techo for c in reservas.CLASES)

    def jugar(self):
        """Jugar hasta tomar todas las celdas, o hasta que no quede nada que hacer."""
        if self.cada is None:
            self._jugar_conectado()
        else:
            self._jugar_por_sesiones()

        resultado = self.resultado
        resultado.celdas = len(self.parcelas)
        resultado.completada = self._entera()
        resultado.segundos = self._segundos()
        resultado.colonos = self.colonos
        resultado.sin_decisiones = self.silencios.total
        resultado.tramo_sin_decisiones = self.silencios.mas_largo
        for parcela in sorted(self.activas(), key=lambda p: (p.blueprint.key, p.level)):
            resultado.edificios.setdefault(parcela.blueprint.key, []).append(parcela.level)
        return resultado


def simular(semilla, radio, cada=None, dias=None):
    """Una partida entera. Con los mismos argumentos, el mismo resultado.

    `cada` son las horas entre sesiones; sin él, el jugador está conectado todo el rato. Con `dias`,
    la partida no acaba antes de ese día.
    """
    return Partida(semilla, radio, cada, dias).jugar()


# ── muchas partidas ───────────────────────────────────────────────────────


def _cifras(valores):
    """Mediana, mínimo y máximo, y de cuántas partidas salen."""
    cifras = {'partidas': len(valores), 'mediana': None, 'minimo': None, 'maximo': None}
    if valores:
        cifras.update(
            mediana=round(median(valores), 4),
            minimo=round(min(valores), 4),
            maximo=round(max(valores), 4))
    return cifras


def _resumir_tramos(tramos, cada):
    """Las cifras del tramo de un anillo en varias partidas de la misma política."""
    resumen = {
        'horas': _cifras([t.segundos / 3600 for t in tramos]),
        'horas_sin_tomar_celda': _cifras([t.sin_celda / 3600 for t in tramos]),
    }
    if cada is None:
        resumen['horas_sin_decisiones'] = _cifras([t.sin_decisiones / 3600 for t in tramos])
    else:
        resumen['sesiones'] = _cifras([t.sesiones for t in tramos])
        resumen['sesiones_sin_decisiones'] = _cifras([t.sesiones_sin_decision for t in tramos])
    return resumen


def resumir(resultados):
    """El resumen de varias partidas del mismo radio y la misma política, listo para pasarlo a JSON.

    Por sesiones, `sin_decisiones` (que mide tiempo conectado) deja sitio a `cada_horas` y
    `sesiones`.

    En `tramos`, lo de cada uno de los primeros anillos (ver `Tramo`), solo con las partidas que lo
    completaron; según la política, trae el tramo sin decisiones o las sesiones.

    Los tiempos van en horas. Cada hito resume solo las partidas que llegaron a él (`partidas`), y
    lo mismo cada marca de `reservas` y la primera vez que se llena un almacén.
    """
    radio = resultados[0].radio
    # Todos los chasis que se pueden encontrar, salgan o no: así dos resúmenes se comparan.
    chasis = [
        fila['key']
        for fila in catalogo.leer_json(catalogo.DIRECTORIO / catalogo.CHASIS)
        if fila['key'] != settings.GAME_STARTING_CHASSIS
    ]
    atascadas = [r for r in resultados if not r.completada]
    por_anillo = Counter(r.anillo_atascado for r in atascadas)
    resumen = {
        'radio': radio,
        'partidas': len(resultados),
        'semillas': [r.semilla for r in resultados],
        'anillos': {
            str(anillo): _cifras(
                [r.anillos[anillo] / 3600 for r in resultados if anillo in r.anillos])
            for anillo in range(1, radio + 1)
        },
        'tramos': {
            str(anillo): _resumir_tramos(
                [r.tramos[anillo] for r in resultados if anillo in r.tramos],
                resultados[0].cada)
            for anillo in range(1, min(radio, ANILLOS_MEDIDOS) + 1)
        },
        'chasis': {
            clave: _cifras([r.chasis[clave] / 3600 for r in resultados if clave in r.chasis])
            for clave in chasis
        },
        'reservas': {
            str(horas): {
                clase: _cifras(
                    [r.reservas[horas][clase] for r in resultados if horas in r.reservas])
                for clase in reservas.CLASES
            }
            for horas in MARCAS_RESERVAS
        },
        'sin_decisiones': {
            'tramo_mas_largo_horas': _cifras(
                [r.tramo_sin_decisiones / 3600 for r in resultados]),
            'porcentaje_del_tiempo': _cifras(
                [100 * r.sin_decisiones / r.segundos if r.segundos else 0 for r in resultados]),
        },
        'poblacion': {
            'primer_colono_horas': _cifras(
                [r.primer_colono / 3600 for r in resultados if r.primer_colono is not None]),
            'colonos_al_final': _cifras([r.colonos for r in resultados]),
        },
        'conquista': {
            'partidas': _cifras([r.partidas for r in resultados]),
            'incursiones': _cifras([r.incursiones for r in resultados]),
            'porcentaje_ganadas': _cifras(
                [100 * r.ganadas / r.partidas for r in resultados if r.partidas]),
            'horas_jugando': _cifras([r.segundos_jugando / 3600 for r in resultados]),
        },
        'atascadas': {
            'total': len(atascadas),
            'por_anillo': {str(anillo): n for anillo, n in sorted(por_anillo.items())},
            'semillas': [r.semilla for r in atascadas],
        },
    }
    if resultados[0].cada is not None:
        del resumen['sin_decisiones']
        resumen['cada_horas'] = resultados[0].cada
        resumen['sesiones'] = {
            'numero': _cifras([r.sesiones for r in resultados]),
            'porcentaje_sin_decisiones': _cifras(
                [100 * r.sesiones_sin_decision / r.sesiones for r in resultados]),
            'con_almacen_lleno': _cifras([r.sesiones_almacen_lleno for r in resultados]),
            'primer_almacen_lleno_horas': _cifras(
                [r.primer_almacen_lleno / 3600
                 for r in resultados if r.primer_almacen_lleno is not None]),
        }
    return resumen
