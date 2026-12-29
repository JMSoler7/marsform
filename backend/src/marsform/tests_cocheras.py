"""El taller da los autómatas y las cocheras los mejoran (#704)."""
from datetime import timedelta
from decimal import Decimal
from importlib import import_module
from types import SimpleNamespace

from django.apps import apps
from django.db import connection
from django.test import SimpleTestCase
from django.utils import timezone

from .catalogo import MURALLA
from .models import BuildingBlueprint, Parcel, Soldier, SoldierType
from .motor import muralla
from .tests import ColonyTests

TODAS = ['blindaje', 'cadencia', 'doble', 'recarga', 'carga']


class NumeroPorNivelTests(ColonyTests):

    def plazas(self, chasis):
        tipo = SoldierType.objects.get(key=chasis)
        return [tipo.abilities_at(nivel)['slots'] for nivel in range(1, 21)]

    def test_el_tripode_suma_uno_en_sus_dos_primeros_ascensos(self):
        self.assertEqual(self.plazas('raso'), [2, 3] + [4] * 18)

    def test_los_demas_uno_y_otro_mas_adelante(self):
        for chasis in ('cryo', 'mortero', 'zumbador', 'rodillo', 'remachadora'):
            plazas = self.plazas(chasis)
            self.assertEqual((plazas[0], plazas[-1], sorted(set(plazas))), (1, 2, [1, 2]), chasis)

    def test_los_niveles_que_dan_maquina_cuestan_mucho_mas(self):
        taller = BuildingBlueprint.objects.get(key='raso')
        curva = [taller.base_upgrade_cost['money'], taller.level_growth]
        sin_recargo = [Decimal(curva[0]) * curva[1] ** nivel for nivel in (1, 2, 3)]
        precios = [taller.cost_at(nivel)['money'] for nivel in (1, 2, 3)]
        self.assertGreaterEqual(precios[0], sin_recargo[0] * Decimal('1.9'))
        self.assertGreaterEqual(precios[1], sin_recargo[1] * Decimal('3.9'))
        self.assertAlmostEqual(precios[2], sin_recargo[2], delta=1)


class CifrasDeLasMejorasTests(SimpleTestCase):

    def cifras(self, chasis='raso', **mejoras):
        return muralla.estadisticas(chasis, 1, Decimal('1.2'), reglas=MURALLA, mejoras=mejoras)

    def test_blindaje_da_vida(self):
        self.assertGreater(self.cifras(blindaje=1)['vida'], self.cifras()['vida'])
        self.assertEqual(self.cifras(blindaje=5)['vida'], 2 * self.cifras()['vida'])
        # La serie no cuenta el blindaje: de ella sale el daño de la incursión.
        self.assertEqual(self.cifras(blindaje=5)['serie'], self.cifras()['serie'])

    def test_cadencia_dispara_mas_rapido(self):
        self.assertGreater(self.cifras(cadencia=3)['cadencia'], self.cifras()['cadencia'])

    def test_doble_disparo_alcanza_a_un_segundo_bicho(self):
        self.assertEqual(self.cifras()['doble'], 0)
        self.assertEqual(self.cifras(doble=5)['doble'], 1)

    def test_recarga_trae_antes_la_habilidad(self):
        self.assertLess(self.cifras(recarga=2)['recarga'], self.cifras()['recarga'])

    def test_carga_pesada_abarca_mas(self):
        self.assertGreater(self.cifras(carga=1)['area'], self.cifras()['area'])

    def test_ninguna_sube_la_dificultad(self):
        self.assertEqual(self.cifras(**dict.fromkeys(TODAS, 5))['fuerza'], self.cifras()['fuerza'])

    def test_a_la_nevera_no_se_le_ofrece_lo_del_disparo(self):
        ofrecidas = [one['key'] for one in muralla.mejoras_de('cryo', reglas=MURALLA)]
        self.assertEqual(ofrecidas, ['blindaje', 'recarga', 'carga'])
        self.assertEqual(self.cifras('cryo', doble=5, cadencia=5), self.cifras('cryo'))

    def test_el_tripode_admite_las_cinco(self):
        self.assertEqual(
            [one['key'] for one in muralla.mejoras_de('raso', reglas=MURALLA)], TODAS)


