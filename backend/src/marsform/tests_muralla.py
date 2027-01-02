"""La conquista jugada, «La muralla avanza» (`docs/diseno.md` §18)."""
import json
import shutil
import subprocess
from datetime import timedelta
from decimal import Decimal
from pathlib import Path
from unittest import mock, skipUnless

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework_simplejwt.tokens import RefreshToken

from . import terrain
from .catalogo import MURALLA
from .equilibrio import equilibrio
from .models import (
    Averia, BuildingBlueprint, ConquistaJugada, Parcel, Planeta, Player, Soldier, SoldierType,
)
from .motor import modulos, muralla, pilones
from .serializers import alturas_de_celda, forma_de_celda, tipo_de_celda

API = '/api/marsform/'
FRONTEND = Path(__file__).resolve().parents[3] / 'frontend'


def modulos_de(chasis, nivel):
    """Los módulos de una máquina curtida: todos los que le sirven, a `nivel - 1`."""
    return {one['key']: nivel - 1 for one in modulos.sirven(chasis, reglas=MURALLA)}


def automatas(*chasis, nivel=1):
    return [
        {'id': i, 'chasis': key, 'nombre': key,
         **muralla.estadisticas(key, modulos_de(key, nivel), reglas=MURALLA)}
        for i, key in enumerate(chasis)]


