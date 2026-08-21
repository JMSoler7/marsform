from datetime import timedelta
from decimal import ROUND_DOWN, ROUND_HALF_UP, ROUND_UP, Decimal

from django.conf import settings
from django.db import models
from django.dispatch import receiver
from django.utils import timezone

from . import levels, support, terrain

ZERO = Decimal('0')
CENTS = Decimal('0.01')
WHOLE = Decimal('1')
RATE = Decimal('0.0001')

# Upkeep charges round up, so that hammering the API cannot buy consumption for free
# by having every charge truncate to zero. To stop that from over-charging ordinary
# play, intervals shorter than this are left to accumulate into the next tick.
MIN_TICK_SECONDS = Decimal('0.25')

# How many depletion events a single tick steps through. Each resource can only run
# dry once per tick, and a few extra passes cover silos hitting their cap along the
# way; the final pass absorbs whatever interval is left regardless.
MAX_TICK_PASSES = 8


class Resource(models.TextChoices):
    """Every currency in the economy.

    Adding a resource means adding it here plus a matching DecimalField on Player;
    costs, production and upkeep only ever refer to these keys.
    """
    ENERGY = 'energy', 'Energía'
    WATER = 'water', 'Agua'
    FOOD = 'food', 'Comida'
    MONEY = 'money', 'Monedas'


def scaled_amounts(raw, multiplier=Decimal('1'), precision=WHOLE):
    """Turn a stored amount dict ({'money': '150'}) into Decimals scaled by level."""
    return {
        key: (Decimal(str(value)) * multiplier).quantize(precision, rounding=ROUND_HALF_UP)
        for key, value in (raw or {}).items()
    }


def total_upkeep(parcels, pending=()):
    """Per-second upkeep of a set of built parcels, keyed by resource.

    Dos cosas que no son la suma a secas:

    * **La depuradora.** Baja el consumo de sus vecinas, así que el consumo de una parcela
      depende de lo que tenga al lado y no solo de lo que sea. Es el único multiplicador que la
      economía de caudal admite, y es lo que hace que la forma de la ciudad importe.
    * **Las obras.** Lo que va a consumir un edificio a medio construir se cobra desde el primer
      minuto: ver `Parcel.pending_upkeep`. Llega en `pending` y no se recorre aquí porque una obra
      no está en la lista de parcelas activas.
    """
    totals = {}
    for parcel in parcels:
        relief = support.upkeep_factor(parcel, parcels)
        for resource, amount in parcel.blueprint.upkeep_at(parcel.level).items():
            totals[resource] = totals.get(resource, Decimal('0')) + amount * relief
    for extra in pending:
        for resource, amount in extra.items():
            totals[resource] = totals.get(resource, Decimal('0')) + Decimal(amount)
    return {resource: amount for resource, amount in totals.items() if amount > 0}


def total_production(parcels):
    """Per-second output of a set of built parcels, keyed by resource.

    Not every building is a producer - a soldier's post houses one soldier instead - so
    anything without an output is skipped rather than counted as producing nothing.
    """
    totals = {}
    for parcel in parcels:
        resource = parcel.blueprint.produces
        if not resource:
            continue
        totals[resource] = totals.get(resource, Decimal('0')) + parcel.blueprint.rate_at(parcel.level)
    return totals


