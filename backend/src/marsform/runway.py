"""**Cuánto tarda una partida.** El reloj de los hitos, jugado por un jugador racional.

> «Un test (que sea orientativo, no quiero que tarde 1 minuto en ejecutarse) que permita saber cuánto
> le llevaría a un jugador que está conectado todo el rato y tomando decisiones racionales en asumir
> cada hito (desbloquear cada chasis, alcanzar cada anillo y por último completar el mapa).»

### Qué es y qué no es

Es un **modelo**, no una partida. No hay base de datos, ni peticiones, ni celdas: hay anillos, y de
cada anillo se conocen tres cosas —cuántas celdas tiene, cuánto trabajo pide la mediana de ellas y
cuánto botín paga— porque las tres salen de las coordenadas (`terrain`). Con eso, el reloj de una
partida entera se calcula en segundos, que es lo que permite tenerlo como prueba y no como una tarde
de medición.

Lo que se simula del jugador es **la decisión**, y por eso el modelo vale: en este juego el ritmo lo
pone lo que compras, no lo rápido que pulses. Un jugador siempre conectado que siempre hace la mejor
compra es el suelo del tiempo que tarda cualquiera.

### El jugador que se simula

Sigue **el consejo del panel de la brigada** (`brigade.py`), y ésa es la coherencia que hace esto
honesto: si el panel recomienda una cosa y el simulador juega otra, uno de los dos está mal.

1. **Sostener el caudal.** Un edificio que no se puede sostener no se puede construir, así que
   primero van los productores que hacen falta para lo demás.
2. **Comprar el cuello de botella.** De las dos compras que aceleran una obra —una plaza más o una
   serie más—, la que ahorra más segundos por moneda. Es el titular del panel.
3. **Y si no, otro banco**, que es la verdad constante de esta economía: se paga en una hora.
4. **Conquistar sin parar**, siempre el anillo más cercano, que es el más barato.

### Los tres hitos

* **Cada chasis** — se desentierra tomando su celda, y las bandas (`GAME_CACHE_BANDS`) dicen en qué
  anillos está.
* **Cada anillo** — el reloj de la frontera.
* **El mapa entero** — las celdas del sector, que es el final del juego tal y como está hoy.

### Las cinco aproximaciones, dichas

1. **Se conquista anillo a anillo.** Un jugador racional toma lo barato primero y la defensa crece con
   el anillo, así que el orden es éste; lo que el modelo no reproduce es la punta radial de quien va a
   por un chasis concreto. Para el chasis, entonces, el modelo da el caso **pesimista**.
2. **Los frentes no cambian el total.** Ocho obras a la vez reparten las mismas plazas entre ocho
   celdas: cada una tarda ocho veces más y acaban ocho a la vez. El tope de frentes cambia la
   granularidad, no el caudal de trabajo — y eso, que parece un detalle, es la razón de que el modelo
   pueda ser tan simple.
3. **La celda mediana representa a su anillo.** El reparto de `GAME_DEFENCE_SPREAD` es simétrico, así
   que la mediana es una buena media y no hace falta muestrear ocho mil celdas.
4. **El botín entra entero y al momento.** No hay silos que cobrar ni cuadrillas que se descuadren: se
   mide el ritmo del juego, no la fricción de la interfaz.
5. **La aritmética va en coma flotante.** Las cifras salen de las mismas funciones que el juego
   (`operations.machine_yield`, `bands`, `work_total`) y se convierten una vez; con `Decimal` en el
   bucle interior esto tardaba más de dos minutos, y el requisito era que no llegara a uno.
"""
from decimal import Decimal

from django.conf import settings

from . import operations, terrain

ZERO = Decimal('0')

#: Los seis oficios con su fase, sacados de la única lista de fases que tiene el juego.
TRADES = [(phase['role'], phase['key']) for phase in operations.PHASES]

#: Qué taller hace cada oficio. Es la tabla que ata las dos nomenclaturas del juego —los planos van
#: por chasis y la obra va por oficio— y vive aquí porque es lo único que el simulador necesita de
#: ella. Ver `GAME_COMPONENT_LADDER`.
SHOP_OF = {
    'shooter': 'raso', 'freezer': 'cryo', 'mortar': 'mortero',
    'scout': 'zumbador', 'roller': 'rodillo', 'mender': 'remachadora',
}

