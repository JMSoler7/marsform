"""La conquista jugada, «La muralla avanza» (`docs/diseno.md` §18)."""
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import SimpleTestCase, TestCase, TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from .catalogo import MURALLA
from .models import Averia, ConquistaJugada, Parcel, Planeta, Player, Soldier, SoldierType
from .motor import muralla

API = '/api/marsform/'


class MotorTests(SimpleTestCase):

    def dificultad(self, anillo, nido=False, guardia=False, alturas=None):
        return muralla.dificultad(
            anillo, nido=nido, guardia=guardia,
            alturas=alturas or muralla.alturas_de([], reglas=MURALLA), reglas=MURALLA)

    def test_crece_con_el_anillo_y_tiene_tope(self):
        cerca, lejos = self.dificultad(1), self.dificultad(20)
        self.assertEqual((cerca['ritmo'], cerca['tope'], cerca['gigantes']), (0.62, 20, 0))
        self.assertEqual((lejos['ritmo'], lejos['tope'], lejos['gigantes']), (1.45, 44, 2))
        self.assertEqual(self.dificultad(3)['gigantes'], 1)

    def test_un_nido_y_la_guardia_la_endurecen(self):
        base = self.dificultad(2)
        for con in (self.dificultad(2, nido=True), self.dificultad(2, guardia=True)):
            self.assertGreater(con['ritmo'], base['ritmo'])
            self.assertGreater(con['tope'], base['tope'])
            self.assertEqual(con['gigantes'], 1)

    def test_con_menos_muro_por_hacer_se_puede_ganar_antes(self):
        casi = self.dificultad(1, alturas=[1, 1, 1, 1, 1, 1, 0.5])
        self.assertLess(casi['duracion_minima'], self.dificultad(1)['duracion_minima'])

    def test_el_nivel_sube_las_estadisticas(self):
        uno = muralla.estadisticas('raso', 1, Decimal('1.2'), reglas=MURALLA)
        cinco = muralla.estadisticas('raso', 5, Decimal('1.2'), reglas=MURALLA)
        for clave in ('vida', 'dano', 'disparo', 'velocidad', 'construir'):
            self.assertGreater(cinco[clave], uno[clave], clave)
        self.assertLess(cinco['recarga'], uno['recarga'])

    def revisar(self, **cambios):
        datos = dict(
            ganada=True, alturas=[1] * 7, duracion=60, caidos=[], automatas=[1, 2],
            transcurrido=60, dificultad=self.dificultad(1), reglas=MURALLA)
        datos.update(cambios)
        return muralla.revisar(**datos)

    def test_que_se_cree_del_final(self):
        self.assertIsInstance(self.revisar(), muralla.Final)
        casos = (
            (muralla.ALTURAS, {'alturas': [1] * 6}),
            (muralla.ALTURAS, {'alturas': [1] * 6 + [2]}),
            (muralla.ALTURAS, {'alturas': None}),
            (muralla.SIN_CERRAR, {'alturas': [1] * 6 + [0.5]}),
            (muralla.CERRADA, {'ganada': False}),
            (muralla.DURACION, {'duracion': 2}),
            (muralla.DURACION, {'duracion': 120}),
            (muralla.DURACION, {'duracion': float('nan')}),
            (muralla.DURACION, {'duracion': '60'}),
            # La duración que dice el cliente no basta: tiene que haber pasado de verdad.
            (muralla.DURACION, {'duracion': 6, 'transcurrido': 1}),
            (muralla.CAIDOS, {'caidos': [3]}),
            (muralla.CAIDOS, {'caidos': [1, 1]}),
        )
        for motivo, cambios in casos:
            with self.subTest(cambios=cambios):
                self.assertEqual(self.revisar(**cambios), muralla.Rechazo(motivo))