class MotorTests(SimpleTestCase):

    def dificultad(self, anillo, nido=False, guardia=False, alturas=None, cuadrilla=None):
        """Sin `cuadrilla`, la de una brigada de referencia: la celda tal cual."""
        return muralla.dificultad(
            anillo, nido=nido, guardia=guardia,
            alturas=alturas or muralla.alturas_de([], 0, reglas=MURALLA), cuadrilla=cuadrilla,
            reglas=MURALLA)

    def test_con_menos_brigada_hay_menos_bichos_y_se_construye_mas_deprisa(self):
        entera = self.dificultad(4)
        uno = self.dificultad(4, cuadrilla=automatas('raso'))
        dos = self.dificultad(4, cuadrilla=automatas('raso', 'raso'))
        for clave in ('ritmo', 'tope', 'horda', 'vida_bichos', 'gigante'):
            self.assertLess(uno[clave], dos[clave], clave)
            self.assertLess(dos[clave], entera[clave], clave)
        self.assertGreater(uno['obra'], dos['obra'])
        self.assertGreater(dos['obra'], entera['obra'])
        # El reto no cambia: los mismos gigantes, aunque aguanten menos.
        self.assertEqual(uno['gigantes'], entera['gigantes'])

    def test_a_una_brigada_fuerte_no_se_le_endurece(self):
        sobrada = automatas(*['raso'] * 12, 'remachadora', nivel=8)
        self.assertEqual(self.dificultad(4, cuadrilla=sobrada), self.dificultad(4))

    def test_en_el_anillo_1_no_hay_nido_ni_guardia(self):
        con = self.dificultad(1, nido=True, guardia=True)
        self.assertEqual(con, self.dificultad(1))
        self.assertEqual(con['gigantes'], 0)

    def test_crece_con_el_anillo_y_tiene_tope(self):
        cerca, lejos = self.dificultad(1), self.dificultad(20)
        cifras = ('ritmo', 'tope', 'horda', 'gigantes')
        self.assertEqual([cerca[clave] for clave in cifras], [0.43, 34, 220, 0])
        self.assertEqual([lejos[clave] for clave in cifras], [1.45, 80, 600, 2])
        self.assertEqual(self.dificultad(3)['gigantes'], 1)

    def test_un_nido_y_la_guardia_la_endurecen(self):
        base = self.dificultad(2)
        for con in (self.dificultad(2, nido=True), self.dificultad(2, guardia=True)):
            self.assertGreater(con['ritmo'], base['ritmo'])
            self.assertGreater(con['tope'], base['tope'])
            self.assertGreater(con['horda'], base['horda'])
            self.assertEqual(con['gigantes'], 1)

    def test_desde_cierto_anillo_los_bichos_aguantan_mas(self):
        def vida(anillo, factor, nido):
            curvas = {**MURALLA['dificultad'], 'duros': {'desde_anillo': 3, 'vida_bichos': factor}}
            return muralla.dificultad(
                anillo, nido=nido, guardia=False, alturas=[0] * 7, cuadrilla=None,
                reglas={**MURALLA, 'dificultad': curvas})['vida_bichos']

        for nido in (False, True):
            for anillo, veces in ((1, 1), (2, 1), (3, 2), (6, 2), (20, 2)):
                with self.subTest(anillo=anillo, nido=nido):
                    # La cifra llega redondeada a dos decimales.
                    self.assertAlmostEqual(
                        vida(anillo, 2, nido), veces * vida(anillo, 1, nido), delta=0.011)

    def test_con_menos_muro_por_hacer_se_puede_ganar_antes(self):
        casi = self.dificultad(1, alturas=[1, 1, 1, 1, 1, 1, 0.5])
        self.assertLess(casi['duracion_minima'], self.dificultad(1)['duracion_minima'])

    def test_la_escuadra_propuesta_no_pasa_del_tope(self):
        libres = ['raso'] * 5 + ['cryo']
        self.assertEqual(muralla.proponer(libres, {}, reglas=MURALLA), [0, 1, 2, 3])
        self.assertEqual(muralla.proponer(libres, {}, reglas={'escuadra': 8}), [0, 1, 2, 3, 4, 5])

    def test_sale_la_ultima_escuadra_y_entra_otro_por_el_que_falta(self):
        recordada = {'chasis': ['raso', 'cryo', 'cryo', 'rodillo'], 'corta': False}
        libres = ['raso', 'raso', 'cryo', 'rodillo', 'mortero']
        # Falta una Nevera: entra el primero de los que quedan.
        self.assertEqual(muralla.proponer(libres, recordada, reglas=MURALLA), [0, 1, 2, 3])

    def test_una_escuadra_corta_sigue_corta_y_una_llena_se_completa(self):
        libres = ['raso', 'raso', 'cryo', 'rodillo']
        corta = muralla.recordar(libres, [2, 3], reglas=MURALLA)
        self.assertEqual(corta, {'chasis': ['cryo', 'rodillo'], 'corta': True})
        self.assertEqual(muralla.proponer(libres, corta, reglas=MURALLA), [2, 3])
        # Con solo dos libres, llevar los dos no es elegir menos: luego entran hasta cuatro.
        llena = muralla.recordar(['raso', 'raso'], [0, 1], reglas=MURALLA)
        self.assertFalse(llena['corta'])
        self.assertEqual(muralla.proponer(libres, llena, reglas=MURALLA), [0, 1, 2, 3])

    def test_que_escuadra_se_puede_pedir(self):
        libres = ['raso'] * 5 + ['cryo']
        self.assertEqual(muralla.elegir(libres, ['cryo', 'raso'], reglas=MURALLA), [0, 5])
        for pedida in ([], ['raso'] * 5, ['cryo', 'cryo'], ['rodillo'], 'raso', [1], None):
            with self.subTest(pedida=pedida):
                self.assertIsNone(muralla.elegir(libres, pedida, reglas=MURALLA))

    def test_los_modulos_suben_las_estadisticas(self):
        pelada = muralla.estadisticas('raso', reglas=MURALLA)
        curtida = muralla.estadisticas('raso', modulos_de('raso', 5), reglas=MURALLA)
        for clave in ('vida', 'dano', 'disparo', 'velocidad'):
            self.assertGreater(curtida[clave], pelada[clave], clave)
        self.assertLess(curtida['recarga'], pelada['recarga'])
        # La fuerza mide cuánta brigada es: los módulos no la suben.
        self.assertEqual(curtida['fuerza'], pelada['fuerza'])

    def test_cada_celda_tiene_su_plaga_y_las_castas_llegan_por_anillos(self):
        def salen(anillo):
            return [muralla.plaga_de(anillo, azar, reglas=MURALLA) for azar in range(0, 240000, 100)]

        self.assertEqual({one and one['key'] for one in salen(1)}, {None})
        for anillo, claves in (
                (2, {'reventones'}), (3, {'reventones', 'alados'}),
                (4, {'reventones', 'alados', 'escupidores', 'mezcla'}),
                (20, {'reventones', 'alados', 'escupidores', 'mezcla'})):
            with self.subTest(anillo=anillo):
                plagas = salen(anillo)
                self.assertEqual({one['key'] for one in plagas if one}, claves)
                # Un tercio de las celdas, sin castas nuevas.
                self.assertAlmostEqual(plagas.count(None) / len(plagas), 1 / 3, places=2)
        plaga = next(one for one in salen(3) if one and one['key'] == 'alados')
        self.assertEqual(plaga['nombre'], 'Enjambre alado')
        self.assertEqual(plaga['castas']['alado']['parte'], 0.18)
        self.assertEqual(plaga['castas']['alado']['vida'], 0.7)

    def test_la_averia_crece_con_el_anillo_y_tiene_tope(self):
        segundos = [muralla.segundos_de_averia(anillo, reglas=MURALLA) for anillo in range(1, 21)]
        self.assertEqual(segundos[0], 30)
        self.assertEqual(segundos, sorted(segundos))
        self.assertEqual(max(segundos), 180)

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

    def inicial(self, x=1, y=1):
        """Las alturas de la celda sin haberla jugado."""
        return alturas_de_celda(Parcel(x=x, y=y), self.player.map_seed)

    def test_empezar_da_semilla_dificultad_y_los_automatas_libres(self):
        partida = self.empezada()

        self.assertIsInstance(partida['semilla'], int)
        self.assertEqual(partida['dificultad']['anillo'], 1)
        self.assertEqual(partida['alturas'], self.inicial())
        plazas = self.jugador()['soldiers'][0]['slots']
        self.assertEqual(len(partida['automatas']), plazas)
        uno = partida['automatas'][0]
        self.assertEqual((uno['chasis'], uno['nivel'], uno['habilidad']['key']),
                         ('raso', 1, 'canonazo'))
        for clave in ('vida', 'dano', 'recarga', 'velocidad', 'construir'):
            self.assertIn(clave, uno)
        self.assertEqual(partida['tirador'], MURALLA['tirador'])
        for clave in ('dano', 'cadencia', 'calor', 'enfriado', 'radio'):
            self.assertGreater(partida['tirador'][clave], 0, clave)
        estado = self.jugador()
        self.assertEqual(estado['soldiers'][0]['out'], plazas)
        self.assertEqual(estado['conquistas'], [{'partida': partida['partida'], 'x': 1, 'y': 1}])

    def test_el_zumbador_entra_con_el_senuelo(self):
        taller = Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=4, y=4,
            blueprint=BuildingBlueprint.objects.get(key='zumbador'), level=1)
        Soldier.objects.get_or_create(parcel=taller)

        entran = self.empezada()['automatas']

        zumbador = next(one for one in entran if one['chasis'] == 'zumbador')
        self.assertEqual(zumbador['habilidad']['key'], 'senuelo')
        self.assertGreater(zumbador['habilidad']['duracion'], 0)
        self.assertGreater(zumbador['habilidad']['radio'], 0)
        self.assertGreater(zumbador['recarga'], zumbador['habilidad']['duracion'])

    def test_la_oruga_entra_con_la_barrera(self):
        taller = Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=4, y=4,
            blueprint=BuildingBlueprint.objects.get(key='mortero'), level=1)
        Soldier.objects.get_or_create(parcel=taller)

        entran = self.empezada()['automatas']

        oruga = next(one for one in entran if one['chasis'] == 'mortero')
        self.assertEqual(oruga['habilidad']['key'], 'barrera')
        self.assertGreater(oruga['recarga'], oruga['habilidad']['duracion'])

    def test_el_informe_de_la_celda_dice_lo_que_hay(self):
        def informe():
            return self.client.get(API + 'parcels/briefing/', {'x': 1, 'y': 1}).json()['partida']

        antes = informe()
        partida = self.empezada()
        self.assertEqual(antes, {**partida['dificultad'], 'alturas': partida['alturas']})

        self.terminar(partida, False, duracion=0)
        self.assertEqual(informe()['alturas'], [1, 0.5, 0, 0, 0, 0.2, 0.4])

    def test_la_ficha_dice_la_plaga_y_es_la_de_la_partida(self):
        plaga = {'key': 'alados', 'nombre': 'Enjambre alado', 'aviso': 'Alados', 'castas': {}}
        with mock.patch('marsform.motor.muralla.plaga_de', return_value=plaga) as sortea:
            ficha = self.client.get(API + 'parcels/briefing/', {'x': 1, 'y': 1}).json()['partida']
            partida = self.empezada()

        self.assertEqual(ficha['plaga'], plaga)
        self.assertEqual(partida['dificultad']['plaga'], plaga)
        # La misma celda, el mismo azar.
        self.assertEqual(len({llamada.args for llamada in sortea.call_args_list}), 1)

    def test_el_informe_no_cambia_con_todos_los_automatas_averiados(self):
        def cifras():
            partida = self.client.get(API + 'parcels/briefing/', {'x': 1, 'y': 1}).json()['partida']
            return {key: partida[key] for key in ('horda', 'gigantes', 'vida_bichos')}

        antes = cifras()
        partida = self.empezada()
        self.terminar(
            partida, False, duracion=0, caidos=[one['id'] for one in partida['automatas']])

        self.assertEqual(self.empezar().status_code, 400)
        self.assertEqual(cifras(), antes)

    def test_solo_junto_a_lo_tuyo_y_sin_niebla(self):
        response = self.empezar(5, 5)
        self.assertEqual(response.status_code, 400)
        self.assertIn('no toca', response.json()['error'])
        response = self.empezar(0, 2)
        self.assertEqual(response.status_code, 400)

        self.player.con_niebla = True
        self.player.save(update_fields=['con_niebla'])
        # Pegada a una celda tuya lejos de casa.
        Parcel.objects.create(planeta=Planeta.de(self.player), owner=self.player, x=8, y=8)
        response = self.empezar(9, 8)
        self.assertEqual(response.status_code, 400)
        self.assertIn('niebla', response.json()['error'])
        self.assertFalse(ConquistaJugada.objects.exists())

    def taller(self, chasis, x, y=4):
        parcel = Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=x, y=y,
            blueprint=BuildingBlueprint.objects.get(key=chasis), level=1)
        Soldier.objects.get_or_create(parcel=parcel)

    def con_cinco_libres(self):
        """El Trípode del aterrizaje, otro, una Nevera, una Oruga y un Rodillo."""
        for x, chasis in enumerate(('raso', 'cryo', 'mortero', 'rodillo'), 3):
            self.taller(chasis, x)

    def empezar_con(self, escuadra, x=1, y=1):
        return self.client.post(
            API + 'conquista/empezar/', {'x': x, 'y': y, 'escuadra': escuadra},
            content_type='application/json')

    def informe(self, escuadra=None):
        params = {'x': 1, 'y': 1, **({'escuadra': ','.join(escuadra)} if escuadra else {})}
        return self.client.get(API + 'parcels/briefing/', params).json()

    def libres(self):
        return sum(one['slots'] - one['out'] for one in self.jugador()['soldiers'])

    def chasis_de(self, partida):
        return sorted(one['chasis'] for one in partida['automatas'])

    def test_entran_cuatro_como_mucho_y_los_demas_siguen_libres(self):
        self.con_cinco_libres()
        antes = self.libres()
        self.assertGreater(antes, 4)
        self.assertEqual(self.informe()['escuadra']['max'], 4)
        self.assertEqual(len(self.informe()['escuadra']['chasis']), 4)

        partida = self.empezada()

        self.assertEqual(len(partida['automatas']), 4)
        self.assertEqual(self.libres(), antes - 4)
        # Los que no entraron sirven para otra celda.
        self.assertEqual(len(self.empezada(-1, 1)['automatas']), antes - 4)

    def test_se_elige_quien_entra_y_la_horda_no_cambia(self):
        self.con_cinco_libres()
        elegida = ['cryo', 'mortero']
        informe = self.informe(elegida)
        self.assertEqual(sorted(informe['escuadra']['chasis']), elegida)
        # Llevar menos de las que se tienen no es un atajo (#966).
        self.assertEqual(informe['partida'], self.informe()['partida'])

        response = self.empezar_con(elegida)

        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(self.chasis_de(response.json()), elegida)
        self.assertEqual(response.json()['dificultad']['horda'], informe['partida']['horda'])

    def test_con_menos_maquinas_en_la_colonia_hay_menos_horda(self):
        sola = self.informe()['partida']['horda']
        self.con_cinco_libres()
        self.assertGreater(self.informe()['partida']['horda'], sola)
        self.assertGreater(self.informe(['raso'])['partida']['horda'], sola)

    def test_ni_mas_de_cuatro_ni_ninguno_que_no_este_libre(self):
        self.con_cinco_libres()
        for pedida in (['raso', 'raso', 'cryo', 'mortero', 'rodillo'], ['cryo', 'cryo'],
                       ['zumbador'], [], 'raso'):
            with self.subTest(pedida=pedida):
                self.assertEqual(self.empezar_con(pedida).status_code, 400)
        self.assertFalse(ConquistaJugada.objects.exists())
        # Tampoco uno que está jugando en otra celda.
        self.assertEqual(self.empezar_con(['cryo']).status_code, 201)
        self.assertEqual(self.empezar_con(['cryo'], -1, 1).status_code, 400)

    def test_la_escuadra_se_recuerda_y_un_averiado_no_la_cambia(self):
        self.con_cinco_libres()
        elegida = ['cryo', 'raso', 'rodillo']
        partida = self.empezar_con(elegida).json()
        nevera = next(one['id'] for one in partida['automatas'] if one['chasis'] == 'cryo')
        response = self.terminar(partida, False, duracion=0, caidos=[nevera])
        self.assertEqual(response.status_code, 200, response.content)

        # Con la Nevera averiada entra otro en su sitio.
        segunda = self.empezada()
        self.assertEqual(len(segunda['automatas']), 3)
        self.assertNotIn('cryo', self.chasis_de(segunda))
        self.terminar(segunda, False, duracion=0)

        # Arreglada, vuelve a salir puesta.
        self.adelantar(200)
        self.assertEqual(sorted(self.informe()['escuadra']['chasis']), elegida)

    def test_una_partida_abierta_con_mas_de_cuatro_termina_con_los_suyos(self):
        self.con_cinco_libres()
        with mock.patch.dict(MURALLA, escuadra=8):
            partida = self.empezada()
        self.assertGreater(len(partida['automatas']), 4)

        caidos = [one['id'] for one in partida['automatas']]
        response = self.terminar(partida, False, duracion=0, caidos=caidos)

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(Averia.objects.count(), len(caidos))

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
        self.taller('cryo', 3)
        partida = self.empezada()
        caido = partida['automatas'][0]['id']
        self.adelantar(90)

        response = self.terminar(partida, False, caidos=[caido])

        self.assertEqual(response.status_code, 200, response.content)
        self.assertIsNone(self.celda().owner)
        self.assertEqual(self.celda().muralla, [1, 0.5, 0, 0, 0, 0.2, 0.4])
        soldado = response.json()['player']['soldiers'][0]
        self.assertEqual((soldado['out'], soldado['averiados']), (1, 1))
        hasta = Averia.objects.get().hasta
        self.assertEqual(soldado['vuelve']['hasta'], hasta.isoformat())
        # La celda es del anillo 1.
        averia = response.json()['averia_segundos']
        self.assertEqual(averia, 30)
        self.assertEqual(
            hasta - ConquistaJugada.objects.get().terminada_en, timedelta(seconds=averia))
        self.assertTrue(0 < soldado['vuelve']['segundos'] <= averia)

        segunda = self.empezada()
        self.assertEqual(segunda['alturas'], [1, 0.5, 0, 0, 0, 0.2, 0.4])
        self.assertEqual(len(segunda['automatas']), len(partida['automatas']) - 1)
        self.terminar(segunda, False, duracion=0)

        self.adelantar(averia)
        self.assertIsNone(self.jugador()['soldiers'][0]['vuelve'])
        tercera = self.empezada()
        self.assertEqual(len(tercera['automatas']), len(partida['automatas']))
        self.assertFalse(Averia.objects.exists())

    def test_recargar_a_medias_guarda_los_tramos_y_las_averias(self):
        # Lo que manda el cliente al cerrar una partida que se quedó abierta.
        partida = self.empezada()
        tramos = [0.8, 0.5, 0.1, 0, 0, 0.22, 0.42]

        response = self.terminar(
            partida, False, alturas=tramos, caidos=[partida['automatas'][0]['id']], duracion=0)

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.celda().muralla, tramos)
        self.assertEqual(Averia.objects.count(), 1)
        self.assertEqual(response.json()['player']['soldiers'][0]['averiados'], 1)

    def test_el_mapa_trae_las_alturas_solo_de_una_celda_a_medias(self):
        def en_el_mapa():
            response = self.client.get(API + 'map/')
            self.assertEqual(response.status_code, 200, response.content)
            return next(
                (c for c in response.json() if (c['x'], c['y']) == (1, 1)), {})

        partida = self.empezada()
        self.assertNotIn('muralla', en_el_mapa())

        # Retirarse sin haber levantado nada la deja intacta.
        self.terminar(partida, False, alturas=self.inicial(), duracion=0)
        self.assertEqual(en_el_mapa()['owner'], None)
        self.assertNotIn('muralla', en_el_mapa())

        response = self.terminar(self.empezada(), False, duracion=0)
        self.assertEqual(response.json()['parcel']['muralla'], [1, 0.5, 0, 0, 0, 0.2, 0.4])
        self.assertEqual(en_el_mapa()['muralla'], [1, 0.5, 0, 0, 0, 0.2, 0.4])

        partida = self.empezada()
        self.adelantar(90)
        self.terminar(partida, True)
        self.assertEqual(en_el_mapa()['owner'], 'muralla')
        self.assertNotIn('muralla', en_el_mapa())

    def test_una_celda_da_siempre_la_misma_forma_en_la_ficha_y_al_empezar(self):
        ficha = self.client.get(API + 'parcels/briefing/', {'x': 1, 'y': 1}).json()['partida']
        partida = self.empezada()

        self.assertIn(partida['alturas'], MURALLA['formas_iniciales'])
        self.assertEqual(ficha['alturas'], partida['alturas'])
        self.assertEqual(self.inicial(), partida['alturas'])

    def test_repartidas_por_el_mapa_salen_todas_las_formas(self):
        formas = MURALLA['formas_iniciales']
        for seed in (1, 7, 123456):
            salen = {
                tuple(alturas_de_celda(Parcel(x=x, y=y), seed))
                for x in range(-5, 6) for y in range(-5, 6)}
            self.assertEqual(salen, {tuple(forma) for forma in formas}, seed)
        # Con otra semilla, el reparto es otro.
        self.assertNotEqual(
            [forma_de_celda(x, 1, 1) % len(formas) for x in range(20)],
            [forma_de_celda(x, 1, 2) % len(formas) for x in range(20)])

    def test_con_cada_forma_la_celda_intacta_no_cambia(self):
        for i, forma in enumerate(MURALLA['formas_iniciales']):
            with self.subTest(forma=forma), mock.patch(
                    'marsform.serializers.forma_de_celda', return_value=i):
                Parcel.objects.filter(x=1, y=1).update(muralla=[])
                partida = self.empezada()
                self.assertEqual(partida['alturas'], forma)
                antes = tipo_de_celda(Parcel(x=1, y=1), self.player, a_pie=True)

                # Retirarse sin haber levantado nada.
                response = self.terminar(partida, False, alturas=forma, duracion=0)

                self.assertEqual(response.status_code, 200, response.content)
                self.assertNotIn('muralla', response.json()['parcel'])
                self.assertEqual(tipo_de_celda(self.celda(), self.player, a_pie=True), antes)
                mapa = self.client.get(API + 'map/').json()
                self.assertFalse(
                    [c for c in mapa if (c['x'], c['y']) == (1, 1) and 'muralla' in c])

    def test_las_alturas_guardadas_mandan_sobre_la_forma(self):
        guardadas = [0.5, 0, 0, 0, 0, 0, 0.1]
        celda = Parcel(x=1, y=1, muralla=guardadas)

        self.assertEqual(alturas_de_celda(celda, self.player.map_seed), guardadas)
        self.assertEqual(tipo_de_celda(celda, self.player, a_pie=True), pilones.MURALLA)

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

    def con_taller(self, chasis):
        """La celda (1, 1) guarda un taller de este chasis."""
        parche = mock.patch(
            'marsform.terrain.cache_key',
            side_effect=lambda x, y, seed: chasis if (x, y) == (1, 1) else None)
        parche.start()
        self.addCleanup(parche.stop)

    def guardar_modulo(self, chasis):
        self.player.modulos_guardados = [{'chasis': chasis, 'modulo': 'blindaje', 'niveles': 1}]
        self.player.save(update_fields=['modulos_guardados'])

    def test_en_una_celda_con_taller_la_maquina_viene_dormida_y_aun_no_es_tuya(self):
        self.con_taller('cryo')
        self.guardar_modulo('cryo')
        antes = Soldier.objects.count()

        partida = self.empezada()

        dormida = partida['dormida']
        self.assertEqual((dormida['chasis'], dormida['nombre']), (
            'cryo', SoldierType.objects.get(key='cryo').name))
        esperadas = muralla.estadisticas('cryo', {'blindaje': 1}, reglas=MURALLA)
        for clave, valor in esperadas.items():
            self.assertEqual(dormida[clave], valor, clave)
        self.assertNotIn('id', dormida)
        self.assertEqual(Soldier.objects.count(), antes)
        self.assertEqual(len(partida['automatas']), ConquistaJugada.objects.get().automatas.count())
        # Los módulos siguen guardados hasta ganarla.
        self.player.refresh_from_db()
        self.assertEqual(len(self.player.modulos_guardados), 1)

    def test_si_ya_hay_una_de_su_chasis_la_dormida_viene_pelada(self):
        self.taller('cryo', 3)
        self.con_taller('cryo')
        self.guardar_modulo('cryo')

        self.assertEqual(self.empezada()['dormida']['modulos'], {})

    def test_con_cuatro_en_la_escuadra_la_dormida_es_la_quinta(self):
        self.con_cinco_libres()
        self.con_taller('zumbador')

        partida = self.empezada()

        self.assertEqual(len(partida['automatas']), 4)
        self.assertEqual(partida['dormida']['chasis'], 'zumbador')

    def test_en_una_celda_sin_taller_no_hay_maquina_dormida(self):
        self.con_taller(None)

        self.assertNotIn('dormida', self.empezada())

    def test_ganar_la_celda_del_taller_da_una_sola_maquina(self):
        self.con_taller('cryo')
        antes = Soldier.objects.count()
        partida = self.empezada()
        self.adelantar(90)

        response = self.terminar(partida, True)

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['premio']['taller'], 'cryo')
        self.assertEqual(Soldier.objects.count(), antes + 1)

    def test_perder_la_celda_del_taller_no_da_la_maquina(self):
        self.con_taller('cryo')
        antes = Soldier.objects.count()
        partida = self.empezada()

        response = self.terminar(partida, False, duracion=0)

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(Soldier.objects.count(), antes)

    def test_el_soldado_dice_cuantos_juegan_y_las_averias(self):
        def soldado():
            return self.jugador()['soldiers'][0]

        plazas = soldado()['slots']
        self.assertEqual((soldado()['jugando'], soldado()['vuelve']), (0, None))

        partida = self.empezada()
        self.assertEqual((soldado()['jugando'], soldado()['vuelve']), (plazas, None))

        self.adelantar(90)
        response = self.terminar(partida, False, caidos=[partida['automatas'][0]['id']])
        self.assertEqual(response.status_code, 200, response.content)
        despues = soldado()
        self.assertEqual((despues['jugando'], despues['averiados'], despues['out']), (0, 1, 1))
        quedan = despues['vuelve']['segundos']
        self.assertTrue(0 < quedan <= 180, quedan)


