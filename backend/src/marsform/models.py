from contextlib import contextmanager
from datetime import timedelta
from decimal import ROUND_DOWN, ROUND_HALF_UP, Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.dispatch import receiver
from django.utils import timezone

from . import levels, support, terrain
from .motor import (
    construccion, economia, niebla, planeta, planos, poblacion, reservas, saqueo, talleres,
    terraformacion, toma, zonas)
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
    # Con margen para el primer ascenso del tutorial, que ya da una máquina (#704).
    money = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal('2800'))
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
    # Lo que han metido solos los bancos (con la subvención) y las perforadoras desde la última
    # partida jugada. Ver `topes_pasivos`.
    de_bancos = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal('0'))
    de_perforadoras = models.DecimalField(max_digits=20, decimal_places=10, default=Decimal('0'))
    # Se decide al aterrizar (`bootstrap.bootstrap_colony`). Las partidas empezadas sin niebla se
    # quedan con todo reconocido.
    con_niebla = models.BooleanField(
        default=False, help_text='Si esta partida tiene celdas en la niebla')
    # El interruptor de «Pruebas»: cómo se despeja. Ver `motor.niebla`.
    con_incursiones = models.BooleanField(
        default=True, help_text='Si la niebla se despeja con incursiones')
    # La última escuadra elegida para la muralla. Ver `motor.muralla.recordar`.
    escuadra = models.JSONField(default=dict, blank=True)
    # El aviso de que las cocheras cambiaron (#704), pendiente de cerrar: `quitadas` y `devuelto`.
    # Lo pone la migración 0036; vacío, no hay aviso.
    aviso_cocheras = models.JSONField(default=dict, blank=True)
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

    def topes_pasivos(self):
        """Hasta dónde llenan solos los bancos y las perforadoras, `(monedas, material)`. Cuentan
        los de todos los planetas. Ver `motor.saqueo.topes_pasivos`."""
        from .catalogo import SAQUEO

        tripode = 1
        bancos = perforadoras = 0
        for key, produce, extrae, nivel in self.parcels.filter(level__gte=1).values_list(
                'blueprint__key', 'blueprint__produces', 'blueprint__extrae_por_hora', 'level'):
            if key == saqueo.LIDER:
                tripode = max(tripode, nivel)
            elif produce == Resource.MONEY:
                bancos += nivel
            elif extrae:
                perforadoras += nivel
        monedas, material = BuildingBlueprint.objects.get(key=saqueo.LIDER).siguiente_mejora(tripode)
        monedas, material = saqueo.topes_pasivos(
            mejora_monedas=monedas, mejora_material=material, niveles_bancos=bancos,
            niveles_perforadoras=perforadoras, reglas=SAQUEO)
        return Decimal(monedas), Decimal(material)

    def partida_jugada(self):
        """Se ha jugado una partida (celda, incursión o saqueo): bancos y perforadoras vuelven a
        llenar desde cero. Guarda."""
        self.de_bancos = self.de_perforadoras = ZERO
        self.save(update_fields=['de_bancos', 'de_perforadoras'])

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
        # Las cocheras se sellan aquí, con las parcelas ya cargadas: las mejoras de cada taller. Hacerlo en el modelo costaría una consulta por autómata.
        #
        # Y con **todas** las parcelas activas, no con las de los talleres: una cochera no es un
        # taller, así que `homes` no la contiene y mirar ahí era no ver ninguna nunca.
        around = self.active_parcels() if parcels is None else parcels
        for soldier in soldiers:
            soldier.parcel = homes[soldier.parcel_id]
            soldier.mejoras = support.mejoras(soldier.parcel, around)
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

        Lee las celdas conocidas una sola vez, así que sirve para preguntar por muchas.
        """
        if not self.con_niebla:
            return lambda x, y: False
        conocidas = self.conocidas()
        return lambda x, y: (x, y) not in conocidas

    def conocidas(self):
        """Las celdas del planeta que se mira que no están en la niebla. Ver `motor.niebla`."""
        propias = self.terreno()
        return niebla.conocidas(
            propias=propias.values_list('x', 'y'),
            vistas=self.celdas().filter(reconocida=True).values_list('x', 'y'),
            vigias=propias.filter(
                blueprint__key=support.WATCHTOWER, level__gte=1).values_list('x', 'y'),
            casa=self.reparto().zonas[zonas.CASA].celdas if self.con_incursiones else (),
            incursiones=self.con_incursiones,
            ajustes=settings)

    def recordar(self, celdas):
        """Apuntar como vistas estas celdas `(x, y)` del planeta que se mira: ya no se tapan."""
        seen = {(x, y) for x, y in celdas if terrain.in_world(x, y, self.cuerpo_actual)}
        if not seen:
            return
        xs, ys = [x for x, _ in seen], [y for _, y in seen]
        rows = {
            (p.x, p.y): p
            for p in self.celdas().filter(x__range=(min(xs), max(xs)), y__range=(min(ys), max(ys)))}
        Parcel.objects.filter(
            pk__in=[p.pk for cell, p in rows.items() if cell in seen and not p.reconocida],
        ).update(reconocida=True)
        missing = seen - set(rows)
        if missing:
            world = Planeta.de(self)
            Parcel.objects.bulk_create(
                [Parcel(planeta=world, x=x, y=y, reconocida=True) for x, y in sorted(missing)])

    def poner_incursiones(self, activas):
        """Cambiar cómo se despeja la niebla. Lo que se ve ahora se apunta antes: cambiar no tapa
        nada, en ningún planeta. No guarda la partida."""
        if self.con_niebla:
            for cuerpo in self.cuerpos():
                with self.en(cuerpo):
                    self.recordar(self.conocidas())
        self.con_incursiones = activas

    def reparto(self):
        """Las zonas de la niebla del planeta que se mira. Ver `motor.zonas`."""
        return zonas.reparto(self.map_seed, terrain.world_radius(self.cuerpo_actual))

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
        tope = self.topes_pasivos()[0]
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
            cambiadas.extend(economia.advance(
                self, suyas, now,
                stipend_rate=settings.GAME_STIPEND_RATE if indice == 0 else ZERO,
                verdes=verdes.get(cuerpo, frozenset()),
                trabajado=trabajado,
                tope=tope,
            ))
        return cambiadas

    def ingreso_monedas(self, now, parcels):
        """Las monedas por segundo que entran en la cartera: los bancos con energía de todos los
        planetas y la subvención. `parcels` son las terminadas del planeta que se mira. Cero con el
        tope lleno."""
        if self.de_bancos >= self.topes_pasivos()[0]:
            return ZERO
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

    def siguiente_mejora(self, level):
        """Lo que cuesta subir desde `level`, `(monedas, reservas)`, sin recargos: con el taller del
        Trípode, la vara con la que se mide lo que paga un saqueo. En el último nivel, la
        anterior."""
        growth = float(self.level_growth) ** min(level, self.max_level - 1)
        cost = self.base_upgrade_cost
        return (
            float(cost.get(Resource.MONEY, 0)) * growth,
            sum(float(cost[clase]) for clase in reservas.CLASES if clase in cost) * growth)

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
    # Si ya se ha visto y no se puede volver a calcular. Ver `motor.niebla`.
    reconocida = models.BooleanField(default=False)
    blueprint = models.ForeignKey(BuildingBlueprint, null=True, blank=True, on_delete=models.SET_NULL)
    level = models.IntegerField(default=0)
    stored = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal('0'),
                                 help_text='Produced but not yet collected')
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
    mejora = models.CharField(
        max_length=12, blank=True, default='',
        help_text='La mejora que da esta cochera a su taller. Ver `catalogo/muralla.json`')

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
        self.mejora = ''

    def capture(self, player, now):
        # You take the ground, not the building on it. Nothing on the map should be
        # standing here anyway - see raze() - so this is the belt to that braces.
        self.raze()
        self.owner = player
        # Y de un mundo de esa partida, aunque la celda existiera ya como suelo libre: ver `save`.
        if self.planeta_id is None or self.planeta.partida_id != player.pk:
            self.planeta = Planeta.de(player)
        self.conquered_at = now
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
        # Las mejoras de sus cocheras. Nulo quiere decir «todavía no se sabe»; ver `mejoras`.
        self._mejoras = None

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
        """Cuántas copias de este autómata caben en un tablero. Las da el nivel de su taller."""
        return int(self.abilities['slots'])

    @property
    def mejoras(self):
        """Las que le dan las cocheras de su taller, `{key: nivel}`.

        Se deja **sellar desde fuera** por `Player.soldiers`, que ya tiene las parcelas de la colonia
        cargadas; si nadie lo ha hecho, se pregunta a la base y se guarda en la instancia.
        """
        if self._mejoras is None:
            self._mejoras = support.mejoras(
                self.parcel, self.parcel.annexes.select_related('blueprint'))
        return self._mejoras

    @mejoras.setter
    def mejoras(self, value):
        self._mejoras = value

    @property
    def playing_count(self):
        """Cuántas copias suyas están en una conquista o una incursión sin terminar."""
        return (self.conquistas.filter(conquista__resultado=ConquistaJugada.ABIERTA).count()
                + self.incursiones.filter(incursion__resultado=Incursion.ABIERTA).count()
                + self.saqueos.filter(saqueo__resultado=Saqueo.ABIERTO).count())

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
        """Cuántas plazas suyas no se pueden usar: las que están en una partida y las averiadas. 
        """
        return self.playing_count + self.broken_count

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


class ZonaDeNiebla(models.Model):
    """Lo que se guarda de una zona de la niebla: que está despejada o los túneles sellados.

    El reparto en zonas no se guarda (`motor.zonas`): una zona se apunta por la celda de su nido, y
    solo tiene fila cuando hay algo que contar.
    """

    planeta = models.ForeignKey(Planeta, related_name='zonas', on_delete=models.CASCADE)
    x = models.IntegerField()
    y = models.IntegerField()
    despejada_en = models.DateTimeField(null=True, blank=True)
    # Los índices de los túneles sellados, desde 0.
    sellados = models.JSONField(default=list, blank=True)

    class Meta:
        unique_together = ('planeta', 'x', 'y')

    def __str__(self):
        return f'Zona de ({self.x},{self.y}) en {self.planeta}'


class Incursion(models.Model):
    """Una incursión al nido de una zona. Como `ConquistaJugada`: la partida corre en el navegador
    y aquí queda con qué se empezó y cómo acabó.
    """

    ABIERTA = ''
    GANADA = 'won'
    PERDIDA = 'lost'
    CADUCADA = 'expired'

    player = models.ForeignKey(Player, related_name='incursiones', on_delete=models.CASCADE)
    zona = models.ForeignKey(ZonaDeNiebla, related_name='incursiones', on_delete=models.CASCADE)
    semilla = models.PositiveBigIntegerField()
    # Congelados al empezar.
    anillo = models.PositiveIntegerField()
    nivel = models.PositiveIntegerField()
    tuneles = models.PositiveIntegerField()
    resultado = models.CharField(max_length=12, blank=True, default=ABIERTA)
    iniciada_en = models.DateTimeField()
    terminada_en = models.DateTimeField(null=True, blank=True)
    # Segundos de juego que dice el cliente.
    duracion = models.FloatField(null=True, blank=True)

    class Meta:
        ordering = ('iniciada_en', 'id')
        constraints = [
            models.UniqueConstraint(
                fields=['zona'], condition=models.Q(resultado=''),
                name='una_incursion_abierta_por_zona'),
        ]

    def __str__(self):
        return f'Incursión a ({self.zona.x},{self.zona.y}) de {self.player}'


class IncursionAutomata(models.Model):
    """Una máquina dentro de una incursión. Una fila por plaza."""

    incursion = models.ForeignKey(Incursion, related_name='automatas', on_delete=models.CASCADE)
    soldier = models.ForeignKey(Soldier, related_name='incursiones', on_delete=models.CASCADE)
    caido = models.BooleanField(default=False)

    class Meta:
        ordering = ('id',)


class Saqueo(models.Model):
    """Una salida a por botín (`motor.saqueo`). Como `Incursion`: la partida corre en el navegador y
    aquí queda con qué se empezó y cómo acabó. Se cobra una sola vez.
    """

    ABIERTO = ''
    GANADO = 'won'
    PERDIDO = 'lost'
    CADUCADO = 'expired'

    player = models.ForeignKey(Player, related_name='saqueos', on_delete=models.CASCADE)
    planeta = models.ForeignKey(Planeta, related_name='saqueos', on_delete=models.CASCADE)
    semilla = models.PositiveBigIntegerField()
    # Congelados al empezar. `valores` es lo que vale cada veta y el tope de los bichos.
    tipo = models.CharField(max_length=20)
    recurso = models.CharField(max_length=20)
    nivel = models.PositiveIntegerField()
    valores = models.JSONField()
    resultado = models.CharField(max_length=12, blank=True, default=ABIERTO)
    iniciada_en = models.DateTimeField()
    terminada_en = models.DateTimeField(null=True, blank=True)
    # Segundos de juego, vetas vaciadas y lo cobrado.
    duracion = models.FloatField(null=True, blank=True)
    vetas = models.PositiveIntegerField(default=0)
    monedas = models.PositiveBigIntegerField(default=0)
    material = models.PositiveBigIntegerField(default=0)

    class Meta:
        ordering = ('iniciada_en', 'id')
        constraints = [
            models.UniqueConstraint(
                fields=['player'], condition=models.Q(resultado=''),
                name='un_saqueo_abierto_por_partida'),
        ]

    def __str__(self):
        return f'Saqueo de {self.player} ({self.recurso}, nivel {self.nivel})'


class SaqueoAutomata(models.Model):
    """Una máquina de la colonia en un saqueo. El Trípode de repuesto no tiene fila."""

    saqueo = models.ForeignKey(Saqueo, related_name='automatas', on_delete=models.CASCADE)
    soldier = models.ForeignKey(Soldier, related_name='saqueos', on_delete=models.CASCADE)
    caido = models.BooleanField(default=False)

    class Meta:
        ordering = ('id',)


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