class Player(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    # **El único recurso que se guarda.** Energía, agua y comida tenían su columna aquí, como
    # existencias con las que se pagaba; ahora son caudal — se producen y se consumen a la vez — y
    # de ellas no hay nada que almacenar. Ver `throughput`.
    money = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal('600'))
    stipend = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal('0'),
                                 help_text='Origin stipend accrued but not yet claimed')
    # Los chasis que esta colonia ya sabe fabricar, por clave de blueprint.
    #
    # Una lista y no una tabla intermedia: son media docena de claves, se leen enteras cada vez
    # que se pinta el menú de construcción y nunca se consultan de otra forma. Una tabla con
    # media docena de filas por jugador sería una junta más que mantener a cambio de nada.
    #
    # Se llena conquistando: por el mapa hay depósitos con un autómata medio enterrado, y tomar
    # esa celda es lo que enseña a la colonia a montarlo. Ver `terrain.cache_key`.
    unlocked = models.JSONField(default=list, blank=True,
                                help_text='Claves de blueprint desbloqueadas por conquista')
    # La experiencia, en bruto. El **nivel se deriva** de ella y no se guarda: dos columnas que
    # dicen lo mismo acaban discrepando, y cuando lo hacen no hay forma de saber cuál miente.
    xp = models.IntegerField(default=0, help_text='Experiencia acumulada; el nivel se deriva')
    last_tick_at = models.DateTimeField(default=timezone.now)

    def __str__(self):
        return self.user.username

    @property
    def wallet(self):
        """El monedero, que ahora solo tiene una cosa dentro.

        Energía, agua y comida han dejado de ser existencias: son capacidad, y lo único que se
        pregunta de ellas es si la producción cubre el consumo. Ver `throughput`. Se sigue
        devolviendo un diccionario por recurso — con cero en los demás — porque quien mira un
        precio no tiene por qué saber cuáles se pueden pagar.
        """
        return {
            resource.value: (self.money if resource == Resource.MONEY else ZERO)
            for resource in Resource
        }

    @property
    def level(self):
        return levels.level_for(self.xp)

    def level_progress(self):
        """`(nivel, dentro del nivel, lo que cuesta el nivel)`, para la barra de arriba."""
        return levels.progress(self.xp)

    def siege_funds(self):
        """Con cuánto dinero empieza un asedio suyo. Ver levels.siege_funds."""
        return levels.siege_funds(self.level)

    def award_xp(self, amount):
        """Sumar experiencia y decir si eso ha subido de nivel.

        Devuelve `(ganada, nivel_antes, nivel_después)`. Quien llama decide si eso merece un
        aviso; aquí no se sabe si venimos de un asedio o de un huerto.
        """
        gained = max(0, int(amount))
        if gained == 0:
            return 0, self.level, self.level
        before = self.level
        self.xp += gained
        return gained, before, self.level

    def balance(self, resource):
        """Lo que hay en el monedero de este recurso. Cero en todo lo que no sea dinero."""
        return self.money if resource == Resource.MONEY else ZERO

    def can_afford(self, cost):
        """Si se puede pagar este precio. **Los precios son solo dinero.**

        Un precio en agua no tendría sentido en el modelo nuevo: el agua no se guarda, se produce y
        se consume, así que no hay un montón del que restar. Lo que un edificio pide de agua es un
        caudal, y eso se comprueba en `can_support`, no aquí.
        """
        return self.money >= Decimal(cost.get(Resource.MONEY, 0))

    def spend(self, cost):
        self.money = (self.money - Decimal(cost.get(Resource.MONEY, 0))).quantize(
            CENTS, rounding=ROUND_DOWN)

    def earn(self, resource, amount):
        if resource != Resource.MONEY:
            return
        # Match the column's precision so the API answers with the stored balance,
        # rounding down so production is never over-credited.
        self.money = (self.money + amount).quantize(CENTS, rounding=ROUND_DOWN)

    def claim_stipend(self):
        """Move the origin's accrued stipend into the wallet, returning the amount."""
        amount = self.stipend
        if amount <= 0:
            return Decimal('0.00')
        self.earn(Resource.MONEY.value, amount)
        self.stipend = Decimal('0.00')
        return amount

    def posts(self, parcels=None):
        """Los talleres que la colonia ha levantado.

        Uno por chasis y como máximo uno de cada — son `unique` — así que esto es la lista de
        chasis que tiene, no el recuento de unidades. El recuento sale de sumar las plazas de
        cada uno: ver `Soldier.slots`. Es la diferencia que sostiene el diseño de niveles — el
        ejército crece **mejorando**, no ocupando más terreno.
        """
        if parcels is None:
            parcels = self.active_parcels()
        return [p for p in parcels if p.blueprint.kind == BuildingKind.SOLDIER]

    def soldiers(self, parcels=None):
        """The colony's soldiers, each already pointing at the post it lives in.

        The post is the soldier: its level is his level, and whether it is running is
        whether he is recovering. Wiring the loaded parcel back into the FK cache keeps
        that lookup free - reading a soldier's stats always walks through his post.
        """
        homes = {parcel.pk: parcel for parcel in self.posts(parcels)}
        if not homes:
            return []
        # `prefetch_related` y no `select_related`: los despliegues pasaron a ser varios por
        # autómata, así que ya no es una junta - es una lista, y una consulta para todas.
        soldiers = list(
            Soldier.objects.filter(parcel_id__in=homes).prefetch_related('deployments')
        )
        # Las cocheras se sellan aquí, con las parcelas ya cargadas: una plaza más para el taller
        # que tenga una pegada. Hacerlo en el modelo costaría una consulta por autómata.
        #
        # Y con **todas** las parcelas activas, no con las de los talleres: una cochera no es un
        # taller, así que `homes` no la contiene y mirar ahí era no ver ninguna nunca.
        around = self.active_parcels() if parcels is None else parcels
        for soldier in soldiers:
            soldier.parcel = homes[soldier.parcel_id]
            soldier.extra_slots = support.garage_bonus(soldier.parcel, around)
        return soldiers

    @property
    def map_seed(self):
        """La semilla con la que se coloca lo que es *de esta colonia* en el mapa.

        Hoy solo la usan las máquinas perdidas — hay una por chasis y está en un sitio distinto
        para cada jugador, ver `terrain.cache_cell` — y sale de la clave primaria porque es lo
        único estable que una colonia tiene desde el minuto uno y que no se puede repetir.
        """
        return int(self.pk or 0)

    def knows(self, blueprint):
        """Si esta colonia puede construir este blueprint.

        Lo que **no** está en `unlocked` está bloqueado, salvo lo que nace desbloqueado: los
        productores y el taller de partida. Es al revés de como suele hacerse - marcar lo
        bloqueado - y es a propósito: así un chasis nuevo entra bloqueado por defecto, y
        olvidarse de tocar esta función no regala nada.
        """
        if blueprint.kind != BuildingKind.SOLDIER:
            return True
        if blueprint.key == settings.GAME_STARTING_CHASSIS:
            return True
        return blueprint.key in (self.unlocked or [])

    def learn(self, key):
        """Apunta un chasis como desbloqueado. Devuelve si era nuevo."""
        current = list(self.unlocked or [])
        if key in current:
            return False
        current.append(key)
        self.unlocked = current
        return True

    def touches_colony(self, x, y):
        """Whether (x, y) is next to ground this colony already holds, diagonals included.

        The colony is one walled city, and a wall only means something if it encloses a
        single connected thing: a cell taken on the far side of the map would be a second
        city the first one's wall could never reach. So the frontier is the only place
        expansion can happen, one cell at a time.

        A colony holding nothing is exempt. It is the one state this rule must not create -
        no land means no frontier means no legal move ever again.
        """
        if not self.parcels.exists():
            return True
        return self.parcels.filter(
            x__gte=x - 1, x__lte=x + 1, y__gte=y - 1, y__lte=y + 1,
        ).exclude(x=x, y=y).exists()

    def active_parcels(self):
        return list(
            self.parcels.filter(level__gte=1, blueprint__isnull=False)
            .select_related('blueprint__soldier_type')
        )

    def works(self):
        """Las obras en marcha. Una parcela con `ready_at` es una obra, sea de la clase que sea."""
        return list(
            self.parcels.filter(ready_at__isnull=False, blueprint__isnull=False)
            .select_related('blueprint')
        )

    def crews(self, parcels=None):
        """Cuántas obras puede llevar a la vez esta colonia.

        Una, más una por grúa. La cuadrilla única es lo que hace que subir un taller y poner un
        banco compitan por el mismo reloj, y ésa es la tensión que el tiempo de obra viene a crear;
        ver el bloque de la obra en `settings/common.py`.
        """
        return support.crews(self.active_parcels() if parcels is None else parcels)

    def finish_works(self, now):
        """Cerrar las obras que ya han vencido. Devuelve las parcelas que han cambiado.

        Se resuelve al leer, como el resto del juego: `_tick` pasa por aquí en cada petición, así
        que no hace falta ningún proceso de fondo para que una obra termine mientras nadie mira.
        """
        done = []
        for parcel in self.parcels.filter(
                ready_at__isnull=False, ready_at__lte=now).select_related('blueprint'):
            parcel.finish_work()
            parcel.save(update_fields=['level', 'pending_level', 'ready_at'])
            done.append(parcel)
        return done

    def throughput(self, parcels=None):
        """Lo que la colonia produce y lo que consume, por recurso y por segundo.

        ### El cambio de modelo que hay detrás

        Aquí vivían doscientas líneas de simulación de escasez: silos con existencias, un punto
        fijo que iba apagando los edificios que se quedaban sin suministro, un horizonte de
        agotamiento para partir el tick por donde algo se acababa. Todo eso resolvía un problema
        que ya no existe.

        **Energía, agua y comida han dejado de ser monedas y son capacidad.** No se acumulan y no
        se gastan: se producen y se consumen a la vez, y lo único que importa de ellas es si la
        producción cubre el consumo. Y como levantar o subir un edificio **exige tener margen** —
        ver `can_support` — la colonia no puede entrar en déficit nunca: cada edificio que existe
        se comprobó antes de existir.

        Así que no hay nada que simular. Producción y consumo son dos sumas, y esta función las
        hace. Lo que se acumula es el dinero, y solo el dinero, en los bancos.
        """
        if parcels is None:
            parcels = self.active_parcels()
        production = total_production(parcels)
        # Lo que las obras van a consumir cuando terminen, cobrado ya. Ver `Parcel.pending_upkeep`:
        # es lo que impide que dos obras aprobadas por separado dejen la colonia en déficit al
        # terminar juntas.
        pending = [parcel.pending_upkeep() for parcel in self.works()]
        # **El reactor del módulo de aterrizaje.** Sin él, una colonia recién aterrizada estaría en
        # déficit desde el primer segundo — el taller con el que llega consume energía y no hay nada
        # que la produzca — y no podría construir nada. Es el suelo del que sale todo lo demás.
        production[Resource.ENERGY.value] = (
            production.get(Resource.ENERGY.value, ZERO) + settings.GAME_ORIGIN_POWER
        )
        return {'production': production,
                'consumption': total_upkeep(parcels, pending=pending)}

    def headroom(self, parcels=None, extra=None):
        """Margen por recurso: lo que se produce menos lo que se consume.

        `extra` es un consumo que todavía no existe — el del edificio que se quiere levantar — y se
        resta como si ya estuviera, que es la pregunta que el jugador está haciendo al pulsar.
        """
        rates = self.throughput(parcels)
        production = rates['production']
        consumption = dict(rates['consumption'])
        for resource, amount in (extra or {}).items():
            consumption[resource] = consumption.get(resource, ZERO) + Decimal(amount)
        return {
            resource.value: (production.get(resource.value, ZERO)
                             - consumption.get(resource.value, ZERO))
            for resource in Resource
            if resource.value != Resource.MONEY
        }

    def can_support(self, upkeep, parcels=None, credit=None):
        """Si la colonia puede sostener este consumo, y qué recurso falta si no.

        Devuelve `(puede, faltas)`, con `faltas` en unidades por segundo. `credit` es la producción
        que el propio edificio va a aportar: un pozo consume luz y produce agua, así que al
        preguntar si cabe hay que contar lo que trae además de lo que se lleva.

        Es **la** regla nueva del juego, y sustituye a que las cosas se apaguen solas: en vez de
        dejar construir y castigar después con una lámpara ámbar, no se deja construir. La misma
        información — «no te da» — llega antes y sin castigo.
        """
        margin = self.headroom(parcels, extra=upkeep)
        for resource, amount in (credit or {}).items():
            if resource != Resource.MONEY:
                margin[resource] = margin.get(resource, ZERO) + Decimal(amount)
        missing = {
            resource: -amount for resource, amount in margin.items() if amount < 0
        }
        return not missing, missing

    def advance(self, now, parcels=None):
        """Poner la colonia al día: los bancos llenan su silo y la subvención acumula.

        Y nada más. Antes esto pagaba el mantenimiento del almacén central, tiraba de los silos
        cuando se quedaba corto y apagaba edificios uno a uno partiendo el intervalo por cada
        agotamiento. Con los recursos convertidos en capacidad no hay nada que cobrar: el consumo
        y la producción se cancelan en el momento, y lo único que se acumula es dinero.

        Devuelve las parcelas cuyo estado ha cambiado, igual que antes.
        """
        # Lo primero: cerrar las obras vencidas. Un banco que terminó hace media hora tiene que
        # estar produciendo antes de que se cuente lo que ha producido.
        self.finish_works(now)

        elapsed = Decimal(str(max(0.0, (now - self.last_tick_at).total_seconds())))
        if elapsed < MIN_TICK_SECONDS:
            # Leave the clock where it is so this interval is not lost, just deferred.
            return []
        self.last_tick_at = now

        self.stipend = min(
            settings.GAME_STIPEND_CAP,
            self.stipend + settings.GAME_STIPEND_RATE * elapsed,
        ).quantize(CENTS, rounding=ROUND_DOWN)

        if parcels is None:
            parcels = self.active_parcels()

        touched = []

        # ── la munición de las baterías ───────────────────────────────────
        #
        # Cuesta monedas por hora **mientras disparan**, y ése es el freno de la artillería: sin un
        # coste variable, la jugada óptima sería bombardear todas las celdas de la frontera todo el
        # rato. Con él hay que decidir cuál merece el gasto.
        #
        # Y si no se puede pagar, **callan**. Es el estado de fallo correcto: se ve en el mapa —el
        # objetivo deja de ablandarse— y se arregla con dinero, que es lo que faltaba. Dejarlas
        # disparando a crédito sería regalar el efecto.
        firing = [
            parcel for parcel in parcels
            if parcel.blueprint.key == support.BATTERY and parcel.firing
        ]
        if firing:
            bill = (support.BATTERY_AMMO_PER_HOUR * len(firing) * elapsed
                    / Decimal('3600')).quantize(CENTS, rounding=ROUND_DOWN)
            if bill > self.money:
                self.money = ZERO
                for parcel in firing:
                    parcel.cease()
                    parcel.save(update_fields=['target_x', 'target_y', 'aimed_at'])
            elif bill > ZERO:
                self.money -= bill

        # ── las cargas de demolición ──────────────────────────────────────
        #
        # El silo fabrica una cada `MAGAZINE_HOURS` y guarda unas pocas. Se acumula en `stored`,
        # igual que las monedas de un banco, porque es lo mismo: una tasa que llena un depósito con
        # tope. Es el único sitio del juego donde algo que no es dinero se guarda, y se puede
        # porque una carga no es un recurso — es un objeto, y se gasta de uno en uno.
        for parcel in parcels:
            if parcel.blueprint.key != support.MAGAZINE:
                continue
            made = elapsed / (support.MAGAZINE_HOURS * Decimal('3600'))
            stock = min(Decimal(support.MAGAZINE_STOCK), parcel.stored + made)
            if stock != parcel.stored:
                parcel.stored = stock.quantize(CENTS, rounding=ROUND_DOWN)
                touched.append(parcel)

        for parcel in parcels:
            if parcel.blueprint.produces != Resource.MONEY:
                continue
            capacity = parcel.silo_capacity(parcels)
            filled = min(
                capacity,
                parcel.stored + parcel.blueprint.rate_at(parcel.level) * elapsed,
            ).quantize(CENTS, rounding=ROUND_DOWN)
            if filled != parcel.stored:
                parcel.stored = filled
                touched.append(parcel)
        return touched


