from contextlib import contextmanager
from datetime import timedelta
from decimal import ROUND_DOWN, ROUND_HALF_UP, Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.dispatch import receiver
from django.utils import timezone

from . import levels, operations, support, terrain
from .motor import (
    construccion, economia, niebla, obra, planeta, planos, poblacion, reservas, talleres, terraformacion, toma)
from .motor.planos import RATE, scaled_amounts
from .motor.tramos import segundos_en_marcha

ZERO = Decimal('0')
CENTS = Decimal('0.01')
WHOLE = Decimal('1')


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


def component_of(chassis):
    """El recurso que consume el taller de este chasis, o `None`."""
    for key, resource, _factory in settings.GAME_COMPONENT_LADDER:
        if key == chassis:
            return resource
    return None


class Cuenta(models.Model):
    """Lo que es de la **cuenta** y no de una partida: sobrevive a reiniciar y a borrar colonias."""

    # Sin contestar es la cadena vacía. `si`: se está enseñando. `no`: rechazado, cerrado o ya visto.
    TUTORIAL_SI = 'si'
    TUTORIAL_NO = 'no'

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='cuenta')
    tutorial = models.CharField(
        max_length=2, blank=True, default='',
        choices=[(TUTORIAL_SI, 'Enseñándose'), (TUTORIAL_NO, 'No se enseña')])

    @classmethod
    def tutorial_de(cls, user_id):
        return cls.objects.filter(user_id=user_id).values_list('tutorial', flat=True).first() or ''

    @classmethod
    def poner_tutorial(cls, user_id, valor):
        cls.objects.update_or_create(user_id=user_id, defaults={'tutorial': valor})


