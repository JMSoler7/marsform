"""Fundar la colonia en Ceniza con una máquina de Marte (decisión #272) y cambiar de planeta."""
from datetime import timedelta

from django.contrib.auth.models import User
from django.test import TestCase
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from .bootstrap import bootstrap_colony, needs_bootstrap
from .models import (
    BuildingBlueprint, Exploracion, Operation, OperationUnit, Parcel, Planeta, Player, Soldier,
    Visita,
)
from .motor import planeta

API = '/api/marsform/'
HORA = timedelta(hours=1)


class CenizaTestCase(TestCase):
    """Una partida con dos máquinas en Marte y la expedición ya llegada."""

    def setUp(self):
        user = User.objects.create_user(username='pionera', password='pionera123')
        self.player = Player.objects.create(user=user)
        bootstrap_colony(self.player)
        self.marte = Planeta.de(self.player)
        self.ceniza = Planeta.objects.create(
            partida=self.player, cuerpo='ceniza', **planeta.iniciales('ceniza'))
        # El Trípode del aterrizaje está en (0, 1); la Nevera, al lado.
        self.nevera = self.celda(self.marte, 'cryo', 1, 0)
        Soldier.objects.create(parcel=self.nevera)
        token = RefreshToken.for_user(user).access_token
        self.client.defaults['HTTP_AUTHORIZATION'] = f'Bearer {token}'

    def celda(self, mundo, key, x, y, level=1):
        return Parcel.objects.create(
            planeta=mundo, owner=self.player, x=x, y=y, level=level,
            blueprint=key and BuildingBlueprint.objects.get(key=key))

    def post(self, path, **data):
        return self.client.post(API + path, data=data, content_type='application/json')

    def fundar(self, x=0, y=1):
        return self.post('colonia/fundar/', x=x, y=y)

    def mirar(self, cuerpo, status=200):
        response = self.post('colonia/mirar/', cuerpo=cuerpo)
        self.assertEqual(response.status_code, status, response.content)
        return response.json()

    def taller(self, mundo, key):
        return Parcel.objects.filter(planeta=mundo, blueprint__key=key).first()


class FundarTests(CenizaTestCase):

    def rechazado(self, frase, **coords):
        response = self.fundar(**coords)
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(response.json()['error'], frase)
        self.assertFalse(Parcel.objects.filter(planeta__cuerpo='ceniza').exists())

    def test_la_maquina_se_traslada_con_su_nivel(self):
        Parcel.objects.filter(planeta=self.marte, x=0, y=1).update(level=4)
        maquina = Soldier.objects.get(parcel__x=0, parcel__y=1)
        cochera = self.celda(self.marte, 'cochera', 0, 2)
        Parcel.objects.filter(pk=cochera.pk).update(
            attached_to=self.taller(self.marte, 'raso'))

        response = self.fundar()

        self.assertEqual(response.status_code, 201, response.content)
        maquina.refresh_from_db()
        self.assertEqual(
            (maquina.parcel.planeta.cuerpo, maquina.parcel.x, maquina.parcel.y), ('ceniza', 0, 1))
        self.assertEqual((maquina.parcel.blueprint.key, maquina.level), ('raso', 4))
        self.assertEqual(maquina.parcel.owner_id, self.player.pk)
        antigua = Parcel.objects.get(planeta=self.marte, x=0, y=1)
        self.assertEqual(
            (antigua.blueprint, antigua.level, antigua.owner_id), (None, 0, self.player.pk))
        cochera.refresh_from_db()
        self.assertIsNone(cochera.attached_to_id)
        self.assertEqual([s['type']['key'] for s in response.json()['player']['soldiers']], ['cryo'])
        self.assertFalse(needs_bootstrap(self.player))
        visto = self.mirar('ceniza')['player']
        self.assertEqual([s['type']['key'] for s in visto['soldiers']], ['raso'])

    def test_no_se_funda_dos_veces(self):
        self.assertEqual(self.fundar().status_code, 201)

        response = self.fundar(x=1, y=0)

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()['error'], 'Esa colonia ya está fundada')
        self.nevera.refresh_from_db()
        self.assertEqual(self.nevera.blueprint.key, 'cryo')

    def test_sin_haber_llegado(self):
        Planeta.objects.filter(pk=self.ceniza.pk).delete()
        self.rechazado('La expedición todavía no ha llegado')

    def test_la_expedicion_recien_llegada_ya_vale(self):
        Planeta.objects.filter(pk=self.ceniza.pk).delete()
        self.player.expediciones.create(
            destino='ceniza', salio_en=timezone.now() - 9 * HORA,
            llega_en=timezone.now() - HORA)
        self.assertEqual(self.fundar().status_code, 201)

    def test_donde_no_hay_maquina(self):
        self.rechazado('En esa parcela de Marte no hay ninguna máquina', x=5, y=5)

    def test_la_maquina_en_una_conquista(self):
        celda = Parcel.objects.create(planeta=self.marte, x=-1, y=1)
        obra = Operation.objects.create(player=self.player, parcel=celda, defence=1000)
        OperationUnit.objects.create(
            operation=obra, soldier=Soldier.objects.get(parcel__x=0, parcel__y=1))
        self.rechazado('Esa máquina está en una obra')

    def test_el_taller_en_obra(self):
        Parcel.objects.filter(planeta=self.marte, x=0, y=1).update(
            pending_level=2, ready_at=timezone.now() + HORA)
        self.rechazado('Esa máquina está en una obra')

    def test_la_maquina_explorando(self):
        Exploracion.objects.create(
            player=self.player, parcel=Parcel.objects.create(planeta=self.marte, x=3, y=3),
            soldier=Soldier.objects.get(parcel__x=0, parcel__y=1),
            started_at=timezone.now(), ready_at=timezone.now() + HORA)
        self.rechazado('Esa máquina está explorando')

    def test_la_ultima_de_marte(self):
        Soldier.objects.filter(parcel=self.nevera).delete()
        self.nevera.delete()
        self.rechazado('Es la última máquina de Marte: no se puede ir')