class BuildingKind(models.TextChoices):
    """What a building is for. Producers fill a silo; a soldier's post *is* a soldier.

    Adding a kind is how the colony grows new mechanics without every building having to
    pretend it produces a resource.
    """
    PRODUCER = 'producer', 'Productor'
    SOLDIER = 'soldier', 'Soldado'
    # Los ocho que no producen: los tres de logística y los cinco de conquista. Lo que hace cada
    # uno está en `support.py`; el `kind` solo existe para que el menú de construir y los paneles
    # no tengan que preguntar por clave.
    SUPPORT = 'support', 'Apoyo'


class BuildingBlueprint(models.Model):
    """Something that can be built on a parcel (e.g. 'huerto', 'raso').

    A soldier blueprint points at the SoldierType it raises, and that is the whole of the
    army's plumbing: one parcel, one building, one soldier, whose numbers are the type's
    scaled by the building's level. So "train a soldier" is "build", "make him better" is
    "upgrade", and both are already implemented for every other building on the map.
    """
    key = models.SlugField(unique=True)
    name = models.CharField(max_length=50)
    icon = models.CharField(max_length=8, default='🏗️')
    description = models.CharField(max_length=200, blank=True)
    kind = models.CharField(max_length=20, choices=BuildingKind.choices, default=BuildingKind.PRODUCER)
    produces = models.CharField(max_length=20, choices=Resource.choices, null=True, blank=True,
                                default=Resource.FOOD, help_text='Null for buildings that produce nothing')
    soldier_type = models.OneToOneField('SoldierType', null=True, blank=True, related_name='blueprint',
                                        on_delete=models.SET_NULL,
                                        help_text='Set on soldier posts; null for producers')
    base_build_cost = models.JSONField(default=dict, help_text='{"money": "150", "food": "100"}')
    base_upgrade_cost = models.JSONField(default=dict, help_text='Cost of level 1 -> 2, scaled by level_growth')
    base_upkeep = models.JSONField(default=dict, help_text='Resources consumed per second at level 1')
    base_capacity = models.DecimalField(max_digits=15, decimal_places=2,
                                        help_text='Storage at level 1; unused on a soldier post')
    base_rate = models.DecimalField(max_digits=10, decimal_places=4, help_text='Resources produced per second at level 1')
    level_growth = models.DecimalField(max_digits=6, decimal_places=3, default=Decimal('1.6'))
    # Si la colonia solo puede tener uno.
    #
    # Los talleres lo son, y de esa decisión cuelga la mitad del juego: si se pudieran levantar
    # diez trípodes, subir de nivel no tendría rival y la escalera de hitos - «al nivel 5, dos
    # autómatas» - no significaría nada, porque dos parcelas más ya te daban dos autómatas. Con
    # el taller único, la única forma de tener más ejército es **mejor ejército**, y eso se paga
    # con dinero, que es lo que empuja a construir bancos.
    unique = models.BooleanField(default=False,
                                 help_text='Si la colonia solo puede tener uno de estos')
    # Lo que tarda la obra, en segundos. Plano por edificio, porque los productores no suben de
    # nivel: un solar es un minuto y un banco una hora, y eso no cambia nunca. En un taller es el
    # tiempo del primer nivel y de ahí crece con `GAME_BUILD_GROWTH`.
    build_seconds = models.PositiveIntegerField(
        default=300, help_text='Segundos de obra. En un taller, los del primer nivel')
    max_level = models.IntegerField(default=10)
    order = models.IntegerField(default=0, help_text='Position in the build menu, cheapest chain first')

    class Meta:
        ordering = ('order', 'id')

    def __str__(self):
        return self.name

    def growth_at(self, level):
        """What this building's level multiplies everything by.

        Cost, upkeep, output - and, on a soldier post, the soldier's damage and hit points.
        One number per building line, deliberately: a level 5 raso then costs roughly what
        his numbers are worth, without a second curve to keep in step with this one.
        """
        return self._growth(level)

    def _growth(self, level):
        return self.level_growth ** (level - 1)

    def capacity_at(self, level):
        if level < 1:
            return Decimal('0')
        return self.base_capacity * self._growth(level)

    def rate_at(self, level):
        if level < 1:
            return Decimal('0')
        return self.base_rate * self._growth(level)

    def upkeep_at(self, level):
        if level < 1:
            return {}
        return scaled_amounts(self.base_upkeep, self._growth(level), RATE)

    def cost_at(self, current_level):
        """Cost to go from current_level to current_level + 1 (0 means the initial build)."""
        if current_level < 1:
            return scaled_amounts(self.base_build_cost)
        return scaled_amounts(self.base_upgrade_cost, self.level_growth ** current_level)

    def build_time(self, current_level):
        """Segundos de obra para pasar de `current_level` al siguiente.

        Levantar de cero cuesta lo que dice el plano. Subir un nivel cuesta eso mismo crecido a
        `GAME_BUILD_GROWTH`, que es más suave que la curva del coste: ver el bloque de la obra en
        `settings/common.py` para por qué las dos curvas no son la misma.
        """
        if current_level < 1:
            return int(self.build_seconds)
        return int(self.build_seconds * (settings.GAME_BUILD_GROWTH ** current_level))