class Player(models.Model):
    """Una **partida**: una colonia, con su cartera, su mapa y sus autómatas.

    ### Una por cuenta, y las que sobran se archivan

    La cuenta tiene **una sola partida** (`docs/diseno.md` §8). Antes tenía tres ranuras, y quien
    llegó a tener varias colonias elige una vez con cuál sigue: las otras quedan `archivada`.
    Archivar no borra nada —ni celdas, ni autómatas, ni planeta—, pero una partida archivada no se
    puede seleccionar, avanzar ni borrar. Mientras no se elija, ninguna se archiva sola.

    `active` es **cuál se está jugando**, y es del servidor a propósito. La alternativa era una
    cabecera en cada petición desde el cliente, y con eso la partida pasaría a ser un argumento que
    cincuenta llamadas tienen que acordarse de mandar — el día que una se lo dejara, estaría jugando
    en la partida de al lado. Aquí solo hay un sitio donde se decide: `views.select_game`.
    """

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    slot = models.IntegerField(default=1, help_text='La ranura de partida: 1, 2 o 3')
    active = models.BooleanField(
        default=True, help_text='Si es la partida que esta cuenta está jugando ahora')
    archivada = models.BooleanField(
        default=False, help_text='Guardada sin borrar nada; ya no se puede jugar')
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
    # Se decide al aterrizar (`bootstrap.bootstrap_colony`). Las partidas empezadas sin niebla se
    # quedan con todo reconocido.
    con_niebla = models.BooleanField(
        default=False, help_text='Si esta partida tiene celdas en la niebla')
    # Ver `motor.poblacion`. La tripulación del módulo de aterrizaje no se cuenta aquí.
    colonos = models.PositiveIntegerField(
        default=0, help_text='Los que han llegado, sin la tripulación del aterrizaje')
    # Los umbrales del planeta que ya han traído a su gente, `{key: colonos}`: para darla una vez.
    gente_de_umbrales = models.JSONField(default=dict, blank=True)

    # Una partida tiene un planeta por cuerpo (`Planeta`); éste es el que está mirando.
    mirando = models.CharField(
        max_length=40, default=planeta.MARTE, help_text='El cuerpo del planeta que se mira')

    class Meta:
        # Una partida por ranura y cuenta: el número es como la API nombra cada colonia, así que
        # dos filas con el mismo no se podrían distinguir al elegir.
        unique_together = ('user', 'slot')
        ordering = ('user_id', 'slot')

    def __str__(self):
        return f'{self.user.username} · partida {self.slot}'

    @classmethod
    def sin_archivar(cls, user_id):
        """Las partidas de una cuenta que aún se pueden jugar."""
        return cls.objects.filter(user_id=user_id, archivada=False)

    @property
    def cuerpo_actual(self):
        """El cuerpo sobre el que trabajan las consultas de celdas: el que se mira, salvo dentro
        de `en`."""
        return getattr(self, '_en', None) or self.mirando

    @contextmanager
    def en(self, cuerpo):
        """Trabajar un momento sobre otro planeta de la partida, sin cambiar el que se mira."""
        antes = getattr(self, '_en', None)
        self._en = cuerpo
        try:
            yield
        finally:
            self._en = antes

    def cuerpos(self):
        """Los cuerpos de todos los planetas de la partida, con el que se mira."""
        hay = set(Planeta.objects.filter(partida=self).values_list('cuerpo', flat=True))
        return sorted(hay | {self.cuerpo_actual})

    def celdas(self):
        """Las celdas del planeta que se mira, conquistadas o no."""
        return Parcel.objects.filter(planeta__partida=self, planeta__cuerpo=self.cuerpo_actual)

    def terreno(self):
        """Las celdas conquistadas en el planeta que se mira. `parcels` son las de todos."""
        return self.parcels.filter(planeta__cuerpo=self.cuerpo_actual)

    def obras_de_conquista(self):
        """Las obras de conquista del planeta que se mira."""
        return self.operations.filter(parcel__planeta__cuerpo=self.cuerpo_actual)

    def viajes(self):
        """Las exploraciones del planeta que se mira."""
        return self.exploraciones.filter(parcel__planeta__cuerpo=self.cuerpo_actual)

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

    def reserves(self):
        """Lo que hay de cada reserva, por clase. Ver `motor.reservas`."""
        world = Planeta.de(self)
        return {clase: getattr(world, clase) for clase in reservas.CLASES}

    def can_afford(self, cost):
        """Si se puede pagar este precio: **monedas y reservas**.

        Energía y componentes no entran: no se guardan, así que lo que un edificio pide de ellos es
        un caudal, y eso se comprueba en `can_support`.
        """
        if self.money < Decimal(cost.get(Resource.MONEY, 0)):
            return False
        if not any(clase in cost for clase in reservas.CLASES):
            return True
        return not construccion.reservas_que_faltan(cost, self.reserves())

    def spend(self, cost):
        """Cobrar un precio. Las monedas quedan en memoria; las reservas se guardan ya."""
        self.money = (self.money - Decimal(cost.get(Resource.MONEY, 0))).quantize(
            CENTS, rounding=ROUND_DOWN)
        self._move_reserves({
            clase: -Decimal(cost[clase]) for clase in reservas.CLASES if clase in cost})

    def earn(self, resource, amount):
        """Ingresar monedas o reservas. De lo demás no se guarda nada.

        Las reservas pueden pasar del techo: lo que se devuelve al cancelar vuelve entero.
        """
        if resource in reservas.CLASES:
            self._move_reserves({resource: Decimal(amount)})
        if resource != Resource.MONEY:
            return
        # Match the column's precision so the API answers with the stored balance,
        # rounding down so production is never over-credited.
        self.money = (self.money + amount).quantize(CENTS, rounding=ROUND_DOWN)

    def _move_reserves(self, amounts):
        if not amounts:
            return
        world = Planeta.de(self)
        for clase, amount in amounts.items():
            setattr(world, clase, getattr(world, clase) + amount)
        world.save(update_fields=list(amounts))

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
        soldiers = list(Soldier.objects.filter(parcel_id__in=homes))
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
        """La semilla del planeta que se mira. Ver `Planeta.semilla`.

        Se guarda en la instancia: se pregunta dentro de bucles y no cambia nunca.
        """
        if self.pk is None:
            return 0
        semillas = self.__dict__.setdefault('_semillas', {})
        cuerpo = self.cuerpo_actual
        if cuerpo not in semillas:
            semillas[cuerpo] = Planeta.de(self).semilla
        return semillas[cuerpo]

    def niebla(self):
        """Devuelve una función `(x, y) -> bool`: si esa celda está en la niebla.

        Lee las celdas reconocidas una sola vez, así que sirve para preguntar por muchas.
        """
        if not self.con_niebla:
            return lambda x, y: False
        reconocidas = self.reconocidas()
        return lambda x, y: niebla.en_la_niebla(
            x, y, reconocidas=reconocidas, ajustes=settings)

    def reconocidas(self):
        """Las celdas reconocidas o conquistadas, como `(x, y)`. Sin las visibles al empezar."""
        return set(self.celdas().filter(Q(reconocida=True) | Q(owner=self)).values_list('x', 'y'))

    def knows(self, blueprint):
        """Si esta colonia puede construir este blueprint. Ver `motor.talleres.sabe`."""
        return talleres.sabe(blueprint, self.unlocked, ajustes=settings)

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
        if not self.terreno().exists():
            return True
        return self.terreno().filter(
            Q(x=x, y__in=(y - 1, y + 1)) | Q(x__in=(x - 1, x + 1), y=y)
        ).exists()

    def touches_colony(self, x, y):
        """Whether (x, y) is next to ground this colony already holds, diagonals included.

        La regla está en `motor.toma.toca_colonia`.
        """
        return toma.toca_colonia(x, y, self.cells_held())

    def cells_held(self):
        """Las celdas que la colonia tiene, como conjunto de `(x, y)`."""
        return set(self.terreno().values_list('x', 'y'))

    def active_parcels(self):
        return list(
            self.terreno().filter(level__gte=1, blueprint__isnull=False)
            .select_related('blueprint__soldier_type')
        )

    def works(self):
        """Las obras en marcha. Una parcela con `ready_at` es una obra, sea de la clase que sea."""
        return list(
            self.terreno().filter(ready_at__isnull=False, blueprint__isnull=False)
            .select_related('blueprint')
        )

    def modulos_de_vivienda(self):
        """Los módulos del planeta que se mira, en pie o en obra: los que encarecen el siguiente."""
        return self.terreno().filter(
            models.Q(level__gte=1) | models.Q(ready_at__isnull=False),
            blueprint__key=poblacion.VIVIENDA).count()

    def crews(self, parcels=None):
        """Cuántas obras puede llevar a la vez esta colonia.

        Una, más una por grúa y las que forman los colonos. La cuadrilla única es lo que hace que subir un taller y poner un
        banco compitan por el mismo reloj, y ésa es la tensión que el tiempo de obra viene a crear;
        ver el bloque de la obra en `settings/common.py`.
        """
        return support.crews(
            self.active_parcels() if parcels is None else parcels, self.colonos)

    def finish_works(self, now):
        """Cerrar las obras que ya han vencido. Devuelve las parcelas que han cambiado.

        Se resuelve al leer, como el resto del juego: `_tick` pasa por aquí en cada petición, así
        que no hace falta ningún proceso de fondo para que una obra termine mientras nadie mira.
        """
        done = []
        for parcel in self.terreno().filter(
                ready_at__isnull=False, ready_at__lte=now).select_related('blueprint'):
            parcel.finish_work()
            parcel.save(update_fields=['level', 'pending_level', 'ready_at'])
            done.append(parcel)
        return done

    def _flow_inputs(self, parcels=None):
        """Lo que el motor necesita para hacer las cuentas del caudal de esta colonia."""
        if parcels is None:
            parcels = self.active_parcels()
        return parcels, {
            # Lo que las obras van a consumir cuando terminen. Ver `Parcel.pending_upkeep`.
            'pending': [parcel.pending_upkeep() for parcel in self.works()],
            'origin_power': settings.GAME_ORIGIN_POWER,
            'origin_parts': settings.GAME_ORIGIN_PARTS,
        }

    def _rinde_ahora(self):
        """Lo que rinde en este turno cada plano del planeta que se mira. Ver `planeta.Ciclo`."""
        ciclo = Planeta.de(self).ciclo()
        return None if ciclo is None else ciclo.rinde(timezone.now())

    def throughput(self, parcels=None):
        """Lo que la colonia produce y lo que consume en este turno. Ver `economia.throughput`."""
        parcels, inputs = self._flow_inputs(parcels)
        return economia.throughput(
            parcels, verdes=self.verdes(), rinde=self._rinde_ahora(), **inputs)

    def headroom(self, parcels=None, extra=None, de_dia=False):
        """Margen por recurso en este turno. Ver `economia.headroom`.

        Con `de_dia`, el de día sea la hora que sea: es con el que se decide si se puede construir,
        para que la noche no cierre el catálogo ni deje levantar lo que de día no se sostiene.
        """
        parcels, inputs = self._flow_inputs(parcels)
        return economia.headroom(
            parcels, extra=extra, verdes=self.verdes(),
            rinde=None if de_dia else self._rinde_ahora(), **inputs)

    def can_support(self, upkeep, parcels=None, credit=None):
        """Si la colonia puede sostener este consumo. Ver `economia.can_support`."""
        return economia.can_support(
            self.headroom(parcels, de_dia=True), upkeep, credit=credit)

    def tope_de_etapa(self):
        """Hasta qué etapa deja hoy llegar el planeta a las celdas."""
        return planeta.tope_de_etapa(Planeta.de(self))

    def niveles(self):
        """El nivel de cada celda conquistada, por `(x, y)`."""
        return {(x, y): level for x, y, level in self.terreno().values_list('x', 'y', 'level')}

    def madurado(self):
        """Los pasos que ha madurado el suelo de cada celda, por `(x, y)`."""
        return {
            (x, y): pasos for x, y, pasos in
            self.terreno().filter(madurado__gt=0).values_list('x', 'y', 'madurado')}

    def verdes(self):
        """Las celdas en las que hoy el edificio rinde más. Ver `motor.terraformacion`."""
        tope = self.tope_de_etapa()
        if tope < terraformacion.ETAPA_VERDE:
            return frozenset()
        return terraformacion.verdes(self.niveles(), tope, self.madurado())

    def verdes_por_cuerpo(self):
        """Las celdas verdes de cada planeta, `{cuerpo: celdas}`."""
        resultado = {}
        for cuerpo in self.cuerpos():
            with self.en(cuerpo):
                resultado[cuerpo] = self.verdes()
        return resultado

    def advance(self, now, parcels=None, verdes=None):
        """Poner la colonia al día, con **todos sus planetas**. Ver `economia.advance`.

        Devuelve las parcelas cuyo `stored` ha cambiado: guardarlas es cosa de quien llama.
        `parcels` son las terminadas del planeta que se mira, ya cargadas, y `verdes`, las celdas
        verdes de cada cuerpo en el último tick (`verdes_por_cuerpo`); sin darlas, se miran antes
        de cerrar obras.
        """
        if verdes is None:
            verdes = self.verdes_por_cuerpo()
        cuerpos = self.cuerpos()
        mirado = self.cuerpo_actual
        # Lo primero: cerrar las obras vencidas. Un banco que terminó hace media hora tiene que
        # estar produciendo antes de que se cuente lo que ha producido.
        for cuerpo in cuerpos:
            with self.en(cuerpo):
                self.finish_works(now)

        if not economia.elapsed_seconds(self, now):
            return []
        desde = self.last_tick_at
        cambiadas = []
        suyas_de = {}
        for cuerpo in cuerpos:
            with self.en(cuerpo):
                suyas_de[cuerpo] = (
                    parcels if parcels is not None and cuerpo == mirado else self.active_parcels())
        # Planeta a planeta: la adyacencia y las celdas verdes son de cada mapa.
        for indice, cuerpo in enumerate(cuerpos):
            with self.en(cuerpo):
                suyas = suyas_de[cuerpo]
                # De noche, los bancos sin energía no suman.
                trabajado = None
                ciclo = Planeta.de(self).ciclo()
                if ciclo is not None:
                    trabajado = segundos_en_marcha(
                        suyas, desde, now, origin_power=settings.GAME_ORIGIN_POWER,
                        origin_parts=settings.GAME_ORIGIN_PARTS,
                        verdes=verdes.get(cuerpo, frozenset()), ciclo=ciclo)
            # El mismo intervalo para todos, y la subvención, que es de la partida, una sola vez.
            self.last_tick_at = desde
            touched, silenced = economia.advance(
                self, suyas, now,
                stipend_rate=settings.GAME_STIPEND_RATE if indice == 0 else ZERO,
                verdes=verdes.get(cuerpo, frozenset()),
                trabajado=trabajado,
            )
            cambiadas.extend(touched)
            for parcel in silenced:
                parcel.save(update_fields=['target_x', 'target_y', 'aimed_at'])
        return cambiadas

    def ingreso_monedas(self, now, parcels):
        """Las monedas por segundo que entran en la cartera: los bancos con energía de todos los
        planetas y la subvención. `parcels` son las terminadas del planeta que se mira."""
        total = ZERO
        for cuerpo in self.cuerpos():
            with self.en(cuerpo):
                suyas = parcels if cuerpo == self.mirando else self.active_parcels()
                verdes = self.verdes()
                trabajado = {}
                ciclo = Planeta.de(self).ciclo()
                if ciclo is not None:
                    # Lo que trabaja cada uno en el segundo que viene: 0 o 1.
                    trabajado = segundos_en_marcha(
                        suyas, now, now + timedelta(seconds=1),
                        origin_power=settings.GAME_ORIGIN_POWER,
                        origin_parts=settings.GAME_ORIGIN_PARTS, verdes=verdes, ciclo=ciclo)
                total += sum((
                    p.blueprint.rate_at(p.level) * terraformacion.rendimiento(p, verdes)
                    * trabajado.get((p.x, p.y), 1)
                    for p in suyas if p.blueprint.produces == Resource.MONEY), ZERO)
        return total + settings.GAME_STIPEND_RATE