@override_settings(GAME_NIEBLA=False)
class ApiTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='muralla', password='muralla123')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        self.jugador()
        self.player = Player.objects.get(user=user)

    def jugador(self):
        response = self.client.get(API + 'player/')
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def empezar(self, x=1, y=1):
        return self.client.post(
            API + 'conquista/empezar/', {'x': x, 'y': y}, content_type='application/json')

    def empezada(self, x=1, y=1):
        response = self.empezar(x, y)
        self.assertEqual(response.status_code, 201, response.content)
        return response.json()

    def adelantar(self, segundos):
        for game in ConquistaJugada.objects.all():
            ConquistaJugada.objects.filter(pk=game.pk).update(
                iniciada_en=game.iniciada_en - timedelta(seconds=segundos))
        for broken in Averia.objects.all():
            Averia.objects.filter(pk=broken.pk).update(
                hasta=broken.hasta - timedelta(seconds=segundos))

    def terminar(self, partida, ganada, alturas=None, caidos=(), duracion=90):
        return self.client.post(API + 'conquista/terminar/', {
            'partida': partida['partida'], 'ganada': ganada,
            'alturas': alturas or ([1] * 7 if ganada else [1, 0.5, 0, 0, 0, 0.2, 0.4]),
            'duracion': duracion, 'caidos': list(caidos),
        }, content_type='application/json')

    def celda(self, x=1, y=1):
        return Parcel.objects.get(planeta=Planeta.de(self.player), x=x, y=y)

    def test_empezar_da_semilla_dificultad_y_los_automatas_libres(self):
        partida = self.empezada()

        self.assertIsInstance(partida['semilla'], int)
        self.assertEqual(partida['dificultad']['anillo'], 1)
        self.assertEqual(partida['alturas'], MURALLA['alturas_iniciales'])
        plazas = self.jugador()['soldiers'][0]['slots']
        self.assertEqual(len(partida['automatas']), plazas)
        uno = partida['automatas'][0]
        self.assertEqual((uno['chasis'], uno['nivel'], uno['habilidad']['key']),
                         ('raso', 1, 'canonazo'))
        for clave in ('vida', 'dano', 'recarga', 'velocidad', 'construir'):
            self.assertIn(clave, uno)
        estado = self.jugador()
        self.assertEqual(estado['soldiers'][0]['out'], plazas)
        self.assertEqual(estado['conquistas'], [{'partida': partida['partida'], 'x': 1, 'y': 1}])

    def test_el_informe_de_la_celda_dice_lo_que_hay(self):
        def informe():
            return self.client.get(API + 'parcels/briefing/', {'x': 1, 'y': 1}).json()['partida']

        antes = informe()
        partida = self.empezada()
        self.assertEqual(antes, {**partida['dificultad'], 'alturas': partida['alturas']})

        self.terminar(partida, False, duracion=0)
        self.assertEqual(informe()['alturas'], [1, 0.5, 0, 0, 0, 0.2, 0.4])

    def test_solo_junto_a_lo_tuyo_y_sin_niebla(self):
        response = self.empezar(5, 5)
        self.assertEqual(response.status_code, 400)
        self.assertIn('no toca', response.json()['error'])
        response = self.empezar(0, 1)
        self.assertEqual(response.status_code, 400)

        self.player.con_niebla = True
        self.player.save(update_fields=['con_niebla'])
        with self.settings(GAME_NIEBLA_VECINAS=0):
            response = self.empezar(1, 2)
        self.assertEqual(response.status_code, 400)
        self.assertIn('niebla', response.json()['error'])
        self.assertFalse(ConquistaJugada.objects.exists())

    def test_una_partida_por_celda_y_los_automatas_no_se_repiten(self):
        partida = self.empezada()

        repetida = self.empezar()
        self.assertEqual(repetida.status_code, 400)
        self.assertEqual(repetida.json()['partida'], partida['partida'])
        otra = self.empezar(-1, 1)
        self.assertEqual(otra.status_code, 400)
        self.assertIn('libre', otra.json()['error'])
    def test_ganar_la_celda(self):
        partida = self.empezada()
        monedas = Decimal(self.jugador()['money'])
        self.adelantar(90)

        response = self.terminar(partida, True, caidos=[partida['automatas'][0]['id']])

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['parcel']['owner'], 'muralla')
        botin = Decimal(response.json()['botin'])
        self.assertGreater(botin, 0)
        self.assertGreaterEqual(Decimal(response.json()['player']['money']), monedas + botin)
        self.assertEqual(self.celda().owner, self.player)
        self.assertEqual(self.celda().muralla, [])
        self.player.refresh_from_db()
        self.assertGreater(self.player.xp, 0)
        # Ganando no hay averías y las máquinas vuelven a estar libres.
        self.assertFalse(Averia.objects.exists())
        self.assertEqual(response.json()['player']['soldiers'][0]['out'], 0)
        self.assertEqual(self.terminar(partida, True).status_code, 400)

    def test_perder_guarda_los_tramos_y_averia_a_los_caidos(self):
        partida = self.empezada()
        caido = partida['automatas'][0]['id']
        self.adelantar(90)

        response = self.terminar(partida, False, caidos=[caido])

        self.assertEqual(response.status_code, 200, response.content)
        self.assertIsNone(self.celda().owner)
        self.assertEqual(self.celda().muralla, [1, 0.5, 0, 0, 0, 0.2, 0.4])
        soldado = response.json()['player']['soldiers'][0]
        self.assertEqual((soldado['out'], soldado['averiados']), (1, 1))

        segunda = self.empezada()
        self.assertEqual(segunda['alturas'], [1, 0.5, 0, 0, 0, 0.2, 0.4])
        self.assertEqual(len(segunda['automatas']), len(partida['automatas']) - 1)
        self.terminar(segunda, False, duracion=0)

        self.adelantar(MURALLA['averia_segundos'])
        tercera = self.empezada()
        self.assertEqual(len(tercera['automatas']), len(partida['automatas']))
        self.assertFalse(Averia.objects.exists())

    def test_un_final_que_no_cuadra_deja_la_partida_abierta(self):
        partida = self.empezada()

        response = self.terminar(partida, True, duracion=90)

        self.assertEqual(response.status_code, 400, response.content)
        self.assertIsNone(self.celda().owner)
        self.assertEqual(ConquistaJugada.objects.get().resultado, ConquistaJugada.ABIERTA)

    def test_una_partida_olvidada_caduca_sin_tocar_nada(self):
        partida = self.empezada()
        self.adelantar(MURALLA['duracion']['maxima'] + 60)

        response = self.terminar(partida, False)

        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(self.jugador()['soldiers'][0]['out'], 0)
        self.assertEqual(ConquistaJugada.objects.get().resultado, ConquistaJugada.CADUCADA)
        self.assertEqual(self.celda().muralla, [])

    def test_la_colonia_sigue_mientras_se_juega(self):
        partida = self.empezada()
        self.adelantar(90)
        hace_un_rato = timezone.now() - timedelta(hours=1)
        Player.objects.filter(pk=self.player.pk).update(last_tick_at=hace_un_rato)

        self.jugador()

        self.player.refresh_from_db()
        self.assertGreater(self.player.last_tick_at, hace_un_rato + timedelta(minutes=59))
        self.assertEqual(self.terminar(partida, False).status_code, 200)

    def test_otra_cuenta_no_puede_terminarla(self):
        partida = self.empezada()
        otra = User.objects.create_user(username='otra', password='otra12345')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(otra).access_token}')
        self.jugador()

        self.assertEqual(self.terminar(partida, False).status_code, 400)

    def test_reiniciar_borra_la_partida_abierta(self):
        self.empezada()
        response = self.client.post(API + 'player/reset/')
        self.assertEqual(response.status_code, 200, response.content)
        self.assertFalse(ConquistaJugada.objects.exists())

    def test_todos_los_chasis_tienen_estadisticas(self):
        self.assertEqual(
            {one['key'] for one in MURALLA['automatas']},
            set(SoldierType.objects.values_list('key', flat=True)))

    def test_no_quedan_rutas_para_conquistar_esperando(self):
        for ruta in ('operations/start/', 'operations/start-many/', 'operations/sweep/',
                     'operations/assign/', 'operations/abandon/', 'brigade/', 'parcels/aim/',
                     'planeta/ayudar/'):
            with self.subTest(ruta):
                response = self.client.post(API + ruta, {'x': 1, 'y': 1})
                self.assertEqual(response.status_code, 404)

    def test_el_soldado_dice_cuantos_juegan_y_las_averias(self):
        def soldado():
            return self.jugador()['soldiers'][0]

        plazas = soldado()['slots']
        self.assertEqual((soldado()['jugando'], soldado()['averias']), (0, []))

        partida = self.empezada()
        self.assertEqual((soldado()['jugando'], soldado()['averias']), (plazas, []))

        self.adelantar(90)
        response = self.terminar(partida, False, caidos=[partida['automatas'][0]['id']])
        self.assertEqual(response.status_code, 200, response.content)
        despues = soldado()
        self.assertEqual((despues['jugando'], despues['averiados'], despues['out']), (0, 1, 1))
        [quedan] = despues['averias']
        self.assertTrue(0 < quedan <= 180, quedan)


