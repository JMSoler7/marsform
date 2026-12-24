"""El simulador: una partida entera en memoria, jugada sobre el motor.

Ver `docs/diseno.md` §10. A diferencia de `runway.py`, que es un modelo por anillos, aquí hay una
colonia con su semilla, sus parcelas, sus máquinas y sus obras, y el reloj avanza llamando a las
reglas de `motor/`. Lo único que se decide aquí es **qué hace el jugador**; el resto es cargar,
cobrar y guardar, que en el juego hacen las vistas.

### El jugador

Uno solo, conectado todo el rato, con el orden de decisiones de `runway.py`: sostener el caudal,
comprar el cuello de botella de la obra, otro banco y conquistar lo más cercano. Obras sueltas, sin
barridos ni baterías. Deja de comprar bancos cuando ya no le queda ningún taller que subir, y solo
levanta las fábricas de los chasis que tiene.

### Lo que no se simula

Estas reglas siguen en `models.py` y `views.py`, y no se copian:

* **Las plazas que da el nivel de un taller** (`SoldierType.abilities_at`): cada taller tiene una.
* **Las cocheras** (`views._garage_host`): no se construyen.
* **Saber construir** (`Player.knows`): por eso el jugador se limita a las fábricas de sus chasis.

Sin las dos primeras, la brigada tiene muchas menos plazas que en el juego (donde el Trípode ya
aterriza con dos) y los tiempos salen **mucho más largos** que los de verdad, sobre todo en los
anillos de fuera: no sirven todavía para equilibrar ni se comparan con los de `runway.py`.

Cobrar los silos y la subvención (`Parcel.collect`, `Player.claim_stipend`) es aquí pasar el saldo a
la cartera.
"""

from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from django.conf import settings

from . import bootstrap, catalogo, operations, support, terrain
from .models import Player
from .motor import apertura, construccion, economia, obra, planos, toma

ZERO = Decimal('0')

#: La hora a la que empieza toda partida. Fija, para que el resultado no dependa del reloj real.
INICIO = datetime(2027, 1, 1, tzinfo=timezone.utc)

#: El paso más largo del reloj, en segundos: el jugador pasa a cobrar antes de que se llene un silo.
PASO_MAXIMO = 600

#: El plano que se levanta cuando no hay ningún taller que subir ya mismo.
BANCO = 'banco'


@dataclass
class Parcela:
    """Una celda de la colonia, con lo que el motor le pide."""

    x: int
    y: int
    blueprint: planos.Plano = None
    level: int = 0
    pending_level: int = 0
    ready_at: datetime = None
    attached_to: object = None
    attached_to_id: int = None
    stored: Decimal = ZERO
    target_x: int = None
    target_y: int = None
    aimed_at: datetime = None

    @property
    def blueprint_id(self):
        return None if self.blueprint is None else self.blueprint.key


@dataclass(frozen=True)
class Chasis:
    role: str


@dataclass
class Maquina:
    """Un taller y su autómata. Una sola plaza: ver «Lo que no se simula»."""

    pk: int
    soldier_type: Chasis
    parcela: Parcela
    busy_count: int = 0
    slots: int = 1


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


@dataclass
class Resultado:
    """Lo que ha pasado en una partida. Los tiempos, en segundos desde el aterrizaje."""

    semilla: int
    radio: int
    # Cuándo quedó entero cada anillo, y cuándo se encontró cada chasis.
    anillos: dict = field(default_factory=dict)
    chasis: dict = field(default_factory=dict)
    celdas: int = 0
    completada: bool = False
    segundos: int = 0
    # Qué se acabó teniendo en pie: `{plano: [niveles]}`.
    edificios: dict = field(default_factory=dict)


