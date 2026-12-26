"""Las castas y las guarniciones en fichero de datos: ver `bichos.py`."""
import json
import tempfile
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace

from django.conf import settings
from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from rest_framework.test import APIClient

from . import bichos, catalogo, operations, terrain
from .models import Operation, Parcel, Planeta, Player
from .motor import planeta
from .serializers import serialize_briefing

MARTE = bichos.CUERPOS['marte']
CENIZA = bichos.CUERPOS['ceniza']

# Anotado con las guarniciones escritas en Python, antes de pasarlas al fichero.
CELDAS = ((0, 0), (1, 0), (0, -1), (3, 2), (-4, 5), (7, -7), (-12, -3), (20, 11), (-19, -20),
          (2, 13))
MUESTRA = {
    0: 'horda horda horda horda horda horda horda horda horda horda',
    2: 'horda horda horda horda horda horda horda horda horda horda',
    3: 'avanzada horda horda horda horda avanzada horda horda horda horda',
    5: 'horda horda avanzada horda enjambre enjambre horda enjambre avanzada enjambre',
    7: 'avanzada enjambre enjambre enjambre horda falange horda enjambre enjambre enjambre',
    9: 'falange falange horda falange zapa horda enjambre avanzada falange enjambre',
    10: 'falange horda zapa horda enjambre velo horda enjambre zapa enjambre',
    12: 'ariete enjambre enjambre enjambre horda falange horda enjambre enjambre velo',
    14: 'horda horda zapa velo enjambre enjambre velo prole avanzada enjambre',
    20: 'horda horda zapa velo enjambre enjambre velo prole avanzada enjambre',
    30: 'horda horda zapa velo enjambre enjambre velo prole avanzada enjambre',
}


class SorteoTests(SimpleTestCase):

    def test_la_muestra_de_celdas_sigue_igual(self):
        for ring, esperadas in MUESTRA.items():
            with self.subTest(ring=ring):
                salen = ' '.join(bichos.pick_roster(x, y, ring)['key'] for x, y in CELDAS)
                self.assertEqual(salen, esperadas)

    def test_una_celda_guardada_lleva_la_guardia_en_cualquier_anillo(self):
        for ring in MUESTRA:
            for x, y in CELDAS:
                self.assertEqual(bichos.pick_roster(x, y, ring, guarded=True)['key'], 'guardia')


class CenizaTests(SimpleTestCase):
    """Las reglas de las guarniciones de Ceniza, celda a celda."""

    def celdas(self):
        radio = terrain.world_radius('ceniza')
        for x in range(-radio, radio + 1):
            for y in range(-radio, radio + 1):
                yield x, y

    def test_cada_cuerpo_sortea_solo_lo_suyo(self):
        for x, y in self.celdas():
            ring = terrain.cell_ring(x, y)
            for guarded in (False, True):
                for con_plantas in (False, True):
                    suyas = CENIZA.guarniciones + (CENIZA.guardia,)
                    self.assertIn(
                        operations.roster_of(x, y, guarded, con_plantas, 'ceniza'), suyas)
                    self.assertIn(
                        operations.roster_of(x, y, guarded, con_plantas),
                        MARTE.guarniciones + (MARTE.guardia,))

    def test_todas_las_celdas_cumplen_las_reglas(self):
        # Desde qué anillo sale en Marte cada oficio pedido y cada rasgo.
        desde_oficio, desde_rasgo = {}, {}
        for roster in MARTE.guarniciones:
            if roster['needs']:
                anterior = desde_oficio.get(roster['needs'], roster['min_ring'])
                desde_oficio[roster['needs']] = min(anterior, roster['min_ring'])
            for caste in {c for bag in roster['waves'] for c in bag}:
                for trait in bichos.traits_of(caste):
                    desde_rasgo[trait] = min(
                        desde_rasgo.get(trait, roster['min_ring']), roster['min_ring'])

        salen = set()
        for x, y in self.celdas():
            ring = terrain.cell_ring(x, y)
            roster = operations.roster_of(x, y, cuerpo='ceniza')
            salen.add(roster['key'])
            with self.subTest(celda=(x, y), guarnicion=roster['key']):
                self.assertLessEqual(roster['min_ring'], ring)
                if roster['needs']:
                    self.assertGreaterEqual(roster['min_ring'], desde_oficio[roster['needs']])
                for trait in operations.cell_traits(x, y, cuerpo='ceniza'):
                    self.assertIn(trait, ('velo', 'coraza', 'prole'))
                    self.assertGreaterEqual(roster['min_ring'], desde_rasgo[trait])
        # Todas salen en alguna celda, y ninguna pide más anillos de los que hay.
        self.assertEqual(salen, {r['key'] for r in CENIZA.guarniciones})
        for roster in CENIZA.guarniciones:
            self.assertLessEqual(roster['min_ring'], terrain.world_radius('ceniza'))

    def test_siempre_hay_por_donde_empujar(self):
        self.assertTrue(any(
            r['min_ring'] == 0 and not operations.roster_needs(r) for r in CENIZA.guarniciones))
        self.assertEqual(operations.roster_needs(CENIZA.guardia), [])

    def test_los_bichos_no_responden_al_planeta(self):
        estado = SimpleNamespace(cuerpo='ceniza', **planeta.iniciales('ceniza'))
        self.assertIsNone(CENIZA.respuesta)
        self.assertFalse(bichos.han_respondido(estado))