class CocherasTests(ColonyTests):

    def setUp(self):
        super().setUp()
        self.player.money = Decimal('500000')
        self.player.save()
        power = self.grant_power()
        power.enable()
        self.addCleanup(power.disable)
        self.taller = self.player.parcels.get(blueprint__key='raso')

    def libre(self, dx, dy):
        parcel = Parcel.objects.get_or_create(x=self.taller.x + dx, y=self.taller.y + dy)[0]
        parcel.owner = self.player
        parcel.conquered_at = timezone.now()
        parcel.save()
        return parcel

    def comprar(self, dx, dy, **extra):
        cell = self.libre(dx, dy)
        answer = self.post('parcels/build/', x=cell.x, y=cell.y, blueprint='cochera', **extra)
        cell.refresh_from_db()
        if cell.working:
            cell.finish_work()
            cell.save()
        return answer, cell

    def elegir(self, cell, mejora):
        return self.post('parcels/mejora/', x=cell.x, y=cell.y, mejora=mejora)

    def tripode(self):
        return next(s for s in self.get('player/')['soldiers'] if s['role'] == 'shooter')

    def test_no_da_automatas_da_la_mejora_elegida(self):
        antes = self.tripode()['slots']
        answer, cell = self.comprar(1, 0)
        self.assertNotIn('error', answer)
        self.assertEqual((cell.mejora, self.tripode()['mejoras']), ('', []))

        self.assertNotIn('error', self.elegir(cell, 'blindaje'))
        tripode = self.tripode()
        self.assertEqual(tripode['slots'], antes)
        self.assertEqual(
            tripode['mejoras'],
            [{'key': 'blindaje', 'nombre': 'Blindaje', 'nivel': 1, 'efecto': '+20 % vida'}])

    def test_se_puede_elegir_al_construir_y_cambiar_despues(self):
        _, cell = self.comprar(1, 0, mejora='recarga')
        self.assertEqual(cell.mejora, 'recarga')
        self.assertNotIn('error', self.elegir(cell, 'carga'))
        cell.refresh_from_db()
        self.assertEqual(cell.mejora, 'carga')

    def test_cada_mejora_una_vez_por_taller(self):
        self.comprar(1, 0, mejora='blindaje')
        _, otra = self.comprar(0, 1)
        self.assertEqual(self.elegir(otra, 'blindaje')['error'], 'Ese taller ya tiene esa mejora')
        answer, _ = self.comprar(-1, 0, mejora='blindaje')
        self.assertIn('error', answer)

    def test_no_caben_mas_cocheras_que_mejoras(self):
        for (dx, dy), mejora in zip(((1, 0), (0, 1), (-1, 0), (0, -1), (1, 1)), TODAS):
            self.assertNotIn('error', self.comprar(dx, dy, mejora=mejora)[0], mejora)
        self.player.refresh_from_db()
        dinero = self.player.money
        answer, cell = self.comprar(-1, -1)
        self.assertEqual(answer['error'], 'Ese taller ya tiene todas sus mejoras')
        self.assertIsNone(cell.blueprint_id)
        self.player.refresh_from_db()
        self.assertGreaterEqual(self.player.money, dinero)

    def test_la_fuerza_la_da_el_nivel_y_entra_en_la_partida(self):
        _, cell = self.comprar(1, 0, mejora='blindaje')
        cell.level = 3
        cell.save()
        x, y = self.frontier_cell()
        game = self.post('conquista/empezar/', x=x, y=y)
        base = muralla.estadisticas('raso', 1, 1, reglas=MURALLA)['vida']
        for one in game['automatas']:
            self.assertEqual((one['vida'], one['mejoras']), (round(base * 1.6), {'blindaje': 3}))

    def test_cancelar_la_obra_quita_la_mejora(self):
        cell = self.libre(1, 0)
        cell.blueprint = BuildingBlueprint.objects.get(key='cochera')
        cell.attached_to = self.taller
        cell.mejora = 'blindaje'
        cell.start_work(1, timezone.now())
        cell.save()
        self.post('parcels/cancel/', x=cell.x, y=cell.y)
        cell.refresh_from_db()
        self.assertEqual(cell.mejora, '')


