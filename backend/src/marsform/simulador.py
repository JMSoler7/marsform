"""El simulador: una partida entera en memoria, jugada sobre el motor.

Ver `docs/diseno.md` §10. A diferencia de `runway.py`, que es un modelo por anillos, aquí hay una
colonia con su semilla, sus parcelas, sus máquinas y sus obras, y el reloj avanza llamando a las
reglas de `motor/`. Lo único que se decide aquí es **qué hace el jugador**; el resto es cargar,
cobrar y guardar, que en el juego hacen las vistas.

### El jugador

Hay dos políticas, y las dos deciden lo mismo y en el mismo orden; cambia **cuándo** pueden hacerlo.
La de siempre está conectada todo el rato, con el orden de decisiones de `runway.py`: sostener el
caudal, comprar el cuello de botella de la obra, otro banco y conquistar lo más cercano. Obras sueltas, sin
barridos ni baterías. Deja de comprar bancos cuando ya no le queda ningún taller que subir. A cada
obra manda una máquina de cada oficio, que es lo que hace abrirla: las plazas que sobran le sirven
para tener otro frente, no para acelerar el que ya tiene.

Antes que todo eso, terraforma: quiere `TERRAFORMADORES` edificios de cada plano que sube un
parámetro del planeta, primero los que pide el umbral pendiente que va antes en el catálogo, y los
sube si el plano deja. Los que piden un umbral los levanta cuando ya está cruzado. Si no le llega para
uno, no ahorra: sigue con lo demás.

### Las obras de planeta

Con lo que sobra después de comprar, el jugador paga obras de planeta (ver
`motor/obras_de_planeta.py`), la más barata cada vez. Sobra lo que pasa de lo más caro que podría
querer comprar (`_precio_mas_caro`). Con todos los umbrales cruzados deja de comprarlas. No cuentan
como decisión en el rato sin decisiones.

### La faena

En cada sesión, o a cada paso si está conectado, el jugador da una faena si la cuadrilla está libre
(ver `motor/faena.py`), antes a una celda en la que se vea ya.

### La niebla

Solo se conquista lo reconocido. Con las plazas que sobran después de abrir obras, el jugador manda
exploradores hasta tener `RECONOCIDAS_DE_MARGEN` celdas de la frontera listas. De cada partida se
apuntan las salidas, las horas que suman y el rato sin ninguna obra abierta por estar explorando.

### El Puerto

Cuando están las primeras plantas, y después de terraformar, levanta el `PUERTO`. Si no le llegan
las reservas, pone lo que haga falta para juntarlas (ver «Las reservas»). Tampoco ahorra para él: lo
paga la primera vez que se le mira con todo en la mano, y mientras tanto sigue con lo demás, subidas
de taller incluidas. De cada partida se apunta cuándo queda terminado.

### Las reservas

Después de terraformar, y con algún banco ya en pie, si el Puerto o la subida de algún taller piden
una reserva que no le llega, pone una
perforadora sobre un yacimiento de esa clase (una por clase); y si pide más de lo que cabe, otra
nave de acopio. No las busca de antemano. Lo que no perfora lo pone, mientras puede, fuera de los
yacimientos.

De cada partida se apunta lo que hay de cada reserva al cumplirse las `MARCAS_RESERVAS`, antes de
que el jugador gaste nada a esa hora. Una partida que acaba antes de una marca no la tiene.

### La población

Si las celdas verdes dan comida para alguien más de los que caben en las viviendas, levanta otro
módulo, después de terraformar y uno cada vez. Las naves siguen las reglas de `motor/poblacion.py`;
de cada partida se apunta cuándo llega el primer colono y cuántos hay al acabar.
Los colonos ponen cuadrillas de obra, y el jugador las usa como las demás. Sin ningún umbral
del planeta que deje llegar a la etapa verde no hay comida y no llega nadie.

### El planeta

Avanza con las reglas de `motor/planeta.py`, y cada umbral cruzado es un hito (con el margen de un
paso del reloj). Cuando ya están cruzados todos se deja de contar, que con la colonia grande es caro.

### Cuánto dura

La partida acaba al tomar todo el mapa, o cuando no queda nada que hacer. Los hitos del planeta se
cuentan en semanas, así que con `dias` no acaba antes de ese día: el reloj sigue, el planeta sube con
lo que haya en pie y el jugador sigue haciendo lo que pueda.

### El jugador por sesiones

Con `cada`, el jugador solo aparece cada tantas horas, empezando por el aterrizaje: cobra los silos
y la subvención, compra, abre obras y se va (`docs/diseno.md` §9). Entre sesiones el reloj sigue
—terminan las construcciones, avanzan las conquistas y el botín entra solo, como en el juego—, pero
no se decide ni se cobra nada: los silos y la subvención se llenan hasta su tope y **lo que ya no
cabe se cuenta como perdido**. Cada banco produce desde que termina su obra (con el margen de un
paso del reloj). En vez del rato sin decisiones se cuentan las sesiones, y en cuántas de ellas no
había nada que decidir al llegar, ya cobrado. También en cuántas se llega con alguna reserva en el
techo, mirado antes de comprar, y cuándo se llena un almacén por primera vez (con el margen de un
paso del reloj).

La partida se atasca si en una sesión no empieza nada, no queda nada en marcha y esperar no lo
arregla: ahorrar de una sesión a otra no es estar atascado.

### El rato sin decisiones (jugador conectado)

El tiempo en el que el jugador **no puede** levantar, subir ni abrir ninguna obra, ni mandar un
explorador ni dar una faena, mirado con las
reglas del motor y no con lo que decide el jugador simulado: un almacén que nunca compraría también
es una decisión. Cancelar y acelerar no cuentan. Como las máquinas solo se liberan cuando el reloj
da un paso, una plaza que queda libre a media fase se ve hasta `PASO_MAXIMO` segundos tarde.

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

* **Las cocheras**: el jugador no las construye, así que las plazas son solo las del chasis.
* **Reforzar una obra abierta** (`operations/assign/` y `operations/crew/`): las plazas libres no se
  mandan a un frente que ya está en marcha.

Cobrar los silos y la subvención (`Parcel.collect`, `Player.claim_stipend`) es aquí pasar el saldo a
la cartera. El jugador conectado cobra a cada paso del reloj.
"""