#: Los talleres de autómata, para distinguirlos de la grúa y la vigía en las bandas de hallazgos.
CHASSIS = set(SHOP_OF.values())

#: Cuántas compras seguidas hace el jugador entre dos celdas. No es una salvaguarda, es el ritmo: un
#: jugador conectado no gasta cuarenta veces en el rato de una obra, y con miles de celdas por partida
#: hay ocasiones de sobra — lo que sobra del dinero se queda para la siguiente.
BUYS_PER_CELL = 12


class Colony:
    """El estado de la colonia simulada. Sólo lo que decide el ritmo.

    Nada de parcelas: para el reloj, lo único que importa de una celda tomada es que **cabe un
    edificio**, y de un edificio, lo que produce y lo que consume.
    """

    def __init__(self, role='shooter', money=None):
        self.seconds = 0.0
        self.money = float(money if money is not None else _landing_money())
        # Los talleres, **por oficio y no por chasis**: es la clave con la que pregunta la obra
        # (`machine_yield` compara oficios), y guardarlos por chasis dejaba la brigada con un oficio
        # que no existe, o sea con la obra bloqueada siempre.
        self.shops = {role: {'level': 1, 'garages': 0}}
        self.banks = 0
        self.solars = 0
        self.cells = 1
        self.free_cells = 0
        self.power = float(settings.GAME_ORIGIN_POWER)

    def seconds_for(self, ring, plus_role=None, plus_slots=0, plus_level=0):
        """Lo que tarda la celda mediana de este anillo. `None` si falta un oficio.

        **La misma fórmula que `operations.eta`, sin materializar la brigada.** `eta` recibe una
        entrada por plaza y recorre la lista entera en cada fase, que es lo correcto cuando la lista
        viene de la base de datos; aquí la brigada llega a tener cientos de plazas y esto se pregunta
        doce veces por celda conquistada. Así que se suma por fase: trabajo del tramo entre (plazas ×
        lo que rinde una). Las tres funciones de las que sale —`bands`, `phase_spec` y
        `machine_yield`— son las del juego, así que no es una segunda aritmética: es la misma cuenta
        agrupada.

        `plus_role` con `plus_slots` o `plus_level` es la pregunta «¿y si compro esto?», de donde sale
        el consejo racional.
        """
        out = 0.0
        for key, role, work in _ring_plan(ring)['work']:
            shop = self.shops.get(role)
            if shop is None:
                return None
            level = shop['level'] + (plus_level if role == plus_role else 0)
            slots = 1 + shop['garages'] + (plus_slots if role == plus_role else 0)
            rate = _yield(role, level, key) * slots
            if rate <= 0:
                return None
            out += work / rate
        return out

    @property
    def income(self):
        """Monedas por segundo. Sólo los bancos: es lo único que hace dinero."""
        return _bank_rate() * self.banks

    @property
    def slots(self):
        return sum(1 + shop['garages'] for shop in self.shops.values())


# ── lo que se lee del catálogo, una vez ──────────────────────────────────────

_PLANS = {}
_YIELDS = {}
_CACHE = {}


def _landing_money():
    from .models import Player
    return Player._meta.get_field('money').default


def _blueprint(key):
    from .models import BuildingBlueprint
    return BuildingBlueprint.objects.filter(key=key).first()


def _bank_rate():
    if 'bank_rate' not in _CACHE:
        bank = _blueprint('banco')
        _CACHE['bank_rate'] = float(bank.rate_at(1)) if bank else 0.0
    return _CACHE['bank_rate']


