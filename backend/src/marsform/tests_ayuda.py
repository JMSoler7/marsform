"""Ayudar en una obra con el autómata conectado (`docs/diseno.md` §14, decisión #137)."""
from decimal import Decimal
from unittest import mock

from django.conf import settings
from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from . import operations
from .models import BuildingBlueprint, Operation, OperationUnit, Parcel, Planeta, Player, Soldier
from .motor import obra

URL = '/api/marsform/planeta/ayudar/'


class ObraDePrueba:
    """Una obra de 1.000 de trabajo en tres fases."""

    trabajo = Decimal('1000')

    def __init__(self, progress='0', setbacks=()):
        self.progress = Decimal(progress)
        self.setbacks = list(setbacks)

    def phase_list(self):
        return operations.PHASES[:3]

    def needs(self):
        return {phase['key']: [phase['role']] for phase in self.phase_list()}


class ReglaDeLaAyudaTests(SimpleTestCase):

    def brigada(self, fases=3):
        return [(phase['role'], 1) for phase in ObraDePrueba().phase_list()[:fases]]

    def comienzo_de_la_segunda(self):
        return operations.bands(Decimal('1000'), ObraDePrueba().phase_list())[1][1]

    def test_quita_un_veinte_por_ciento_de_lo_que_queda(self):
        una = ObraDePrueba('500')

        share = obra.ayudar(una, self.brigada(), ajustes=settings)

        self.assertEqual(share, Decimal('0.2'))
        self.assertEqual(una.progress, Decimal('600'))

    def test_no_pasa_del_comienzo_de_una_fase_sin_su_oficio(self):
        frontera = self.comienzo_de_la_segunda()
        una = ObraDePrueba(str(frontera - 10))

        obra.ayudar(una, self.brigada(fases=1), ajustes=settings)

        self.assertEqual(una.progress, frontera)

    def test_con_la_fase_de_ahora_bloqueada_no_avanza(self):
        una = ObraDePrueba(str(self.comienzo_de_la_segunda()))
        antes = una.progress

        self.assertEqual(obra.ayudar(una, self.brigada(fases=1), ajustes=settings), 0)
        self.assertEqual(una.progress, antes)

    def test_los_contratiempos_del_trabajo_quitado_ya_no_ocurren(self):
        primera = ObraDePrueba().phase_list()[0]['key']
        una = ObraDePrueba(setbacks=[
            {'phase': primera, 'at': '0.3', 'done': False, 'paid': False}])

        obra.ayudar(una, self.brigada(), ajustes=settings)

        self.assertEqual(una.setbacks[0], {'phase': primera, 'at': '0.3', 'done': True,
                                           'paid': False})


@override_settings(GAME_NIEBLA=False)
class AyudarAPieTests(TestCase):

    def setUp(self):
        # El reloj parado, para que el tick no sume trabajo entre una petición y otra.
        reloj = mock.patch('django.utils.timezone.now', return_value=timezone.now())
        reloj.start()
        self.addCleanup(reloj.stop)

        user = User.objects.create_user(username='ayudante', password='ayudante123')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        self.client.get('/api/marsform/player/')
        self.player = Player.objects.get(user=user)

        mundo = Planeta.de(self.player)
        plano = BuildingBlueprint.objects.get(soldier_type__key='raso')
        taller = self.player.parcels.filter(blueprint=plano).first() or Parcel.objects.create(
            planeta=mundo, owner=self.player, x=4, y=4, blueprint=plano, level=1)
        self.automata = Soldier.objects.get_or_create(parcel=taller)[0]
        self.frente = Parcel.objects.create(planeta=mundo, x=10, y=10)
        self.obra = self.abrir_obra()
        OperationUnit.objects.create(operation=self.obra, soldier=self.automata)
        # Todas las fases piden el oficio del autómata: así no se va a casa al pasar de fase.
        rol = self.automata.soldier_type.role
        necesita = mock.patch.object(
            Operation, 'needs', lambda o: {f['key']: [rol] for f in o.phase_list()})
        necesita.start()
        self.addCleanup(necesita.stop)

    def abrir_obra(self):
        return Operation.objects.create(
            player=self.player, parcel=self.frente, defence=Decimal('100'),
            trabajo=Decimal('1000'), advanced_at=timezone.now())

    def ayudar(self, automata=None):
        return self.client.post(
            URL, {'x': 10, 'y': 10, 'automata': automata or self.automata.pk},
            content_type='application/json')

    def celda(self):
        datos = self.client.get('/api/marsform/planeta/').json()
        return next(c for c in datos['celdas'] if (c['x'], c['y']) == (10, 10))

    def progreso(self):
        return Operation.objects.get(pk=self.obra.pk).progress

    def rechaza(self, response, frase):
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(response.json(), {'error': frase})

    def test_quita_un_veinte_por_ciento_una_sola_vez(self):
        self.assertIs(self.celda()['ayuda'], True)

        response = self.ayudar()

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json(), {'quitado': 20})
        self.assertEqual(self.progreso(), Decimal('200'))
        self.assertNotIn('ayuda', self.celda())
        self.rechaza(self.ayudar(), 'En esta obra ya has ayudado: solo se puede una vez')
        self.assertEqual(self.progreso(), Decimal('200'))

    def test_abandonar_y_reabrir_no_da_otra_ayuda(self):
        self.ayudar()
        response = self.client.post(
            '/api/marsform/operations/abandon/', {'x': 10, 'y': 10},
            content_type='application/json')
        self.assertEqual(response.status_code, 200, response.content)
        nueva = self.abrir_obra()
        OperationUnit.objects.create(operation=nueva, soldier=self.automata)

        self.assertNotIn('ayuda', self.celda())
        self.rechaza(self.ayudar(), 'En esta obra ya has ayudado: solo se puede una vez')

    def test_el_automata_tiene_que_estar_en_esa_obra(self):
        self.rechaza(self.ayudar(self.automata.pk + 1000), 'Este autómata no está en esa obra')
        self.obra.units.all().delete()
        self.rechaza(self.ayudar(), 'Este autómata no está en esa obra')
        self.assertEqual(self.progreso(), 0)

    def test_sin_obra_no_se_ayuda(self):
        Operation.objects.all().delete()
        self.rechaza(self.ayudar(), 'Aquí no hay ninguna obra de conquista')

    def test_parada_por_una_cerradura_no_gasta_la_ayuda(self):
        rol = self.automata.soldier_type.role

        def falta_la_llave(o):
            fases = o.phase_list()
            return {fases[0]['key']: ['falta'], **{f['key']: [rol] for f in fases[1:]}}

        self.assertGreater(len(self.obra.phase_list()), 1)
        with mock.patch.object(Operation, 'needs', falta_la_llave):
            self.assertNotIn('ayuda', self.celda())
            self.rechaza(
                self.ayudar(),
                'La obra está parada: trae la máquina que falta antes de ayudar')

        self.assertEqual(self.ayudar().status_code, 200)