def _parametro():
    return models.DecimalField(max_digits=20, decimal_places=10)


def _reserva():
    return models.DecimalField(max_digits=20, decimal_places=10, default=ZERO)


class Planeta(models.Model):
    """Un planeta de una partida: su semilla, sus cuatro parámetros, sus reservas, sus celdas y su
    reloj. Una partida tiene como mucho uno por cuerpo.

    Ver `motor.planeta` y `motor.reservas`.

    Los valores de salida de cada cuerpo están en `catalogo/planeta.json`, no como `default` de las columnas: así
    retocar una cifra no pide una migración.
    """

    # Entre semillas de dos cuerpos de la misma partida. La de Marte es la clave de la partida.
    SALTO_DE_SEMILLA = 1_000_003

    partida = models.ForeignKey(Player, related_name='planetas', on_delete=models.CASCADE)
    # La `key` del cuerpo de `catalogo/planeta.json` cuyas reglas sigue.
    cuerpo = models.CharField(max_length=40, default=planeta.MARTE)
    temperatura = _parametro()
    presion = _parametro()
    oxigeno = _parametro()
    agua = _parametro()
    avanzado_en = models.DateTimeField(default=timezone.now)
    # Con ella se coloca lo que es de este mapa: hallazgos, cofres y yacimientos. Ver `terrain`.
    semilla = models.BigIntegerField(blank=True)
    # Las reservas, contadas con el mismo reloj. Ver `motor.reservas`.
    hielo = _reserva()
    metales = _reserva()
    minerales = _reserva()
    # Hasta cuándo está contada la maduración del suelo. Ver `motor.terraformacion.madurar`.
    suelo_desde = models.DateTimeField(null=True, blank=True)
    # Cuántas veces se ha comprado cada obra de planeta. Ver `motor.obras_de_planeta`.
    obras = models.JSONField(default=dict, blank=True)

    class Meta:
        unique_together = ('partida', 'cuerpo')

    def __str__(self):
        return f'{self.cuerpo} de {self.partida}'

    def ciclo(self):
        """Su día y su noche (ver `motor.planeta.Ciclo`), o `None` si su cuerpo no tiene."""
        return planeta.ciclo(self.semilla, self.cuerpo)

    def save(self, *args, **kwargs):
        if self.semilla is None:
            orden = list(planeta.CUERPOS).index(self.cuerpo)
            self.semilla = self.partida_id + orden * self.SALTO_DE_SEMILLA
        return super().save(*args, **kwargs)

    @classmethod
    def de(cls, partida):
        """El planeta que mira esta partida (`Player.cuerpo_actual`); si todavía no lo tiene, con
        los valores iniciales."""
        cuerpo = partida.cuerpo_actual
        mundo = cls.objects.get_or_create(
            partida=partida, cuerpo=cuerpo, defaults=planeta.iniciales(cuerpo))[0]
        # La misma instancia que quien llama: si está dentro de `Player.en`, sigue ahí.
        mundo.partida = partida
        return mundo

    @staticmethod
    def parcelas_de(partida):
        """Las parcelas que miran el planeta y las reservas: terminadas y en obra."""
        return list(partida.terreno().filter(
            models.Q(level__gte=1) | models.Q(ready_at__isnull=False), blueprint__isnull=False,
        ).select_related('blueprint'))