class Parcel(models.Model):
    x = models.IntegerField()
    y = models.IntegerField()
    owner = models.ForeignKey(Player, null=True, blank=True, related_name='parcels', on_delete=models.SET_NULL)
    conquered_at = models.DateTimeField(null=True, blank=True)
    blueprint = models.ForeignKey(BuildingBlueprint, null=True, blank=True, on_delete=models.SET_NULL)
    level = models.IntegerField(default=0)
    stored = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal('0'),
                                 help_text='Produced but not yet collected')
    # Defence left after the last assault. Null means untouched, so the cell is at the
    # full strength its coordinates imply - the overwhelming majority of the map, which
    # is why it is stored this way instead of seeding a row per cell.
    defence = models.DecimalField(max_digits=20, decimal_places=2, null=True, blank=True,
                                  help_text='Defence left after the last assault; null means full')
    defence_at = models.DateTimeField(null=True, blank=True,
                                      help_text='When that defence was measured, for the regen')
    # ── la obra ───────────────────────────────────────────────────────────
    #
    # Dos columnas, y con ellas se cuentan las tres obras que existen:
    #
    # | obra      | level | pending_level |
    # | ---       | ---   | ---           |
    # | construir | 0     | 1             |
    # | subir     | n     | n + 1         |
    # | mudar     | 0     | el que tenía  |
    #
    # De ahí sale gratis la regla que importa: `active_parcels` filtra por `level >= 1`, así que un
    # edificio nuevo no produce ni consume hasta que está, uno que se muda tampoco, y uno que sube
    # de nivel **sigue funcionando mientras suben** — que es lo justo, porque ya estaba.
    ready_at = models.DateTimeField(null=True, blank=True,
                                    help_text='Cuándo termina la obra; nulo si no hay obra')
    # ── la puntería de una batería ────────────────────────────────────────
    #
    # A qué celda enemiga está disparando, y desde cuándo. Tres columnas y solo significan algo en
    # una batería de sitio; van aquí y no en una tabla aparte porque **una batería es una parcela**
    # igual que un banco es una parcela, y una tabla de uno a uno con `Parcel` no compraría nada.
    #
    # `aimed_at` es la hora de empezar, no un acumulado: la supresión se calcula al leer, como la
    # defensa de una celda y como el silo de un banco. Así mudar la batería o cambiar de objetivo
    # borra el progreso sin tener que acordarse de restar nada — y eso es diseño, no comodidad: una
    # batería que pudiera moverse conservando su trabajo dejaría de ser «poder en una dirección».
    target_x = models.IntegerField(null=True, blank=True)
    target_y = models.IntegerField(null=True, blank=True)
    aimed_at = models.DateTimeField(null=True, blank=True,
                                    help_text='Desde cuándo dispara a ese objetivo')
    pending_level = models.IntegerField(
        default=0, help_text='El nivel que tendrá al terminar la obra')

    class Meta:
        unique_together = ('x', 'y')

    def __str__(self):
        return f'Parcel ({self.x},{self.y})'

    @property
    def is_origin(self):
        return (self.x, self.y) == tuple(settings.GAME_ORIGIN)

    @property
    def ring(self):
        return terrain.cell_ring(self.x, self.y)

    @property
    def is_boss(self):
        """Si aquí hay un nido de jefe. Sale de las coordenadas, como todo el mapa."""
        return terrain.is_boss(self.x, self.y)

    @property
    def working(self):
        """Si aquí hay una obra en marcha."""
        return self.ready_at is not None

    def build_left(self, now=None):
        """Segundos que le quedan a la obra. Cero si no hay obra o si ya venció."""
        if self.ready_at is None:
            return 0
        now = now or timezone.now()
        return max(0, int((self.ready_at - now).total_seconds()))

    def start_work(self, level, now, seconds=None):
        """Poner una obra en marcha hacia `level`."""
        self.pending_level = level
        span = self.blueprint.build_time(self.level) if seconds is None else seconds
        self.ready_at = now + timedelta(seconds=int(span))

    def finish_work(self):
        """Dar la obra por terminada.

        El silo no se toca: al construir ya está a cero, al subir de nivel lo que había sigue
        siendo suyo, y al mudarse el edificio llega con lo que llevaba dentro.
        """
        self.level = max(self.level, self.pending_level)
        self.pending_level = 0
        self.ready_at = None

    def pending_upkeep(self):
        """El consumo que la obra va a añadir cuando termine, y que **ya se cobra**.

        No es sabor, es corrección. Si dos obras comprueban el margen por separado y las dos pasan,
        al terminar juntas la colonia queda en déficit — el único estado que la economía de caudal
        garantiza que no existe. Cobrando desde el primer minuto, `can_support` sigue diciendo la
        verdad sin necesidad de un sistema de reservas.

        Es una diferencia, así que sirve igual para las tres obras: al construir, el nivel actual
        es 0 y su consumo también, y sale el consumo entero.
        """
        if not self.working or self.blueprint_id is None:
            return {}
        after = self.blueprint.upkeep_at(self.pending_level)
        before = self.blueprint.upkeep_at(self.level)
        delta = {}
        for resource, amount in after.items():
            extra = Decimal(amount) - Decimal(before.get(resource, ZERO))
            if extra > ZERO:
                delta[resource] = extra
        return delta

    @property
    def firing(self):
        """Si esta batería está disparando a algo ahora mismo."""
        return (self.aimed_at is not None
                and self.target_x is not None and self.target_y is not None)

    def aim(self, x, y, now):
        self.target_x, self.target_y, self.aimed_at = x, y, now

    def cease(self):
        """Alto el fuego. Se pierde el ablandamiento acumulado, que es todo el coste de mover."""
        self.target_x, self.target_y, self.aimed_at = None, None, None

    def suppression(self, now=None):
        """Cuánta defensa le está quitando al objetivo, de 0 a `BATTERY_CEILING`."""
        if not self.firing or self.level < 1:
            return ZERO
        hours = Decimal(str(
            max(0.0, ((now or timezone.now()) - self.aimed_at).total_seconds()))) / Decimal('3600')
        return support.suppression(hours)

    def silo_capacity(self, parcels=()):
        """Lo que le cabe en el silo, contando el almacén que tenga al lado.

        Solo los bancos tienen silo: en todo lo demás `base_capacity` es cero y esto devuelve cero
        sin necesidad de saber de qué edificio se trata.
        """
        if self.blueprint_id is None or self.level < 1:
            return ZERO
        return self.blueprint.capacity_at(self.level) * support.capacity_factor(self, parcels)

    def rush_price(self, now=None):
        """Lo que cuesta terminar la obra ahora mismo, en monedas.

        Lo que queda de obra, en proporción del coste en monedas de lo que se está construyendo,
        por `GAME_RUSH_FACTOR`. **Mal precio a propósito**: es una salida de emergencia y un
        sumidero de dinero, no una costumbre. Y escala solo, porque se mide contra el coste del
        propio edificio.
        """
        left = self.build_left(now)
        if not left or self.blueprint_id is None:
            return ZERO
        total = max(1, self.blueprint.build_time(self.level))
        money = Decimal(self.blueprint.cost_at(self.level).get(Resource.MONEY.value, ZERO))
        share = Decimal(left) / Decimal(total)
        return (money * share * settings.GAME_RUSH_FACTOR).quantize(WHOLE, rounding=ROUND_UP)

    def max_defence(self):
        return terrain.cell_defence(self.x, self.y)

    def loot(self):
        """Coins a colony takes off this cell for winning it.

        Measured against the cell's *full* defence rather than whatever a previous assault
        left standing, so the payout is for the ground taken and not for the number of
        attempts it took. Grinding a cell down over three sieges pays exactly what taking
        it in one does.
        """
        payout = self.max_defence() * settings.GAME_CONQUEST_LOOT
        if self.is_boss:
            payout *= settings.GAME_BOSS_LOOT
        return payout.quantize(WHOLE, rounding=ROUND_DOWN)

    def current_defence(self, now=None):
        """Defence right now, healing back towards full since the last assault.

        Computed on read rather than ticked, the same way the colony's economy is: a map
        has far more cells than a player will ever touch, and only the ones that have
        actually been attacked carry any state worth advancing.
        """
        ceiling = self.max_defence()
        if self.defence is None or self.defence_at is None:
            return ceiling
        if now is None:
            now = timezone.now()
        elapsed = Decimal(str(max(0.0, (now - self.defence_at).total_seconds())))
        healed = self.defence + ceiling / settings.GAME_DEFENCE_RECOVERY * elapsed
        return min(ceiling, healed).quantize(terrain.STEP, rounding=ROUND_HALF_UP)

    def record_assault(self, defence_left, now):
        """Remember the damage an assault left behind, so it heals from there."""
        self.defence = Decimal(defence_left)
        self.defence_at = now

    @property
    def soldier_type(self):
        """The kind of soldier this parcel raises, or None if it is not a post."""
        return self.blueprint.soldier_type if self.blueprint_id else None

    def raze(self):
        """Level whatever was built here.

        Free ground never has a working building on it. That is one invariant, and both
        ends of it matter: the map draws a parcel's building whether or not it has an
        owner, so a leftover post on unowned ground reads as an army unit sitting on land
        nobody has conquered - and whoever took that cell next would inherit the building,
        and now the soldier standing in it, for nothing.
        """
        if self.pk:
            Soldier.objects.filter(parcel=self).delete()
        self.blueprint = None
        self.level = 0
        self.stored = Decimal('0')

    def capture(self, player, now):
        # You take the ground, not the building on it. Nothing on the map should be
        # standing here anyway - see raze() - so this is the belt to that braces.
        self.raze()
        self.owner = player
        self.conquered_at = now
        # Cleared rather than zeroed: if this cell is ever free again it should be worth
        # defending, not a permanent hole in the map.
        self.defence = None
        self.defence_at = None

    def capacity(self):
        return self.blueprint.capacity_at(self.level) if self.blueprint_id else Decimal('0')

    def produce(self, seconds):
        """Add a step's worth of output, deliberately *not* capped yet.

        Upkeep is served out of this same flow, so the silo's cap has to apply to what
        survives the bill. Capping the inflow first would let an hour of production be
        trimmed to the cap and then billed for more than the cap holds, which silently
        forgives the difference.
        """
        self.stored += self.blueprint.rate_at(self.level) * seconds

    def clamp_storage(self):
        """Trim whatever overflowed the silo once the bill has been paid."""
        self.stored = min(self.capacity(), self.stored).quantize(CENTS, rounding=ROUND_DOWN)

    def collect(self, player):
        """Move this parcel's storage into the player's wallet, returning the amount."""
        amount = self.stored
        if amount <= 0 or not self.blueprint.produces:
            return Decimal('0')
        player.earn(self.blueprint.produces, amount)
        self.stored = Decimal('0')
        return amount