class ValidacionTests(SimpleTestCase):

    def falla(self, mensaje, cambio):
        """Cargar el fichero con ese cambio falla diciendo `mensaje`."""
        datos = json.loads(bichos.FICHERO.read_text(encoding='utf-8'))
        cambio(datos)
        with tempfile.TemporaryDirectory() as temporal:
            ruta = Path(temporal) / bichos.FICHERO.name
            ruta.write_text(json.dumps(datos), encoding='utf-8')
            with self.assertRaisesMessage(catalogo.CatalogoError, mensaje):
                bichos.comprobar_cerraduras(
                    bichos.cargar(ruta), operations.LOCKS, operations.TRADES)

    def test_casta_desconocida_en_una_oleada(self):
        self.falla('«horda»: la casta «fantasma» no existe',
                   lambda datos: datos['marte']['guarniciones'][0]['waves'][1].append('fantasma'))
        self.falla('«guardia»: la casta «fantasma» no existe',
                   lambda datos: datos['marte']['guardia']['waves'][2].append('fantasma'))

    def test_rasgo_sin_cerradura(self):
        self.falla('«milicia»: el rasgo «alas» no tiene cerradura',
                   lambda datos: datos['marte']['castas'][0]['traits'].append('alas'))

    def test_needs_que_no_es_un_oficio(self):
        self.falla('«horda»: «cocina» no es un oficio',
                   lambda datos: datos['marte']['guarniciones'][0].update(needs='cocina'))
        self.falla('«guardia»: «cocina» no es un oficio',
                   lambda datos: datos['marte']['guardia'].update(needs='cocina'))

    def test_clave_repetida(self):
        self.falla('«milicia»: la key está repetida',
                   lambda datos: datos['marte']['castas'].append(datos['marte']['castas'][0]))
        self.falla('«horda»: la key está repetida',
                   lambda datos: datos['marte']['guarniciones'].append(datos['marte']['guarniciones'][0]))
        self.falla('«horda»: la key está repetida',
                   lambda datos: datos['marte']['guardia'].update(key='horda'))

    def test_cuerpo_que_no_existe(self):
        self.falla('el cuerpo «fobos» no existe',
                   lambda datos: datos.update(fobos=datos['ceniza']))

    def test_cuerpo_que_falta(self):
        self.falla('falta el cuerpo «ceniza»', lambda datos: datos.pop('ceniza'))

    def test_casta_de_otro_cuerpo(self):
        self.falla('«escarcha»: la casta «milicia» es de «marte»',
                   lambda datos: datos['ceniza']['guarniciones'][0]['waves'][0].append('milicia'))
        self.falla('«milicia»: esa casta ya es de «marte»',
                   lambda datos: datos['ceniza']['castas'].append(datos['marte']['castas'][0]))

    def test_respuesta_a_un_umbral_que_el_cuerpo_no_tiene(self):
        self.falla('«primeras_plantas» no es un umbral',
                   lambda datos: datos['ceniza'].update(respuesta=datos['marte']['respuesta']))

    def test_campo_que_falta(self):
        self.falla('«horda»: falta el campo: min_ring',
                   lambda datos: datos['marte']['guarniciones'][0].pop('min_ring'))


def celda(anillo, guarnicion, cuerpo='marte', semilla=None):
    """Una celda de ese anillo a la que le toca esa guarnición en el sorteo.

    Con `semilla`, además sin guardia: en una celda que esconde algo manda la Guardia y no el
    sorteo, y la semilla cambia con la partida que cree cada test.
    """
    lado = range(-anillo, anillo + 1)
    for x, y in [(anillo, y) for y in lado] + [(x, y) for x in lado for y in lado]:
        if terrain.cell_ring(x, y) != anillo:
            continue
        if semilla is not None and terrain.is_guarded(x, y, semilla):
            continue
        if bichos.pick_roster(x, y, anillo, cuerpo=cuerpo)['key'] == guarnicion:
            return x, y
    raise AssertionError(f'No hay ninguna «{guarnicion}» en el anillo {anillo}')


