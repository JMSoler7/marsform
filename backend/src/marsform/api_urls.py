from django.urls import path

from . import views

urlpatterns = [
    path('player/', views.get_player, name='player'),
    path('map/', views.get_map, name='map'),
    # El parte de la colonia al volver, y darlo por leído. Ver `motor.parte`.
    path('parte/', views.get_report, name='report'),
    path('parte/cerrar/', views.close_report, name='report-close'),
    path('config/', views.get_config, name='config'),
    path('blueprints/', views.list_blueprints, name='blueprints'),
    # La escalera de niveles de cada edificación, para la tabla del panel de la parcela. Va
    # aparte del catálogo porque el catálogo esconde los talleres. Ver `views.list_ladders`.
    path('blueprints/ladders/', views.list_ladders, name='ladders'),
    path('soldiers/', views.list_soldier_types, name='soldier-types'),
    path('parcels/briefing/', views.get_briefing, name='briefing'),
    # El explorador, que reconoce una celda en la niebla, y el aviso de que ha vuelto.
    path('parcels/scout/', views.scout_parcel, name='scout'),
    path('parcels/scout/seen/', views.scouts_seen, name='scouts-seen'),
    # ── las obras de conquista ────────────────────────────────────────────────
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
    # El sector entero en pequeño, y el inventario de edificios. Ver `views.get_overview`.
    path('overview/', views.get_overview, name='overview'),
    path('stock/', views.get_stock, name='stock'),
    # Lo que lee el visor 3D, de solo lectura. Ver `docs/planeta-api.md`.
    path('planeta/', views.get_planet, name='planet'),
    # Lo único que el visor cambia, con el autómata conectado: reconocer a pie y ayudar en una obra.
    path('planeta/reconocer/', views.scout_on_foot, name='scout-on-foot'),
    path('planeta/ayudar/', views.help_on_foot, name='help-on-foot'),
    # El cuello de botella de la brigada: qué oficio se come la obra y qué lo arregla. Ver
    # `views.get_brigade`.
    path('brigade/', views.get_brigade, name='brigade'),
    # Las tres ranuras de partida: cuáles hay, en cuál entro, y borrar una. Ver `models.Player`.
    path('games/', views.list_games, name='games'),
    path('games/select/', views.select_game, name='game-select'),
    path('games/delete/', views.delete_game, name='game-delete'),
    # La expedición que sale del Puerto. Ver `motor.expedicion`.
    path('expedicion/mandar/', views.send_expedition, name='send-expedition'),
    # Fundar la colonia a la que ha llegado la expedición, y cambiar el planeta que se mira.
    path('colonia/fundar/', views.found_colony, name='found-colony'),
    path('colonia/mirar/', views.look_at_planet, name='look-at-planet'),
    path('parcels/build/', views.build_on_parcel, name='build'),
    # Trabajar la tierra ya tomada. Ver `motor.faena`.
    path('parcels/faena/', views.work_parcel, name='work'),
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
    # La respuesta a «¿Tutorial?», guardada en la cuenta. Ver `models.Cuenta`.
    path('player/tutorial/', views.set_tutorial, name='tutorial'),
    # Borra la partida y vuelve a aterrizar. POST, nunca GET: nada que borre una partida puede
    # viajar en un enlace.
    path('player/reset/', views.reset_game, name='reset-game'),
    # Depuración: adelantar el reloj. Solo con `GAME_DEBUG_TOOLS`.
    path('player/skip-clock/', views.skip_clock, name='skip-clock'),
    # Depuración: deja la colonia como la deja el tutorial. Solo con `GAME_DEBUG_TOOLS`.
    path('player/skip-tutorial/', views.skip_tutorial, name='skip-tutorial'),
]