def jugar(casos):
    """Las medidas de `muralla-juega.mjs`, la simulación de verdad, para estos casos."""
    jugadas = subprocess.run(
        ['node', str(FRONTEND / 'scripts' / 'muralla-juega.mjs')], input=json.dumps(casos),
        capture_output=True, text=True, check=True, timeout=300)
    return json.loads(jugadas.stdout)


def caso(brigada, anillo, *, nivel=1, nido=False, guardia=False, torpe=False, partidas):
    alturas = muralla.alturas_de([], 0, reglas=MURALLA)
    entran = automatas(*brigada, nivel=nivel)
    return {
        'dificultad': muralla.dificultad(
            anillo, nido=nido, guardia=guardia, alturas=alturas, cuadrilla=entran,
            reglas=MURALLA),
        'alturas': alturas, 'automatas': entran, 'tirador': muralla.tirador(reglas=MURALLA),
        'partidas': partidas, 'torpe': torpe}


@skipUnless(shutil.which('node') and (FRONTEND / 'node_modules' / 'vite').is_dir(),
            'la partida se juega en JavaScript: hace falta Node y las dependencias del juego')
class PrimerasCeldasTests(SimpleTestCase):
    """La colonia de inicio gana las primeras celdas, y pronto (#569, #580): la IA de
    `muralla-ia.mjs` y el torpe de `muralla-torpe.mjs` juegan con la dificultad del motor.
    """

    PARTIDAS = 100
    CELDAS = ((1, False, False), (2, False, False), (2, True, False), (2, False, True))

    @equilibrio
    def test_las_primeras_celdas_se_ganan(self):
        pedido = [
            (brigada, anillo, nido, guardia, torpe)
            for brigada in (('raso',), ('raso', 'raso'))
            for anillo, nido, guardia in self.CELDAS
            for torpe in (False, True)]

        medidas = jugar([
            caso(brigada, anillo, nido=nido, guardia=guardia, torpe=torpe,
                 partidas=self.PARTIDAS)
            for brigada, anillo, nido, guardia, torpe in pedido])

        for (brigada, anillo, nido, guardia, torpe), medida in zip(pedido, medidas, strict=True):
            with self.subTest(
                    tripodes=len(brigada), anillo=anillo, nido=nido, guardia=guardia,
                    torpe=torpe):
                minimo = 0.9 if torpe else 0.95
                self.assertGreaterEqual(medida['victorias'], minimo * self.PARTIDAS, medida)
                if not torpe:
                    self.assertTrue(35 <= medida['media'] <= 45, medida)

    def test_hay_horda_a_la_vista(self):
        """Muchos a la vez (#582): de 15 a 25 en el pico del anillo 1 y 40 o más lejos."""
        medidas = jugar([
            caso(brigada, anillo, partidas=20)
            for brigada, anillo in (
                (('raso',), 1), (('raso', 'raso'), 1), (('raso', 'raso'), 8))])

        uno, dos, lejos = (medida['vivos'] for medida in medidas)
        for vivos in (uno, dos):
            self.assertTrue(15 <= vivos <= 25, medidas)
        self.assertGreaterEqual(lejos, 40, medidas)

    @equilibrio
    def test_la_duracion_crece_poco_a_poco(self):
        medidas = jugar([caso(('raso',), anillo, partidas=20) for anillo in range(1, 11)])

        medias = [medida['media'] for medida in medidas]
        for antes, despues in zip(medias, medias[1:]):
            self.assertTrue(0 <= despues - antes <= 15, medias)
        self.assertTrue(60 <= medias[-1] <= 120, medias)

    def test_el_servidor_admite_lo_que_tarda_una_brigada_completa(self):
        brigadas = (
            ('raso',) * 3 + ('cryo', 'rodillo', 'remachadora'),
            ('raso',) * 6 + ('cryo', 'rodillo', 'remachadora') * 2 + ('mortero', 'zumbador'),
            ('raso',) * 4 + ('remachadora',) * 4)
        casos = [
            caso(brigada, anillo, nivel=nivel, partidas=10)
            for brigada in brigadas for nivel in (1, 6, 15) for anillo in (1, 5)]

        for pedido, medida in zip(casos, jugar(casos), strict=True):
            minima = pedido['dificultad']['duracion_minima']
            with self.subTest(automatas=len(pedido['automatas']), minima=minima):
                self.assertGreater(medida['victorias'], 0, medida)
                # Con holgura: una persona puede hacerlo mejor que la IA.
                self.assertGreaterEqual(medida['mejor'], 1.5 * minima, medida)