class RespuestaTests(SimpleTestCase):
    """Los bichos responden a las primeras plantas: retroceden cerca y mutan lejos."""

    def guarniciones(self, anillo, **kwargs):
        return [bichos.pick_roster(x, y, anillo, **kwargs)['key'] for x, y in CELDAS]

    def test_sin_el_umbral_no_cambia_nada(self):
        for ring, esperadas in MUESTRA.items():
            with self.subTest(ring=ring):
                self.assertEqual(self.guarniciones(ring, con_plantas=False), esperadas.split())

    def test_cerca_se_suaviza(self):
        for anillo, antes, despues in ((3, 'avanzada', 'horda'), (5, 'enjambre', 'avanzada')):
            x, y = celda(anillo, antes)
            self.assertEqual(
                bichos.pick_roster(x, y, anillo, con_plantas=True)['key'], despues)

    def test_lejos_muta_y_pide_su_fase(self):
        for anillo, antes, despues, fase in (
                (7, 'falange', 'coraza', 'brecha'), (9, 'zapa', 'velo', 'prospeccion'),
                (12, 'ariete', 'prole', 'consolidacion')):
            with self.subTest(antes):
                x, y = celda(anillo, antes)
                self.assertEqual(
                    bichos.pick_roster(x, y, anillo, con_plantas=True)['key'], despues)
                self.assertNotIn(fase, [f['key'] for f in operations.phases_for(x, y)])
                self.assertIn(
                    fase, [f['key'] for f in operations.phases_for(x, y, con_plantas=True)])

    def test_la_guardia_no_cambia(self):
        for ring in MUESTRA:
            self.assertEqual(
                set(self.guarniciones(ring, guarded=True, con_plantas=True)), {'guardia'})

    def test_ninguna_mutacion_pide_una_llave_enterrada_mas_lejos(self):
        chasis = {'velo': 'zumbador', 'coraza': 'mortero', 'prole': 'rodillo'}
        bandas = {banda[2]: banda[1] for banda in settings.GAME_CACHE_BANDS}
        por_clave = {roster['key']: roster for roster in MARTE.guarniciones}
        for antes, despues in MARTE.respuesta['lejos'].items():
            desde = max(por_clave[antes]['min_ring'], MARTE.respuesta['anillo_cercano'] + 1)
            with self.subTest(antes):
                self.assertLessEqual(bandas[chasis[despues]], desde)

    def test_solo_responden_con_el_umbral_cruzado(self):
        estado = SimpleNamespace(cuerpo=planeta.MARTE, **planeta.iniciales())
        self.assertFalse(bichos.han_respondido(None))
        self.assertFalse(bichos.han_respondido(estado))
        estado.temperatura, estado.agua = Decimal('-46'), Decimal('14')
        self.assertTrue(bichos.han_respondido(estado))


class ApiPorCuerpoTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='luna', password='bichos123')
        self.player = Player.objects.create(user=user, active=True)
        self.api = APIClient()
        self.api.force_authenticate(user)

    def mirar(self, cuerpo):
        self.player.mirando = cuerpo
        self.player.save()

    def test_config_da_las_guarniciones_del_cuerpo_que_se_mira(self):
        for cuerpo in ('marte', 'ceniza'):
            with self.subTest(cuerpo):
                self.mirar(cuerpo)
                conquista = self.api.get('/api/marsform/config/').json()['conquest']
                self.assertEqual(
                    [r['key'] for r in conquista['rosters']],
                    [r['key'] for r in bichos.CUERPOS[cuerpo].guarniciones])
                self.assertEqual(conquista['response'], bichos.CUERPOS[cuerpo].respuesta)

    def test_el_informe_y_la_obra_usan_el_cuerpo_de_la_celda(self):
        self.mirar('ceniza')
        x, y = celda(7, 'banquisa', 'ceniza', self.player.map_seed)
        parcel = Parcel.objects.create(planeta=Planeta.de(self.player), x=x, y=y)
        informe = serialize_briefing(parcel, self.player)
        self.assertEqual(informe['guarnicion']['key'], 'banquisa')
        obra = Operation.objects.create(player=self.player, parcel=parcel, defence=Decimal('100'))
        self.assertEqual(
            obra.needs(), operations.requirements(x, y, obra.guarded, cuerpo='ceniza'))


class ObraAbiertaTests(TestCase):

    def test_una_obra_abierta_antes_no_cambia(self):
        user = User.objects.create_user(username='bichos', password='bichos123')
        player = Player.objects.create(user=user)
        x, y = celda(7, 'falange', semilla=player.map_seed)
        parcel = Parcel.objects.create(planeta=Planeta.de(player), x=x, y=y)
        obra = Operation.objects.create(player=player, parcel=parcel, defence=Decimal('100'))
        mundo = Planeta.de(player)
        mundo.temperatura, mundo.agua = Decimal('-46'), Decimal('14')
        mundo.save()

        obra.refresh_from_db()
        self.assertNotIn('brecha', obra.needs())
        informe = serialize_briefing(parcel, player)
        self.assertEqual(informe['guarnicion']['key'], 'falange')

        obra.delete()
        informe = serialize_briefing(parcel, player)
        self.assertEqual(informe['guarnicion']['key'], 'coraza')
        self.assertIn('brecha', informe['work']['needs'])