class SoldierRole(models.TextChoices):
    """Qué hace un autómata en el tablero.

    Es lo que rompe la única jugada dominante que tenía el asedio. Con un solo rol - disparar
    al más cercano - la respuesta óptima era siempre la misma: repartirse a distancia dos del
    camino. Con seis roles que piden cosas distintas, la colocación pasa a depender de *qué*
    llevas y no solo de dónde te pones.

    **Ninguno de los seis necesita puntos de vida, y eso no es casualidad.** Un autómata no
    recibe daño - ver `Soldier` - así que un rol que dependa de que le peguen no cabe en este
    motor. El caso que lo enseña es el rodillo: la idea de partida era «tapona la casilla y hay
    que matarlo», y eso pedía vida. Lo que hace en su lugar - ser el único que se puede plantar
    *en* el camino, y aplastar todo lo que le pasa al lado - da la misma decisión de colocación
    sin romper la invariante.
    """

    SHOOTER = 'shooter', 'Tirador'
    # No hace daño: enfría a todo lo que tiene a tiro y le dobla el tiempo de cruzar una
    # casilla. No mata a nadie y multiplica lo que matan los demás.
    FREEZER = 'freezer', 'Criogénica'
    # Dispara cada `cadence` ticks a la casilla donde más bichos hay, y revienta todo lo que
    # esté a `splash` de distancia. Devastador contra una horda, flojo contra un solo pesado.
    MORTAR = 'mortar', 'Mortero'
    # No hace daño ni la toca nadie: da **un punto de alcance** a todo lo amigo que tenga
    # dentro de su radio. Es el multiplicador de los que ya están, no una unidad más.
    SCOUT = 'scout', 'Explorador'
    # Alcance 1 y mucha pegada, y golpea a **todo** lo que tiene pegado a la vez. Es el único
    # que se planta en el camino, que es lo que le da sentido tener un alcance de una casilla.
    ROLLER = 'roller', 'Rodillo'
    # Cada `cadence` ticks devuelve `power` de control a la cabeza de puente, hasta el tope con
    # el que empezó el asedio. La única unidad que toca el marcador directamente.
    MENDER = 'mender', 'Remachadora'