@skipUnless(shutil.which('node') and (FRONTEND / 'node_modules' / 'vite').is_dir(),
            'la partida se juega en JavaScript: hace falta Node y las dependencias del juego')
class ChoquesTests(SimpleTestCase):
    """Los muros y las piedras paran a los bichos (#581) y los tramos a medias se saltan (#597),
    en la simulación de verdad (`muralla-choques.mjs`).
    """

    def test_nadie_atraviesa_ni_se_atasca(self):
        casos = [
            caso(brigada, anillo, partidas=0)
            for brigada, anillo in (
                (('raso', 'raso'), 1), (('raso', 'cryo', 'rodillo'), 4), (('raso',) * 4, 8))]

        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'muralla-choques.mjs')],
            input=json.dumps({'casos': casos, 'semillas': 4}),
            capture_output=True, text=True, check=True, timeout=300)
        medida = json.loads(salida.stdout)

        self.assertGreater(medida['bichos'], 500, medida)
        # Un tramo cerrado no lo cruza nadie; uno a medias, solo saltando, y nadie se queda encima.
        self.assertEqual(medida['cruces'], 0, medida)
        self.assertEqual(medida['andando'], 0, medida)
        self.assertEqual(medida['encima'], 0, medida)
        self.assertGreater(medida['saltos'], 0, medida)
        # Un muro a medias estorba pero no para (el dueño, 31/12/2026): entran a cualquier altura,
        # nunca más cuanto más alto, y ninguno al 100 %.
        entrados = medida['porAltura']
        self.assertEqual(entrados, sorted(entrados, reverse=True), medida)
        self.assertTrue(all(n > 0 for n in entrados[:-1]), medida)
        self.assertEqual(entrados[-1], 0, medida)
        self.assertEqual(medida['enPiedra'], 0, medida)
        self.assertEqual(medida['atascados'], 0, medida)
        # Con un solo hueco, entran por él.
        self.assertEqual(medida['entrado'], medida['sueltos'], medida)

    def test_con_cada_forma_inicial_se_para_en_lo_cerrado_y_se_entra_por_lo_demas(self):
        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'muralla-choques.mjs')],
            input=json.dumps({
                'casos': [caso(('raso', 'raso'), 1, partidas=0)], 'semillas': 2,
                'alturas': MURALLA['formas_iniciales']}),
            capture_output=True, text=True, check=True, timeout=300)
        medida = json.loads(salida.stdout)

        self.assertGreater(medida['bichos'], 500, medida)
        for clave in ('cruces', 'andando', 'encima', 'enPiedra', 'atascados'):
            self.assertEqual(medida[clave], 0, (clave, medida))