class Visita(models.Model):
    """La foto de la colonia de una partida en la última visita. Ver `motor.parte`."""

    partida = models.OneToOneField(Player, related_name='visita', on_delete=models.CASCADE)
    tomada_en = models.DateTimeField()
    foto = models.JSONField()

    def __str__(self):
        return f'Última visita de {self.partida}'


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


class Familia(models.TextChoices):
    """A qué familia pertenece un edificio: su color y su icono en la interfaz (diseño §17.4).

    El color y el icono viven en el frontend, en `game/families.js`.
    """
    ENERGIA = 'energia', 'Energía'
    TERRAFORMACION = 'terraformacion', 'Terraformación'
    EXTRACCION = 'extraccion', 'Extracción'
    POBLACION = 'poblacion', 'Población'
    OBRA = 'obra', 'Obra'
    DINERO = 'dinero', 'Dinero'
    MAQUINAS = 'maquinas', 'Máquinas'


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
    familia = models.CharField(max_length=20, choices=Familia.choices)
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
    # `docs/edificios-y-obra.md`.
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
    # Lo que aporta a cada parámetro del planeta **por hora** en el nivel 1. Vacío: no terraforma.
    aporte_planeta = models.JSONField(
        default=dict, blank=True, help_text='{"presion": "0.5"}: cuánto sube cada hora')
    # La `key` del umbral del planeta (`planeta.json`) sin el que no se puede levantar. Vacío: nada.
    pide_umbral = models.CharField(max_length=40, blank=True, default='')
    # Lo que saca **por hora** del yacimiento que tiene debajo, en el nivel 1. Cero: no perfora.
    extrae_por_hora = models.DecimalField(max_digits=10, decimal_places=2, default=ZERO)
    # Lo que sube el techo de cada reserva en el nivel 1. Cero: no es un almacén de reservas.
    sube_techo = models.DecimalField(max_digits=12, decimal_places=2, default=ZERO)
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
    # **Cuántas casillas de lado ocupa.** Uno para todo lo que había; dos para los edificios grandes.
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
        return planos.growth_at(self, level)

    def capacity_at(self, level):
        return planos.capacity_at(self, level)

    def rate_at(self, level):
        return planos.rate_at(self, level)

    def upkeep_at(self, level):
        """Lo que consume en este nivel. Ver `planos.upkeep_at` y `upkeep_growth`."""
        return planos.upkeep_at(self, level)

    def cost_at(self, current_level):
        """Cost to go from current_level to current_level + 1 (0 means the initial build)."""
        return planos.cost_at(self, current_level)

    def build_time(self, current_level):
        """Segundos de obra para pasar de `current_level` al siguiente.

        Levantar de cero cuesta lo que dice el plano. Subir un nivel cuesta eso mismo crecido a
        `GAME_BUILD_GROWTH`, que es más suave que la curva del coste: ver el bloque de la obra en
        `settings/common.py` para por qué las dos curvas no son la misma.
        """
        return planos.build_time(self, current_level, crecimiento=settings.GAME_BUILD_GROWTH)