from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from decimal import ROUND_UP, Decimal
from statistics import median
from types import SimpleNamespace

from django.conf import settings

from . import bichos, bootstrap, catalogo, operations, support, terrain
from .models import Player
from .motor import (apertura, construccion, economia, faena, niebla, obra, obras_de_planeta, planeta,
                    planos, poblacion, reservas, talleres, terraformacion, toma)

ZERO = Decimal('0')

#: La hora a la que empieza toda partida. Fija, para que el resultado no dependa del reloj real.
INICIO = datetime(2027, 1, 1, tzinfo=timezone.utc)

#: El paso más largo del reloj, en segundos: el jugador pasa a cobrar antes de que se llene un silo.
PASO_MAXIMO = 600

#: El plano que se levanta cuando no hay ningún taller que subir ya mismo.
BANCO = 'banco'

#: Cuántos edificios de cada plano que terraforma quiere tener el jugador.
TERRAFORMADORES = 1

#: Los planos de las reservas: el que las saca y el que les sube el techo.
PERFORADORA = 'perforadora'
ACOPIO = 'acopio'

#: El edificio que abre el segundo planeta (`docs/diseno.md` §8).
PUERTO = construccion.PUERTO

#: Cuántas celdas de la frontera reconocidas y sin obra quiere tener el jugador por delante.
RECONOCIDAS_DE_MARGEN = 4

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
    faenas: int = 0
    target_x: int = None
    target_y: int = None
    aimed_at: datetime = None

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
class Frente:
    """Una obra de conquista abierta y las máquinas que tiene dentro."""

    obra: apertura.Obra
    maquinas: list

    def brigada(self):
        return [(m.soldier_type.role, m.parcela.level) for m in self.maquinas]


@dataclass
class Cartera:
    money: Decimal
    last_tick_at: datetime
    stipend: Decimal = ZERO