class Partida:
    """La colonia simulada."""

    def __init__(self, semilla, radio):
        self.semilla = semilla
        self.radio = radio
        self.now = INICIO
        self.planos = planos.leer()
        chasis = {
            fila['key']: Chasis(fila['role'])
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
        self.quedan = {anillo: 8 * anillo for anillo in range(1, radio + 1)}
        self.resultado = Resultado(semilla, radio)
        # Lo que aporta al margen un edificio de cada tipo y nivel.
        self._aportes = {}
        # La defensa de cada celda, que no cambia y se pregunta a cada paso.
        self._defensas = {}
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
        self.frontera.discard((x, y))
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                celda = (x + dx, y + dy)
                if (celda != tuple(settings.GAME_ORIGIN) and celda not in self.parcelas
                        and terrain.cell_ring(*celda) <= self.radio):
                    self.frontera.add(celda)
        return parcela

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

    def _levantar(self, plano, vistos=()):
        """Levantar este plano en una celda libre. Devuelve si se ha empezado algo.

        Si no se sostiene, se empieza por lo que le falta.
        """
        parcela = next(self.libres(), None)
        if parcela is None or construccion.puede_levantar(
                parcela, plano, activas=self.activas(), obras=self.obras(), sabe=True):
            return False
        precio = construccion.precio_de_levantar(
            plano, monedas=self.cartera.money, margen=self.margen())
        if isinstance(precio, construccion.Rechazo):
            if precio.motivo == construccion.SIN_CAUDAL:
                return self._sostener(precio.faltas, vistos)
            return False
        self._pagar(precio)
        construccion.levantar(
            parcela, plano, activas=self.activas(), celdas=len(self.parcelas), now=self.now,
            ajustes=settings)
        self._cambio()
        return True

    def _subir(self, parcela, vistos=()):
        """Subir un nivel. Devuelve si se ha empezado algo."""
        if construccion.puede_subir(parcela, activas=self.activas(), obras=self.obras()):
            return False
        precio = construccion.precio_de_subir(
            parcela, monedas=self.cartera.money, margen=self.margen())
        if isinstance(precio, construccion.Rechazo):
            if precio.motivo == construccion.SIN_CAUDAL:
                return self._sostener(precio.faltas, vistos)
            return False
        self._pagar(precio)
        construccion.subir(
            parcela, celdas=len(self.parcelas), now=self.now, ajustes=settings)
        self._cambio()
        return True

    def _sostener(self, faltas, vistos):
        """Más producción de lo que falta: otra fuente o, sin sitio, subir una."""
        for recurso in sorted(faltas):
            if recurso in vistos or not self._se_puede_fabricar(recurso):
                continue
            fuente = next(
                (p for p in self.planos.values() if p.produces == recurso), None)
            if fuente is None:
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

    def _se_puede_fabricar(self, recurso):
        """La electricidad siempre; un componente, solo si se tiene su chasis."""
        return all(
            chasis in self.conocidos
            for chasis, componente, _ in settings.GAME_COMPONENT_LADDER
            if componente == recurso)

    # ── el jugador ────────────────────────────────────────────────────────

    def _pagar(self, precio):
        self.cartera.money -= Decimal(precio.coste.get(economia.MONEY, 0))

    def _cuellos(self):
        """Los talleres que aceleran la próxima obra, del que más ahorra por moneda al que menos."""
        por_oficio = {m.soldier_type.role: m for m in self.maquinas}
        for x, y in self.objetivos():
            guardada = terrain.is_guarded(x, y, self.semilla)
            if all(rol in por_oficio for rol in operations.roles_needed(x, y, guardada)):
                break
        else:
            return []
        prueba = apertura.Obra(
            x=x, y=y, guardada=guardada, defence=terrain.cell_defence(x, y), haste=Decimal('1'),
            setbacks=[], advanced_at=self.now)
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

    def _comprar_una(self):
        """Una compra, por orden: el cuello de botella y, si no, otro banco."""
        for parcela in self._cuellos():
            if self.cartera.money >= parcela.blueprint.cost_at(parcela.level)[economia.MONEY]:
                if self._subir(parcela):
                    return True
        por_subir = any(m.parcela.level < m.parcela.blueprint.max_level for m in self.maquinas)
        return por_subir and self._levantar(self.planos[BANCO])

    def comprar(self):
        while self._comprar_una():
            pass

    def abrir_obras(self):
        """Abrir todas las obras sueltas que la brigada pueda llevar, lo más cercano primero."""
        abiertas = {(f.obra.x, f.obra.y) for f in self.frentes}
        for x, y in self.objetivos():
            if (len(self.frentes) >= settings.GAME_OPERATION_FRONTS
                    or all(m.busy_count >= m.slots for m in self.maquinas)):
                return
            if (x, y) in abiertas:
                continue
            resultado = apertura.abrir(
                x, y,
                maquinas=self.maquinas,
                frentes=len(self.frentes),
                colonia=self.parcelas.keys(),
                parcelas=self.activas(),
                semilla=self.semilla,
                mirar_celda=lambda: apertura.Celda(False, False, terrain.cell_defence(x, y)),
                now=self.now,
                ajustes=settings,
            )
            if isinstance(resultado, apertura.Apertura):
                for maquina in resultado.cuadrilla:
                    maquina.busy_count += 1
                self.frentes.append(Frente(resultado.obra, list(resultado.cuadrilla)))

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
        for frente in self.frentes:
            queda = obra.eta(frente.obra, frente.brigada(), ajustes=settings)
            if queda is not None:
                esperas.append(queda)
        if not esperas:
            return None
        return max(1, min(PASO_MAXIMO, *esperas))

    def avanzar(self, segundos):
        """Poner la colonia al día, en el mismo orden que el juego: obras, conquistas y caja."""
        self.now += timedelta(seconds=segundos)
        for parcela in list(self.obras()):
            if parcela.ready_at <= self.now:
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

        # Los bancos son todos iguales (nivel 1, sin almacén) y se vacían antes de llenarse: basta
        # con pedirle a la economía lo que da uno y multiplicar.
        bancos = [p for p in self.activas() if p.blueprint.produces == economia.MONEY]
        economia.advance(
            self.cartera, bancos[:1], self.now,
            stipend_rate=settings.GAME_STIPEND_RATE, stipend_cap=settings.GAME_STIPEND_CAP)
        if bancos:
            self.cartera.money += bancos[0].stored * len(bancos)
            bancos[0].stored = ZERO
        self.cartera.money += self.cartera.stipend
        self.cartera.stipend = ZERO

    def jugar(self):
        """Jugar hasta tomar todas las celdas, o hasta que no quede nada que hacer."""
        total = (2 * self.radio + 1) ** 2 - 1
        while len(self.parcelas) < total:
            self.comprar()
            self.abrir_obras()
            segundos = self.paso()
            if segundos is None:
                break
            self.avanzar(segundos)

        resultado = self.resultado
        resultado.celdas = len(self.parcelas)
        resultado.completada = resultado.celdas == total
        resultado.segundos = self._segundos()
        for parcela in sorted(self.activas(), key=lambda p: (p.blueprint.key, p.level)):
            resultado.edificios.setdefault(parcela.blueprint.key, []).append(parcela.level)
        return resultado


def simular(semilla, radio):
    """Una partida entera. La misma semilla y el mismo radio dan el mismo resultado."""
    return Partida(semilla, radio).jugar()
