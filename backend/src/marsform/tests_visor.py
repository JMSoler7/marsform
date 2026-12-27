"""La API que lee el visor 3D (`docs/planeta-api.md`)."""
from unittest import mock

from django.conf import settings
from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from . import terrain, visor
from .models import BuildingBlueprint, Operation, OperationUnit, Parcel, Planeta, Player, Soldier
from .motor import planeta, poblacion, terraformacion

URL = '/api/marsform/planeta/'


class EtapaDeTerraformacionTests(SimpleTestCase):

    def test_una_celda_ajena_es_regolito(self):
        self.assertEqual(terraformacion.etapa(1, 0, 5, set(), 4), 0)

    def test_el_nivel_sube_la_etapa(self):
        propias = {(1, 0)}
        self.assertEqual(
            [terraformacion.etapa(1, 0, nivel, propias, 4) for nivel in (0, 1, 3)], [1, 2, 3])

    def test_rodeada_de_ciudad_gana_una_etapa_con_tope_en_cuatro(self):
        propias = {(x, y) for x in range(3) for y in range(3)}
        self.assertEqual(terraformacion.etapa(1, 1, 0, propias, 4), 2)
        self.assertEqual(terraformacion.etapa(1, 1, 9, propias, 4), 4)


# Sin niebla: estas pruebas montan celdas lejos de la colonia. La niebla se prueba en `tests_niebla`.
@override_settings(GAME_NIEBLA=False)
class VisorTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='visora', password='visora123')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        # Una partida recién creada, por el mismo camino que la crea el juego.
        response = self.client.get('/api/marsform/player/')
        self.assertEqual(response.status_code, 200, response.content)
        self.player = Player.objects.get(user=user)

    def leer(self):
        response = self.client.get(URL)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def celdas(self, datos=None):
        return {(c['x'], c['y']): c for c in (datos or self.leer())['celdas']}

    def test_sin_identificarse_no_se_lee(self):
        del self.client.defaults['HTTP_AUTHORIZATION']
        self.assertEqual(self.client.get(URL).status_code, 401)

    def test_es_de_solo_lectura(self):
        self.assertEqual(self.client.post(URL).status_code, 405)

    def test_la_forma_de_una_partida_recien_creada(self):
        datos = self.leer()

        self.assertEqual(
            set(datos),
            {'radio', 'marte', 'umbrales', 'minimos', 'personas', 'celdas', 'maquinas'})
        self.assertEqual(datos['radio'], settings.GAME_WORLD_RADIUS)
        self.assertEqual(set(datos['marte']), set(planeta.PARAMETROS))
        self.assertEqual(datos['marte']['temperatura'], '-60.0000')
        self.assertEqual(datos['umbrales'], [])
        self.assertEqual(
            datos['minimos'], {
                'agua_liquida': {'presion': '0.8'}, 'primera_escarcha': {'presion': '1.5'},
                'aire_denso': {'presion': '18'},
                'primeras_plantas': {'temperatura': '-46', 'agua': '14'},
                'aire_respirable': {'oxigeno': '40', 'presion': '90'},
            })
        self.assertEqual(len(datos['celdas']), terrain.world_cells())

        celdas = self.celdas(datos)
        self.assertEqual(celdas[(0, 0)], {'x': 0, 'y': 0, 'estado': 'nucleo', 'etapa': 1})
        propias = set(self.player.parcels.values_list('x', 'y'))
        self.assertTrue(propias)
        self.assertEqual(
            {key for key, c in celdas.items() if c['estado'] == 'conquistada'}, propias)
        lejana = celdas[(settings.GAME_WORLD_RADIUS, settings.GAME_WORLD_RADIUS)]
        self.assertEqual(lejana['estado'], 'reconocida')
        self.assertEqual(lejana['dureza'], str(terrain.cell_defence(lejana['x'], lejana['y'])))
        self.assertNotIn('edificio', lejana)

        for maquina in datos['maquinas']:
            self.assertEqual(
                set(maquina),
                {'automata', 'chasis', 'nombre', 'oficio', 'nivel', 'en', 'x', 'y', 'taller'})
            self.assertEqual(maquina['en'], 'taller')

    def test_las_personas_son_la_poblacion_de_la_partida(self):
        self.assertEqual(self.leer()['personas'], poblacion.TRIPULACION_INICIAL)

        Player.objects.filter(pk=self.player.pk).update(colonos=5)

        self.assertEqual(self.leer()['personas'], poblacion.TRIPULACION_INICIAL + 5)

    def test_el_planeta_pone_el_tope_a_las_celdas_y_al_nucleo(self):
        Parcel.objects.filter(planeta__partida=self.player).update(level=3)
        propia = self.player.parcels.values_list('x', 'y')[0]

        celdas = self.celdas()
        self.assertEqual((celdas[propia]['etapa'], celdas[(0, 0)]['etapa']), (1, 1))

        mundo = Planeta.de(self.player)
        mundo.presion = 6
        mundo.save()
        celdas = self.celdas()
        self.assertEqual((celdas[propia]['etapa'], celdas[(0, 0)]['etapa']), (2, 2))

    def test_una_celda_en_la_niebla_solo_dice_que_existe(self):
        propia = self.player.parcels.values_list('x', 'y')[0]
        lejana = (7, 7)
        with mock.patch.object(visor, 'celdas_en_la_niebla', return_value={lejana}):
            celdas = self.celdas()

        self.assertEqual(celdas[lejana], {'x': 7, 'y': 7, 'estado': 'niebla'})
        self.assertEqual(celdas[propia]['estado'], 'conquistada')

    def test_el_edificio_y_su_patio(self):
        plano = BuildingBlueprint.objects.get(key='solar')
        esquina = Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=8, y=8, blueprint=plano, level=2)
        Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=9, y=8, attached_to=esquina)

        celdas = self.celdas()

        self.assertEqual(
            celdas[(8, 8)]['edificio'],
            {'clave': 'solar', 'nivel': 2, 'en_obra': False, 'lado': plano.footprint})
        self.assertEqual(celdas[(9, 8)]['patio_de'], [8, 8])

    def test_la_maquina_que_esta_en_una_obra_sale_en_su_celda(self):
        plano = BuildingBlueprint.objects.filter(soldier_type__isnull=False).first()
        taller = self.player.parcels.filter(blueprint=plano).first()
        if taller is None:
            taller = Parcel.objects.create(
                planeta=Planeta.de(self.player), owner=self.player, x=4, y=4, blueprint=plano, level=1)
        automata = Soldier.objects.get_or_create(parcel=taller)[0]
        frente = Parcel.objects.create(planeta=Planeta.de(self.player), x=10, y=10)
        obra = Operation.objects.create(
            player=self.player, parcel=frente, defence=frente.max_defence(),
            # Sin nada que avanzar, para que la lectura no la dé por terminada.
            advanced_at=timezone.now())
        OperationUnit.objects.create(operation=obra, soldier=automata)

        datos = self.leer()

        self.assertEqual(self.celdas(datos)[(10, 10)]['estado'], 'en_conquista')
        suyas = [m for m in datos['maquinas'] if m['automata'] == automata.pk]
        self.assertEqual(len(suyas), automata.slots)
        fuera = [m for m in suyas if m['en'] == 'obra']
        self.assertEqual([(m['x'], m['y']) for m in fuera], [(10, 10)])
        self.assertEqual(fuera[0]['taller'], [taller.x, taller.y])
        self.assertEqual(fuera[0]['nombre'], automata.soldier_type.name)
