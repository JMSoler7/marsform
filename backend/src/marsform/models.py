from datetime import timedelta
from decimal import ROUND_DOWN, ROUND_HALF_UP, ROUND_UP, Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.dispatch import receiver
from django.utils import timezone

from . import arena, levels, operations, support, terrain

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
    """Todo lo que la economía sabe contar.

    **Dos clases de recurso, y solo una se guarda.** El dinero es existencias: se acumula en el
    silo de un banco y se cobra a mano. Los demás son **caudal** — se producen y se consumen a
    la vez, no hay nada que almacenar, y lo único que importa de ellos es si la producción cubre
    el consumo. Ver `Player.throughput`.

    De los de caudal, la electricidad la consume todo y los seis siguientes son **la escalera de
    los componentes**: uno por chasis, y el taller de un chasis consume el suyo y los de todos
    los anteriores. La tabla que los ata a su chasis y a su fábrica es `GAME_COMPONENT_LADDER`, y
    es la que decide qué se puede construir: la fábrica de un tramo se desbloquea desenterrando
    su máquina.

    Aquí estaban `WATER` y `FOOD`, que sostenían un pozo, un huerto y el banco. Se han ido con
    ellos: eran una cadena de tres eslabones cuyo único final era dinero, con el orden forzado y
    sin una decisión dentro. Añadir un recurso es añadirlo aquí y darle una fábrica; no hace
    falta ninguna columna, porque el caudal no se guarda.
    """
    ENERGY = 'energy', 'Electricidad'
    PARTS = 'parts', 'Piezas'
    COOLANT = 'coolant', 'Refrigerante'
    BLAST = 'blast', 'Explosivos'
    OPTICS = 'optics', 'Ópticas'
    FLUID = 'fluid', 'Hidráulica'
    RIVETS = 'rivets', 'Remaches'
    MONEY = 'money', 'Monedas'


def _chassis_of_factory(key):
    """El chasis que desbloquea esta fábrica, o `None` si no es una fábrica.

    Se lee de `GAME_COMPONENT_LADDER` y no de una columna: la tabla ya dice quién consume qué, y
    dos sitios que dicen lo mismo acaban discrepando el día que se añade un chasis.
    """
    for chassis, _resource, factory in settings.GAME_COMPONENT_LADDER:
        if factory == key:
            return chassis
    return None