class SoldierType(models.Model):
    """A kind of soldier, at level 1.

    Dos números definen uno: lo que pega y hasta dónde llega. No tiene vida, y es
    deliberado - lo que se puede perder en un asedio es el terreno que controlas, no
    soldados - así que un veterano o un mago es una fila nueva aquí más el blueprint que lo
    levanta, y nada de código.

    These are the *base* figures. What a particular soldier is worth is these scaled by
    the level of his post - see BuildingBlueprint.growth_at - so the same type covers a
    raw recruit and a ten-year veteran without a second table.
    """
    key = models.SlugField(unique=True)
    name = models.CharField(max_length=50)
    icon = models.CharField(max_length=8, default='🪖')
    description = models.CharField(max_length=200, blank=True)
    power = models.DecimalField(max_digits=10, decimal_places=2,
                               help_text='Damage dealt per tick at level 1')
    role = models.CharField(max_length=12, choices=SoldierRole.choices,
                            default=SoldierRole.SHOOTER,
                            help_text='Qué hace en el tablero')
    # Ticks entre acciones. 1 es «cada tick», que es lo que hacen el tirador y la criogénica.
    cadence = models.IntegerField(default=1, help_text='Ticks entre disparos')
    # Radio de salpicadura en casillas. 0 es un solo objetivo.
    # Radios, en casillas y **con decimal**: el alcance es un círculo y un círculo no cae en
    # números enteros. Un alcance 3 es un radio de tres casillas medido en línea recta, y la
    # salpicadura de 1,4 es la que sigue cogiendo las diagonales de una casilla.
    splash = models.DecimalField(max_digits=4, decimal_places=1, default=Decimal('0'),
                                 help_text='Radio de explosión en casillas')
    # How far it shoots, in cells. Attackers only reach what is next to them, so anything
    # above 1 can fight without being fought - which is what makes placement the skill.
    # Deliberately *not* scaled by level: range is what tells two types apart, and levelling
    # into it would let one type quietly become another.
    reach = models.DecimalField(max_digits=4, decimal_places=1, default=Decimal('3'),
                                help_text='Radio de alcance en casillas, en línea recta')
    # Cuánto multiplica el daño cada nivel del taller.
    #
    # **Separado de `level_growth`, que es lo que cuesta subirlo, y la separación está medida.**
    # Compartían un número por elegancia — «un solo número por línea de edificio» — y con el banco
    # de pruebas delante se vio lo que costaba: una máquina dispara una vez por tick y el daño se
    # acumula en el objetivo, así que en cuanto el daño iguala la vida de un bicho, subirlo más no
    # mata a nadie más. Con el coste y el daño creciendo los dos a 1,35, eso pasaba en el nivel 5 y
    # de ahí al 20 los tramos de daño eran decoración: el jugador pagaba y no notaba nada.
    #
    # A 1,2 el daño nunca se despega de la vida del bicho — que crece con la raíz de la defensa de
    # la celda — así que cada tramo mata algo más, y el coste sigue creciendo a 1,35, que es el
    # grindeo de dinero que el diseño quiere que duela. Ver `manage.py balance`.
    power_growth = models.DecimalField(max_digits=6, decimal_places=3, default=Decimal('1.2'),
                                       help_text='Lo que multiplica el daño cada nivel')
    # La escalera de hitos: qué gana este chasis y en qué nivel.
    #
    # `{"5": {"slots": 2}, "10": {"targets": 2}}` — la clave es el nivel y el valor, lo que pasa a
    # valer a partir de ahí. Se aplican acumulándose, así que un chasis de nivel 12 lleva lo del 5
    # y lo del 10.
    #
    # **Datos y no código, y es la decisión que sostiene todo el diseño de niveles.** Subir un
    # taller no puede ser solo «pega un poco más»: a los cuatro niveles el jugador deja de notar
    # la diferencia y subir deja de ser una decisión. Lo que lo arregla es alternar tramos de daño
    # con saltos que cambian *qué hace* la unidad — otro autómata en el tablero, dos objetivos a la
    # vez, un radio más de frío — y eso son escalones que se recuerdan. Aquí caben sin escribir una
    # línea de motor por chasis: las claves que el simulador entiende están en `abilities_at`.
    milestones = models.JSONField(default=dict, blank=True,
                                  help_text='{"5": {"slots": 2}} — qué gana y en qué nivel')
    # Lo que cuesta plantarlo en un tablero, del presupuesto del asedio.
    #
    # **Plano, sin escalar por nivel.** Un veterano cuesta lo mismo que un recluta, y es
    # deliberado: el plantel no se elige, es el que se construyó, así que cobrar más por el
    # soldado bueno sería cobrar dos veces por haber invertido en él - una al subir el puesto y
    # otra cada vez que se usa - y el jugador acabaría llevando al peor al frente.
    deploy_cost = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal('40'),
                                      help_text='Coste de desplegarlo, del presupuesto')
    order = models.IntegerField(default=0, help_text='Position in the army panel')

    class Meta:
        ordering = ('order', 'id')

    def __str__(self):
        return self.name

    def abilities_at(self, level):
        """Qué sabe hacer este chasis en este nivel.

        Las columnas dan el punto de partida y los hitos lo pisan, en orden de nivel. Lo que
        devuelve es lo único que el motor de asedio lee de una unidad además de su daño:

        | clave | qué significa |
        | --- | --- |
        | `slots` | cuántas copias de este autómata caben en un tablero |
        | `targets` | a cuántos bichos pega a la vez el que dispara |
        | `reach` | alcance en casillas — radio de observación en el explorador |
        | `cadence` | ticks entre acciones |
        | `splash` | radio de la explosión del mortero |
        | `spot` | cuánto alcance regala el explorador |
        | `chill_factor` | por cuánto multiplica la nevera el tiempo de cruzar |
        | `chill_ticks` | cuántos ticks dura su frío al salir del alcance |

        Las cuatro últimas solo aparecen si un hito las pone; el motor tiene su propio valor por
        defecto para cada una, así que un chasis que no las mencione se comporta como siempre.
        """
        out = {
            'slots': 1,
            'targets': 1,
            # Los radios van en Decimal, no en entero: el alcance es un círculo. Los hitos que los
            # pisan traen su valor como texto en el JSON, así que se normalizan al leerlos.
            'reach': Decimal(self.reach),
            'cadence': max(1, self.cadence),
            'splash': Decimal(self.splash),
        }
        for at, gains in sorted((int(k), v) for k, v in (self.milestones or {}).items()):
            if at <= level:
                out.update(gains)
        for key in ('reach', 'splash'):
            out[key] = Decimal(str(out[key]))
        return out

    def ladder(self):
        """La escalera ordenada, para que la interfaz pueda enseñar lo que viene."""
        return [
            {'level': at, 'gains': gains}
            for at, gains in sorted((int(k), v) for k, v in (self.milestones or {}).items())
        ]