def median_cell(ring):
    """La celda de defensa mediana de un anillo. La misma que usa `brigade.median_cell`."""
    cells = [terrain.ring_cell(ring, step) for step in range(8 * ring)]
    cells.sort(key=lambda one: terrain.cell_defence(one[0], one[1]))
    return cells[len(cells) // 2]


def _ring_plan(ring):
    """Lo que hay que saber de un anillo, calculado una vez: su celda, su trabajo y su botín.

    Se guarda porque no cambia nunca —sale de las coordenadas— y se pregunta una vez por celda
    conquistada. Sin esto, cada consulta reordenaba las ocho mil celdas del anillo.
    """
    if ring not in _PLANS:
        x, y = median_cell(ring)
        defence = terrain.cell_defence(x, y)
        total = operations.work_total(defence)
        phases = operations.phases_for(x, y)
        _PLANS[ring] = {
            'cell': (x, y),
            'total': float(total),
            # El trabajo de cada tramo, ya en coma flotante y con su oficio al lado.
            'work': [
                (key, operations.phase_spec(key)['role'], float(end - start))
                for key, start, end in operations.bands(total, phases)
            ],
            'loot': float(min(
                defence * settings.GAME_CONQUEST_LOOT, settings.GAME_CONQUEST_LOOT_CAP)),
        }
    return _PLANS[ring]


def _yield(role, level, phase):
    """Lo que rinde una máquina de esta serie en esta fase, en coma flotante y memorizado.

    La cifra sale de `operations.machine_yield`, que es la del juego; lo que cambia son las unidades
    y el número de veces que se pregunta.
    """
    key = (role, level, phase)
    if key not in _YIELDS:
        _YIELDS[key] = float(operations.machine_yield(role, level, phase))
    return _YIELDS[key]


def _prices():
    """Los precios que el simulador necesita, leídos una vez del catálogo.

    Del catálogo y no a mano: si mañana el catálogo mueve el precio de una cochera, este reloj se
    mueve con él. Es la diferencia entre una medición y una cifra copiada.
    """
    bank, solar, garage = _blueprint('banco'), _blueprint('solar'), _blueprint('cochera')
    shops = {role: _blueprint(key) for role, key in SHOP_OF.items()}
    return {
        'bank': float(bank.cost_at(0)['money']),
        'bank_upkeep': float(bank.upkeep_at(1).get('energy', ZERO)),
        'solar': float(solar.cost_at(0)['money']),
        'solar_rate': float(solar.rate_at(1)),
        'garage_upkeep': float(garage.upkeep_at(1).get('energy', ZERO)),
        # La escalera de la cochera y la de cada taller, en coma flotante y de una vez.
        'garage_costs': [
            float(garage.cost_at(level)['money']) for level in range(garage.max_level)
        ],
        'shop_costs': {
            role: [float(one.cost_at(level)['money']) for level in range(one.max_level)]
            for role, one in shops.items() if one is not None
        },
        'shop_top': {role: one.max_level for role, one in shops.items() if one is not None},
    }


# ── el jugador racional ──────────────────────────────────────────────────────


def best_buy(colony, ring, prices):
    """La compra que más segundos de obra ahorra por moneda. El titular del panel, jugado.

    Devuelve `(coste, (qué, oficio))` o `None`. Se miran las dos compras de cada oficio que la
    colonia tiene: una plaza (cochera) y una serie (taller).
    """
    base = colony.seconds_for(ring)
    if base is None:
        return None
    best = None
    for role, shop in colony.shops.items():
        # Una plaza más. La siguiente cochera es nueva mientras quepa —ocho por taller— y ampliación
        # después: la regla de `brigade._next_garage`.
        tier = shop['garages'] // 8
        if tier < len(prices['garage_costs']):
            cost = prices['garage_costs'][tier]
            after = colony.seconds_for(ring, plus_role=role, plus_slots=1)
            if after is not None and base > after:
                gain = (base - after) / cost
                if best is None or gain > best[0]:
                    best = (gain, cost, ('garage', role))
        # Una serie más.
        if shop['level'] < prices['shop_top'].get(role, 1):
            cost = prices['shop_costs'][role][shop['level'] - 1]
            after = colony.seconds_for(ring, plus_role=role, plus_level=1)
            if after is not None and base > after:
                gain = (base - after) / cost
                if best is None or gain > best[0]:
                    best = (gain, cost, ('level', role))
    return None if best is None else (best[1], best[2])


def spend(colony, ring, prices):
    """Gastar lo que haya, en el orden del jugador racional. Devuelve cuántas compras hizo."""
    bought = 0
    for _ in range(BUYS_PER_CELL):
        margin = colony.power - (
            prices['bank_upkeep'] * colony.banks
            + prices['garage_upkeep'] * sum(one['garages'] for one in colony.shops.values())
        )
        # 1. El caudal primero: sin margen no se puede levantar nada más.
        if margin < prices['bank_upkeep'] and colony.money >= prices['solar'] \
                and colony.free_cells > 0:
            colony.money -= prices['solar']
            colony.power += prices['solar_rate']
            colony.solars += 1
            colony.free_cells -= 1
            bought += 1
            continue
        # 2. El cuello de botella de la obra.
        buy = best_buy(colony, ring, prices)
        if buy is not None and colony.money >= buy[0]:
            cost, (what, role) = buy
            # Una cochera ocupa celda; una serie, no.
            if what == 'level' or colony.free_cells > 0:
                colony.money -= cost
                if what == 'garage':
                    colony.shops[role]['garages'] += 1
                    colony.free_cells -= 1
                else:
                    colony.shops[role]['level'] += 1
                bought += 1
                continue
        # 3. Otro banco.
        if colony.money >= prices['bank'] and colony.free_cells > 0 \
                and margin >= prices['bank_upkeep']:
            colony.money -= prices['bank']
            colony.banks += 1
            colony.free_cells -= 1
            bought += 1
            continue
        return bought
    return bought


def _chassis_rings():
    """En qué anillo queda cubierta la banda de cada chasis.

    El anillo de arriba de la banda, que es el pesimista: conquistando anillo a anillo, el chasis
    aparece como muy tarde al completar el último anillo donde puede estar.
    """
    rings = {}
    for band in settings.GAME_CACHE_BANDS:
        high, key = band[1], band[2]
        if key in CHASSIS:
            rings[key] = max(rings.get(key, 0), high)
    return rings


def _role_of(chassis):
    for role, key in SHOP_OF.items():
        if key == chassis:
            return role
    return None


def reset():
    """Olvidar lo memorizado. Hace falta para comparar mapas: los planes de anillo y los
    rendimientos dependen de la configuración, y una rejilla de escenarios los cambia entre pasadas.
    """
    _PLANS.clear()
    _YIELDS.clear()
    _CACHE.clear()


def run(radius=None):
    """El reloj entero. Devuelve `(filas, hitos)`.

    `radius` recorta el sector, que es lo que permite comparar mapas de distinto tamaño sin tocar la
    configuración del juego.
    """
    radius = int(radius or settings.GAME_WORLD_RADIUS)
    prices = _prices()
    colony = Colony()
    bands = _chassis_rings()
    rows = []
    marks = {'chassis': {}, 'rings': {}, 'map': None, 'blocked': None}

    for ring in range(1, radius + 1):
        # Lo que se desenterró en los anillos ya tomados entra ahora en la brigada.
        for chassis, top in bands.items():
            role = _role_of(chassis)
            if top < ring and role and role not in colony.shops:
                colony.shops[role] = {'level': 1, 'garages': 0}
                marks['chassis'][chassis] = colony.seconds / 3600

        cells = 8 * ring
        loot = _ring_plan(ring)['loot']

        # Se conquista celda a celda, gastando por el camino: es lo que hace un jugador conectado, y
        # es lo que hace que el anillo no tarde lo que decía la brigada del principio.
        for _ in range(cells):
            each = colony.seconds_for(ring)
            if each is None:
                marks['blocked'] = {'ring': ring, 'hours': colony.seconds / 3600}
                return rows, marks
            colony.seconds += each
            colony.money += colony.income * each + loot
            colony.cells += 1
            colony.free_cells += 1
            spend(colony, ring, prices)

        marks['rings'][ring] = colony.seconds / 3600
        rows.append({
            'ring': ring,
            'cells': cells,
            'each': colony.seconds_for(ring) or 0,
            'hours': colony.seconds / 3600,
            'money': colony.money,
            'income': colony.income * 3600,
            'banks': colony.banks,
            'solars': colony.solars,
            'slots': colony.slots,
            'shops': {role: (one['level'], one['garages']) for role, one in colony.shops.items()},
        })

    marks['map'] = colony.seconds / 3600
    marks['cells'] = colony.cells
    marks['income'] = colony.income * 3600
    marks['slots'] = colony.slots
    return rows, marks