def component_of(chassis):
    """El recurso que consume el taller de este chasis, o `None`."""
    for key, resource, _factory in settings.GAME_COMPONENT_LADDER:
        if key == chassis:
            return resource
    return None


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
    """Una **partida**: una colonia, con su cartera, su mapa y sus autómatas.

    ### Tres por cuenta, y por qué

    Era una por cuenta —`OneToOneField`— y eso ataba dos cosas que no son la misma: quién eres y qué
    estás jugando. La consecuencia práctica es que para probar una apertura distinta, o para dejar una
    partida a medias y empezar otra, había que **borrar la que tenías**: el único botón que existía
    era «reiniciar», que destruye. Y una colonia es una partida larga; borrarla para probar algo es
    una decisión que nadie quiere tomar.

    Así que la cuenta tiene **tres ranuras** y se elige al entrar. Cada ranura es una colonia entera
    e independiente: su mapa (la semilla sale de la clave primaria, ver `map_seed`, así que dos
    ranuras son dos planetas distintos), su cartera, sus hallazgos y sus obras.

    `active` es **cuál se está jugando**, y es del servidor a propósito. La alternativa era una
    cabecera en cada petición desde el cliente, y con eso la ranura pasaría a ser un argumento que
    cincuenta llamadas tienen que acordarse de mandar — el día que una se lo dejara, estaría jugando
    en la partida de al lado. Aquí solo hay un sitio donde se decide: `views.select_game`.
    """

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    slot = models.IntegerField(default=1, help_text='La ranura de partida: 1, 2 o 3')
    active = models.BooleanField(
        default=True, help_text='Si es la partida que esta cuenta está jugando ahora')
    # **El único recurso que se guarda.** Energía, agua y comida tenían su columna aquí, como
    # existencias con las que se pagaba; ahora son caudal — se producen y se consumen a la vez — y
    # de ellas no hay nada que almacenar. Ver `throughput`.
    # **La cartera de aterrizaje tiene que pagar el tour del arranque entero**, y la cuenta es ésta:
    #
    #     la cadena          1.350   (placa 120 · pozo 280 · huerto 250 · banco 700)
    #     el primer ascenso    567   (el taller del Trípode a serie 2)
    #     ─────────────────────────
    #     hace falta         1.917
    #     las cuatro celdas que el tour señala pagan 712 de botín
    #
    # Con 600 se acababa el tutorial con cincuenta monedas y un ascenso de 567 delante: el paso de
    # «sube el taller» se convertía en **cuarenta minutos esperando al banco**, que hace veinte
    # céntimos por segundo. Con 1.400 la suma salía, pero salía justa —195 monedas de margen— y un
    # margen justo se lo come cualquier cosa que el jugador compre por su cuenta: una placa de más
    # y el tutorial se encalla otra vez. Así que **2.000**, que deja el ascenso pagado y todavía
    # otro ascenso de margen. Lo mide `test_the_opening_pays_for_its_own_tour`, que juega el tour
    # en vez de sumar precios — la suma decía que 1.400 bastaba mientras el juego se atascaba.
    #
    # Y no afloja la presión que este número existía para crear: la colonia aterriza con **una sola
    # parcela**, así que el dinero no compra edificios si no hay dónde ponerlos. Lo que aprieta en la
    # apertura es el terreno, y eso no lo toca la cartera.
    money = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal('2000'))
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

    class Meta:
        # Una partida por ranura y cuenta. Es la única regla de las ranuras que tiene que ser
        # imposible de romper: dos filas en la ranura 2 son dos colonias que se pelean por la misma
        # pantalla, y ninguna de las dos se puede jugar.
        unique_together = ('user', 'slot')
        ordering = ('user_id', 'slot')

    def __str__(self):
        return f'{self.user.username} · partida {self.slot}'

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

        **Y con los talleres van sus fábricas.** La fábrica de un componente no sirve para nada
        sin el chasis que lo consume, así que ofrecerla antes sería vender un edificio que no
        hace nada, y regalar además la mitad de la sorpresa del hallazgo. La tabla es
        `GAME_COMPONENT_LADDER`: la fábrica de piezas nace abierta porque su chasis es el de
        aterrizaje, y las demás llegan con su máquina.
        """
        chassis = _chassis_of_factory(blueprint.key)
        if chassis is not None:
            return (chassis == settings.GAME_STARTING_CHASSIS
                    or chassis in (self.unlocked or []))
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

    def touches_orthogonally(self, x, y):
        """Si (x, y) toca terreno de la colonia **por un lado**, sin diagonales.

        La hermana de `touches_colony` para el barrido, y la diferencia no es un detalle: un barrido
        no se extiende en diagonal a propósito, porque un área con vecinas tocándose por la esquina
        tiene un perímetro que no se puede dibujar como un cerco — y el cerco es lo que hace que doce
        celdas se lean como **una obra** y no como doce.
        """
        if not self.parcels.exists():
            return True
        return self.parcels.filter(
            Q(x=x, y__in=(y - 1, y + 1)) | Q(x__in=(x - 1, x + 1), y=y)
        ).exists()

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
        producción cubre el consumo. Y como levantar o subir un edificio **exige no empeorar el
        margen** — ver `can_support` — el déficit no puede salir de lo que el jugador construye.

        Sí puede salir de lo que **encuentra**: un hallazgo enterrado se planta en la celda tomada
        sin pasar por esa puerta, y con eso el margen sí puede quedar en rojo. Por eso el margen es
        un número con signo y no un invariante, y por eso `can_support` compara antes con después
        en vez de exigir un cero: desde el rojo se tiene que poder construir la placa que lo saca.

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
        # Y el pañol de piezas, por la misma razón: se aterriza con un Trípode montado y el
        # Trípode come piezas. Ver `GAME_ORIGIN_PARTS`.
        production[Resource.PARTS.value] = (
            production.get(Resource.PARTS.value, ZERO) + settings.GAME_ORIGIN_PARTS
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

        ### Por qué la pregunta es relativa y no absoluta

        Esto miraba si el margen quedaba en negativo, a secas, y esa versión daba por hecho que el
        margen **nunca** parte de negativo: si cada edificio pasó por aquí antes de existir, la
        colonia no puede estar en déficit. Pero hay edificios que no pasan por aquí — los que se
        encuentran enterrados por el mapa, que `views._settle_replay` planta en la celda que acabas
        de tomar sin preguntar, porque un hallazgo es un premio y un premio no se rechaza. Un
        recolector desenterrado se lleva 50 de energía a la hora y nadie le pidió permiso.

        Con la regla absoluta, esa colonia quedaba **encallada**: en déficit de energía, y con la
        puerta cerrada precisamente para la placa solar que lo arreglaría. Y peor, cerrada por
        recursos que no vienen a cuento — una placa no toca la comida, pero si la comida estaba en
        rojo el mensaje decía que faltaba comida y no dejaba construir.

        Así que lo que se compara es **antes contra después**, recurso a recurso: solo estorba lo
        que deja un recurso en negativo *y* peor de como estaba. Lo que no empeora — o lo que
        mejora, aunque no llegue a sacarlo del rojo — pasa. La regla sigue diciendo lo mismo cuando
        se parte de cero (que era el único caso que había), y además deja salir del agujero al que
        cayó en él.
        """
        before = self.headroom(parcels)
        after = dict(before)
        for resource, amount in (upkeep or {}).items():
            if resource != Resource.MONEY:
                after[resource] = after.get(resource, ZERO) - Decimal(amount)
        for resource, amount in (credit or {}).items():
            if resource != Resource.MONEY:
                after[resource] = after.get(resource, ZERO) + Decimal(amount)
        missing = {
            resource: -amount for resource, amount in after.items()
            if amount < 0 and amount < before.get(resource, ZERO)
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
                                default=Resource.ENERGY,
                                help_text='Null for buildings that produce nothing')
    soldier_type = models.OneToOneField('SoldierType', null=True, blank=True, related_name='blueprint',
                                        on_delete=models.SET_NULL,
                                        help_text='Set on soldier posts; null for producers')
    base_build_cost = models.JSONField(default=dict, help_text='{"money": "150"}')
    base_upgrade_cost = models.JSONField(default=dict, help_text='Cost of level 1 -> 2, scaled by level_growth')
    base_upkeep = models.JSONField(default=dict, help_text='Resources consumed per second at level 1')
    base_capacity = models.DecimalField(max_digits=15, decimal_places=2,
                                        help_text='Storage at level 1; unused on a soldier post')
    base_rate = models.DecimalField(max_digits=10, decimal_places=4, help_text='Resources produced per second at level 1')
    # **Lo que un nivel cuesta.** Solo el precio: lo que un nivel *da* lo dice `output_growth`.
    level_growth = models.DecimalField(max_digits=6, decimal_places=3, default=Decimal('1.6'))
    # **Lo que un nivel da:** producción, silo y consumo.
    #
    # Separado del precio, y ahí está el diseño de los productores. Con una sola curva, subir un
    # nivel daría exactamente lo que cuesta y la escalera no sería un sumidero: sería un cambio de
    # moneda. Con el precio creciendo **1,8** y la salida **1,75**, cada nivel rinde un poco menos
    # por moneda que el anterior —un 2,9 % menos, ×1,25 de punta a punta— que es lo que deja que un
    # ingreso exponencial tenga dónde caer sin que la escalera se vuelva un mal trato.
    #
    # Los números salieron de medir la única pregunta que importa, «¿pongo otro o subo el que
    # tengo?», y de la respuesta que daban antes (1,6 contra 1,4):
    #
    #     poner otro banco   700 monedas por 720/h de renta  →  se paga en 0,97 h
    #     subirlo de 1 a 2 1.440 monedas por 288/h más       →  se paga en 5,0 h   (5x peor)
    #     subirlo de 9 a 10                                  →  se paga en 14,6 h  (15x peor)
    #
    # O sea: una trampa que además empeoraba con la altura. Ahora un nivel se paga en dos horas **a
    # cualquier altura**, contra la hora que tarda un edificio nuevo. Ver
    # `migrations/0050_la_escalera_paga_lo_que_cuesta` y `docs/edificios-y-obra.md`.
    #
    # Los talleres lo llevan igual a su `level_growth`, así que para ellos esto no cambia nada: su
    # segunda curva es `power_growth`, que vive en el chasis.
    output_growth = models.DecimalField(
        max_digits=6, decimal_places=3, default=Decimal('1.4'),
        help_text='Multiplicador por nivel de producción, silo y consumo')
    # **Lo que un nivel come**, y es una tercera curva porque tenía que serlo.
    #
    # Aquí el consumo crecía con la salida —la misma `output_growth`— con este argumento escrito al
    # lado: si creciera más despacio, subir sería estrictamente mejor que extenderse. Y se midió:
    #
    #     poner otro banco   700 monedas por 720/h de renta   →  0,97 monedas por renta
    #     subir uno a serie 2  1.440 monedas por 288/h más    →  5,0  monedas por renta
    #     ... y a serie 8                                     → 12,7 monedas por renta
    #     renta por unidad de luz, en TODOS los niveles        → 18,0  (idéntica)
    #
    # O sea que subir un productor era **estrictamente peor**: cinco a trece veces más caro por
    # unidad de renta y exactamente igual de eficiente. Lo único que ahorraba era una parcela, y una
    # parcela no cuesta dinero: conquistarla *paga*. Así que nadie subía un banco nunca, y la mitad
    # de la escalera de los productores era decoración.
    #
    # La arregla el consumo. Con la salida a 1,75 y el consumo a 1,25, **un nivel compra
    # eficiencia**: un banco al tope renta 154 veces lo que uno de serie 1 y bebe 7,4 veces más, o
    # sea que su renta por unidad de luz pasa de 18 a 372 — en una celda en vez de en ciento
    # cincuenta. Y el sumidero sigue intacto, porque el precio sigue subiendo un poco más que la
    # salida: expandirse es más barato por moneda y subir es más barato por celda y por caudal. Ésa
    # es la decisión, y ahora existe en los dos sentidos.
    #
    # **Solo los productores.** Un taller es único —no hay «poner otro»— así que su escalera no
    # necesita competir con nada, y su consumo creciente es lo que obliga a ampliar la fábrica de su
    # componente. Nulo quiere decir «como la salida», que es lo que hacen los talleres y el apoyo.
    upkeep_growth = models.DecimalField(
        max_digits=6, decimal_places=3, null=True, blank=True,
        help_text='Multiplicador por nivel del consumo. Nulo = el mismo que la producción')
    # Si la colonia solo puede tener uno.
    #
    # Los talleres lo son, y de esa decisión cuelga la mitad del juego: si se pudieran levantar
    # diez trípodes, subir de nivel no tendría rival y la escalera de hitos - «al nivel 5, dos
    # autómatas» - no significaría nada, porque dos parcelas más ya te daban dos autómatas. Con
    # el taller único, la única forma de tener más ejército es **mejor ejército**, y eso se paga
    # con dinero, que es lo que empuja a construir bancos.
    unique = models.BooleanField(default=False,
                                 help_text='Si la colonia solo puede tener uno de estos')
    # Lo que tarda la obra del **primer** nivel, en segundos: un solar es un minuto y un banco una
    # hora. De ahí para arriba crece con `GAME_BUILD_GROWTH`, en los productores igual que en los
    # talleres — y ése es el segundo freno de la escalera, porque la cuadrilla es una.
    build_seconds = models.PositiveIntegerField(
        default=300, help_text='Segundos de obra. En un taller, los del primer nivel')
    # **Cuántas casillas de lado ocupa.** Uno para todo lo que había; dos para La Fragua, que es el
    # primer edificio del juego que no cabe en una celda.
    #
    # La huella no se dibuja con cuatro edificios: la celda de arriba a la izquierda lleva el
    # edificio y las otras tres quedan **cubiertas** —sin plano y apuntando a la primera con
    # `Parcel.attached_to`, la misma columna que ata una cochera a su taller. Así la mudanza en
    # bloque, la ocupación del suelo y el borrado salen gratis: ya estaban escritos para las
    # cocheras. Ver `Parcel.covered` y `views.build_on_parcel`.
    footprint = models.PositiveSmallIntegerField(
        default=1, help_text='Casillas de lado que ocupa: 1, o 2 para los edificios grandes')
    max_level = models.IntegerField(default=10)
    order = models.IntegerField(default=0, help_text='Position in the build menu, cheapest chain first')

    class Meta:
        ordering = ('order', 'id')

    def __str__(self):
        return self.name

    def growth_at(self, level):
        """Lo que el nivel de este edificio multiplica: producción, silo y consumo.

        Y en un taller, el daño del autómata — de ahí que la use el serializador para decir lo que
        valdría el ascenso. En los talleres coincide con la curva del precio, así que un raso de
        nivel 5 cuesta más o menos lo que valen sus cifras; en los productores no coincide a
        propósito, y el porqué está en `output_growth`.
        """
        return self._growth(level)

    def _growth(self, level):
        return self.output_growth ** (level - 1)

    def capacity_at(self, level):
        if level < 1:
            return Decimal('0')
        return self.base_capacity * self._growth(level)

    def rate_at(self, level):
        if level < 1:
            return Decimal('0')
        return self.base_rate * self._growth(level)

    def upkeep_at(self, level):
        """Lo que consume en este nivel.

        Con su propia curva si la tiene — ver `upkeep_growth`, que es lo que hace que subir un
        productor compre eficiencia y no solo tamaño.
        """
        if level < 1:
            return {}
        growth = (self.upkeep_growth ** (level - 1)
                  if self.upkeep_growth is not None else self._growth(level))
        return scaled_amounts(self.base_upkeep, growth, RATE)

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
    """Una celda **del mundo de una partida**.

    ### Por qué la celda pertenece a una partida

    Era global: una fila por coordenada, compartida por todo el servidor, con `owner` diciendo de
    quién era. Y con eso, tres partidas por cuenta son imposibles por geometría, no por programación:
    toda colonia aterriza debajo del Núcleo —una sola casilla, `bootstrap.find_landing_cell`— y toda
    colonia tiene que encerrar el Núcleo dentro de su muralla. Dos colonias no caben en la misma
    casilla ni pueden rodear las dos el mismo módulo de aterrizaje.

    La alternativa era darle a cada partida un Núcleo distinto en un rincón del sector, y es peor de
    lo que parece: la dificultad del terreno se mide en anillos **desde el centro**
    (`terrain.cell_ring`), así que una colonia que naciera en el anillo 40 empezaría peleando contra
    lo que hay en el anillo 40. Habría que mover el centro del mundo con ella, y entonces los tres
    mundos se solaparían entre sí.

    Así que **cada partida tiene su planeta**: la misma geografía —sale de las coordenadas, así que
    las tres se juegan sobre el mismo relieve— y sus propias celdas, con sus dueños, sus edificios y
    su daño. La unicidad es (partida, x, y), y borrar una partida se lleva su mapa por delante
    (`CASCADE`), que es exactamente lo que se quiere de un hueco de guardado.

    `owner` se queda, y no es redundante con `game`: `game` es **en qué mundo está** esta celda y
    `owner` es **si ya la has conquistado**. Una celda libre de tu mundo tiene `game` y no tiene
    `owner`, y esa distinción es la que lleva el juego entero.
    """

    x = models.IntegerField()
    y = models.IntegerField()
    game = models.ForeignKey(
        Player, null=True, blank=True, related_name='cells', on_delete=models.CASCADE,
        help_text='La partida a cuyo mundo pertenece esta celda')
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
    # ── el anexo ─────────────────────────────────────────────────────────────
    #
    # **De qué edificio forma parte esta parcela.** Hoy solo lo usan las cocheras: una cochera no es
    # un edificio suelto que dé plazas a quien tenga cerca, es *un trozo del taller al que se pegó*.
    #
    # Por qué hacía falta una columna y no bastaba la adyacencia, que es lo que había antes: una
    # cochera plantada entre dos talleres se pagaba **una vez** y daba plaza **a los dos**. Ocho
    # celdas bien colocadas duplicaban dos parques por el precio de uno, y nada en la pantalla lo
    # decía — el jugador que lo descubría por accidente tenía un multiplicador y el que no, no.
    # Con la columna, la cochera tiene un dueño y solo uno, y quién es se ve en el mapa (la rampa)
    # y se puede cambiar desde su ficha.
    #
    # Y de paso es lo que convierte al conjunto en **un edificio**: mudar el taller se lleva sus
    # cocheras con la misma forma (ver `views.relocate_building`), así que un taller rodeado es una
    # pieza de 3×3 que se mueve entera. El tope sale de la geometría y no de una cifra: ocho vecinos
    # tiene una casilla.
    #
    # `SET_NULL` y no `CASCADE`, que borraría la celda: si el taller deja de serlo, la cochera sigue
    # ahí — construida y pagada — solo que sin dueño, y su ficha lo dice.
    attached_to = models.ForeignKey(
        'self', null=True, blank=True, related_name='annexes', on_delete=models.SET_NULL,
        help_text='El edificio del que esta parcela es un anexo (cocheras)')

    class Meta:
        unique_together = ('game', 'x', 'y')

    def __str__(self):
        return f'Parcel ({self.x},{self.y})'

    def save(self, *args, **kwargs):
        """Una celda conquistada pertenece **al mundo de quien la conquistó**.

        Es la invariante `owner ⇒ game`, sellada en el único sitio por donde pasan todas las
        escrituras. No es comodidad: es lo que impide que exista una celda con dueño y sin mundo, que
        sería una celda que el mapa de su propia partida no encuentra — visible en el panel, invisible
        en el mapa, y sin forma de saber cuál de los dos miente.
        """
        if self.game_id is None and self.owner_id is not None:
            self.game_id = self.owner_id
        return super().save(*args, **kwargs)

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
    def covered(self):
        """Si esta celda es **suelo de un edificio grande**: ocupada, y sin nada propio dentro.

        Un anexo sin plano es la huella de su edificio (ver `BuildingBlueprint.footprint`). Se
        distingue de una cochera —que también es un anexo— en que la cochera **tiene** su plano: es
        un edificio pequeño que pertenece a otro, no un trozo de otro.

        Lo que esto contesta es «¿puedo poner algo aquí?», y la respuesta tiene que ser no aunque la
        celda parezca vacía en la base de datos: es el patio de La Fragua.
        """
        return self.attached_to_id is not None and self.blueprint_id is None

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
            # Y las cocheras que colgaban de aquí se quedan sin dueño. Lo que se arrasa deja de ser
            # un taller, así que sus anexos ya no son parte de nada: sin esto seguirían apuntando a
            # una celda vacía y darían plazas a un autómata que no existe.
            Parcel.objects.filter(attached_to=self).update(attached_to=None)
        self.blueprint = None
        self.level = 0
        self.stored = Decimal('0')
        self.attached_to = None

    def capture(self, player, now):
        # You take the ground, not the building on it. Nothing on the map should be
        # standing here anyway - see raze() - so this is the belt to that braces.
        self.raze()
        self.owner = player
        # Y del mundo de esa partida, aunque la celda existiera ya como suelo libre: ver `save`.
        self.game = player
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