class Soldier(models.Model):
    """Un soldado, viviendo en el puesto que lo levantó.

    Una fila por soldado y no un recuento por tipo, porque un soldado es un personaje: el
    nivel de su puesto es su nivel, así que dos rasos de la misma colonia pueden valer cosas
    muy distintas.

    **No tiene vida, y por eso no tiene estado propio.** Lo que se pierde en un asedio es el
    control del terreno, no gente: los soldados son torretas que se colocan, disparan y
    vuelven a casa enteras. Eso quita de encima toda la convalecencia - curación, relevo,
    puntos de vida prestados al frente y devueltos al volver - que era la mitad de la
    plomería del ejército y no decidía ninguna partida: un asedio perdido ya costaba tiempo
    porque la celda se recuperaba, y encima cobraba una segunda espera por los heridos.

    Todo lo que es - daño, alcance, nivel - se lee del parcel, que es lo que impide que el
    edificio y el personaje lleguen a discrepar.
    """

    parcel = models.OneToOneField(Parcel, related_name='soldier', on_delete=models.CASCADE)

    class Meta:
        ordering = ('parcel__blueprint__order', 'id')

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # Lo que añade una cochera pegada. Nulo quiere decir «todavía no se sabe»; ver
        # `extra_slots`, que lo resuelve preguntando si nadie lo ha sellado antes.
        self._extra_slots = None

    def __str__(self):
        return f'{self.soldier_type.name} lv{self.level} at ({self.parcel.x},{self.parcel.y})'

    @property
    def soldier_type(self):
        """El chasis que monta su taller, o `None` si su parcela ya no es un taller."""
        return self.parcel.soldier_type

    @property
    def level(self):
        return self.parcel.level

    @property
    def abilities(self):
        """Lo que sabe hacer ahora mismo, según el nivel de su taller.

        Vacío si su parcela ya no es un taller. Es un estado que existe de verdad — una fila que
        se quedó huérfana porque el edificio se arrasó o se sustituyó, que es justo lo que limpia
        la migración 0012 — y contestar con una excepción a «cuántas plazas tienes» convertiría
        una inconsistencia de datos en un error 500 al pintar el mapa.
        """
        kind = self.soldier_type
        if kind is None:
            return {'slots': 0, 'targets': 0, 'reach': 0, 'cadence': 1, 'splash': 0}
        return kind.abilities_at(self.level)

    @property
    def slots(self):
        """Cuántas copias de este autómata caben en un tablero.

        Dos al nivel 1 en el Trípode, una en los demás, y sube en los hitos del taller. Más lo que
        añada una cochera pegada, que es la única forma de tener más máquinas sin subir de nivel:
        la cantidad se compra con terreno y la calidad con dinero.
        """
        return int(self.abilities['slots']) + self.extra_slots

    @property
    def extra_slots(self):
        """Las plazas que añade una cochera pegada a su taller.

        Se deja **sellar desde fuera** por `Player.soldiers`, que ya tiene las parcelas de la colonia
        cargadas: así el caso normal no hace ninguna consulta. Cuando nadie lo ha sellado —un soldado
        traído por su cuenta— se pregunta a la base de datos y se guarda en la instancia, que son
        seis consultas diminutas como mucho y nunca una por celda del mapa.
        """
        if self._extra_slots is None:
            self._extra_slots = support.GARAGE_SLOTS if Parcel.objects.filter(
                owner_id=self.parcel.owner_id,
                blueprint__key=support.GARAGE,
                level__gte=1,
                x__gte=self.parcel.x - 1, x__lte=self.parcel.x + 1,
                y__gte=self.parcel.y - 1, y__lte=self.parcel.y + 1,
            ).exists() else 0
        return self._extra_slots

    @extra_slots.setter
    def extra_slots(self, value):
        self._extra_slots = int(value)

    @property
    def deployed_count(self):
        """Cuántas copias suyas hay ya en un tablero."""
        return self.deployments.count()

    @property
    def deployed(self):
        """Si **ya no le quedan plazas** que plantar en el tablero.

        Antes era «si está en un tablero», que con una sola plaza era lo mismo. Con la escalera de
        hitos ya no: un taller de nivel 5 pone dos autómatas, así que lo que la bandeja necesita
        saber es si queda alguno por sacar, no si hay alguno fuera.
        """
        return self.deployed_count >= self.slots

    @property
    def at_front(self):
        """Si tiene **alguna** copia en un tablero.

        No es lo mismo que `deployed`, y confundirlas era un bug: la mudanza de un taller se
        prohíbe porque su máquina no está en casa para recoger, y con `deployed` — que solo es
        cierto cuando **no queda ninguna plaza libre** — un taller de dos plazas con una máquina
        peleando se podía mudar. Con una sola plaza las dos preguntas daban la misma respuesta, así
        que el error estuvo latente hasta que el Trípode salió con dos.
        """
        return self.deployed_count > 0

    def power(self):
        """Daño que hace por tick. Subir el nivel del taller es lo que lo sube.

        Con la curva del **chasis** y no con la del edificio: lo que cuesta subir un taller y lo
        que gana su máquina al subirlo son dos cosas distintas, y hacerlas crecer al mismo ritmo
        es lo que dejaba media escalera sin efecto. Ver `SoldierType.power_growth`.
        """
        kind = self.soldier_type
        if kind is None:
            return Decimal('0')
        growth = kind.power_growth ** (self.level - 1)
        return (kind.power * growth).quantize(CENTS, rounding=ROUND_DOWN)