@skipUnless(shutil.which('node') and (FRONTEND / 'node_modules' / 'vite').is_dir(),
            'la partida se juega en JavaScript: hace falta Node y las dependencias del juego')
class CastasTests(SimpleTestCase):
    """El alado, el reventón y el escupidor (#824), en la simulación de verdad
    (`muralla-castas.mjs`).
    """

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        # La primera, la mezcla: trae las tres.
        cls.plagas = {'mezcla': 4, 'reventones': 2, 'alados': 3, 'escupidores': 4}
        casos = []
        for clave, anillo in cls.plagas.items():
            uno = caso(('raso', 'raso', 'cryo'), anillo, nivel=2, partidas=0)
            uno['dificultad']['plaga'] = next(
                plaga for plaga in (
                    muralla.plaga_de(anillo, azar, reglas=MURALLA) for azar in range(0, 9900, 100))
                if plaga and plaga['key'] == clave)
            casos.append(uno)
        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'muralla-castas.mjs')],
            input=json.dumps({'casos': casos, 'partidas': 4}),
            capture_output=True, text=True, check=True, timeout=300)
        cls.medida = json.loads(salida.stdout)

    def test_al_alado_no_le_dan_los_canones_y_el_hielo_lo_tumba(self):
        alado = self.medida['alado']
        self.assertEqual(alado['canones'], 0, alado)
        self.assertGreater(alado['menudo'], 0, alado)
        for como in ('hielo', 'tirador', 'estallido', 'pasa'):
            self.assertTrue(alado[como], alado)

    def test_el_reventon_dana_a_los_de_al_lado_y_helado_no(self):
        reventon = self.medida['reventon']
        self.assertGreater(reventon['estalla'], 0, reventon)
        self.assertEqual(reventon['helado'], 0, reventon)
        self.assertGreater(reventon['hiere'], 0, reventon)

    def test_la_gota_del_escupidor_calienta_el_arma_y_nada_mas(self):
        escupidor = self.medida['escupidor']
        cifras = MURALLA['plagas']['castas']['escupidor']
        self.assertAlmostEqual(escupidor['calor'], cifras['calor'], delta=0.02)
        self.assertEqual(escupidor['dano'], 0, escupidor)
        self.assertTrue(
            cifras['lejos'][0] - 1 <= escupidor['lejos'] <= cifras['lejos'][1], escupidor)

    def test_con_castas_nuevas_la_celda_siempre_se_acaba_y_se_puede_ganar(self):
        for clave, medida in zip(self.plagas, self.medida['partidas'], strict=True):
            with self.subTest(plaga=clave):
                self.assertEqual(medida['eternas'], 0, medida)
                self.assertGreater(medida['ganadas'], 0, medida)
                self.assertTrue(medida['salen'], medida)
        self.assertEqual(
            set(self.medida['partidas'][0]['salen']), {'alado', 'reventon', 'escupidor'})


