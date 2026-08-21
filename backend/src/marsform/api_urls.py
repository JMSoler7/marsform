from django.urls import path

from . import views

urlpatterns = [
    path('player/', views.get_player, name='player'),
    path('map/', views.get_map, name='map'),
    path('config/', views.get_config, name='config'),
    path('blueprints/', views.list_blueprints, name='blueprints'),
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
    path('parcels/build/', views.build_on_parcel, name='build'),
    path('parcels/upgrade/', views.upgrade_parcel, name='upgrade'),
    path('parcels/relocate/', views.relocate_building, name='relocate'),
    path('parcels/aim/', views.aim_battery, name='aim-battery'),
    path('parcels/cancel/', views.cancel_work, name='cancel-work'),
    path('parcels/rush/', views.rush_work, name='rush-work'),
    path('parcels/collect/', views.collect_parcel, name='collect'),
    path('parcels/collect-all/', views.collect_all, name='collect-all'),
    path('origin/claim/', views.claim_stipend, name='claim-stipend'),
]
