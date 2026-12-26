"""**La primera hora, jugada por un robot codicioso.** Mitad instrumento, mitad guardia.

Simula sesenta minutos con las reglas de verdad y un renglón cada cinco: celdas, serie del
taller, dinero, margen de caudal y qué hay en pie. Sirve para ver **dónde se va el tiempo** en vez
de opinar, y de paso pone un suelo a la sensación de la primera hora (las tres afirmaciones del
final).

**Y el robot no es un jugador.** Su política cubre la apertura y poco más: no levanta las fábricas de
los componentes que va desenterrando, así que sus talleres nuevos se quedan sin caudal y a la media
hora se queda mirando el dinero. Lo que mide bien es **la primera media hora**, que es de lo que iba
la pregunta; lo de después hay que leerlo sabiendo quién juega.

Con `MARSFORM_TRACE=1` imprime el rastro entero; sin ella, solo cuando algo falla:

    MARSFORM_TRACE=1 manage.py test marsform.tests_hour

Las funciones sueltas de dentro son la política del robot, y cada rama es una jugada que un jugador
haría: si hay celda vacía construye lo que falte para sostener el resto, si no la hay sube el
taller, y siempre mantiene los frentes llenos con las plazas que tenga.
"""

import os
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth.models import User
from django.test import TestCase
from django.utils import timezone

from . import operations as ops
from . import terrain
from .bootstrap import bootstrap_colony
from .models import (
    BuildingBlueprint, BuildingKind, Operation, OperationUnit, Parcel, Player, Resource,
)
from .views import _take_cell

STEP = 5
MINUTES = 60


