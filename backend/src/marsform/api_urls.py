from django.urls import path

from . import views

urlpatterns = [
    path('player/', views.get_player, name='player'),
    path('map/', views.get_map, name='map'),
    path('config/', views.get_config, name='config'),
    path('blueprints/', views.list_blueprints, name='blueprints'),
    # La escalera de niveles de cada edificación, para la tabla del panel de la parcela. Va
    # aparte del catálogo porque el catálogo esconde los talleres. Ver `views.list_ladders`.
    path('blueprints/ladders/', views.list_ladders, name='ladders'),
    path('soldiers/', views.list_soldier_types, name='soldier-types'),
    path('parcels/briefing/', views.get_briefing, name='briefing'),
    path('sieges/current/', views.get_siege, name='siege'),
    path('sieges/start/', views.start_siege, name='siege-start'),
    path('sieges/deploy/', views.deploy_unit, name='siege-deploy'),
    path('sieges/recall/', views.recall_unit, name='siege-recall'),
    path('sieges/wave/', views.run_wave, name='siege-wave'),
    path('sieges/settle/', views.settle_wave, name='siege-settle'),
    path('sieges/wire/', views.lay_wire, name='siege-wire'),
    path('sieges/charge/', views.drop_charge, name='siege-charge'),
    path('sieges/abandon/', views.abandon_siege, name='siege-abandon'),
    # ── las obras de conquista ────────────────────────────────────────────────
    #
    # El otro modelo, y el que se juega: ver `GAME_CONQUEST_MODE`. Los dos juegos de extremos
    # conviven a propósito — el que no toca contesta 409 con una frase que dice qué se juega aquí —
    # porque recuperar el asedio tiene que ser cambiar una variable y no revertir un borrado.
    path('operations/start/', views.start_operation, name='operation-start'),
    path('operations/assign/', views.assign_machine, name='operation-assign'),
    # Llenar la obra con todo lo que le sirva, de una vez.
    # El barrido: una obra masiva que el juego dibuja solo. Ver `views.sweep_operations`.
    path('operations/sweep/', views.sweep_operations, name='operation-sweep'),
    # Abrir varias obras de una vez, tantas como dé la brigada. Ver `views.start_operations`.
    path('operations/start-many/', views.start_operations, name='operation-start-many'),
    path('operations/crew/', views.crew_operation, name='operation-crew'),
    # Repartir todas las plazas libres por un área. Ver `views.crew_sweep`.
    path('operations/crew-sweep/', views.crew_sweep, name='operation-crew-sweep'),
    path('operations/abandon/', views.abandon_operation, name='operation-abandon'),
    # El autómata humanoide y su arena. Ver `arena.py`.
    path('robot/part/', views.upgrade_part, name='robot-part'),
    path('robot/name/', views.rename_robot, name='robot-name'),
    path('arena/open/', views.open_arena, name='arena-open'),
    path('arena/settle/', views.settle_arena, name='arena-settle'),
    # El sector entero en pequeño, y el inventario de edificios. Ver `views.get_overview`.
    path('overview/', views.get_overview, name='overview'),
    path('stock/', views.get_stock, name='stock'),
    # El cuello de botella de la brigada: qué oficio se come la obra y qué lo arregla. Ver
    # `views.get_brigade`.
    path('brigade/', views.get_brigade, name='brigade'),
    # Las tres ranuras de partida: cuáles hay, en cuál entro, y borrar una. Ver `models.Player`.
    path('games/', views.list_games, name='games'),
    path('games/select/', views.select_game, name='game-select'),
    path('games/delete/', views.delete_game, name='game-delete'),
    path('parcels/build/', views.build_on_parcel, name='build'),
    path('parcels/upgrade/', views.upgrade_parcel, name='upgrade'),
    path('parcels/relocate/', views.relocate_building, name='relocate'),
    # A qué taller pertenece una cochera. Ver `models.Parcel.attached_to`.
    path('parcels/attach/', views.attach_garage, name='attach'),
    path('parcels/aim/', views.aim_battery, name='aim-battery'),
    path('parcels/cancel/', views.cancel_work, name='cancel-work'),
    path('parcels/rush/', views.rush_work, name='rush-work'),
    path('parcels/collect/', views.collect_parcel, name='collect'),
    path('parcels/collect-all/', views.collect_all, name='collect-all'),
    path('origin/claim/', views.claim_stipend, name='claim-stipend'),
    # Borra la partida y vuelve a aterrizar. POST, nunca GET: nada que borre una partida puede
    # viajar en un enlace.
    path('player/reset/', views.reset_game, name='reset-game'),
    # Depuración: adelantar el reloj. Solo con `GAME_DEBUG_TOOLS`.
    path('player/skip-clock/', views.skip_clock, name='skip-clock'),
    # Depuración: deja la colonia como la deja el tutorial. Solo con `GAME_DEBUG_TOOLS`.
    path('player/skip-tutorial/', views.skip_tutorial, name='skip-tutorial'),
]