@skipUnless(shutil.which('node') and (FRONTEND / 'node_modules' / 'vite').is_dir(),
            'la partida se juega en JavaScript: hace falta Node y las dependencias del juego')
class PiedraTests(SimpleTestCase):
    """Una piedra no deja a nadie sin salir (#753), en la simulación de verdad
    (`muralla-piedra.mjs`).
    """

    def test_el_que_tiene_una_piedra_donde_le_toca_salir_acaba_saliendo(self):
        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'muralla-piedra.mjs')],
            input=json.dumps({'caso': caso(('raso', 'raso'), 4, partidas=0), 'partidas': 40}),
            capture_output=True, text=True, check=True, timeout=300)
        medida = json.loads(salida.stdout)

        for quien in ('gigante', 'menudo'):
            self.assertIsNotNone(medida[quien], medida)
            self.assertLess(medida[quien], 10, medida)
        # En la punta de la masa da la vuelta.
        self.assertTrue(medida['extremos'], medida)
        # Ninguna celda se queda abierta.
        self.assertEqual((medida['agotadas'], medida['fuera']), (0, 0), medida)


@skipUnless(shutil.which('node') and (FRONTEND / 'node_modules' / 'vite').is_dir(),
            'la partida se juega en JavaScript: hace falta Node y las dependencias del juego')
class CampoTests(SimpleTestCase):
    """El campo «Cañones» (#653), en el dibujo de verdad (`muralla-campo.mjs`)."""

    # Lo que sale del eje del muro hacia fuera: el poste más el andamio, redondeando por arriba.
    ANCHO_DEL_MURO = 0.9

    def test_ni_crateres_ni_tuneles_ni_chimeneas_tocan_el_muro(self):
        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'muralla-campo.mjs')],
            input=json.dumps({'semillas': 2000, 'anillos': [1, 5, 10, 20]}),
            capture_output=True, text=True, check=True, timeout=300)
        medida = json.loads(salida.stdout)

        # Con el reborde y todo, ni el muro, ni los postes, ni el interior de la celda.
        self.assertGreater(medida['hueco'], self.ANCHO_DEL_MURO, medida)
        self.assertEqual(medida['dentro'], 0, medida)
        # Lejos hay más túneles y chimeneas que junto a la colonia.
        cerca, medio, lejos = (medida['anillos'][anillo] for anillo in ('1', '5', '10'))
        for clave in ('tuneles', 'chimeneas'):
            self.assertLess(cerca[clave], medio[clave], medida)
            self.assertLess(medio[clave], lejos[clave], medida)

    def test_cada_celda_tiene_su_luz_y_la_mitad_son_de_dia(self):
        """Las tres luces de la batalla (#654), con las semillas que da el servidor."""
        celdas = [terrain.cell_hash(x + 7, y + 49) for x in range(-20, 20) for y in range(-20, 20)]
        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'muralla-campo.mjs')],
            input=json.dumps({'semillas': 0, 'anillos': [], 'celdas': celdas}),
            capture_output=True, text=True, check=True, timeout=300)
        luces = json.loads(salida.stdout)['luces']

        # Junto a la colonia, donde está la primera celda que se juega, siempre de día.
        self.assertEqual(set(luces['1']), {'dia'})
        partes = {luz: luces['2'].count(luz) / len(celdas) for luz in ('dia', 'noche', 'tormenta')}
        self.assertAlmostEqual(partes['dia'], 0.5, delta=0.06, msg=partes)
        self.assertAlmostEqual(partes['noche'], 0.25, delta=0.06, msg=partes)
        self.assertAlmostEqual(partes['tormenta'], 0.25, delta=0.06, msg=partes)