class Robot(models.Model):
    """**El autómata humanoide**: uno por partida, con nombre, nivel y cuatro piezas.

    ### Por qué es una fila y no un edificio más

    Las seis máquinas de terreno son *equipo*: viven en su taller, no tienen nombre, se mandan a una
    obra y vuelven. Son intercambiables a propósito, y por eso la escalera de un taller es una cifra.

    Esto es lo contrario: **un personaje**. Se llama como el jugador quiera, sube de nivel peleando y
    se le cambian las piezas una a una — o sea que dos partidas tienen dos autómatas distintos y el
    jugador puede querer al suyo. De ahí que sea su propia tabla en vez de un `Soldier` con un campo
    más: lo que guarda no es «qué máquina es», es su historia.

    ### Vive en La Fragua

    `parcel` es la celda del taller —el edificio de 2×2 que lo monta y donde se le cambian las
    piezas— y es `OneToOne` con la partida por debajo: uno solo, de momento. Cuando haya varios, la
    clave es esta misma tabla con la restricción quitada y La Fragua repartiendo plazas, que es la
    misma forma que ya tienen los talleres y sus cocheras.

    Las piezas se guardan como cuatro columnas y no como un diccionario JSON a propósito: son cuatro
    y se consultan por separado en todas partes, así que una columna por pieza es lo que permite
    ordenar, filtrar y —sobre todo— que una migración pueda tocar una sin reescribir las otras.
    """

    player = models.OneToOneField(Player, related_name='robot', on_delete=models.CASCADE)
    parcel = models.ForeignKey(
        Parcel, null=True, blank=True, related_name='robots', on_delete=models.SET_NULL,
        help_text='La Fragua donde vive; nula si el taller ya no está')
    name = models.CharField(max_length=24, default='Capataz')
    xp = models.IntegerField(default=0, help_text='Lo que ha peleado; el nivel se deriva')
    # Las cuatro piezas. Uno es «de fábrica»: el autómata sale del cajón entero y flojo, no a piezas.
    head = models.PositiveSmallIntegerField(default=1)
    armour = models.PositiveSmallIntegerField(default=1)
    hands = models.PositiveSmallIntegerField(default=1)
    legs = models.PositiveSmallIntegerField(default=1)

    def __str__(self):
        return f'{self.name} · nivel {self.level}'

    @property
    def level(self):
        """El nivel, **derivado** de la experiencia. Ver `arena.level_of`.

        Derivado y no guardado por la misma razón que el del jugador: dos columnas que dicen lo mismo
        acaban discrepando, y cuando lo hacen no hay forma de saber cuál miente.
        """
        return arena.level_of(self.xp)

    @property
    def parts(self):
        return {part: getattr(self, part) for part in arena.PARTS}

    def stats(self):
        """Lo que es ahora mismo: salud, daño, defensa y velocidad. Ver `arena.stats`."""
        return arena.stats(self)

    def next_costs(self):
        """Lo que cuesta el siguiente nivel de cada pieza, o `None` si está al tope."""
        return {
            part: (arena.part_cost(part, level) if level < arena.PART_MAX else None)
            for part, level in self.parts.items()
        }

    def award(self, xp):
        """Suma experiencia de una arena y dice si ha subido de nivel."""
        before = self.level
        self.xp = int(self.xp) + int(xp)
        return self.level > before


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
            # **Cuántas, no si hay.** Las cocheras se apilan (ver `support.GARAGE_SLOTS`), así que
            # esto cuenta; con `exists()` seis cocheras daban una plaza y el jugador no se enteraba.
            #
            # Y se pregunta por **las que son suyas** (`attached_to`), no por las que tiene al lado.
            # Aquí había un cuadrado de 3×3 alrededor del taller, y con él una cochera puesta entre
            # dos talleres salía en las dos cuentas: una compra, dos plazas.
            #
            # Y **la suma de sus niveles**, no cuántas hay: desde que se amplían, una cochera de
            # nivel 3 vale tres plazas. Ver `support.garage_bonus`, que hace la misma cuenta con las
            # parcelas ya cargadas.
            self._extra_slots = support.GARAGE_SLOTS * (Parcel.objects.filter(
                attached_to=self.parcel,
                blueprint__key=support.GARAGE,
                level__gte=1,
            ).aggregate(models.Sum('level'))['level__sum'] or 0)
        return self._extra_slots

    @extra_slots.setter
    def extra_slots(self, value):
        self._extra_slots = int(value)

    @property
    def deployed_count(self):
        """Cuántas copias suyas hay ya en un tablero."""
        return self.deployments.count()

    @property
    def assigned_count(self):
        """Cuántas copias suyas están en una obra de conquista. Ver `operations.py`."""
        return self.sites.filter(operation__outcome=Operation.ACTIVE).count()

    @property
    def busy_count(self):
        """Cuántas plazas suyas están fuera de casa, **por cualquiera de los dos motivos**.

        Los dos modelos de conquista gastan la misma cosa —las plazas del taller— así que quien
        pregunta «¿me queda alguna máquina?» tiene que contar las dos. Y no es solo higiene: con
        `GAME_CONQUEST_MODE` en obra, una máquina en un frente no puede estar en otro, y eso es
        justo la decisión que el modelo de la brigada viene a crear.
        """
        return self.deployed_count + self.assigned_count

    @property
    def deployed(self):
        """Si **ya no le quedan plazas** que plantar en el tablero.

        Antes era «si está en un tablero», que con una sola plaza era lo mismo. Con la escalera de
        hitos ya no: un taller de nivel 5 pone dos autómatas, así que lo que la bandeja necesita
        saber es si queda alguno por sacar, no si hay alguno fuera.
        """
        return self.busy_count >= self.slots

    @property
    def at_front(self):
        """Si tiene **alguna** copia en un tablero.

        No es lo mismo que `deployed`, y confundirlas era un bug: la mudanza de un taller se
        prohíbe porque su máquina no está en casa para recoger, y con `deployed` — que solo es
        cierto cuando **no queda ninguna plaza libre** — un taller de dos plazas con una máquina
        peleando se podía mudar. Con una sola plaza las dos preguntas daban la misma respuesta, así
        que el error estuvo latente hasta que el Trípode salió con dos.
        """
        return self.busy_count > 0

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
    # cifra corta; lo que impide apilarlos es la separación mínima de `siege.FOOTPRINT`, no la rejilla.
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