class MigracionTests(TransactionTestCase):
    """Una partida vieja, con una obra de conquista a medias, al pasar a la 0029."""

    def migrar(self, destino):
        executor = MigrationExecutor(connection)
        executor.migrate([('marsform', destino)])
        executor.loader.build_graph()
        return executor.loader.project_state([('marsform', destino)]).apps

    def test_una_obra_en_marcha_se_pierde_y_sus_maquinas_quedan_libres(self):
        ultima = MigrationExecutor(connection).loader.graph.leaf_nodes('marsform')[0][1]
        self.addCleanup(self.migrar, ultima)
        antes = self.migrar('0028_conquista_jugada')
        modelo = lambda nombre: antes.get_model('marsform', nombre)
        user = User.objects.create_user(username='antigua', password='antigua123')
        player = modelo('Player').objects.create(user_id=user.pk)
        planeta = modelo('Planeta').objects.create(
            partida=player, semilla=1, temperatura=0, presion=0, oxigeno=0, agua=0)
        taller = modelo('Parcel').objects.create(
            planeta=planeta, x=0, y=1, owner=player, level=1,
            blueprint=modelo('BuildingBlueprint').objects.get(key='raso'))
        automata = modelo('Soldier').objects.create(parcel=taller)
        frente = modelo('Parcel').objects.create(planeta=planeta, x=1, y=1)
        obra = modelo('Operation').objects.create(
            player=player, parcel=frente, defence=10, advanced_at=timezone.now())
        modelo('OperationUnit').objects.create(operation=obra, soldier=automata)

        self.migrar(ultima)

        unidad = Soldier.objects.get(pk=automata.pk)
        self.assertEqual(unidad.busy_count, 0)
        self.assertIsNone(Parcel.objects.get(pk=frente.pk).owner_id)
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        response = self.client.get(API + 'player/')
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['soldiers'][0]['out'], 0)