class RepartoTests(ColonyTests):
    """La migración 0036 con una partida llena de cocheras."""

    def cochera(self, taller, dx, dy, level=1):
        parcel = Parcel.objects.create(
            x=taller.x + dx, y=taller.y + dy, owner=self.player,
            blueprint=BuildingBlueprint.objects.get(key='cochera'), level=level,
            attached_to=taller)
        return parcel

    def repartir(self):
        migracion = import_module('marsform.migrations.0036_repartir_cocheras')
        migracion.repartir(apps, SimpleNamespace(connection=connection))
        self.player.refresh_from_db()

    def test_reparte_sin_repetir_y_devuelve_las_que_sobran(self):
        tripode = self.player.parcels.get(blueprint__key='raso')
        esquinas = ((1, 0), (0, 1), (1, 1), (-1, 0), (0, -1), (-1, -1), (1, -1), (-1, 1))
        niveles = (1, 5, 2, 4, 3, 3, 1, 2)
        cocheras = [self.cochera(tripode, dx, dy, nivel)
                    for (dx, dy), nivel in zip(esquinas, niveles)]
        nevera = Parcel.objects.create(
            x=tripode.x + 10, y=tripode.y, owner=self.player, level=1,
            blueprint=BuildingBlueprint.objects.get(key='cryo'))
        Soldier.objects.create(parcel=nevera)
        de_nevera = [self.cochera(nevera, dx, dy) for dx, dy in esquinas[:4]]
        # Una a medio construir, que sobra: se devuelve lo pagado.
        obra = de_nevera[-1]
        obra.level = 0
        obra.pending_level = 1
        obra.ready_at = timezone.now() + timedelta(hours=1)
        obra.obra_coste = {'money': '2200'}
        obra.save()
        antes = self.player.money

        self.repartir()

        for parcel in cocheras + de_nevera:
            parcel.refresh_from_db()
        quedan = {c.mejora: c.level for c in cocheras if c.blueprint_id}
        self.assertEqual(sorted(quedan), sorted(TODAS))
        # Se quedan las de más nivel, con el nivel que tenían.
        self.assertEqual(sorted(quedan.values()), [2, 3, 3, 4, 5])
        self.assertEqual(sorted(c.mejora for c in de_nevera), ['', 'blindaje', 'carga', 'recarga'])
        fuera = [c for c in cocheras + de_nevera if c.blueprint_id is None]
        for parcel in fuera:
            self.assertEqual(
                (parcel.level, parcel.attached_to_id, parcel.ready_at, parcel.owner_id),
                (0, None, None, self.player.pk))
        # Sobran las de nivel 2 (2200 + 6600), 1 y 1 del Trípode, y la obra de la Nevera.
        devuelto = Decimal(8800 + 2200 + 2200 + 2200)
        self.assertEqual(self.player.money - antes, devuelto)
        self.assertEqual(self.player.aviso_cocheras, {'quitadas': 4, 'devuelto': str(devuelto)})
        self.assertEqual(self.player.soldiers()[0].slots, 2)

    def test_sin_cocheras_no_hay_aviso(self):
        self.repartir()
        self.assertEqual(self.player.aviso_cocheras, {})
        self.assertIsNone(self.get('player/')['aviso_cocheras'])

    def test_el_aviso_se_cierra(self):
        self.player.aviso_cocheras = {'quitadas': 0, 'devuelto': '0'}
        self.player.save()
        self.assertEqual(self.get('player/')['aviso_cocheras']['quitadas'], 0)
        self.assertIsNone(self.post('player/aviso/')['player']['aviso_cocheras'])