@skipUnless(shutil.which('node') and (FRONTEND / 'node_modules' / 'vite').is_dir(),
            'la partida se juega en JavaScript: hace falta Node y las dependencias del juego')
class HordaTests(SimpleTestCase):
    """La horda tiene un número y cada tramo cerrado suelta una oleada (#582), en la simulación
    de verdad (`muralla-horda.mjs`).
    """

    def test_no_pasa_de_su_numero_y_cerrar_un_tramo_suelta_una_oleada(self):
        casos = [caso(('raso', 'raso'), anillo, partidas=0) for anillo in (1, 4)]

        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'muralla-horda.mjs')],
            input=json.dumps({'casos': casos, 'semillas': 4}),
            capture_output=True, text=True, check=True, timeout=300)
        medida = json.loads(salida.stdout)

        self.assertEqual(medida['partidas'], 8)
        self.assertLessEqual(medida['demas'], 0, medida)
        # Una oleada por cada tramo que deja huecos, cada vez mayor: la del último hueco, la que más.
        oleadas = medida['oleadas']
        self.assertEqual(len(oleadas), 6, medida)
        self.assertEqual(oleadas, sorted(set(oleadas)), medida)
        for oleada, salido in zip(oleadas, medida['salido']):
            self.assertGreaterEqual(salido, oleada, medida)
        # Aunque no se cierre ningún tramo, siguen viniendo mientras queden.
        self.assertLess(medida['paron'], 5, medida)
        # Y los autómatas solos acaban con ella: la celda no se queda a medias.
        self.assertTrue(medida['ganada'], medida)
        self.assertLess(medida['acaba'], 150, medida)
        # Cuando se acaba, no sale nadie más.
        self.assertEqual((medida['total'], medida['quedan']), (medida['horda'], 0), medida)


@skipUnless(shutil.which('node') and (FRONTEND / 'node_modules' / 'vite').is_dir(),
            'la partida se juega en JavaScript: hace falta Node y las dependencias del juego')
class MasaTests(SimpleTestCase):
    """La horda que espera es una masa que rodea la celda, y el que sale es el que se veía (#607),
    en la simulación de verdad (`muralla-masa.mjs`).
    """

    def test_el_que_sale_es_el_que_se_veia_y_nadie_espera_a_la_vista(self):
        # La primera celda y una con gigante y la horda grande.
        casos = [caso(('raso', 'raso', 'remachadora'), anillo, partidas=0) for anillo in (1, 8)]

        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'muralla-masa.mjs')],
            # 16:10, 16:9 y 21:9, ya sin la barra.
            input=json.dumps({'casos': casos, 'aspectos': [1.76, 1.9, 2.54]}),
            capture_output=True, text=True, check=True, timeout=300)
        medidas = json.loads(salida.stdout)

        self.assertEqual(len(medidas), 6)
        for medida in medidas:
            with self.subTest(aspecto=medida['aspecto'], total=medida['total']):
                self.assertGreater(medida['salidos'], 100, medida)
                # En unidades de la celda (la celda mide unas 24): nadie cambia de sitio de golpe.
                # La masa se mueve cada 1/15 s, dos pasos de estos, y el que sale además anda uno.
                self.assertLess(medida['salto'], 1.2, medida)
                self.assertLess(medida['estreno'], 1.2, medida)
                for fallo in ('a_la_vista', 'en_la_colonia', 'descuadres'):
                    self.assertEqual(medida[fallo], 0, medida)
                # La masa no se para: como mucho, alguno suelto contra un borde.
                self.assertLess(medida['quietos'], medida['total'] * 0.01, medida)


@skipUnless(shutil.which('node') and (FRONTEND / 'node_modules' / 'vite').is_dir(),
            'la partida se juega en JavaScript: hace falta Node y las dependencias del juego')
class MuroTests(SimpleTestCase):
    """Cada bicho muerto levanta el muro, y horda y muro acaban a la vez (#604), en la simulación
    de verdad (`muralla-muro.mjs`).
    """

    def medir(self, casos, semillas):
        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'muralla-muro.mjs')],
            input=json.dumps({'casos': casos, 'semillas': semillas}),
            capture_output=True, text=True, check=True, timeout=300)
        return json.loads(salida.stdout)

    def test_el_muro_se_cierra_con_el_ultimo_bicho(self):
        brigada = ('raso', 'raso', 'remachadora')
        casos = []
        # Los anillos 1 y 2 no tienen gigante; el 3 tiene uno y el 8, dos.
        for anillo in (1, 2, 3, 8):
            for modo in ('quietos', 'ia'):
                uno = caso(brigada, anillo, partidas=0)
                # El tirador entero contra el gigante, para que la prueba no se eternice.
                uno['tirador'] = {**uno['tirador'], 'gigante': 1}
                casos.append({**uno, 'modo': modo, 'inmortales': True})

        medidas = self.medir(casos, 3)

        for pedido, medida in zip(casos, medidas, strict=True):
            dificultad = pedido['dificultad']
            with self.subTest(anillo=dificultad['anillo'], modo=pedido['modo']):
                self.assertEqual(medida['ganadas'], medida['partidas'], medida)
                for fallo in ('antes', 'despues', 'sin_baja', 'descuadres'):
                    self.assertEqual(medida[fallo], 0, medida)
                self.assertEqual(
                    medida['gigantes'], dificultad['gigantes'] * medida['partidas'], medida)
        # De verdad ha habido muro roído, tramos tumbados y la Remachadora atrayendo.
        for clave in ('roido', 'tumbados', 'imanes'):
            self.assertGreater(sum(medida[clave] for medida in medidas), 0, clave)

    def test_con_dos_tripodes_la_primera_celda_dura_menos_de_un_minuto(self):
        quietos = {**caso(('raso', 'raso'), 1, partidas=0), 'modo': 'quietos', 'inmortales': False}

        medida, = self.medir([quietos], 8)

        self.assertEqual(medida['ganadas'], medida['partidas'], medida)
        self.assertLess(medida['peor'], 60, medida)


@skipUnless(shutil.which('node') and (FRONTEND / 'node_modules' / 'vite').is_dir(),
            'la partida se juega en JavaScript: hace falta Node y las dependencias del juego')
class BarreraTests(SimpleTestCase):
    """La barrera de la Oruga en la simulación de verdad (`muralla-barrera.mjs`)."""

    def test_frena_a_quien_la_cruza_y_se_quita_sola(self):
        oruga = automatas('mortero')
        caso = {
            'dificultad': muralla.dificultad(
                1, nido=False, guardia=False, alturas=MURALLA['formas_iniciales'][0],
                cuadrilla=oruga, reglas=MURALLA),
            'alturas': MURALLA['formas_iniciales'][0], 'automatas': oruga}

        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'muralla-barrera.mjs')], input=json.dumps(caso),
            capture_output=True, text=True, check=True, timeout=120)
        medida = json.loads(salida.stdout)

        habilidad = oruga[0]['habilidad']
        self.assertAlmostEqual(medida['dentro'] / medida['fuera'], habilidad['freno'], places=2)
        self.assertEqual(medida['plantadas'], 1)
        self.assertAlmostEqual(medida['duro'], habilidad['duracion'], delta=0.1)
        self.assertAlmostEqual(medida['despues'], medida['fuera'])
        self.assertEqual(medida['tramos'], 7)


