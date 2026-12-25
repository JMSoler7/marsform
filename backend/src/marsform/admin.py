from django.contrib import admin

from .models import BuildingBlueprint, Parcel, Player, Soldier, SoldierType


@admin.register(Player)
class PlayerAdmin(admin.ModelAdmin):
    list_display = ('user', 'slot', 'archivada', 'money', 'stipend', 'xp', 'last_tick_at')
    search_fields = ('user__username',)


@admin.register(BuildingBlueprint)
class BuildingBlueprintAdmin(admin.ModelAdmin):
    list_display = (
        'order', 'key', 'name', 'kind', 'produces', 'soldier_type', 'base_build_cost',
        'base_upkeep', 'base_capacity', 'base_rate', 'level_growth', 'max_level',
    )
    list_filter = ('kind', 'produces')


@admin.register(SoldierType)
class SoldierTypeAdmin(admin.ModelAdmin):
    list_display = ('order', 'key', 'name', 'role', 'power', 'reach', 'power_growth')


@admin.register(Soldier)
class SoldierAdmin(admin.ModelAdmin):
    list_display = ('__str__',)
    search_fields = ('parcel__owner__user__username',)


@admin.register(Parcel)
class ParcelAdmin(admin.ModelAdmin):
    list_display = ('x', 'y', 'owner', 'blueprint', 'level', 'stored')
    list_filter = ('blueprint',)
    search_fields = ('owner__user__username',)