class Operation(models.Model):
    """Una obra de conquista: la brigada plantada en una celda, trabajando.

    El equivalente de `Siege` en el otro modelo de conquista, y la comparación dice bastante de la
    diferencia: un asedio guarda un tablero, tres oleadas y un marcador de control; una obra guarda
    **cuánto trabajo lleva hecho**. Todo lo demás —en qué fase va, qué le falta, cuánto queda— sale
    de esa cifra y de las máquinas que hay asignadas ahora mismo. Ver `operations.py`.

    ### Por qué la defensa se congela al empezar

    `defence` es la de la celda en el momento de abrir la obra, y no se vuelve a leer. Es la misma
    regla que congela el tablero de un asedio: el plan no se puede mover bajo el jugador. Y aquí
    tiene una consecuencia práctica que se nota — la celda **no se regenera mientras la obra está
    abierta**, así que dejar una obra a medias es una decisión y no un castigo silencioso: lo que se
    pierde se pierde al abandonarla, cuando el trabajo hecho se convierte en defensa derribada y
    empieza a curarse. `Parcel.record_assault`, igual que un asedio perdido.
    """

    ACTIVE = ''
    WON = 'won'
    ABANDONED = 'abandoned'

    player = models.ForeignKey(Player, related_name='operations', on_delete=models.CASCADE)
    parcel = models.ForeignKey('Parcel', related_name='operations', on_delete=models.CASCADE)
    # La defensa con la que se abrió, que es de donde sale el trabajo total.
    defence = models.DecimalField(max_digits=20, decimal_places=2)
    # Por cuánto se dividió el trabajo por ser una colonia joven, congelado al abrir. Ver
    # `GAME_OPERATION_HASTE`: una obra no puede acelerarse a mitad porque hayas terminado otra.
    haste = models.DecimalField(max_digits=6, decimal_places=2, default=Decimal('1'))
    # Máquina-segundos hechos. Es el único estado que avanza.
    progress = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal('0'))
    # Trabajo perdido en contratiempos, para que el parte pueda decirlo. No entra en las cuentas:
    # un contratiempo no atendido **resta progreso**, no suma total, y eso deja las fases quietas.
    lost = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal('0'))
    # Los contratiempos de esta celda, con su punto de la fase y si ya se cruzaron. Se generan al
    # abrir y se guardan porque llevan estado (`done`), no porque no se puedan recalcular.
    setbacks = models.JSONField(default=list, blank=True)
    # Hasta cuándo está contado el trabajo. Es el reloj de la obra: avanzar es multiplicar lo que
    # rinde la brigada por lo que ha pasado desde aquí, igual que la economía de la colonia.
    # ── el barrido ────────────────────────────────────────────────────────────
    #
    # **De qué obra masiva forma parte esta obra.** Nulo en una obra normal.
    #
    # Un barrido (ver `views.sweep_operations`) no es una obra de doce celdas: son doce obras que se
    # abrieron juntas y que el jugador ve, cuenta y espera **como una**. Modelarlo así —una fila por
    # celda, con una etiqueta que las agrupa— es lo que deja intacto todo lo que ya funciona: cada
    # celda tiene su progreso, sus fases, sus contratiempos y su brigada, y lo único nuevo es que se
    # dibujan con un solo cerco y que cuentan como un frente.
    #
    # La alternativa era una obra con una lista de celdas dentro, y con ella habría que reescribir el
    # progreso, las fases, la captura y el reparto de máquinas. Doce filas con una etiqueta no cuestan
    # nada; un modelo nuevo cuesta el resto del juego.
    batch = models.UUIDField(null=True, blank=True, db_index=True,
                             help_text='El barrido del que forma parte, si es una obra masiva')
    # **Terminada y esperando a que la celda toque la colonia.**
    #
    # Un barrido puede acabar una celda del interior antes que la que la conecta con la muralla, y una
    # celda que no toca la ciudad no se puede anexionar: la colonia es un solo recinto. Así que la
    # obra se queda hecha y en espera, y el tick la anexiona en cuanto una vecina la conecta — en
    # cascada, porque anexionar una puede conectar a la siguiente.
    waiting = models.BooleanField(
        default=False, help_text='Trabajo acabado, esperando a poder anexionarse')
    advanced_at = models.DateTimeField(default=timezone.now)
    outcome = models.CharField(max_length=12, blank=True, default=ACTIVE)
    started_at = models.DateTimeField(default=timezone.now)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ('started_at', 'id')

    def __str__(self):
        return f'Obra en ({self.parcel.x},{self.parcel.y}) de {self.player}'

    @property
    def active(self):
        return self.outcome == self.ACTIVE

    @property
    def guarded(self):
        return terrain.is_guarded(self.parcel.x, self.parcel.y, self.player.map_seed)

    def total(self):
        """El trabajo que cuesta la celda entera, en máquina-segundos.

        Con la prisa de la apertura ya aplicada, que es lo que hace que la primera conquista de una
        partida dure un minuto y no cinco. Ver `GAME_OPERATION_HASTE`.
        """
        return (operations.work_total(self.defence)
                / (self.haste or Decimal('1'))).quantize(CENTS)

    def machines(self):
        """Las máquinas asignadas, como `[(rol, nivel)]`.

        Se salta las que se hayan quedado sin taller —una parcela arrasada deja la fila del soldado
        huérfana— porque una obra no puede caerse por un dato viejo.
        """
        roles = []
        for unit in self.units.all():
            kind = unit.soldier.soldier_type
            if kind is None:
                continue
            roles.append((kind.role, unit.soldier.level))
        return roles

    def needs(self):
        """Qué rol pide cada fase de esta celda para poder avanzar."""
        return operations.requirements(self.parcel.x, self.parcel.y, self.guarded)

    def phase_list(self):
        """Las fases que tiene esta celda, en orden.

        De las coordenadas y no de una columna: una celda tiene las fases que su anillo abre, y eso
        no cambia nunca. Guardarlas sería guardar algo que ya se puede calcular — y que además se
        quedaría viejo el día que la escalera de fases se toque.
        """
        return operations.phases_for(self.parcel.x, self.parcel.y, self.guarded)

    @property
    def phase(self):
        return operations.phase_of(self.progress, self.total(), self.phase_list())

    def blocked_by(self, roles=None):
        """Los roles que le faltan a la fase de ahora. Lista vacía si la obra puede avanzar.

        Lista y no uno: la limpieza puede pedir dos cosas —la escolta siempre, y la máquina que pida
        el nido— y decir solo una haría que el jugador trajera el Rodillo y siguiera sin entender por
        qué la obra no se mueve.
        """
        roles = self.machines() if roles is None else roles
        return operations.missing(
            self.needs(), self.phase, {role for role, _ in roles})

    def rate(self, roles=None):
        """Lo que rinde la brigada en la fase de ahora, por segundo. Cero si está bloqueada."""
        roles = self.machines() if roles is None else roles
        if self.blocked_by(roles):
            return Decimal('0')
        return operations.brigade_rate(roles, self.phase)

    def eta(self, roles=None):
        """Segundos hasta terminar con la brigada de ahora, o `None` si no puede terminar."""
        roles = self.machines() if roles is None else roles
        return operations.eta(
            self.progress, self.total(), roles, self.needs(), self.phase_list())

    def pending_setback(self):
        """El contratiempo que viene, si está en la fase de ahora y todavía no se ha cruzado."""
        return next(
            (s for s in self.setbacks
             if not s['done'] and s['phase'] == self.phase),
            None,
        )

    def advance(self, now):
        """Contar el trabajo hecho desde la última vez. Devuelve si la obra ha terminado.

        Se avanza **por tramos y no de una multiplicación**, y las dos razones son de honestidad:

        1. **El ritmo cambia con la fase** — la misma brigada rinde otra cosa en la brecha que en la
           limpieza, porque el oficio dobla en su fase — así que una regla de tres sobre el elapsed
           daría de más o de menos en cuanto una obra cruce un cambio de fase sin que nadie mire.
        2. **Los contratiempos se cruzan en un punto del trabajo**, no en un momento del reloj. Con
           una sola multiplicación, una pestaña cerrada media hora se saltaría los cuatro.

        Y por eso el resultado no depende de cada cuánto se llame: llamarlo cien veces en un minuto
        da lo mismo que llamarlo una vez al minuto, que es la propiedad que hace que se pueda colgar
        del tick de cualquier petición.
        """
        if not self.active:
            return False
        elapsed = Decimal(str(max(0.0, (now - self.advanced_at).total_seconds())))
        self.advanced_at = now
        if elapsed <= 0:
            return self.progress >= self.total()

        total = self.total()
        roles = self.machines()
        needs = self.needs()
        phases = self.phase_list()
        names = {role for role, _ in roles}
        left = elapsed
        # Tope de vueltas: cuatro fases y cuatro contratiempos son ocho fronteras, y el doble por
        # si un contratiempo devuelve la obra al principio de su fase. Un bucle sin tope aquí sería
        # un cuelgue del servidor a merced de un redondeo.
        for _ in range(24):
            if left <= 0 or self.progress >= total:
                break
            phase = operations.phase_of(self.progress, total, phases)
            if operations.missing(needs, phase, names):
                # Bloqueada: el tiempo pasa y no se hace nada. Es el coste de no traer la llave.
                break
            rate = operations.brigade_rate(roles, phase)
            if rate <= 0:
                break
            start, end = next(
                (a, b) for key, a, b in operations.bands(total, phases) if key == phase
            )
            # La frontera siguiente: el final de la fase, o el contratiempo que quede por cruzar.
            stop = end
            hit = None
            for setback in self.setbacks:
                if setback['done'] or setback['phase'] != phase:
                    continue
                mark = start + (end - start) * Decimal(setback['at'])
                if self.progress < mark <= stop:
                    stop = mark
                    hit = setback
            need = stop - self.progress
            done = rate * left
            if done < need:
                self.progress += done
                break
            self.progress = stop
            left -= need / rate
            if hit is not None:
                hit['done'] = True
                if hit['needs'] in names:
                    continue
                # Sin la máquina que pedía, se rehace un tramo. **Resta progreso y no suma total**:
                # sumando total, las fases se estirarían y el jugador vería moverse la fase en la
                # que está, que es la única cifra que estaba mirando.
                cost = (end - start) * Decimal(hit['extra'])
                hit['paid'] = True
                floor = start
                back = min(cost, self.progress - floor)
                self.progress -= back
                self.lost += back
        self.progress = min(total, self.progress).quantize(CENTS, rounding=ROUND_DOWN)
        return self.progress >= total

    def roles_left(self):
        """Los oficios que esta obra **todavía** necesita, en orden de fase.

        De aquí salen tres cosas que tenían que estar de acuerdo o el panel mentiría: a quién se
        manda a casa al acabar su fase (`release_done`), a quién lista la brigada, y a quién manda
        el botón de «todo». Una fase cumplida no pide nada.
        """
        phases = self.phase_list()
        keys = [phase['key'] for phase in phases]
        at = operations.phase_of(self.progress, self.total(), phases)
        rest = keys[keys.index(at):] if at in keys else keys
        needs = self.needs()
        return list(dict.fromkeys(
            role for key in rest for role in needs.get(key, [])
        ))

    def release_done(self):
        """Manda a casa las máquinas cuyo oficio ya ha terminado aquí. **Devuelve cuáles.**

        Devuelve los autómatas y no un número desde que los barridos existen: una máquina que se
        libera de una celda de un área **se queda en el área** si alguna de las otras la necesita
        (ver `views._recycle`), y para eso hay que saber quién ha salido. Fuera de un barrido la
        lista se ignora y el efecto es el de siempre: se va a casa.

        Una obra de anillo 8 tiene enfriado, brecha y limpieza. Cuando el enfriado acaba, la Nevera
        que lo hizo se queda de pie: su plaza ocupada, sin poder mandarla a otro frente, y la única
        forma de recuperarla era acordarse de traerla a mano. Eso convertía cada cambio de
        fase en una tarea administrativa — y la que más duele, porque las plazas de un chasis que
        acabas de desenterrar son una o dos.

        Así que al terminar su fase **vuelven solas**. Que es además lo que la ficción dice: la
        Nevera vino a enfriar el túnel, el túnel está frío, se va.

        **Y solo las que ya no hacen falta aquí.** La regla es fina a propósito:

        * si el oficio lo pide alguna fase que **queda**, se queda (una máquina puede tener dos
          turnos en la misma celda);
        * y si no, se va — tanto si su fase ya pasó como si esta celda nunca la pidió.

        La segunda mitad era una excepción hasta que las máquinas dejaron de rendir fuera de su fase
        (ver `operations.machine_yield`): una «voluntaria» aportaba la mitad, así que echarla habría
        sido quitarle al jugador una jugada. Ahora no aporta nada, así que dejarla ahí solo sería
        tenerle una plaza secuestrada.
        """
        if not self.active:
            return []
        still = set(self.roles_left())
        freed = []
        for unit in self.units.select_related('soldier__parcel__blueprint__soldier_type'):
            kind = unit.soldier.soldier_type
            if kind is not None and kind.role not in still:
                freed.append(unit.soldier)
                unit.delete()
        return freed


class OperationUnit(models.Model):
    """Una máquina plantada en una obra.

    Una fila por **plaza** y no por taller, igual que `SiegeUnit`: un taller de nivel 5 pone dos
    máquinas, y puede ponerlas en dos obras distintas o las dos en la misma. Eso es lo que hace que
    repartir la brigada entre frentes sea la decisión del modelo.

    Sin posición: una obra no es un tablero. La máquina está *en la celda*, y dónde se dibuja lo
    decide el mapa.
    """

    operation = models.ForeignKey(Operation, related_name='units', on_delete=models.CASCADE)
    soldier = models.ForeignKey(Soldier, related_name='sites', on_delete=models.CASCADE)
    joined_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ('id',)

    def __str__(self):
        return f'{self.soldier} en {self.operation}'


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
        # Y sin dueño no hay anexos: una cochera de nadie pegada a un taller de nadie.
        attached_to=None,
    )