@skipUnless(shutil.which('node') and (FRONTEND / 'node_modules' / 'vite').is_dir(),
            'la partida se juega en JavaScript: hace falta Node y las dependencias del juego')
class TiradorTests(SimpleTestCase):
    """El jugador dispara desde la muralla (#587), en la simulación de verdad
    (`muralla-tirador.mjs`).
    """

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'muralla-tirador.mjs')],
            input=json.dumps(caso(('raso', 'raso'), 1, partidas=0)),
            capture_output=True, text=True, check=True, timeout=120)
        cls.medida = json.loads(salida.stdout)

    def test_el_ultimo_hueco_no_se_cierra_sin_disparar(self):
        """Mirando no se gana (#975)."""
        self.assertFalse(self.medida['sin_disparar'])
        self.assertTrue(self.medida['al_disparar'])

    def test_disparar_mata_a_lo_que_se_apunta(self):
        self.assertTrue(1 <= self.medida['menudo'] <= 2, self.medida)
        # También al que está fuera, detrás del muro.
        self.assertTrue(1 <= self.medida['tras_el_muro'] <= 2, self.medida)
        self.assertTrue(self.medida['despedido'], self.medida)
        # Un clic que no llega a un paso dispara igual.
        self.assertEqual(self.medida['clic'], 1, self.medida)

    def test_se_puede_fallar(self):
        self.assertGreater(self.medida['fallos'], 5, self.medida)
        self.assertEqual(self.medida['dano_al_fallar'], 0, self.medida)

    def test_el_arma_se_bloquea_al_calentarse_y_se_recupera(self):
        self.assertTrue(3 <= self.medida['hasta_bloquear'] <= 7, self.medida)
        # Bloqueada no dispara, ni con el gatillo apretado.
        self.assertEqual(self.medida['tiros_bloqueada'], 0, self.medida)
        self.assertTrue(0.5 <= self.medida['bloqueo'] <= 3, self.medida)
        self.assertGreater(self.medida['tiros_despues'], 0, self.medida)
        self.assertEqual(self.medida['frio'], 0, self.medida)

    def test_el_gigante_aguanta_las_balas(self):
        self.assertGreater(self.medida['gigante'], 0.7, self.medida)


@skipUnless(shutil.which('node') and (FRONTEND / 'node_modules' / 'vite').is_dir(),
            'la partida se juega en JavaScript: hace falta Node y las dependencias del juego')
class PuntoDebilTests(SimpleTestCase):
    """El gigante se descubre al ir a pisar (#858), en la simulación de verdad
    (`muralla-debil.mjs`, que lleva las comprobaciones).
    """

    def test_el_punto_debil_se_abre_al_pisar_y_corta_el_pisoton(self):
        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'muralla-debil.mjs')],
            capture_output=True, text=True, timeout=120)

        self.assertEqual(salida.returncode, 0, salida.stderr)


@skipUnless(shutil.which('node') and (FRONTEND / 'node_modules' / 'vite').is_dir(),
            'la partida se juega en JavaScript: hace falta Node y las dependencias del juego')
class CargadoTests(SimpleTestCase):
    """El bicho cargado que cruza y solo caza el tirador (#990), en la simulación de verdad
    (`muralla-cargado.mjs`, que lleva las comprobaciones).
    """

    def test_solo_lo_dana_el_tirador_y_abatirlo_sube_el_muro(self):
        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'muralla-cargado.mjs')],
            capture_output=True, text=True, timeout=200)

        self.assertEqual(salida.returncode, 0, salida.stderr)


@skipUnless(shutil.which('node') and (FRONTEND / 'node_modules' / 'vite').is_dir(),
            'la partida se juega en JavaScript: hace falta Node y las dependencias del juego')
class LadosTests(SimpleTestCase):
    """La horda carga por un lado, y el lado cambia (#991), en la simulación de verdad
    (`muralla-lados.mjs`, que lleva las comprobaciones).
    """

    def test_la_mayoria_entra_por_un_lado_que_va_cambiando(self):
        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'muralla-lados.mjs')],
            capture_output=True, text=True, timeout=300)

        self.assertEqual(salida.returncode, 0, salida.stderr)


@skipUnless(shutil.which('node') and (FRONTEND / 'node_modules' / 'vite').is_dir(),
            'la partida se juega en JavaScript: hace falta Node y las dependencias del juego')
class BombonasTests(SimpleTestCase):
    """Las bombonas que revientan a tiros (#992), en la simulación de verdad
    (`muralla-bombonas.mjs`, que lleva las comprobaciones).
    """

    def test_solo_las_revienta_el_tirador_y_arrasan_alrededor(self):
        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'muralla-bombonas.mjs')],
            capture_output=True, text=True, timeout=300)

        self.assertEqual(salida.returncode, 0, salida.stderr)


@skipUnless(shutil.which('node') and (FRONTEND / 'node_modules' / 'vite').is_dir(),
            'la partida se juega en JavaScript: hace falta Node y las dependencias del juego')
class DormidaTests(SimpleTestCase):
    """La máquina dormida de las celdas con taller (#859), en la simulación de verdad
    (`muralla-dormida.mjs`, que lleva las comprobaciones).
    """

    def test_duerme_hasta_la_mitad_del_muro_y_no_es_de_la_escuadra(self):
        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'muralla-dormida.mjs')],
            capture_output=True, text=True, timeout=120)

        self.assertEqual(salida.returncode, 0, salida.stderr)


@skipUnless(shutil.which('node') and (FRONTEND / 'node_modules' / 'vite').is_dir(),
            'la partida se juega en JavaScript: hace falta Node y las dependencias del juego')
class AlcanceTests(SimpleTestCase):
    """Hasta dónde llegan el Cañonazo y el Congelar (#701), en la simulación de verdad
    (`muralla-alcance.mjs`).
    """

    def test_el_canonazo_llega_a_veinte_y_congelar_sigue_en_quince(self):
        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'muralla-alcance.mjs')],
            input=json.dumps(caso(('raso', 'cryo'), 1, partidas=0)),
            capture_output=True, text=True, check=True, timeout=120)
        medida = json.loads(salida.stdout)

        canonazo, congelar = medida['canonazo'], medida['congelar']
        self.assertAlmostEqual(canonazo['lejos'], 20, places=2)
        self.assertAlmostEqual(congelar['lejos'], 15, places=2)
        # Desde el centro de la celda se llega a cualquier hueco y algo más allá.
        self.assertGreater(canonazo['lejos'], medida['poste'] + 3, medida)
        # Apuntando cerca cae donde se apunta.
        self.assertAlmostEqual(canonazo['cerca'], 8, places=2)
        # Aun al máximo, el obús no se hace esperar.
        self.assertLess(canonazo['vuelo'], 0.65, medida)