class Siege(models.Model):
    """One attempt at taking a cell.

    Persistent on purpose. The battle is not a modal that vanishes when the tab closes -
    it is a thing happening on a cell, with soldiers standing in it, that the player can
    come back to. It is also what makes the server the authority: waves are resolved here,
    from state the client never touches.
    """
    ACTIVE = ''
    WON = 'won'
    LOST = 'lost'
    ABANDONED = 'abandoned'

    player = models.ForeignKey(Player, related_name='sieges', on_delete=models.CASCADE)
    parcel = models.ForeignKey('Parcel', related_name='sieges', on_delete=models.CASCADE)
    # Frozen at the start rather than recomputed: the arena a player planned against must
    # not shift under them because a balance constant changed mid-siege.
    board = models.JSONField(default=dict, help_text='Arena layout: size, entries, rubble')
    waves = models.JSONField(default=list, help_text='The attacking force, wave by wave')
    wave = models.IntegerField(default=0, help_text='Waves already resolved')
    control = models.DecimalField(max_digits=6, decimal_places=2,
                                 help_text='Share of the cell still held, 0-100')
    # Con cuánto control empezó este asedio, que ya no es una constante: un búnker lo sube un 25 %.
    # Se guarda en vez de recalcularse porque es **el tope de la remachadora** — recose hasta donde
    # estaba al empezar, no hasta cien — y ese tope tiene que ser el mismo durante todo el asedio
    # aunque el búnker se mude o se derribe a mitad.
    ceiling = models.DecimalField(max_digits=6, decimal_places=2, default=Decimal('100'),
                                  help_text='El control con el que empezó, y el tope del remache')
    # El dinero de este asedio. Empieza en función del nivel del jugador, se gasta plantando
    # unidades y crece matando bichos y cerrando oleadas. Muere con el asedio: no es la cartera
    # de la colonia, y por eso perder no cuesta monedas - ver GAME_SIEGE_FUNDS_BASE.
    budget = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal('0'),
                                 help_text='Dinero disponible dentro de este asedio')

    # ── lo que hace posible desplegar en caliente ───────────────────────────
    #
    # Una oleada se resuelve de una pasada y viaja al navegador como grabación, así que meter
    # una unidad a mitad de oleada no puede ser «avisar al simulador»: no hay simulador
    # corriendo. Lo que se hace es **rehacer la oleada entera** con el refuerzo apuntado en el
    # tick en el que entró. Como el simulador no tiene dados, los ticks anteriores al refuerzo
    # salen idénticos y el cliente puede seguir reproduciendo donde estaba.
    #
    # Para poder rehacerla hay que saber de dónde partía, y de ahí las dos fotos.
    wave_control = models.DecimalField(max_digits=6, decimal_places=2, default=Decimal('0'),
                                       help_text='Control al empezar la oleada en curso')
    wave_budget = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal('0'),
                                      help_text='Presupuesto al empezar la oleada en curso')
    joins = models.JSONField(default=list, blank=True,
                             help_text='Refuerzos entrados en caliente en la oleada en curso')
    # Las cargas de demolición soltadas en la oleada en curso, con su tick y su casilla. Se limpian
    # al empezar una oleada nueva, igual que los refuerzos: son parte de la grabación de *esta*
    # oleada. Que no se puedan gastar dos es cosa de `charges_used`, que no se limpia.
    blasts = models.JSONField(default=list, blank=True,
                              help_text='Cargas soltadas en la oleada en curso')
    # Las alambradas puestas para la oleada que viene. Se ponen **antes** —no a mitad de oleada— y
    # se limpian al liquidar la grabación, así que duran exactamente una oleada. Eso es lo que las
    # hace un gasto recurrente y no una compra: es el sumidero del dinero que sobra.
    wires = models.JSONField(default=list, blank=True,
                             help_text='Alambradas puestas para la próxima oleada')
    charges_used = models.IntegerField(
        default=0, help_text='Cargas gastadas en este asedio. Una y no más')
    # Cuándo se lanzó la oleada y cuántos ticks dura su grabación. Con estos dos, «¿se está
    # reproduciendo?» es una resta y no un estado que el cliente tenga que cerrar: si la pestaña
    # se cierra a mitad de oleada, el asedio se liquida solo en la siguiente petición.
    wave_at = models.DateTimeField(null=True, blank=True)
    wave_ticks = models.IntegerField(default=0)
    # El desenlace que se aplicará cuando la grabación termine de verse.
    #
    # Diferido a propósito: cerrar el asedio captura la parcela y paga el botín, y eso no se
    # puede deshacer. Si se aplicara al resolver la oleada, un refuerzo en caliente en la última
    # oleada tendría que descapturar una celda ya cobrada.
    pending = models.CharField(max_length=12, blank=True, default='')

    outcome = models.CharField(max_length=12, blank=True, default=ACTIVE)
    started_at = models.DateTimeField(default=timezone.now)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ('-started_at',)

    def __str__(self):
        return f'Siege of ({self.parcel.x},{self.parcel.y}) by {self.player}'

    @property
    def active(self):
        return self.outcome == self.ACTIVE

    @property
    def total_waves(self):
        return len(self.waves)

    @property
    def held(self):
        return self.control >= settings.GAME_SIEGE_HOLD

    def replaying(self, now):
        """Si la grabación de la última oleada se está viendo todavía.

        Derivado del reloj, no de una bandera que alguien tenga que apagar: una pestaña cerrada
        a mitad de oleada no puede dejar un asedio en el que no se puede hacer nada.
        """
        if self.wave_at is None:
            return False
        ticks = self.wave_ticks + settings.GAME_SIEGE_REPLAY_SLACK
        return now < self.wave_at + timedelta(milliseconds=ticks * settings.GAME_SIEGE_TICK_MS)

    def playhead(self, now):
        """Por qué tick va la grabación, según el reloj del servidor.

        **Lo calcula el servidor y no lo manda el cliente.** Es lo que evita que un refuerzo
        entre «en el tick 0» de una oleada ya vista: eso rehaería la oleada entera con una
        unidad más y convertiría el despliegue en caliente en repetir la tirada.
        """
        if self.wave_at is None or self.wave_ticks <= 0:
            return 0
        elapsed = (now - self.wave_at).total_seconds() * 1000
        return max(0, min(self.wave_ticks - 1, int(elapsed // settings.GAME_SIEGE_TICK_MS)))

    def clear_kills(self, wave):
        """Borrar las bajas apuntadas en una oleada, para poder rehacerla.

        Rehacer con un refuerzo no solo mata *más*: cambia los tiempos, así que el mortero puede
        apuntar a otro sitio y morir un bicho distinto. Si no se limpiaran, la marca de la
        simulación anterior se quedaría pegada y el daño hecho a la celda saldría inflado.
        """
        for enemy in wave:
            enemy.pop('killed', None)

    def next_wave(self):
        """The wave about to arrive, or None when they are all done."""
        if self.wave >= self.total_waves:
            return None
        return self.waves[self.wave]

    def damage_dealt(self):
        """How much of the attacking force never made it, as a fraction.

        A siege that falls short still counts: this is what gets taken off the cell's
        defence, so the next attempt meets less resistance.

        Counted off the attackers actually killed - each is flagged as the wave that
        killed it resolves - and not off the waves that have been *played*. Those are not
        the same thing at all: every wave always plays out to the end, so crediting a
        resolved wave meant a siege with nobody on the board came away having "destroyed"
        the entire garrison. One deliberate loss would drop any cell to zero defence, which
        is free ground, and now that a won cell pays out it would be free money too.
        """
        total = sum(
            (Decimal(enemy['health']) for wave in self.waves for enemy in wave),
            Decimal('0'),
        )
        if total <= 0:
            return Decimal('0')
        killed = sum(
            (Decimal(enemy['health']) for wave in self.waves for enemy in wave
             if enemy.get('killed')),
            Decimal('0'),
        )
        return min(Decimal('1'), killed / total)

    def record_kills(self, wave, frames):
        """Flag the attackers a resolved wave actually destroyed.

        Written onto the wave's own specs rather than into a counter of its own, so the
        record travels with the force it describes and a re-read of the siege can always
        recompute the damage from scratch.
        """
        killed = {enemy for frame in frames for enemy in frame['killed']}
        for enemy in wave:
            if enemy['id'] in killed:
                enemy['killed'] = True


class SiegeUnit(models.Model):
    """A soldier standing on the battle board.

    No lleva estado: un autómata no tiene vida, así que estar en el tablero es solo estar en
    una casilla. Lo único que hay aquí es quién y dónde.
    """
    siege = models.ForeignKey(Siege, related_name='units', on_delete=models.CASCADE)
    # **Varios por autómata**, no uno. Un taller de nivel 5 planta dos copias de su máquina y de
    # nivel 15, tres: son la misma máquina con las mismas cifras, en dos casillas distintas. Era
    # un uno-a-uno cuando una plaza era el único caso posible.
    soldier = models.ForeignKey(Soldier, related_name='deployments', on_delete=models.CASCADE)
    # Dónde está, en casillas y **con decimales**: un autómata ya no ocupa una casilla, ocupa un
    # punto. El cliente lo engancha a octavos para que colocar se sienta libre sin dejar de ser una
    # cifra corta; lo que impide apilarlos es la separación mínima de `siege.FOOTPRINT`, no la
    # rejilla.
    x = models.DecimalField(max_digits=6, decimal_places=3)
    y = models.DecimalField(max_digits=6, decimal_places=3)
    # Tick de la oleada en curso a partir del cual está en el tablero. Cero es «desde el
    # principio», que es el caso normal; lo demás son los refuerzos entrados en caliente, y el
    # cliente lo usa para no dibujarlos antes de que existieran. Se pone a cero al lanzar cada
    # oleada, porque un refuerzo de la primera está desde el principio de la segunda.
    since = models.IntegerField(default=0)

    class Meta:
        # Aquí había un `unique_together` sobre (asedio, x, y). Con casillas era el que impedía dos
        # máquinas en el mismo sitio; con posiciones continuas no sirve —(4,5) y (4,501) son puntos
        # distintos y estarían una encima de la otra— y su trabajo lo hace la separación mínima.
        ordering = ('id',)

    def __str__(self):
        return f'{self.soldier_type.name} at ({self.x},{self.y})'

    @property
    def soldier_type(self):
        return self.soldier.soldier_type

    def to_fighter(self):
        """The shape siege.simulate_wave() expects.

        `power` sale en texto y no en Decimal porque este diccionario **se guarda**: un refuerzo
        entrado en caliente vive en `Siege.joins`, que es JSON, y un Decimal ahí revienta al
        serializar. El simulador lo convierte al entrar, que es donde ya convierte todo lo demás.
        """
        # Las habilidades salen del **nivel**, no de las columnas del tipo: el alcance, la
        # cadencia y el radio de un chasis cambian con los hitos de su taller, así que leerlos del
        # tipo dejaría un mortero de nivel 15 disparando con la cadencia de uno de nivel 1.
        abilities = self.soldier.abilities
        return {
            'id': self.pk,
            # En texto por lo mismo que la potencia: esto se guarda en JSON cuando el refuerzo entra
            # en caliente, y un Decimal ahí revienta al serializar.
            'x': str(self.x),
            'y': str(self.y),
            'power': str(self.soldier.power()),
            'role': self.soldier_type.role,
            'reach': str(abilities['reach']),
            'cadence': max(1, int(abilities['cadence'])),
            'splash': str(abilities['splash']),
            'targets': int(abilities['targets']),
            **{k: str(abilities[k]) for k in ('spot', 'chill_factor', 'chill_ticks')
               if k in abilities},
        }


@receiver(models.signals.pre_delete, sender=Player)
def raze_abandoned_colony(sender, instance, **kwargs):
    """Level a deleted colony's city instead of leaving its buildings on the map.

    Parcels only lose their owner when a colony goes (SET_NULL), so without this the
    cells keep standing as they were: free ground with somebody's post on it. On a dev
    database - where accounts get deleted and remade all the time - that shows up as an
    army unit on land nobody has conquered, and the next colony to take the cell gets the
    building, and the soldier in it, free.

    A queryset update rather than a loop, because the admin deletes in bulk and this has
    to hold for however many parcels the colony had. The soldiers go first: they hang off
    the parcels, which survive, so nothing else would ever collect them.
    """
    Soldier.objects.filter(parcel__owner=instance).delete()
    instance.parcels.update(
        owner=None, conquered_at=None, blueprint=None, level=0, stored=Decimal('0'),
    )
