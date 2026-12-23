from django.apps import AppConfig
from django.db import connections
from django.db.migrations.executor import MigrationExecutor
from django.db.models.signals import post_migrate


def cargar_tras_migrar(sender, using, **kwargs):
    """Carga el catálogo al acabar `migrate`, también el de la base de tests.

    Solo con el esquema al día: tras un `migrate marsform 0040` las tablas no son las de los
    modelos, y cargar encima fallaría.
    """
    from . import catalogo

    ejecutor = MigrationExecutor(connections[using])
    if ejecutor.migration_plan(ejecutor.loader.graph.leaf_nodes(sender.label)):
        return
    catalogo.cargar(using=using)


class MarsformConfig(AppConfig):
    name = 'marsform'

    def ready(self):
        post_migrate.connect(cargar_tras_migrar, sender=self)
