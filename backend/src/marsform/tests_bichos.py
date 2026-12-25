"""Las castas y las guarniciones en fichero de datos: ver `bichos.py`."""
import json
import tempfile
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace

from django.conf import settings
from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase

from . import bichos, catalogo, operations
from .models import Operation, Parcel, Planeta, Player
from .motor import planeta
from .serializers import serialize_briefing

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


class ValidacionTests(SimpleTestCase):

    def falla(self, mensaje, cambio):
        """Cargar el fichero con ese cambio falla diciendo `mensaje`."""
        datos = json.loads(bichos.FICHERO.read_text(encoding='utf-8'))
        cambio(datos)
        with tempfile.TemporaryDirectory() as temporal:
            ruta = Path(temporal) / bichos.FICHERO.name
            ruta.write_text(json.dumps(datos), encoding='utf-8')
            with self.assertRaisesMessage(catalogo.CatalogoError, mensaje):
                castes, rosters, guard, _ = bichos.cargar(ruta)
                bichos.comprobar_cerraduras(
                    castes, rosters + (guard,), operations.LOCKS, operations.TRADES)

    def test_casta_desconocida_en_una_oleada(self):
        self.falla('«horda»: la casta «fantasma» no existe',
                   lambda datos: datos['guarniciones'][0]['waves'][1].append('fantasma'))
        self.falla('«guardia»: la casta «fantasma» no existe',
                   lambda datos: datos['guardia']['waves'][2].append('fantasma'))

    def test_rasgo_sin_cerradura(self):
        self.falla('«milicia»: el rasgo «alas» no tiene cerradura',
                   lambda datos: datos['castas'][0]['traits'].append('alas'))

    def test_needs_que_no_es_un_oficio(self):
        self.falla('«horda»: «cocina» no es un oficio',
                   lambda datos: datos['guarniciones'][0].update(needs='cocina'))
        self.falla('«guardia»: «cocina» no es un oficio',
                   lambda datos: datos['guardia'].update(needs='cocina'))

    def test_clave_repetida(self):
        self.falla('«milicia»: la key está repetida',
                   lambda datos: datos['castas'].append(datos['castas'][0]))
        self.falla('«horda»: la key está repetida',
                   lambda datos: datos['guarniciones'].append(datos['guarniciones'][0]))
        self.falla('«horda»: la key está repetida',
                   lambda datos: datos['guardia'].update(key='horda'))

    def test_campo_que_falta(self):
        self.falla('«horda»: falta el campo: min_ring',
                   lambda datos: datos['guarniciones'][0].pop('min_ring'))


def celda(anillo, guarnicion):
    """Una celda de ese anillo a la que le toca esa guarnición en el sorteo."""
    for y in range(-anillo, anillo + 1):
        if bichos.pick_roster(anillo, y, anillo)['key'] == guarnicion:
            return anillo, y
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
        por_clave = {roster['key']: roster for roster in bichos.ROSTERS}
        for antes, despues in bichos.RESPUESTA['lejos'].items():
            desde = max(por_clave[antes]['min_ring'], bichos.RESPUESTA['anillo_cercano'] + 1)
            with self.subTest(antes):
                self.assertLessEqual(bandas[chasis[despues]], desde)

    def test_solo_responden_con_el_umbral_cruzado(self):
        estado = SimpleNamespace(cuerpo=planeta.MARTE, **planeta.iniciales())
        self.assertFalse(bichos.han_respondido(None))
        self.assertFalse(bichos.han_respondido(estado))
        estado.temperatura, estado.agua = Decimal('-46'), Decimal('14')
        self.assertTrue(bichos.han_respondido(estado))


class ObraAbiertaTests(TestCase):

    def test_una_obra_abierta_antes_no_cambia(self):
        user = User.objects.create_user(username='bichos', password='bichos123')
        player = Player.objects.create(user=user)
        x, y = celda(7, 'falange')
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