class Planeta:
    """El estado que piden `motor.planeta` y `motor.reservas`: un valor por parámetro y por reserva,
    y hasta cuándo está contado."""

    def __init__(self, avanzado_en):
        # El simulador juega solo en Marte.
        self.cuerpo = planeta.MARTE
        self.__dict__.update(planeta.iniciales(self.cuerpo))
        self.__dict__.update(dict.fromkeys(reservas.CLASES, ZERO))
        self.avanzado_en = avanzado_en
        self.faena_lista_en = None
        self.obras = {}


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
    # Cuándo quedó entero cada anillo, y cuándo se encontró cada chasis.
    anillos: dict = field(default_factory=dict)
    # El tramo de cada uno de los primeros anillos completados: `{anillo: Tramo}`.
    tramos: dict = field(default_factory=dict)
    chasis: dict = field(default_factory=dict)
    # Cuándo se cruzó cada umbral del planeta, por `key`.
    umbrales: dict = field(default_factory=dict)
    # Cuándo quedó terminado el Puerto (`None` si no).
    puerto: int = None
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
    # rato), cuántas sesiones ha habido, en cuántas no había nada que decidir y las monedas que no
    # cupieron en los silos y en la subvención.
    cada: float = None
    sesiones: int = 0
    sesiones_sin_decision: int = 0
    perdido_silos: float = 0
    perdido_subvencion: float = 0
    # También solo por sesiones: en cuántas se llegó con alguna reserva en el techo, y cuándo se
    # llenó un almacén por primera vez (`None` si nunca).
    sesiones_almacen_lleno: int = 0
    primer_almacen_lleno: int = None
    # El explorador: cuántas salidas, lo que suman sus viajes y el rato en el que no había ninguna
    # obra de conquista abierta mientras había alguno fuera.
    exploraciones: int = 0
    segundos_reconociendo: int = 0
    segundos_solo_explorando: int = 0
    # La población: cuándo llegó el primer colono (`None` si ninguno) y cuántos han llegado, sin la
    # tripulación del aterrizaje.
    primer_colono: int = None
    colonos: int = 0
    # Las obras de planeta: cuántas se han comprado de cada parámetro y las monedas que han costado.
    obras_de_planeta: dict = field(default_factory=dict)
    monedas_en_obras: float = 0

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
        self.hasta = None if dias is None else INICIO + timedelta(days=dias)
        self.perdido_silos = ZERO
        self.perdido_subvencion = ZERO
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
        self.frentes = []
        # Las celdas libres que tocan la colonia.
        self.frontera = set()
        # Las celdas reconocidas o conquistadas. Ver `motor.niebla`.
        self.reconocidas = set()
        # Los exploradores que están fuera: `(celda, máquina, cuándo vuelve)`.
        self.exploradores = []
        self.colonos = 0
        self.proxima_nave = None
        self.quedan = {anillo: 8 * anillo for anillo in range(1, radio + 1)}
        self.resultado = Resultado(semilla, radio, cada=cada)
        self.silencios = Silencios()
        self.tramo = TramoEnCurso()
        # Lo que aporta al margen un edificio de cada tipo y nivel.
        self._aportes = {}
        # La defensa de cada celda, que no cambia y se pregunta a cada paso.
        self._defensas = {}
        # Los oficios que pide cada celda, que tampoco cambian.
        self._oficios = {}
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
        self._verdes = None

    def verdes(self):
        """Las celdas en las que el edificio rinde más. Ver `motor.terraformacion`."""
        if self._verdes is None:
            self._verdes = terraformacion.verdes(
                {celda: p.level for celda, p in self.parcelas.items()},
                planeta.tope_de_etapa(self.planeta), self._faenas())
        return self._verdes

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
        cada edificio consume lo mismo esté donde esté, y produce según su celda sea verde o no.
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
                clave = (parcela.blueprint.key, parcela.level,
                         (parcela.x, parcela.y) in self.verdes())
                iguales.setdefault(clave, []).append(parcela)
            for clave, grupo in iguales.items():
                if clave not in self._aportes:
                    self._aportes[clave] = economia.headroom(
                        grupo[:1], origin_power=ZERO, origin_parts=ZERO, verdes=self.verdes())
                for recurso, cantidad in self._aportes[clave].items():
                    margen[recurso] += cantidad * len(grupo)
            self._margen = margen
        return self._margen

    def libres(self):
        """Las parcelas en las que se puede levantar algo."""
        return (p for p in self.parcelas.values() if p.blueprint is None)

    def _anexionar(self, x, y):
        parcela = self.parcelas[(x, y)] = Parcela(x, y)
        self.reconocidas.add((x, y))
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
            self.frontera,
            key=lambda c: (terrain.cell_ring(*c), self.defensa(*c), c))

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
                origin_parts=settings.GAME_ORIGIN_PARTS, verdes=self.verdes())
        return self._situacion

    def _levantar(self, plano, vistos=(), clase=None):
        """Levantar este plano en una celda libre. Devuelve si se ha empezado algo.

        Si no se sostiene, se empieza por lo que le falta.
        """
        parcela = self._solar_para(plano, clase)
        if parcela is None or construccion.puede_levantar(
                parcela, plano, activas=self.activas(), obras=self.obras(),
                sabe=self._sabe(plano), yacimiento=self.yacimiento(parcela), estado=self.planeta,
                colonos=self.colonos):
            return False
        precio = construccion.precio_de_levantar(
            plano, monedas=self.cartera.money, margen=self.margen(),
            existencias=self._existencias())
        if isinstance(precio, construccion.Rechazo):
            if precio.motivo == construccion.SIN_CAUDAL:
                return self._sostener(precio.faltas, vistos)
            return False
        self._pagar(precio)
        construccion.levantar(
            parcela, plano, activas=self.activas(), celdas=len(self.parcelas), now=self.now,
            ajustes=settings, estado=self.planeta)
        self._cambio()
        return True

    def _subir(self, parcela, vistos=()):
        """Subir un nivel. Devuelve si se ha empezado algo."""
        if construccion.puede_subir(
                parcela, activas=self.activas(), obras=self.obras(), colonos=self.colonos):
            return False
        precio = construccion.precio_de_subir(
            parcela, monedas=self.cartera.money, margen=self.margen(),
            existencias=self._existencias())
        if isinstance(precio, construccion.Rechazo):
            if precio.motivo == construccion.SIN_CAUDAL:
                return self._sostener(precio.faltas, vistos)
            return False
        self._pagar(precio)
        construccion.subir(
            parcela, celdas=len(self.parcelas), now=self.now, ajustes=settings,
            estado=self.planeta)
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

    def _puerto(self):
        """Levantar el Puerto o poner lo que falte para pagarlo. Devuelve si se ha empezado algo."""
        plano = self.planos[PUERTO]
        if (construccion.falta_umbral(plano, self.planeta)
                or construccion.tiene_ya(self.parcelas.values(), plano)):
            return False
        return self._levantar(plano) or self._abastecer([plano.cost_at(0)])

    def _extraer(self):
        """Poner lo que haga falta para pagar las subidas de taller que piden reservas."""
        return self._abastecer([
            m.parcela.blueprint.cost_at(m.parcela.level) for m in self.maquinas
            if m.parcela.level < m.parcela.blueprint.max_level])

    def _abastecer(self, pedidos):
        """Poner una perforadora o una nave de acopio para poder pagar estos costes. Devuelve si se
        ha empezado algo."""
        # Primero la renta: sin banco no perfora, y con la subida parada el hueco es para él.
        if not self._bancos():
            return False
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
        """Los talleres que aceleran la próxima obra, del que más ahorra por moneda al que menos."""
        por_oficio = {m.soldier_type.role: m for m in self.maquinas}
        for x, y in self.objetivos():
            guardada = terrain.is_guarded(x, y, self.semilla)
            con_plantas = bichos.han_respondido(self.planeta)
            if all(rol in por_oficio
                   for rol in operations.roles_needed(x, y, guardada, con_plantas)):
                break
        else:
            return []
        prueba = apertura.Obra(
            x=x, y=y, guardada=guardada, defence=terrain.cell_defence(x, y), haste=Decimal('1'),
            setbacks=[], advanced_at=self.now, con_plantas=con_plantas,
            trabajo=operations.trabajo_de_horas(
                x, y, terrain.cell_defence(x, y), len(self.parcelas)))
        brigada = [(rol, m.parcela.level) for rol, m in por_oficio.items()]
        ahora = obra.eta(prueba, brigada, ajustes=settings)
        opciones = []
        for rol, maquina in por_oficio.items():
            parcela = maquina.parcela
            if parcela.level >= parcela.blueprint.max_level:
                continue
            despues = obra.eta(
                prueba, [(r, n + (r == rol)) for r, n in brigada], ajustes=settings)
            if despues < ahora:
                coste = parcela.blueprint.cost_at(parcela.level)[economia.MONEY]
                opciones.append((Decimal(ahora - despues) / coste, rol, parcela))
        opciones.sort(key=lambda o: (-o[0], o[1]))
        return [parcela for _, _, parcela in opciones]

    def _pendientes(self):
        """Los umbrales del planeta que todavía no se han cruzado."""
        return [u for u in planeta.reglas(self.planeta)['umbrales']
                if u['key'] not in self.resultado.umbrales]

    def _terraformar(self):
        """Levantar o subir un edificio que terraforma. Devuelve si se ha empezado algo."""
        pendientes = self._pendientes()

        def turno(plano):
            return next(
                (i for i, umbral in enumerate(pendientes)
                 if not umbral['minimos'].keys().isdisjoint(plano.aporte_planeta)),
                len(pendientes))

        terraformadores = sorted(
            (p for p in self.planos.values() if p.aporte_planeta),
            key=lambda p: (turno(p), p.key))
        for plano in terraformadores:
            en_pie = [
                p for p in self.parcelas.values()
                if p.blueprint is not None and p.blueprint.key == plano.key]
            if len(en_pie) < TERRAFORMADORES and self._levantar(plano):
                return True
            if any(self._subir(p) for p in en_pie if p.level >= 1):
                return True
        return False

    # ── la población ──────────────────────────────────────────────────────

    def _comida(self):
        huertos = len(poblacion.altas(self.parcelas.values(), poblacion.HUERTO))
        return (poblacion.RACIONES_POR_CELDA_VERDE * len(self.verdes())
                + poblacion.comida_de_huertos(huertos, self.colonos))

    def _alojar(self):
        """Levantar otro módulo si hay comida para más gente de la que cabe. Devuelve si lo ha
        empezado."""
        modulos = [
            p for p in self.parcelas.values()
            if p.blueprint is not None and p.blueprint.key == poblacion.VIVIENDA]
        if any(p.level < 1 for p in modulos) or poblacion.plazas(len(modulos)) >= self._comida():
            return False
        return self._levantar(self.planos[poblacion.VIVIENDA])

    def _comprar_una(self):
        """Una compra, por orden: terraformar, el Puerto, alojar, las reservas, el cuello de botella y,
        si no, otro banco."""
        if self._terraformar() or self._puerto() or self._alojar() or self._extraer():
            return True
        for parcela in self._cuellos():
            if self.cartera.money >= parcela.blueprint.cost_at(parcela.level)[economia.MONEY]:
                if self._subir(parcela):
                    return True
        por_subir = any(m.parcela.level < m.parcela.blueprint.max_level for m in self.maquinas)
        return por_subir and self._levantar(self.planos[BANCO])

    def comprar(self):
        """Comprar todo lo que la política quiera. Devuelve cuántas compras han sido."""
        compras = 0
        while self._comprar_una():
            compras += 1
        return compras

    def _precio_mas_caro(self):
        """Las monedas de lo más caro que se podría levantar o subir."""
        precios = [p.cost_at(0) for p in self.planos.values()]
        precios += [p.blueprint.cost_at(p.level) for p in self.activas()]
        return max(Decimal(precio.get(economia.MONEY, 0)) for precio in precios)

    def comprar_obras_de_planeta(self):
        """Gastar lo que sobra en obras de planeta, la más barata cada vez."""
        if not self._pendientes():
            return
        reserva = self._precio_mas_caro()
        while True:
            parametro = min(
                planeta.PARAMETROS,
                key=lambda k: obras_de_planeta.precio(k, self.planeta.obras.get(k, 0)))
            compra = obras_de_planeta.comprar(
                self.planeta, parametro, self.cartera.money - reserva)
            if isinstance(compra, obras_de_planeta.Rechazo):
                return
            obras_de_planeta.aplicar(self.planeta, compra)
            self.cartera.money -= compra.precio
            self.resultado.monedas_en_obras += float(compra.precio)
            self._apuntar_umbrales(planeta.cruzados(self.planeta))
            # Lo verde depende de los umbrales, y lo que se puede pagar, de la cartera.
            self._cambio()

    def _abrir(self, x, y):
        """Lo que dice el motor si se abre (x, y) ahora. No abre nada."""
        return apertura.abrir(
            x, y,
            maquinas=self.maquinas,
            frentes=len(self.frentes),
            colonia=self.parcelas.keys(),
            parcelas=self.activas(),
            semilla=self.semilla,
            mirar_celda=lambda: apertura.Celda(False, False, self.defensa(x, y)),
            now=self.now,
            ajustes=settings,
            estado=self.planeta,
            en_niebla=niebla.en_la_niebla(x, y, reconocidas=self.reconocidas, ajustes=settings),
        )

    def abrir_obras(self):
        """Abrir todas las obras sueltas que la brigada pueda llevar, lo más cercano primero."""
        abiertas = {(f.obra.x, f.obra.y) for f in self.frentes}
        for x, y in self.objetivos():
            if (len(self.frentes) >= settings.GAME_OPERATION_FRONTS
                    or all(m.busy_count >= m.slots for m in self.maquinas)):
                return
            if (x, y) in abiertas:
                continue
            resultado = self._abrir(x, y)
            if isinstance(resultado, apertura.Apertura):
                for maquina in resultado.cuadrilla:
                    maquina.busy_count += 1
                self.frentes.append(Frente(resultado.obra, list(resultado.cuadrilla)))

    # ── el explorador ─────────────────────────────────────────────────────

    def _salida(self, x, y):
        """Lo que dice el motor si se manda un explorador a (x, y) ahora. No lo manda."""
        return niebla.reconocer(
            x, y, reconocidas=self.reconocidas,
            en_camino={celda for celda, _, _ in self.exploradores},
            colonia=self.parcelas.keys(), maquinas=self.maquinas, now=self.now, ajustes=settings)

    def _en_la_niebla(self, x, y):
        return niebla.en_la_niebla(x, y, reconocidas=self.reconocidas, ajustes=settings)

    def explorar(self):
        """Mandar exploradores con las plazas que sobran después de abrir obras.

        Solo mientras queden menos de `RECONOCIDAS_DE_MARGEN` celdas de la frontera reconocidas, sin
        obra y con chasis para ellas, contando las que ya están de camino.
        """
        abiertas = {(f.obra.x, f.obra.y) for f in self.frentes}
        oficios = {m.soldier_type.role for m in self.maquinas}
        margen = len(self.exploradores) + sum(
            1 for celda in self.frontera
            if celda not in abiertas and not self._en_la_niebla(*celda)
            and oficios.issuperset(self._pide(*celda)))
        for x, y in self.objetivos():
            if margen >= RECONOCIDAS_DE_MARGEN:
                return
            salida = self._salida(x, y)
            if isinstance(salida, niebla.Salida):
                salida.maquina.busy_count += 1
                self.exploradores.append(((x, y), salida.maquina, salida.vuelve_en))
                self.resultado.exploraciones += 1
                self.resultado.segundos_reconociendo += int(
                    (salida.vuelve_en - self.now).total_seconds())
                margen += 1

    def _volver_exploradores(self):
        for salida in list(self.exploradores):
            celda, maquina, vuelve_en = salida
            if vuelve_en <= self.now:
                self.exploradores.remove(salida)
                maquina.busy_count -= 1
                self.reconocidas.add(celda)

    # ── la faena ──────────────────────────────────────────────────────────

    def _niveles(self):
        return {celda: p.level for celda, p in self.parcelas.items()}

    def _faenas(self):
        return {celda: p.faenas for celda, p in self.parcelas.items() if p.faenas}

    def trabajar(self):
        """Dar la faena a una celda, si la cuadrilla está libre: antes, a una en la que se vea ya."""
        if faena.espera(self.planeta.faena_lista_en, self.now):
            return
        niveles, faenas = self._niveles(), self._faenas()
        celdas = faena.por_trabajar(niveles, faenas)
        if not celdas:
            return
        tope = planeta.tope_de_etapa(self.planeta)

        def turno(celda):
            etapa = terraformacion.etapa(
                *celda, niveles[celda], niveles, tope, faenas.get(celda, 0))
            return (etapa >= tope, terrain.cell_ring(*celda), celda)

        x, y = min(celdas, key=turno)
        orden = faena.trabajar(
            x, y, niveles=niveles, faenas=faenas, lista_en=self.planeta.faena_lista_en,
            now=self.now)
        self.parcelas[(x, y)].faenas = orden.faenas
        self.planeta.faena_lista_en = orden.lista_en
        self._cambio()

    def _espera_de_faena(self):
        """Segundos hasta que se pueda dar una faena, o `None` si no queda tierra por trabajar."""
        if not faena.por_trabajar(self._niveles(), self._faenas()):
            return None
        return faena.espera(self.planeta.faena_lista_en, self.now)

    # ── lo que el jugador puede decidir ───────────────────────────────────

    def espera_de_decision(self, con_faena=True):
        """Segundos hasta que el jugador puede levantar, subir, abrir o trabajar algo.

        Cero si ya puede. `None` si esperando no basta: hace falta que termine una obra. Entre dos
        pasos del reloj solo cambian el dinero y las reservas, así que la espera es la de juntar lo
        que cuesta lo que antes se pueda pagar de lo que no tiene otro impedimento.
        """
        if self._precios is None:
            self._precios = self._precios_posibles()
        esperas = []
        if con_faena:
            espera = self._espera_de_faena()
            if espera == 0:
                return 0
            if espera is not None:
                esperas.append(espera)
        for coste in self._precios:
            espera = self._espera_de(coste)
            if espera == 0:
                return 0
            if espera is not None:
                esperas.append(espera)
        if self._puede_abrir() or self._puede_explorar():
            return 0
        return min(esperas, default=None)

    def _espera_de(self, coste):
        """Segundos hasta juntar este precio, o `None` si esperando no se junta."""
        segundos = ZERO
        falta = Decimal(coste.get(economia.MONEY, 0)) - self.cartera.money
        if falta > ZERO:
            caudal = self._caudal_de_monedas()
            if caudal <= ZERO:
                return None
            segundos = falta / caudal
        for clase, falta in construccion.reservas_que_faltan(coste, self._existencias()).items():
            techo, por_hora = self.situacion()
            if coste[clase] > techo or not por_hora[clase]:
                return None
            segundos = max(segundos, falta * 3600 / por_hora[clase])
        return int(segundos.to_integral_value(rounding=ROUND_UP))

    def _bancos(self):
        return [p for p in self.activas() if p.blueprint.produces == economia.MONEY]

    def _caudal_de_monedas(self):
        return settings.GAME_STIPEND_RATE + sum(
            (self._renta(p, self.verdes()) for p in self._bancos()), ZERO)

    def _renta(self, banco, verdes):
        """Lo que da este banco por segundo."""
        return banco.blueprint.rate_at(banco.level) * terraformacion.rendimiento(banco, verdes)

    def _puede_abrir(self):
        libres = {m.soldier_type.role for m in self.maquinas if m.busy_count < m.slots}
        if len(self.frentes) >= settings.GAME_OPERATION_FRONTS or not libres:
            return False
        abiertas = {(f.obra.x, f.obra.y) for f in self.frentes}
        # Solo se pregunta al motor por las celdas cuyos oficios están libres: es mucho más barato.
        return any(
            isinstance(self._abrir(x, y), apertura.Apertura)
            for x, y in self.frontera
            if (x, y) not in abiertas and libres.issuperset(self._pide(x, y)))

    def _puede_explorar(self):
        return any(isinstance(self._salida(x, y), niebla.Salida) for x, y in self.frontera)

    def _pide(self, x, y):
        con_plantas = bichos.han_respondido(self.planeta)
        if (x, y, con_plantas) not in self._oficios:
            self._oficios[(x, y, con_plantas)] = operations.roles_needed(
                x, y, terrain.is_guarded(x, y, self.semilla), con_plantas)
        return self._oficios[(x, y, con_plantas)]

    def _precios_posibles(self):
        """Los precios de lo que se podría levantar o subir teniendo con qué pagarlo."""
        activas, obras = self.activas(), self.obras()
        if construccion.sin_cuadrilla(activas, obras, self.colonos):
            return []
        # Sin límite de dinero ni de reservas: aquí solo interesa si las demás reglas dejan.
        sobrado = Decimal('Infinity')
        de_sobra = dict.fromkeys(reservas.CLASES, sobrado)
        precios = []

        # Para las reglas, todas las celdas libres son iguales, y también todos los edificios del
        # mismo tipo y nivel: basta con preguntar por uno. La cochera queda fuera: además tiene
        # que tocar un taller, y es más cara y consume más que un almacén, así que nunca es lo
        # único ni lo más barato que se puede levantar.
        # La perforadora es la excepción: pide una libre con yacimiento.
        for plano in self.planos.values():
            libre = self._solar_para(plano)
            if libre is None or plano.key == support.GARAGE or construccion.puede_levantar(
                    libre, plano, activas=activas, obras=obras, sabe=self._sabe(plano),
                    yacimiento=self.yacimiento(libre), estado=self.planeta,
                    colonos=self.colonos):
                continue
            precios.append(construccion.precio_de_levantar(
                plano, monedas=sobrado, margen=self.margen(), existencias=de_sobra))

        iguales = {
            (p.blueprint.key, p.level): p for p in activas if not construccion.en_marcha(p)}
        for parcela in iguales.values():
            if not construccion.puede_subir(
                    parcela, activas=activas, obras=obras, colonos=self.colonos):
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
        esperas += [int((vuelve - self.now).total_seconds()) for _, _, vuelve in self.exploradores]
        for frente in self.frentes:
            queda = obra.eta(frente.obra, frente.brigada(), ajustes=settings)
            if queda is not None:
                esperas.append(queda)
        if not esperas:
            return None
        return max(1, min(PASO_MAXIMO, *esperas))

    def avanzar(self, segundos):
        """Poner la colonia al día, en el mismo orden que el juego: obras, conquistas y caja."""
        if self.exploradores and not self.frentes:
            self.resultado.segundos_solo_explorando += segundos
        # Antes de cambiar nada, como `views._tick`: lo verde al empezar el paso.
        verdes = self.verdes()
        antes = self.now
        self.now += timedelta(seconds=segundos)
        self._volver_exploradores()
        # Antes de cerrar las obras: el motor parte el intervalo donde termina cada una.
        self._avanzar_planeta(verdes)
        self._avanzar_poblacion(antes, verdes)
        for parcela in list(self.obras()):
            if parcela.ready_at <= self.now:
                if parcela.blueprint.key == PUERTO:
                    self.resultado.puerto = int((parcela.ready_at - INICIO).total_seconds())
                construccion.terminar(parcela)
                self._cambio()

        for frente in list(self.frentes):
            if obra.advance(frente.obra, frente.brigada(), self.now, ajustes=settings):
                self.frentes.remove(frente)
                for maquina in frente.maquinas:
                    maquina.busy_count -= 1
                self._tomar(frente.obra.x, frente.obra.y)
                continue
            sobran = obra.sobran(frente.obra, frente.brigada(), ajustes=settings)
            for indice in reversed(sobran):
                frente.maquinas.pop(indice).busy_count -= 1

        if self.cada is None:
            self._caja_conectado(verdes)
        else:
            self._caja_ausente(segundos, verdes)
            if self.resultado.primer_almacen_lleno is None and self._almacen_lleno():
                self.resultado.primer_almacen_lleno = self._segundos()

    def _avanzar_poblacion(self, antes, verdes):
        despues = poblacion.avanzar(
            self.colonos, self.proxima_nave, antes, self.now,
            altas=poblacion.altas(self.parcelas.values()),
            huertos=poblacion.altas(self.parcelas.values(), poblacion.HUERTO),
            comida=poblacion.RACIONES_POR_CELDA_VERDE * len(verdes))
        # Una cuadrilla más cambia lo que se puede decidir.
        if poblacion.cuadrillas(despues.colonos) != poblacion.cuadrillas(self.colonos):
            self._cambio()
        self.colonos, self.proxima_nave = despues.colonos, despues.proxima_nave
        if despues.llegadas and self.resultado.primer_colono is None:
            self.resultado.primer_colono = int(
                (despues.llegadas[0].cuando - INICIO).total_seconds())

    def _avanzar_planeta(self, verdes):
        parcelas = [p for p in self.parcelas.values() if p.blueprint is not None]
        self._apuntar_reservas(parcelas, verdes)
        # Las reservas primero: comparten el reloj, y `planeta.avanzar` lo mueve.
        reservas.avanzar(
            self.planeta, parcelas, self.planeta.avanzado_en, self.now, semilla=self.semilla,
            cuerpo=self.planeta.cuerpo,
            origin_power=settings.GAME_ORIGIN_POWER, origin_parts=settings.GAME_ORIGIN_PARTS,
            verdes=verdes)
        if not self._pendientes():
            self.planeta.avanzado_en = self.now
            return
        aportes = planeta.aportes(
            parcelas, self.planeta.avanzado_en, self.now,
            origin_power=settings.GAME_ORIGIN_POWER, origin_parts=settings.GAME_ORIGIN_PARTS,
            verdes=verdes)
        self._apuntar_umbrales(planeta.avanzar(
            self.planeta, aportes, self.now, semilla=self.semilla))

    def _apuntar_umbrales(self, cruzados):
        for umbral in cruzados:
            if umbral['key'] not in self.resultado.umbrales:
                self.resultado.umbrales[umbral['key']] = self._segundos()
                # Lo que se desbloquea cambia lo que se puede decidir, y el tope, lo verde.
                self._cambio()

    def _apuntar_reservas(self, parcelas, verdes):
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
                origin_power=settings.GAME_ORIGIN_POWER, origin_parts=settings.GAME_ORIGIN_PARTS,
                verdes=verdes)
            self.resultado.reservas[horas] = {
                clase: float(getattr(copia, clase)) for clase in reservas.CLASES}

    def _almacen_lleno(self):
        """Si alguna reserva está en el techo."""
        techo, _ = self.situacion()
        return any(cantidad >= techo for cantidad in self._existencias().values())

    def _producir(self, parcelas, verdes):
        economia.advance(
            self.cartera, parcelas, self.now,
            stipend_rate=settings.GAME_STIPEND_RATE, stipend_cap=settings.GAME_STIPEND_CAP,
            verdes=verdes)

    def _caja_conectado(self, verdes):
        """El jugador está delante: lo producido va a la cartera a cada paso."""
        # Los bancos son todos iguales (nivel 1, sin almacén), salvo por estar o no en verde, y se
        # vacían antes de llenarse: basta con pedirle a la economía uno de cada y multiplicar.
        iguales = {}
        for banco in self._bancos():
            iguales.setdefault((banco.x, banco.y) in verdes, []).append(banco)
        self._producir([grupo[0] for grupo in iguales.values()], verdes)
        for grupo in iguales.values():
            self.cartera.money += grupo[0].stored * len(grupo)
            grupo[0].stored = ZERO
        self.cartera.money += self.cartera.stipend
        self.cartera.stipend = ZERO

    def _caja_ausente(self, segundos, verdes):
        """Nadie cobra: cada silo y la subvención se llenan hasta su tope, y el resto se pierde."""
        bancos = self._bancos()
        # Lo único que cambia lo que cabe en un silo es tener un almacén al lado.
        almacenes = [p for p in self.activas() if p.blueprint.key == support.STORE]
        for banco in bancos:
            llegaria = banco.stored + self._renta(banco, verdes) * segundos
            self.perdido_silos += max(ZERO, llegaria - economia.silo_capacity(banco, almacenes))
        llegaria = self.cartera.stipend + settings.GAME_STIPEND_RATE * segundos
        self.perdido_subvencion += max(ZERO, llegaria - settings.GAME_STIPEND_CAP)
        self._producir(bancos + almacenes, verdes)

    def cobrar(self):
        """Pasar a la cartera los silos y la subvención."""
        for banco in self._bancos():
            self.cartera.money += banco.stored
            banco.stored = ZERO
        self.cartera.money += self.cartera.stipend
        self.cartera.stipend = ZERO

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
            self.abrir_obras()
            self.explorar()
            self.trabajar()
            self.comprar_obras_de_planeta()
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
            self.cobrar()
            self.resultado.sesiones += 1
            self.tramo.sesiones += 1
            # Antes de comprar, que es lo que vacía los almacenes.
            if self._almacen_lleno():
                self.resultado.sesiones_almacen_lleno += 1
            if self.espera_de_decision() != 0:
                self.resultado.sesiones_sin_decision += 1
                self.tramo.sesiones_sin_decision += 1
            compras = self.comprar()
            self.abrir_obras()
            self.explorar()
            self.trabajar()
            self.comprar_obras_de_planeta()
            if (not compras and not self._por_delante() and self.paso() is None
                    and self._esperar_no_sirve()):
                break
            sesion += intervalo
            self._correr_hasta(sesion)

    def _correr_hasta(self, hora):
        """Dejar correr el reloj sin jugador, hasta `hora` o hasta que la partida acabe."""
        while self.now < hora and self._sigue():
            queda = int((hora - self.now).total_seconds())
            # Nunca más de un paso, aunque no haya nada en marcha: el planeta sigue subiendo y el
            # umbral se apunta al final del paso en que se cruza.
            paso = self.paso()
            self.avanzar(min(PASO_MAXIMO if paso is None else paso, queda))

    def _esperar_no_sirve(self):
        """Sin nada en marcha, si por más sesiones que pasen no se va a poder empezar nada."""
        # La faena se acaba sola y no empieza nada: no desatasca.
        if self.espera_de_decision(con_faena=False) is None or self._caudal_de_monedas() <= ZERO:
            return True
        # Mientras entren reservas, esperar puede abrir una compra.
        techo, por_hora = self.situacion()
        if any(por_hora[c] and getattr(self.planeta, c) < techo for c in reservas.CLASES):
            return False
        # Con dinero para pagar cualquier precio, tener más no cambia lo que hace el jugador.
        return self.cartera.money >= self._precio_mas_caro()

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
        resultado.obras_de_planeta = dict(self.planeta.obras)
        resultado.sin_decisiones = self.silencios.total
        resultado.tramo_sin_decisiones = self.silencios.mas_largo
        resultado.perdido_silos = round(float(self.perdido_silos), 2)
        resultado.perdido_subvencion = round(float(self.perdido_subvencion), 2)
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
        'umbrales': {
            umbral['key']: _cifras(
                [r.umbrales[umbral['key']] / 3600
                 for r in resultados if umbral['key'] in r.umbrales])
            for umbral in planeta.CUERPOS[planeta.MARTE]['umbrales']
        },
        'puerto': _cifras([r.puerto / 3600 for r in resultados if r.puerto is not None]),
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
        'obras_de_planeta': {
            'compradas': _cifras([sum(r.obras_de_planeta.values()) for r in resultados]),
            'monedas': _cifras([r.monedas_en_obras for r in resultados]),
        },
        'reconocer': {
            'salidas': _cifras([r.exploraciones for r in resultados]),
            'horas': _cifras([r.segundos_reconociendo / 3600 for r in resultados]),
            'horas_solo_explorando': _cifras(
                [r.segundos_solo_explorando / 3600 for r in resultados]),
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
            'monedas_perdidas_silos': _cifras([r.perdido_silos for r in resultados]),
            'monedas_perdidas_subvencion': _cifras([r.perdido_subvencion for r in resultados]),
            'con_almacen_lleno': _cifras([r.sesiones_almacen_lleno for r in resultados]),
            'primer_almacen_lleno_horas': _cifras(
                [r.primer_almacen_lleno / 3600
                 for r in resultados if r.primer_almacen_lleno is not None]),
        }
    return resumen