class Parcel(models.Model):
    """Una celda **de un planeta de una partida**.

    ### Por qué la celda pertenece a un planeta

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

    Así que **cada partida tiene sus planetas** (`Planeta`): la misma geografía —sale de las
    coordenadas— y sus propias celdas, con sus dueños, sus edificios y su daño. La unicidad es
    (planeta, x, y), y borrar una partida se lleva sus mapas por delante (`CASCADE`).

    `owner` se queda, y no es redundante con `planeta`: `planeta` es **en qué mundo está** esta
    celda y `owner` es **si ya la has conquistado**. Una celda libre de tu mundo tiene `planeta` y
    no tiene `owner`, y esa distinción es la que lleva el juego entero.
    """

    x = models.IntegerField()
    y = models.IntegerField()
    planeta = models.ForeignKey(
        Planeta, null=True, blank=True, related_name='celdas', on_delete=models.CASCADE,
        help_text='El planeta al que pertenece esta celda')
    owner = models.ForeignKey(Player, null=True, blank=True, related_name='parcels', on_delete=models.SET_NULL)
    conquered_at = models.DateTimeField(null=True, blank=True)
    # Si se ha reconocido. Lo conquistado y lo visible al empezar no necesitan la marca: ver
    # `motor.niebla`.
    reconocida = models.BooleanField(default=False)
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
    obra_segundos = models.PositiveIntegerField(
        default=0, help_text='Lo que dura entera la obra, apuntado al empezarla')
    obra_coste = models.JSONField(
        null=True, blank=True,
        help_text='Lo que se pagó al levantar el edificio, para devolver eso mismo al cancelar')
    madurado = models.PositiveSmallIntegerField(
        default=0, help_text='Los pasos que ha madurado su suelo. Ver `motor.terraformacion`')
    muralla = models.JSONField(
        default=list, blank=True,
        help_text='Altura (0–1) de cada tramo que dejó una conquista jugada perdida')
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
        unique_together = ('planeta', 'x', 'y')

    def __str__(self):
        return f'Parcel ({self.x},{self.y})'

    def save(self, *args, **kwargs):
        """Una celda conquistada pertenece **a un mundo de quien la conquistó**.

        Es la invariante `owner ⇒ planeta`, sellada en el único sitio por donde pasan todas las
        escrituras. No es comodidad: es lo que impide que exista una celda con dueño y sin mundo, que
        sería una celda que el mapa de su propia partida no encuentra — visible en el panel, invisible
        en el mapa, y sin forma de saber cuál de los dos miente.
        """
        if self.planeta_id is None and self.owner_id is not None:
            self.planeta = Planeta.de(self.owner)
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
        celda parezca vacía en la base de datos: es el patio de un edificio grande.
        """
        return self.attached_to_id is not None and self.blueprint_id is None

    @property
    def working(self):
        """Si aquí hay una obra en marcha."""
        return self.ready_at is not None

    def build_left(self, now=None):
        """Segundos que le quedan a la obra. Cero si no hay obra o si ya venció."""
        return construccion.segundos_restantes(self, now or timezone.now())

    def start_work(self, level, now, seconds=None):
        """Poner una obra en marcha hacia `level`."""
        span = self.blueprint.build_time(self.level) if seconds is None else seconds
        construccion.empezar(self, level, now, span)

    def finish_work(self):
        """Dar la obra por terminada. Ver `construccion.terminar`."""
        construccion.terminar(self)

    def pending_upkeep(self):
        """El consumo que la obra va a añadir. Ver `construccion.consumo_pendiente`."""
        return construccion.consumo_pendiente(self)

    @property
    def firing(self):
        """Si esta batería está disparando a algo ahora mismo."""
        return economia.firing(self)

    def aim(self, x, y, now):
        self.target_x, self.target_y, self.aimed_at = x, y, now

    def cease(self):
        """Alto el fuego. Ver `economia.cease`."""
        economia.cease(self)

    def suppression(self, now=None):
        """Cuánta defensa le está quitando al objetivo, de 0 a `BATTERY_CEILING`."""
        if not self.firing or self.level < 1:
            return ZERO
        hours = Decimal(str(
            max(0.0, ((now or timezone.now()) - self.aimed_at).total_seconds()))) / Decimal('3600')
        return support.suppression(hours)

    def rush_price(self, now=None):
        """Lo que cuesta terminar la obra ahora. Ver `construccion.precio_de_acelerar`."""
        return construccion.precio_de_acelerar(self, now or timezone.now(), ajustes=settings)

    def max_defence(self):
        return terrain.cell_defence(self.x, self.y)

    def loot(self):
        """Coins a colony takes off this cell for winning it.

        Measured against the cell's *full* defence rather than whatever a previous assault
        left standing, so the payout is for the ground taken and not for the number of
        attempts it took. Grinding a cell down over three sieges pays exactly what taking
        it in one does.
        """
        return toma.botin(self.max_defence(), jefe=self.is_boss, ajustes=settings)

    def chest_value(self, seed):
        """Las monedas del cofre enterrado aquí, además del botín. Ver `motor.toma.cofre`."""
        return toma.cofre(
            self.loot(), anillo=self.ring, hay_cofre=terrain.has_chest(self.x, self.y, seed),
            ajustes=settings)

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
        # Y de un mundo de esa partida, aunque la celda existiera ya como suelo libre: ver `save`.
        if self.planeta_id is None or self.planeta.partida_id != player.pk:
            self.planeta = Planeta.de(player)
        self.conquered_at = now
        # Cleared rather than zeroed: if this cell is ever free again it should be worth
        # defending, not a permanent hole in the map.
        self.defence = None
        self.defence_at = None
        self.muralla = []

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
        """Qué sabe hacer este chasis en este nivel. Ver `motor.talleres.abilities_at`."""
        return talleres.abilities_at(self, level)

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
        se quedó huérfana porque el edificio se arrasó o se sustituyó — y contestar con una excepción
        a «cuántas plazas tienes» convertiría una inconsistencia de datos en un error 500 al pintar el
        mapa.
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
    def assigned_count(self):
        """Cuántas copias suyas están en una obra de conquista. Ver `operations.py`."""
        return self.sites.filter(operation__outcome=Operation.ACTIVE).count()

    @property
    def playing_count(self):
        """Cuántas copias suyas están en una conquista jugada sin terminar."""
        return self.conquistas.filter(conquista__resultado=ConquistaJugada.ABIERTA).count()

    @property
    def broken_count(self):
        """Cuántas copias suyas están averiadas ahora."""
        return self.averias.filter(hasta__gt=timezone.now()).count()

    @property
    def next_repair(self):
        """A qué hora vuelve la primera copia averiada, o `None` si no hay ninguna."""
        return self.averias.filter(hasta__gt=timezone.now()).aggregate(models.Min('hasta'))['hasta__min']

    @property
    def busy_count(self):
        """Cuántas plazas suyas no se pueden usar: las que están en una obra o en una partida y las
        averiadas. Explorar no cuenta: las sondas tienen sus propias plazas (ver `motor.niebla`).
        """
        return self.assigned_count + self.playing_count + self.broken_count

    @property
    def deployed(self):
        """Si **ya no le quedan plazas** que mandar fuera.

        No es «si hay alguna fuera»: un taller de nivel 5 pone dos autómatas, así que lo que se
        necesita saber es si queda alguno por sacar.
        """
        return self.busy_count >= self.slots

    @property
    def at_front(self):
        """Si tiene **alguna** copia fuera. No es lo mismo que `deployed`."""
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


class Operation(models.Model):
    """Una obra de conquista: la brigada plantada en una celda, trabajando.

    Lo que guarda es **cuánto trabajo lleva hecho**. Todo lo demás —en qué fase va, qué le falta, cuánto queda— sale
    de esa cifra y de las máquinas que hay asignadas ahora mismo. Las cuentas están en `motor/obra.py`
    y las reglas en `operations.py`; aquí se leen las máquinas, se llama al motor y se guarda.

    ### Por qué la defensa se congela al empezar

    `defence` es la de la celda en el momento de abrir la obra, y no se vuelve a leer: el plan no
    se puede mover bajo el jugador. Y eso tiene una consecuencia práctica que se nota — la celda **no se regenera mientras la obra está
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
    trabajo = models.DecimalField(
        max_digits=20, decimal_places=2, null=True, blank=True,
        help_text='El trabajo entero, apuntado al abrirla cuando las obras ya duran horas')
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
    # Con qué guarnición se abrió: la de antes o la de después de que los bichos respondieran al
    # planeta. La conserva aunque el umbral se cruce a mitad. Ver `bichos.han_respondido`.
    con_plantas = models.BooleanField(default=False)
    # Si el autómata conectado ya ha ayudado aquí. Las obras abandonadas se conservan, así que
    # reabrir la celda no da otra ayuda. Ver `motor.obra.ayudar`.
    ayudada = models.BooleanField(default=False)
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
        """El trabajo que cuesta la celda entera, en máquina-segundos. Ver `motor.obra.total`."""
        return obra.total(self, ajustes=settings)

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

    @property
    def cuerpo(self):
        """La `key` del cuerpo de su celda. Una celda sin planeta es de Marte."""
        mundo = self.parcel.planeta
        return planeta.MARTE if mundo is None else mundo.cuerpo

    def needs(self):
        """Qué rol pide cada fase de esta celda para poder avanzar."""
        return operations.requirements(
            self.parcel.x, self.parcel.y, self.guarded, self.con_plantas, self.cuerpo)

    def phase_list(self):
        """Las fases que tiene esta celda, en orden.

        De las coordenadas y no de una columna: una celda tiene las fases que su anillo abre, y eso
        no cambia nunca. Guardarlas sería guardar algo que ya se puede calcular — y que además se
        quedaría viejo el día que la escalera de fases se toque.
        """
        return operations.phases_for(
            self.parcel.x, self.parcel.y, self.guarded, self.con_plantas, self.cuerpo)

    @property
    def phase(self):
        return obra.phase(self, ajustes=settings)

    def blocked_by(self, roles=None):
        """Los roles que le faltan a la fase de ahora. Ver `motor.obra.blocked_by`."""
        roles = self.machines() if roles is None else roles
        return obra.blocked_by(self, roles, ajustes=settings)

    def rate(self, roles=None):
        """Lo que rinde la brigada en la fase de ahora, por segundo. Cero si está bloqueada."""
        roles = self.machines() if roles is None else roles
        return obra.rate(self, roles, ajustes=settings)

    def eta(self, roles=None):
        """Segundos hasta terminar con la brigada de ahora, o `None` si no puede terminar."""
        roles = self.machines() if roles is None else roles
        return obra.eta(self, roles, ajustes=settings)

    def pending_setback(self):
        """El contratiempo que viene, si está en la fase de ahora y todavía no se ha cruzado."""
        return next(
            (s for s in self.setbacks
             if not s['done'] and s['phase'] == self.phase),
            None,
        )

    def advance(self, now):
        """Contar el trabajo hecho desde la última vez. Devuelve si la obra ha terminado.

        No guarda: eso es de quien llama. Ver `motor.obra.advance`.
        """
        if not self.active:
            return False
        return obra.advance(self, self.machines(), now, ajustes=settings)

    def roles_left(self):
        """Los oficios que esta obra todavía necesita. Ver `motor.obra.roles_left`."""
        return obra.roles_left(self, ajustes=settings)

    def release_done(self):
        """Manda a casa las máquinas cuyo oficio ya ha terminado aquí. **Devuelve cuáles.**

        Devuelve los autómatas y no un número desde que los barridos existen: una máquina que se
        libera de una celda de un área **se queda en el área** si alguna de las otras la necesita
        (ver `views._recycle`), y para eso hay que saber quién ha salido. Fuera de un barrido la
        lista se ignora y el efecto es el de siempre: se va a casa.

        Quién sobra, y por qué, está en `motor.obra.sobran`; borrar la plaza es cosa de aquí.
        """
        if not self.active:
            return []
        # Las que se hayan quedado sin taller no tienen oficio que mirar: ver `machines`.
        units = [
            unit for unit in
            self.units.select_related('soldier__parcel__blueprint__soldier_type')
            if unit.soldier.soldier_type is not None
        ]
        brigada = [(unit.soldier.soldier_type.role, unit.soldier.level) for unit in units]
        freed = []
        for index in obra.sobran(self, brigada, ajustes=settings):
            freed.append(units[index].soldier)
            units[index].delete()
        return freed


