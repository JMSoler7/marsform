"""La migración que retira la terraformación y los bancos y devuelve lo que costaron (#830)."""
from datetime import timedelta
from decimal import Decimal

from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import SimpleTestCase, TransactionTestCase
from django.utils import timezone

from . import support
from .motor import planos

RETIRADOS = (
    'calefactor', 'extractor', 'condensador', 'invernadero', 'huerto_exterior',
    'banco', 'recolector', 'almacen')


class CatalogoTests(SimpleTestCase):

    def test_no_queda_ninguno_y_el_puerto_esta_retirado(self):
        self.assertFalse(set(RETIRADOS) & set(planos.leer()))
        self.assertIn('puerto', planos.leer())
        self.assertIn('puerto', support.RETIRED)


class MigracionTests(TransactionTestCase):
    ANTES = '0041_fuera_el_interruptor_de_incursiones'

    def setUp(self):
        ultima = MigrationExecutor(connection).loader.graph.leaf_nodes('marsform')[0][1]
        self.addCleanup(self.migrar, ultima)
        self.ultima = ultima

    def migrar(self, destino):
        executor = MigrationExecutor(connection)
        executor.migrate([('marsform', destino)])
        executor.loader.build_graph()
        return executor.loader.project_state([('marsform', destino)]).apps

    def partida(self, apps, nombre, **campos):
        usuario = apps.get_model('auth', 'User').objects.create(username=nombre)
        jugador = apps.get_model('marsform', 'Player').objects.create(
            user_id=usuario.pk, money=100, **campos)
        mundo = apps.get_model('marsform', 'Planeta').objects.create(
            partida=jugador, semilla=jugador.pk, temperatura=-60, presion=1, oxigeno=0, agua=0,
            metales=5)
        return jugador, mundo

    def plano(self, apps, key, construir, subir=None, crece='1.8'):
        return apps.get_model('marsform', 'BuildingBlueprint').objects.update_or_create(
            key=key, defaults={
                'name': key, 'familia': 'obra', 'base_build_cost': construir,
                'base_upgrade_cost': subir or {}, 'base_capacity': 0, 'base_rate': 0,
                'level_growth': Decimal(crece)})[0]

    def test_se_retiran_y_se_devuelve_lo_que_costaron(self):
        antes = self.migrar(self.ANTES)
        jugador, mundo = self.partida(
            antes, 'veterana', stipend=Decimal('7.50'), colonos=20,
            gente_de_umbrales={'agua_liquida': 6, 'aire_denso': 6})
        otra, _ = self.partida(antes, 'sin-nada')
        Celda = antes.get_model('marsform', 'Parcel')
        planos_viejos = {
            key: self.plano(antes, key, {'money': '1000'}) for key in RETIRADOS if key != 'banco'}
        planos_viejos['banco'] = self.plano(
            antes, 'banco', {'money': '700'}, {'money': '500', 'metales': '1'})
        solar = self.plano(antes, 'solar', {'money': '120'})
        for x, key in enumerate(RETIRADOS):
            if key != 'banco':
                Celda.objects.create(
                    planeta=mundo, owner=jugador, x=x, y=1, level=1, blueprint=planos_viejos[key])
        # Uno de nivel 3, con monedas sin cobrar, y otro de nivel 6, que ya pidió metales.
        Celda.objects.create(
            planeta=mundo, owner=jugador, x=0, y=2, level=3, stored=30,
            blueprint=planos_viejos['banco'])
        Celda.objects.create(
            planeta=mundo, owner=jugador, x=1, y=2, level=6, blueprint=planos_viejos['banco'])
        # Y uno a medio construir.
        Celda.objects.create(
            planeta=mundo, owner=jugador, x=2, y=2, level=0, pending_level=1,
            ready_at=timezone.now() + timedelta(hours=1), blueprint=planos_viejos['banco'])
        Celda.objects.create(
            planeta=mundo, owner=jugador, x=3, y=2, level=4, blueprint=solar)

        despues = self.migrar(self.ultima)

        Celda = despues.get_model('marsform', 'Parcel')
        suyas = Celda.objects.filter(owner_id=jugador.pk)
        # Las celdas siguen siendo suyas, y vacías.
        self.assertEqual(suyas.count(), 11)
        self.assertEqual(suyas.filter(
            blueprint__isnull=True, level=0, pending_level=0, stored=0,
            ready_at__isnull=True).count(), 10)
        self.assertEqual(suyas.get(blueprint__key='solar').level, 4)
        self.assertFalse(
            despues.get_model('marsform', 'BuildingBlueprint').objects.filter(
                key__in=RETIRADOS).exists())

        # 900 + 1620 de subir a nivel 3; 2916, 5249 y 9448 más hasta el 6.
        bancos = (700 + 900 + 1620) + (700 + 900 + 1620 + 2916 + 5249 + 9448) + 700
        Jugador = despues.get_model('marsform', 'Player')
        jugador = Jugador.objects.get(pk=jugador.pk)
        self.assertEqual(
            jugador.money, 100 + 7 * 1000 + bancos + 30 + Decimal('7.50'))
        self.assertEqual((jugador.colonos, jugador.colonos_con_casa), (20, 12))
        # La subida al nivel 6 pidió 1 × 1,8⁵ metales.
        self.assertEqual(
            despues.get_model('marsform', 'Planeta').objects.get(pk=mundo.pk).metales, 5 + 19)
        self.assertEqual(Jugador.objects.get(pk=otra.pk).money, 100)