class DosColoniasTests(CenizaTestCase):

    def test_solo_se_mira_lo_fundado(self):
        self.mirar('ceniza', status=400)
        self.mirar('venus', status=400)
        self.assertEqual(self.fundar().status_code, 201)
        self.mirar('ceniza')
        self.player.refresh_from_db()
        self.assertEqual(self.player.mirando, 'ceniza')
        self.mirar('marte')

    def test_cambiar_de_planeta_toma_la_foto_del_nuevo(self):
        self.fundar()

        self.mirar('ceniza')

        foto = Visita.objects.get(partida=self.player).foto
        self.assertEqual(foto['celdas'], ['0,1'])
        self.assertIsNone(self.client.get(API + 'parte/').json()['parte'])

    def test_en_ceniza_se_abre_una_conquista_y_se_termina(self):
        self.fundar()
        self.mirar('ceniza')

        response = self.post('operations/start/', x=1, y=1)

        self.assertEqual(response.status_code, 201, response.content)
        obra = Operation.objects.get(player=self.player)
        self.assertEqual(obra.parcel.planeta.cuerpo, 'ceniza')
        Operation.objects.filter(pk=obra.pk).update(advanced_at=timezone.now() - 1000 * HORA)

        visto = self.client.get(API + 'player/').json()

        obra.refresh_from_db()
        self.assertEqual(obra.outcome, Operation.WON)
        self.assertEqual(obra.parcel.owner_id, self.player.pk)
        self.assertEqual(visto['parcels_owned'], 2)

    def test_cada_colonia_produce_mientras_se_mira_la_otra(self):
        self.fundar()
        bancos = [self.celda(mundo, 'banco', 2, 2) for mundo in (self.marte, self.ceniza)]
        for cuerpo in ('ceniza', 'marte'):
            with self.subTest(mirando=cuerpo):
                self.mirar(cuerpo)
                Parcel.objects.filter(pk__in=[b.pk for b in bancos]).update(stored=0)
                Planeta.objects.filter(partida=self.player).update(
                    avanzado_en=timezone.now() - HORA)
                Player.objects.filter(pk=self.player.pk).update(
                    last_tick_at=timezone.now() - HORA)

                self.client.get(API + 'player/')

                for banco in bancos:
                    banco.refresh_from_db()
                    self.assertGreater(banco.stored, 0)

    def test_reiniciar_deja_todo_en_marte(self):
        self.fundar()
        self.mirar('ceniza')

        response = self.post('player/reset/')

        self.assertEqual(response.status_code, 200, response.content)
        self.player.refresh_from_db()
        self.assertEqual(self.player.mirando, 'marte')
        self.assertEqual(
            set(self.player.parcels.values_list('planeta__cuerpo', flat=True)), {'marte'})
        maquina = Soldier.objects.get(parcel__owner=self.player)
        self.assertEqual((maquina.parcel.blueprint.key, maquina.level), ('raso', 1))
        self.mirar('ceniza', status=400)