class OperationUnit(models.Model):
    """Una máquina plantada en una obra.

    Una fila por **plaza** y no por taller: un taller de nivel 5 pone dos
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


class ConquistaJugada(models.Model):
    """Una partida de «La muralla avanza» sobre una celda. Ver `motor.muralla`.

    La partida corre en el navegador; aquí queda con qué se empezó y cómo acabó. No para el reloj
    de nada.
    """

    ABIERTA = ''
    GANADA = 'won'
    PERDIDA = 'lost'
    # Se quedó abierta más de lo que puede durar una partida: no toca ni la celda ni los autómatas.
    CADUCADA = 'expired'

    player = models.ForeignKey(Player, related_name='conquistas', on_delete=models.CASCADE)
    parcel = models.ForeignKey('Parcel', related_name='conquistas', on_delete=models.CASCADE)
    semilla = models.PositiveBigIntegerField()
    # Los parámetros congelados al empezar.
    dificultad = models.JSONField()
    resultado = models.CharField(max_length=12, blank=True, default=ABIERTA)
    iniciada_en = models.DateTimeField()
    terminada_en = models.DateTimeField(null=True, blank=True)
    # Segundos de juego que dice el cliente.
    duracion = models.FloatField(null=True, blank=True)

    class Meta:
        ordering = ('iniciada_en', 'id')
        constraints = [
            models.UniqueConstraint(
                fields=['parcel'], condition=models.Q(resultado=''),
                name='una_conquista_abierta_por_celda'),
        ]

    def __str__(self):
        return f'Conquista en ({self.parcel.x},{self.parcel.y}) de {self.player}'


class ConquistaAutomata(models.Model):
    """Una máquina dentro de una conquista jugada. Una fila por plaza, como `OperationUnit`."""

    conquista = models.ForeignKey(
        ConquistaJugada, related_name='automatas', on_delete=models.CASCADE)
    soldier = models.ForeignKey(Soldier, related_name='conquistas', on_delete=models.CASCADE)
    caido = models.BooleanField(default=False)

    class Meta:
        ordering = ('id',)


class Averia(models.Model):
    """Una plaza de un taller averiada hasta una hora."""

    soldier = models.ForeignKey(Soldier, related_name='averias', on_delete=models.CASCADE)
    hasta = models.DateTimeField()

    class Meta:
        ordering = ('hasta', 'id')


class Exploracion(models.Model):
    """Un explorador mandado a una celda en la niebla. Ver `motor.niebla`.

    Mientras `returned_at` es nulo está fuera y gasta una plaza de sonda. La fila se queda
    después para contarlo en «mientras no estabas», hasta que el jugador la da por vista.
    """

    player = models.ForeignKey(Player, related_name='exploraciones', on_delete=models.CASCADE)
    parcel = models.ForeignKey('Parcel', related_name='exploraciones', on_delete=models.CASCADE)
    started_at = models.DateTimeField()
    ready_at = models.DateTimeField()
    returned_at = models.DateTimeField(null=True, blank=True)
    seen = models.BooleanField(default=False, help_text='Si el jugador ya sabe que ha vuelto')

    class Meta:
        ordering = ('ready_at', 'id')

    def __str__(self):
        return f'Explorador en ({self.parcel.x},{self.parcel.y}) de {self.player}'


class Expedicion(models.Model):
    """La expedición de una partida a otro cuerpo. Ver `motor.expedicion`.

    Mientras `llego_en` es nulo está en camino. Al llegar se crea el `Planeta` del destino.
    """

    partida = models.ForeignKey(Player, related_name='expediciones', on_delete=models.CASCADE)
    # La `key` del cuerpo de `catalogo/planeta.json` al que va.
    destino = models.CharField(max_length=40)
    salio_en = models.DateTimeField()
    llega_en = models.DateTimeField()
    llego_en = models.DateTimeField(null=True, blank=True)

    class Meta:
        # A cada cuerpo se va una vez.
        unique_together = ('partida', 'destino')

    def __str__(self):
        return f'Expedición a {self.destino} de {self.partida}'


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
