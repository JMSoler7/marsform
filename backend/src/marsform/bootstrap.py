"""What a colony lands with.

Soldiers are the only way to get land, and a soldier is a building you put on land you
already hold - so a player with neither has no first move. This hands them exactly enough
to make one: the cell just below the centre, with one soldier's post on it and the soldier
standing in it, fit and ready. Everything after that they have to take.

One soldier, deliberately. He has to be able to take the cells a colony needs to stand on its
own - solar, piezas - before anything else is possible, which is the
balance the raso's numbers are set against. See marsform/tests.py, which plays it out.
"""

from django.conf import settings
from django.utils import timezone

from .models import BuildingBlueprint, BuildingKind, Parcel, Planeta, Soldier
from .motor import niebla, planeta

STARTING_POST = 'raso'


def find_landing_cell():
    """Dónde aterriza una colonia: dos celdas debajo del centro. Siempre la misma.

    ### Lo que había aquí, y el bug que causó

    Esto buscaba sitio: si la celda de debajo del Núcleo estaba ocupada, recorría los anillos hacia
    fuera hasta encontrar una libre. Existía para que **la segunda colonia** pudiera aterrizar, y con
    ella `ring_cells`, `is_taken` y un tope de veinte anillos.

    Y ese código puso una colonia ajena en el mapa de una partida real. Una cuenta de prueba se
    registró, la celda de debajo del Núcleo estaba tomada, así que buscó y aterrizó en la de al lado
    — con su Trípode dentro, pegada a la ciudad del jugador.

    **Este juego es de un jugador.** No hay una segunda colonia *en el mismo mundo*, así que no hay
    nada que buscar: se aterriza debajo del Núcleo y ya está. Si esa celda estuviera ocupada, la
    colonia que la tiene es la tuya y `landing_parcel` la usa; ver ahí.

    Y con las tres ranuras de partida sigue siendo una sola casilla, porque cada partida tiene **sus
    planetas**: las tres aterrizan en su propio (0, 2) y ninguna ve el de las otras. Ver
    `models.Parcel`.
    """
    return niebla.celda_de_aterrizaje(ajustes=settings)


def landing_parcel(player):
    """The cell the starting post goes on, or None if there is nowhere to put it.

    A colony that already holds ground is given its post on one of its own empty cells.
    Landing must never be worth extra land, however many times it runs: handing out a
    fresh claim to a player who already has a city is how you end up with two soldiers,
    one of them nowhere near the other.
    """
    owned = player.terreno().order_by('pk')
    if owned.exists():
        return owned.filter(level=0).first()

    x, y = find_landing_cell()
    # **En el mundo de esta partida.** Aquí había una comprobación de «si esa celda ya tiene dueño,
    # es de otra colonia y no hay sitio» — la cicatriz de un fallo real, una cuenta de prueba que
    # aterrizó pegada a la ciudad de una partida de verdad. Ya no puede pasar: las celdas pertenecen
    # a un planeta (ver `models.Parcel`), así que la casilla de debajo del Núcleo de la ranura 2 no
    # es la misma fila que la de la ranura 1, y las tres aterrizan en su propio planeta.
    parcel, _ = Parcel.objects.get_or_create(planeta=Planeta.de(player), x=x, y=y)
    return parcel


def bootstrap_colony(player):
    """Give `player` their landing site and first soldier.

    Idempotent on purpose. It runs on registration and again on any load that finds a
    colony with no soldier at all, so it has to converge on the same opening every time -
    the landing cell, the empty one that joins it to the core, and one soldier - rather than adding another one each
    pass.

    Returns the parcel, or None if there is nowhere left to land.
    """
    # Se aterriza siempre en Marte, se esté mirando el planeta que se esté mirando.
    with player.en(planeta.MARTE):
        return _land(player)


def _land(player):
    # Bail out before claiming anything if the blueprints are not seeded: a landing site
    # with no post on it raises no soldier, so needs_bootstrap() would still be true and
    # the next call would hand out a second useless parcel.
    post = BuildingBlueprint.objects.filter(key=STARTING_POST).first()
    if post is None or post.soldier_type_id is None:
        return None

    # Con un taller en pie no hay nada que hacer: la celda vacía del principio se llevaría otro.
    if not needs_bootstrap(player):
        return player.parcels.filter(
            blueprint__kind=BuildingKind.SOLDIER, level__gte=1).order_by('pk').first()

    recien = not player.parcels.exists()
    # La niebla se decide en el primer aterrizaje de la partida (o el de después de reiniciarla),
    # no al devolver un taller a una colonia que ya tiene terreno.
    if recien:
        player.con_niebla = settings.GAME_NIEBLA

    parcel = landing_parcel(player)
    if parcel is None:
        return None

    now = timezone.now()
    parcel.capture(player, now)
    parcel.blueprint = post
    parcel.level = 1
    parcel.save()

    # La celda que une el taller con el Núcleo, solo al empezar.
    if recien:
        x, y = niebla.celda_del_nucleo(ajustes=settings)
        union, _ = Parcel.objects.get_or_create(planeta=Planeta.de(player), x=x, y=y)
        union.capture(player, now)
        union.save()

    # get_or_create, never a plain create: a colony landed twice has to end up with the
    # same single soldier as one landed once. A second army handed out by a reload is not
    # an opening, it is a bug with a head count.
    Soldier.objects.get_or_create(parcel=parcel)

    # The clock starts on landing, or the first tick would bill upkeep for however long
    # the account row happened to sit there before anyone played.
    player.last_tick_at = now
    player.save()
    return parcel


def needs_bootstrap(player):
    """True for a colony with no soldier's post of its own.

    Land is the test, not the soldier: a post is the only thing that raises one
    and gives him somewhere to stand, so a colony without one has no legal move and no way
    back - it needs landing just as much as an empty account does.
    """
    return not player.parcels.filter(
        blueprint__kind=BuildingKind.SOLDIER, level__gte=1).exists()
