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
    # ── la conquista jugada ───────────────────────────────────────────────────
    path('conquista/empezar/', views.start_game, name='game-start'),
    path('conquista/terminar/', views.finish_game, name='game-finish'),
    # ── las incursiones a los nidos de la niebla ──────────────────────────────
    path('incursion/nidos/', views.list_nests, name='nests'),
    path('incursion/empezar/', views.start_raid, name='raid-start'),
    path('incursion/terminar/', views.finish_raid, name='raid-finish'),
    path('player/incursiones/', views.set_raids, name='set-raids'),
    # ── el saqueo ─────────────────────────────────────────────────────────────
    path('saqueo/', views.list_loot_runs, name='loot-runs'),
    path('saqueo/empezar/', views.start_loot_run, name='loot-run-start'),
    path('saqueo/terminar/', views.finish_loot_run, name='loot-run-finish'),
    # El sector entero en pequeño, y el inventario de edificios. Ver `views.get_overview`.
    path('overview/', views.get_overview, name='overview'),
    path('stock/', views.get_stock, name='stock'),
    # Lo que lee el visor 3D, de solo lectura. Ver `docs/planeta-api.md`.
    path('planeta/', views.get_planet, name='planet'),
    # Las tres ranuras de partida: cuáles hay, en cuál entro, y borrar una. Ver `models.Player`.
    path('games/', views.list_games, name='games'),
    path('games/select/', views.select_game, name='game-select'),
    path('games/delete/', views.delete_game, name='game-delete'),
    # Gastar monedas en empujar un parámetro. Ver `motor.obras_de_planeta`.
    path('planeta/obra/', views.buy_planet_work, name='planet-work'),
    # La expedición que sale del Puerto. Ver `motor.expedicion`.
    path('expedicion/mandar/', views.send_expedition, name='send-expedition'),
    path('parcels/build/', views.build_on_parcel, name='build'),
    path('parcels/upgrade/', views.upgrade_parcel, name='upgrade'),
    path('parcels/relocate/', views.relocate_building, name='relocate'),
    # A qué taller pertenece una cochera. Ver `models.Parcel.attached_to`.
    path('parcels/attach/', views.attach_garage, name='attach'),
    path('parcels/mejora/', views.set_garage_upgrade, name='garage-upgrade'),
    path('player/aviso/', views.close_garage_notice, name='garage-notice'),
    path('parcels/cancel/', views.cancel_work, name='cancel-work'),
    path('parcels/rush/', views.rush_work, name='rush-work'),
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
