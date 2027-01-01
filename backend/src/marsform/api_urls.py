from django.urls import path

from . import views

urlpatterns = [
    path('player/', views.get_player, name='player'),
    path('map/', views.get_map, name='map'),
    # El parte de la colonia al volver, y darlo por leído. Ver `motor.parte`.
    path('config/', views.get_config, name='config'),
    # La escalera de niveles de cada edificación, para la tabla del panel de la parcela. Va
    # aparte del catálogo porque el catálogo esconde los talleres. Ver `views.list_ladders`.
    path('soldiers/', views.list_soldier_types, name='soldier-types'),
    path('parcels/briefing/', views.get_briefing, name='briefing'),
    # ── la conquista jugada ───────────────────────────────────────────────────
    path('conquista/empezar/', views.start_game, name='game-start'),
    path('conquista/terminar/', views.finish_game, name='game-finish'),
    # ── las incursiones a los nidos de la niebla ──────────────────────────────
    path('obras/extractor/', views.build_extractor, name='build-extractor'),
    path('obras/modulo/', views.build_module, name='build-module'),
    path('obras/subir/', views.upgrade_module, name='upgrade-module'),
    path('obras/demoler/', views.demolish, name='demolish'),
    path('obras/mover/', views.move_building, name='move-building'),
    path('maquinas/montar/', views.mount_module, name='mount-module'),
    path('tirador/mejorar/', views.upgrade_gunner, name='upgrade-gunner'),
    path('incursion/nidos/', views.list_nests, name='nests'),
    path('incursion/empezar/', views.start_raid, name='raid-start'),
    path('conquista/rapida/', views.quick_conquest, name='quick-conquest'),
    path('incursion/rapida/', views.quick_raid, name='quick-raid'),
    path('incursion/terminar/', views.finish_raid, name='raid-finish'),
    path('player/a-pie/', views.set_on_foot, name='set-on-foot'),
    # ── el saqueo ─────────────────────────────────────────────────────────────
    path('saqueo/', views.list_loot_runs, name='loot-runs'),
    path('saqueo/empezar/', views.start_loot_run, name='loot-run-start'),
    path('saqueo/terminar/', views.finish_loot_run, name='loot-run-finish'),
    # El sector entero en pequeño, y el inventario de edificios. Ver `views.get_overview`.
    path('overview/', views.get_overview, name='overview'),
    # Las tres ranuras de partida: cuáles hay, en cuál entro, y borrar una. Ver `models.Player`.
    path('games/', views.list_games, name='games'),
    path('games/select/', views.select_game, name='game-select'),
    path('games/delete/', views.delete_game, name='game-delete'),
    # La respuesta a «¿Tutorial?», guardada en la cuenta. Ver `models.Cuenta`.
    path('player/tutorial/', views.set_tutorial, name='tutorial'),
    # Borra la partida y vuelve a aterrizar. POST, nunca GET: nada que borre una partida puede
    # viajar en un enlace.
    path('player/reset/', views.reset_game, name='reset-game'),
    # Depuración: adelantar el reloj. Solo con `GAME_DEBUG_TOOLS`.
    # Depuración: deja la colonia como la deja el tutorial. Solo con `GAME_DEBUG_TOOLS`.
]