class FirstHourTests(TestCase):

    def test_the_first_hour(self):

        user = User.objects.create_user(username='robot', password='robot12345')
        # **La semilla clavada a mano.** El mapa de una colonia sale de su `pk` —dónde está enterrada
        # cada máquina, qué celdas guarda un jefe— así que con el id que le toque, esta medición
        # cambia de mundo según cuántas cuentas se hayan creado antes: pasa sola y falla en la suite.
        # Es el mismo tropiezo que documenta `ColonyTests.frontier_cell`, y aquí duele más porque lo
        # que se mide es una hora entera de decisiones sobre ese mundo.
        player = Player.objects.create(pk=7, user=user)
        bootstrap_colony(player)
        player.refresh_from_db()

        now = timezone.now()
        player.last_tick_at = now
        player.save()

        SOLAR = BuildingBlueprint.objects.get(key='solar')
        BANK = BuildingBlueprint.objects.get(key='banco')
        PARTS = BuildingBlueprint.objects.get(key='piezas')


        def owned_roles():
            keys = set(player.parcels.filter(level__gte=1, blueprint__kind=BuildingKind.SOLDIER)
                       .values_list('blueprint__key', flat=True))
            return {BuildingBlueprint.objects.get(key=k).soldier_type.role for k in keys}


        def free_machines():
            """Las plazas libres de la colonia, como filas de Soldier con su cupo."""
            out = []
            for soldier in player.soldiers():
                for _ in range(soldier.slots - soldier.busy_count):
                    out.append(soldier)
            return out


        def caches_left():
            """Las celdas con máquina que esta colonia todavía no tiene."""
            out = []
            for (x, y), key in terrain.cache_map(player.map_seed).items():
                if key in set(player.unlocked or []):
                    continue
                if Parcel.objects.filter(x=x, y=y, owner__isnull=False).exists():
                    continue
                out.append((x, y, key))
            return out

        def takeable():
            """Las celdas libres pegadas a la colonia que esta brigada puede terminar.

            Ordenadas por **lo que acercan a la máquina más cercana** y, a igualdad, por lo blandas
            que son. Es la jugada que el manifiesto del convoy hace posible en el juego (ver
            `game/convoy.js`): la primera versión de este robot expandía en círculo cogiendo
            siempre la celda más barata, y en una hora no desenterró **ni una** máquina. No porque
            estuvieran lejos: porque nada le decía hacia dónde ir.
            """
            mine = list(player.parcels.all())
            roles = owned_roles()
            targets = caches_left()
            seen, out = set(), []
            for parcel in mine:
                for dx in (-1, 0, 1):
                    for dy in (-1, 0, 1):
                        x, y = parcel.x + dx, parcel.y + dy
                        if (x, y) in seen or (dx == 0 and dy == 0):
                            continue
                        seen.add((x, y))
                        if (x, y) == (0, 0):
                            continue
                        if Parcel.objects.filter(x=x, y=y, owner__isnull=False).exists():
                            continue
                        guarded = terrain.is_guarded(x, y, player.map_seed)
                        needs = {p['role'] for p in ops.phases_for(x, y, guarded)}
                        if needs - roles:
                            continue
                        near = min(
                            (max(abs(tx - x), abs(ty - y)) for tx, ty, _k in targets),
                            default=0)
                        out.append((near, Parcel(x=x, y=y).max_defence(), x, y))
            out.sort()
            return [(d, x, y) for _n, d, x, y in out]

        def money():
            return player.money


        def upgrade_post(clock, parcels):
            """Subir el taller si se puede pagar y sostener. Devuelve la jugada o None."""
            # A igual nivel, el más antiguo (el `raso` de salida). Sin desempate lo elegía la base de
            # datos, y si salía el `cryo`, que sin refrigerante no se puede subir, el robot no subía
            # ningún taller y la prueba fallaba a ratos.
            post = player.parcels.filter(
                blueprint__kind=BuildingKind.SOLDIER, level__gte=1).order_by('level', 'pk').first()
            if post is None or post.working or post.level >= post.blueprint.max_level:
                return None
            cost = post.blueprint.cost_at(post.level)
            after = post.blueprint.upkeep_at(post.level + 1)
            before = post.blueprint.upkeep_at(post.level)
            extra = {k: Decimal(v) - Decimal(before.get(k, 0)) for k, v in after.items()}
            ok, _ = player.can_support(extra, parcels)
            if not (player.can_afford(cost) and ok):
                return None
            player.spend(cost)
            post.start_work(post.level + 1, clock, seconds=post.blueprint.build_time(post.level))
            post.save()
            return f'sube taller a {post.level + 1}'

        def build_something(clock, parcels, room):
            """Levantar lo que falte en una celda vacía, con la primera opción que quepa."""
            empty = player.parcels.filter(
                level__lt=1, blueprint__isnull=True, ready_at__isnull=True).first()
            if empty is None:
                return None
            # Se prueban en orden y se coge **la primera que cabe**: lo que falta puede no ser lo
            # que se puede sostener, y ahí está media gracia del juego — con veintitrés de luz de
            # margen al aterrizar, la única jugada legal es la placa, aunque falten piezas.
            wish = []
            if room.get('parts', Decimal('0')) < Decimal('0.003'):
                wish.append(PARTS)
            if room.get('energy', Decimal('0')) < Decimal('0.02'):
                wish.append(SOLAR)
            wish += [BANK, SOLAR, PARTS]
            for pick in wish:
                cost = pick.cost_at(0)
                credit = {pick.produces: pick.rate_at(1)} if pick.produces else None
                ok, _ = player.can_support(pick.upkeep_at(1), parcels, credit=credit)
                if player.can_afford(cost) and ok:
                    player.spend(cost)
                    empty.blueprint = pick
                    empty.start_work(1, clock, seconds=pick.build_time(0))
                    empty.save()
                    return f'obra {pick.key}'
            return None

        def spend_wisely(clock):
            """La política del robot. **Primero la serie, después el ladrillo.**

            Un jugador que solo construye acaba con cuarenta placas y un Trípode de serie 3: eso lo
            enseñó la primera versión de esta medición. La serie es lo que acelera la conquista —y a
            la quinta trae una plaza más— así que un jugador razonable la compra en cuanto puede y
            construye con lo que sobra, que además es lo que hace falta para sostenerla.
            """
            parcels = player.active_parcels()
            room = player.headroom(parcels)
            standing = set(player.parcels.filter(level__gte=1).values_list('blueprint__key',
                                                                          flat=True))
            # Mientras la cadena no esté en pie, la cadena manda: es lo que el tour enseña.
            if set(ops.CHAIN) - standing:
                return build_something(clock, parcels, room)
            return upgrade_post(clock, parcels) or build_something(clock, parcels, room)

        taken = 0
        log = []
        for tick in range(0, MINUTES * 60 + 1, STEP):
            clock = now + timedelta(seconds=tick)

            # 1. El reloj de la colonia: silos, subvención y obras que vencen.
            player.advance(clock)
            player.save()
            for parcel in player.parcels.filter(ready_at__isnull=False):
                if parcel.ready_at <= clock:
                    parcel.finish_work()
                    parcel.save()

            # 2. Cobrar todo lo que haya (un jugador atento).
            for parcel in player.parcels.filter(level__gte=1):
                if parcel.blueprint and parcel.blueprint.produces == Resource.MONEY.value:
                    parcel.collect(player)
                    parcel.save()
            player.claim_stipend()
            player.save()

            # 3. Las obras de conquista.
            fronts = Operation.objects.filter(player=player, outcome=Operation.ACTIVE)
            for operation in list(fronts):
                # La misma secuencia que `views._advance_operations`, que es quien la cierra: el
                # `advance` no pone el desenlace, lo devuelve.
                if not operation.advance(clock):
                    operation.save()
                    continue
                operation.outcome = Operation.WON
                operation.finished_at = clock
                operation.save()
                operation.units.all().delete()
                _take_cell(operation.parcel, player, clock)
                operation.parcel.save()
                player.save()
                taken += 1

            # 4. Abrir frentes y repartir la brigada. **Con criterio**, que es lo que hace un
            #    jugador mirando el panel: si a una obra le falta un oficio, va ése.
            while True:
                machines = free_machines()
                if not machines:
                    break
                active = list(Operation.objects.filter(player=player, outcome=Operation.ACTIVE))
                pick = None
                # Primero desatascar: una obra parada no avanza aunque tenga tres máquinas dentro,
                # y llenarla de Trípodes es cómo se atasca una brigada entera.
                for operation in active:
                    missing = set(operation.blocked_by())
                    if not missing:
                        continue
                    for machine in machines:
                        if machine.soldier_type.role in missing:
                            pick = (operation, machine)
                            break
                    if pick:
                        break
                if pick is None:
                    # Y si ninguna está parada, reforzar la que tenga hueco o abrir otra.
                    hole = next((o for o in active if o.units.count() < 3), None)
                    if hole is None:
                        if len(active) >= settings.GAME_OPERATION_FRONTS:
                            break
                        cells = takeable()
                        if not cells:
                            break
                        _d, x, y = cells[0]
                        parcel = Parcel.objects.get_or_create(x=x, y=y)[0]
                        hole = Operation.objects.create(
                            player=player, parcel=parcel,
                            defence=parcel.current_defence(clock),
                            setbacks=ops.setbacks(
                                x, y, terrain.is_guarded(x, y, player.map_seed)),
                            haste=ops.haste(player.active_parcels(), player.parcels.count()),
                            advanced_at=clock, started_at=clock,
                        )
                    pick = (hole, machines[0])
                OperationUnit.objects.create(operation=pick[0], soldier=pick[1])

            # 5. Gastar.
            while spend_wisely(clock):
                pass

            if tick % 300 == 0:
                player.refresh_from_db()
                room = player.headroom()
                post = player.parcels.filter(blueprint__kind=BuildingKind.SOLDIER).first()
                built = {}
                for parcel in player.parcels.filter(level__gte=1):
                    if parcel.blueprint:
                        built[parcel.blueprint.key] = built.get(parcel.blueprint.key, 0) + 1
                log.append(
                    f'{tick // 60:3d}m  celdas {player.parcels.count():2d}  serie {post.level:2d}  '
                    f'niv {player.level:2d}  dinero {int(player.money):6d}  '
                    f'luz {float(room["energy"]) * 3600:6.0f}  '
                    f'piezas {float(room["parts"]) * 3600:5.0f}  '
                    f'{built}'
                )

        if os.environ.get('MARSFORM_TRACE'):
            print()
            print('=== la primera hora, jugada por un robot codicioso ===')
            for line in log:
                print(line)

        # ── lo que la primera hora tiene que dar ────────────────────────────
        #
        # Tres cifras, y las tres salieron de una medición que fue mal. Son el suelo de «la primera
        # hora se siente dinámica»: si alguien toca la prisa, el precio de un ascenso o dónde está
        # enterrada la primera máquina, esto es lo que se rompe — y el renglón por minuto que
        # imprime al fallar es el diagnóstico, no un adorno.
        player.refresh_from_db()
        post = player.parcels.get(blueprint__key='raso')
        found = set(player.unlocked or [])
        try:
            # **Máquinas, no celdas.** El primer suelo que se puso aquí era «veinte celdas en una
            # hora» y era el suelo equivocado: cambia con la semilla —qué hay enterrado a qué
            # distancia decide si el robot va lejos o cerca— y una hora con diecinueve celdas y tres
            # máquinas es mejor que una con sesenta y tres y ninguna. Eso es exactamente el error que
            # esta medición vino a arreglar, así que lo que se vigila es lo que se arregló.
            self.assertGreaterEqual(len(found), 2, 'la primera hora no desentierra casi nada')
            self.assertGreaterEqual(post.level, 2, 'el taller no sube en la primera hora')
            self.assertGreaterEqual(taken, 12, 'la primera hora conquista muy poco')
        except AssertionError:
            print()
            print('=== la primera hora, jugada por un robot codicioso ===')
            for line in log:
                print(line)
            print(f'celdas {taken} · máquinas {sorted(found)} · serie {post.level}')
            raise
