"""El motor: colonias montadas en memoria, sin base de datos (`SimpleTestCase`)."""
import ast
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

from django.conf import settings
from django.test import SimpleTestCase

from . import operations, support, terrain
from .models import BuildingKind, Resource
from .motor import construccion, economia, planos

AHORA = datetime(2027, 1, 1, tzinfo=timezone.utc)
UNA_HORA = AHORA + timedelta(hours=1)

SIN_ORIGEN = {'origin_power': Decimal('0'), 'origin_parts': Decimal('0')}


@dataclass
class Plano:
    """Un plano de prueba: las cifras no crecen con el nivel, que aquí no se prueba."""

    key: str
    produces: str = None
    rate: Decimal = Decimal('0')
    capacity: Decimal = Decimal('0')
    upkeep: dict = field(default_factory=dict)

    def rate_at(self, level):
        return self.rate

    def capacity_at(self, level):
        return self.capacity

    def upkeep_at(self, level):
        return self.upkeep


@dataclass
class Parcela:
    x: int
    y: int
    blueprint: Plano
    level: int = 1
    stored: Decimal = Decimal('0')
    target_x: int = None
    target_y: int = None
    aimed_at: datetime = None

    @property
    def blueprint_id(self):
        return self.blueprint.key


@dataclass
class ParcelaDeObra:
    x: int
    y: int
    blueprint: planos.Plano = None
    level: int = 0
    pending_level: int = 0
    ready_at: datetime = None
    obra_segundos: int = 0
    obra_coste: dict = None
    attached_to: object = None
    attached_to_id = None

    @property
    def blueprint_id(self):
        return self.blueprint and self.blueprint.key


@dataclass
class Colonia:
    money: Decimal = Decimal('0')
    stipend: Decimal = Decimal('0')
    last_tick_at: datetime = AHORA


PLACA = Plano('solar', produces='energy', rate=Decimal('2'))
TALLER = Plano('taller', upkeep={'energy': Decimal('1')})
DEPURADORA = Plano(support.PURIFIER, upkeep={'energy': Decimal('0.5')})
BANCO = Plano('banco', produces='money', rate=Decimal('0.2'))
BATERIA = Plano(support.BATTERY)


def avanzar(colonia, parcelas, ahora=UNA_HORA, stipend_rate=Decimal('0')):
    return economia.advance(colonia, parcelas, ahora, stipend_rate=stipend_rate)


class CaudalTests(SimpleTestCase):

    def test_la_depuradora_alivia_a_la_vecina_y_no_a_la_lejana(self):
        colonia = [
            Parcela(0, 0, PLACA),
            Parcela(1, 1, TALLER),
            Parcela(2, 2, DEPURADORA),
            Parcela(9, 9, TALLER),
        ]
        rates = economia.throughput(
            colonia, origin_power=Decimal('3'), origin_parts=Decimal('1'))
        self.assertEqual(rates['production'], {'energy': Decimal('5'), 'parts': Decimal('1')})
        # El vecino paga 0,8; el lejano, 1; y la depuradora, lo suyo entero.
        self.assertEqual(rates['consumption'], {'energy': Decimal('2.3')})

    def test_una_obra_se_cobra_antes_de_terminar(self):
        margen = economia.headroom(
            [Parcela(0, 0, PLACA)], pending=[{'energy': Decimal('0.5')}], **SIN_ORIGEN)
        self.assertEqual(margen['energy'], Decimal('1.5'))

    def test_desde_el_rojo_se_puede_salir_pero_no_hundirse(self):
        margen = economia.headroom([Parcela(0, 0, TALLER)], **SIN_ORIGEN)
        self.assertEqual(margen['energy'], Decimal('-1'))

        # Una placa mejora el margen aunque no llegue a sacarlo del rojo.
        self.assertEqual(
            economia.can_support(margen, {}, credit={'energy': Decimal('0.5')}), (True, {}))
        # Lo que no toca el recurso en rojo tampoco estorba.
        self.assertEqual(
            economia.can_support(margen, {}, credit={'parts': Decimal('1')}), (True, {}))
        # Y lo que lo empeora, no pasa.
        self.assertEqual(
            economia.can_support(margen, {'energy': Decimal('0.5')}),
            (False, {'energy': Decimal('1.5')}))

    def test_los_recursos_del_motor_son_los_del_modelo(self):
        self.assertEqual(
            {economia.MONEY, *economia.FLOWS}, {resource.value for resource in Resource})
        self.assertEqual(
            list(economia.FLOWS), [r.value for r in Resource if r != Resource.MONEY])


class RelojTests(SimpleTestCase):

    def test_el_banco_y_la_subvencion_van_a_la_cartera_sin_tope(self):
        banco = Parcela(0, 0, BANCO, stored=Decimal('30'))
        colonia = Colonia(stipend=Decimal('5'))
        self.assertEqual(avanzar(colonia, [banco], stipend_rate=Decimal('0.1')), ([banco], []))
        # Lo guardado (30 y 5) y una hora de cada uno (720 y 360).
        self.assertEqual(colonia.money, Decimal('1115'))
        self.assertEqual((banco.stored, colonia.stipend), (Decimal('0'), Decimal('0')))
        self.assertEqual(colonia.last_tick_at, UNA_HORA)

    def test_la_bateria_cobra_su_municion(self):
        bateria = Parcela(0, 0, BATERIA, target_x=1, target_y=1, aimed_at=AHORA)
        colonia = Colonia(money=Decimal('1000'))
        self.assertEqual(avanzar(colonia, [bateria]), ([], []))
        # Una hora de reloj, pero solo gasta los cinco minutos que tarda en llegar al tope.
        self.assertEqual(colonia.money, Decimal('1000') - support.BATTERY_AMMO)
        self.assertTrue(economia.firing(bateria))

    def test_la_bateria_al_tope_no_gasta_ni_calla(self):
        bateria = Parcela(0, 0, BATERIA, target_x=1, target_y=1, aimed_at=AHORA)
        colonia = Colonia(money=Decimal('1000'))
        # De un minuto en un minuto, el bombardeo entero cuesta lo mismo que de una vez.
        for minuto in range(1, 8):
            avanzar(colonia, [bateria], AHORA + timedelta(minutes=minuto))
        self.assertEqual(colonia.money, Decimal('1000') - support.BATTERY_AMMO)

        colonia.money = Decimal('0')
        self.assertEqual(avanzar(colonia, [bateria]), ([], []))
        self.assertTrue(economia.firing(bateria))

    def test_sin_dinero_la_bateria_calla(self):
        bateria = Parcela(0, 0, BATERIA, target_x=1, target_y=1, aimed_at=AHORA)
        colonia = Colonia(money=Decimal('10'))
        self.assertEqual(avanzar(colonia, [bateria]), ([], [bateria]))
        self.assertEqual(colonia.money, Decimal('0'))
        self.assertEqual(
            (bateria.target_x, bateria.target_y, bateria.aimed_at), (None, None, None))

    def test_el_silo_de_cargas_fabrica_hasta_su_tope(self):
        silo = Parcela(0, 0, Plano(support.MAGAZINE))
        avanzar(Colonia(), [silo])
        self.assertEqual(silo.stored, Decimal('0.25'))
        avanzar(Colonia(), [silo], AHORA + timedelta(days=2))
        self.assertEqual(silo.stored, Decimal(support.MAGAZINE_STOCK))

    def test_un_intervalo_demasiado_corto_se_aplaza(self):
        banco = Parcela(0, 0, BANCO)
        colonia = Colonia()
        self.assertEqual(
            avanzar(colonia, [banco], AHORA + timedelta(milliseconds=100)), ([], []))
        self.assertEqual(colonia.last_tick_at, AHORA)
        self.assertEqual(banco.stored, Decimal('0'))


class ObrasDeConstruccionTests(SimpleTestCase):
    """Levantar, subir, cancelar y acelerar, con los planos del catálogo."""

    PLANOS = planos.leer()

    def setUp(self):
        self.solar = self.PLANOS['solar']
        self.piezas = self.PLANOS['piezas']
        # Más celdas que las de la apertura, así que las obras no son instantáneas, y no tantas como
        # para que duren horas.
        self.celdas = settings.GAME_BUILD_SHORT_CELLS
        self.margen = economia.headroom(
            [], origin_power=Decimal('1'), origin_parts=Decimal('1'))

    def solar_en_pie(self, level=1):
        return ParcelaDeObra(0, 0, self.solar, level=level)

    def levantar(self, parcela, plano):
        construccion.levantar(
            parcela, plano, activas=[], celdas=self.celdas, now=AHORA, ajustes=settings)

    def segundos(self, plano, nivel):
        return plano.build_time(nivel, crecimiento=settings.GAME_BUILD_GROWTH)

    def test_levantar(self):
        parcela = ParcelaDeObra(0, 0)
        self.assertIsNone(construccion.puede_levantar(
            parcela, self.solar, activas=[], obras=[], sabe=True))
        precio = construccion.precio_de_levantar(
            self.solar, monedas=Decimal('120'), margen=self.margen)
        self.assertEqual(precio, construccion.Precio({'money': Decimal('120')}))

        self.levantar(parcela, self.solar)
        fin = AHORA + timedelta(seconds=self.segundos(self.solar, 0))
        self.assertEqual((parcela.level, parcela.pending_level, parcela.ready_at), (0, 1, fin))
        construccion.terminar(parcela)
        self.assertEqual((parcela.level, parcela.pending_level, parcela.ready_at), (1, 0, None))

    def test_subir(self):
        parcela = self.solar_en_pie()
        self.assertIsNone(construccion.puede_subir(parcela, activas=[parcela], obras=[]))
        precio = construccion.precio_de_subir(
            parcela, monedas=Decimal('1000'), margen=self.margen)
        self.assertEqual(precio.coste, self.solar.cost_at(1))

        construccion.subir(parcela, celdas=self.celdas, now=AHORA, ajustes=settings)
        # Sigue en su nivel mientras sube.
        self.assertEqual((parcela.level, parcela.pending_level), (1, 2))
        construccion.terminar(parcela)
        self.assertEqual(parcela.level, 2)

    def test_no_se_sube_por_encima_del_tope(self):
        parcela = self.solar_en_pie(level=self.solar.max_level)
        self.assertEqual(
            construccion.puede_subir(parcela, activas=[parcela], obras=[]).motivo,
            construccion.NIVEL_MAXIMO)

    def test_sin_dinero(self):
        self.assertEqual(
            construccion.precio_de_levantar(
                self.solar, monedas=Decimal('119'), margen=self.margen).motivo,
            construccion.SIN_DINERO)

    def test_sin_cuadrilla(self):
        ocupada = ParcelaDeObra(1, 0)
        self.levantar(ocupada, self.solar)
        en_pie = self.solar_en_pie()
        self.assertEqual(
            construccion.puede_levantar(
                ParcelaDeObra(2, 0), self.solar, activas=[en_pie], obras=[ocupada],
                sabe=True).motivo,
            construccion.SIN_CUADRILLA)
        self.assertEqual(
            construccion.puede_subir(en_pie, activas=[en_pie], obras=[ocupada]).motivo,
            construccion.SIN_CUADRILLA)
        # Una grúa es una cuadrilla más.
        grua = ParcelaDeObra(3, 0, self.PLANOS[support.CREW], level=1)
        self.assertIsNone(
            construccion.puede_subir(en_pie, activas=[en_pie, grua], obras=[ocupada]))

    def test_un_edificio_unico_cuenta_la_obra_a_medias(self):
        unico = replace(self.PLANOS[support.STORE], unique=True)
        obra = ParcelaDeObra(1, 0)
        self.levantar(obra, unico)
        self.assertEqual(
            construccion.puede_levantar(
                ParcelaDeObra(2, 0), unico, activas=[], obras=[obra], sabe=True).motivo,
            construccion.YA_HAY_UNO)

    def test_sin_caudal(self):
        margen = economia.headroom([], origin_power=Decimal('0'), origin_parts=Decimal('0'))
        rechazo = construccion.precio_de_levantar(
            self.piezas, monedas=Decimal('1000'), margen=margen)
        self.assertEqual(rechazo.motivo, construccion.SIN_CAUDAL)
        self.assertEqual(rechazo.faltas, self.piezas.upkeep_at(1))

        parcela = ParcelaDeObra(0, 0, self.piezas, level=1)
        rechazo = construccion.precio_de_subir(parcela, monedas=Decimal('1000'), margen=margen)
        self.assertEqual(rechazo.motivo, construccion.SIN_CAUDAL)
        self.assertEqual(
            rechazo.faltas,
            {'energy': self.piezas.upkeep_at(2)['energy'] - self.piezas.upkeep_at(1)['energy']})

    def test_cancelar_una_obra_nueva_deja_la_parcela_vacia(self):
        parcela = ParcelaDeObra(0, 0)
        self.levantar(parcela, self.solar)
        self.assertEqual(
            construccion.cancelar(parcela).recursos, {'money': Decimal('120')})
        self.assertEqual(
            (parcela.blueprint, parcela.pending_level, parcela.ready_at), (None, 0, None))
        self.assertEqual(construccion.cancelar(parcela).motivo, construccion.SIN_OBRA)

    def test_cancelar_una_subida_deja_el_edificio(self):
        parcela = self.solar_en_pie()
        construccion.subir(parcela, celdas=self.celdas, now=AHORA, ajustes=settings)
        self.assertEqual(construccion.cancelar(parcela).recursos, self.solar.cost_at(1))
        self.assertEqual((parcela.blueprint, parcela.level), (self.solar, 1))

    def test_acelerar(self):
        parcela = ParcelaDeObra(0, 0)
        self.levantar(parcela, self.solar)
        precio = Decimal('120') * settings.GAME_RUSH_FACTOR
        self.assertEqual(
            construccion.precio_de_acelerar(parcela, AHORA, ajustes=settings), precio)

        self.assertEqual(
            construccion.acelerar(
                parcela, monedas=precio - 1, now=AHORA, ajustes=settings).motivo,
            construccion.SIN_DINERO)
        self.assertTrue(construccion.en_marcha(parcela))

        self.assertEqual(
            construccion.acelerar(parcela, monedas=precio, now=AHORA, ajustes=settings),
            construccion.Precio({'money': precio}))
        self.assertEqual((parcela.level, parcela.ready_at), (1, None))

    def test_la_clase_de_los_talleres_es_la_del_modelo(self):
        self.assertEqual(construccion.TALLER_KIND, BuildingKind.SOLDIER.value)


class TiemposDeObraTests(SimpleTestCase):

    PLANOS = planos.leer()

    def segundos(self, plano, desde, *, celdas, anillo=1):
        return planos.tiempo_de_obra(
            plano, desde, anillo=anillo, celdas=celdas, ajustes=settings)

    def test_hasta_12_celdas_los_tiempos_de_siempre(self):
        for plano in self.PLANOS.values():
            for desde in range(plano.max_level):
                for celdas in (1, 12):
                    self.assertEqual(
                        self.segundos(plano, desde, celdas=celdas, anillo=5),
                        plano.build_time(desde, crecimiento=settings.GAME_BUILD_GROWTH))

    def test_con_13_o_mas_de_un_minuto_a_media_hora(self):
        for plano in self.PLANOS.values():
            for desde in range(plano.max_level):
                for anillo in range(1, settings.GAME_WORLD_RADIUS + 1):
                    segundos = self.segundos(plano, desde, celdas=13, anillo=anillo)
                    self.assertGreaterEqual(segundos, 60)
                    # Al levantar, nunca menos de lo que pide el plano (el puerto).
                    tope = max(30 * 60, plano.build_seconds) if desde == 0 else 30 * 60
                    self.assertLessEqual(segundos, tope)

    def test_lo_cercano_son_minutos_y_no_hay_salto_entre_anillos(self):
        taller = self.PLANOS['raso']
        por_anillo = [self.segundos(taller, 2, celdas=13, anillo=a) for a in range(1, 11)]
        self.assertLess(por_anillo[2], 5 * 60)
        for antes, despues in zip(por_anillo, por_anillo[1:]):
            self.assertLessEqual(despues, antes * 1.3)

    def test_crecen_con_el_nivel_y_con_el_anillo(self):
        taller = self.PLANOS['raso']
        por_nivel = [self.segundos(taller, desde, celdas=13, anillo=3) for desde in range(15)]
        por_anillo = [self.segundos(taller, 4, celdas=13, anillo=a) for a in range(1, 21)]
        for tiempos in (por_nivel, por_anillo):
            # Crecen sin parar hasta la media hora y ahí se quedan.
            antes_del_tope = [t for t in tiempos if t < 30 * 60]
            self.assertEqual(antes_del_tope, sorted(set(antes_del_tope)))
            self.assertEqual(tiempos, sorted(tiempos))

    def test_en_el_anillo_20_una_obra_de_nivel_alto_no_pasa_de_media_hora(self):
        taller = self.PLANOS['raso']
        self.assertEqual(self.segundos(taller, 14, celdas=13, anillo=20), 30 * 60)

    def test_en_el_anillo_20_conquistar_con_una_maquina_nv1_por_oficio_no_pasa_de_media_hora(self):
        for x, y in ((20, 0), (-20, 20), (7, -20)):
            trabajo = operations.trabajo_de_horas(x, y, terrain.cell_defence(x, y), 13)
            # Una máquina de nivel 1 rinde en su fase el factor del oficio.
            self.assertLessEqual(trabajo / settings.GAME_OPERATION_VERB_FACTOR, 30 * 60)

    def test_levantar_y_subir_usan_el_anillo_de_la_parcela(self):
        solar = self.PLANOS['solar']
        parcela = ParcelaDeObra(3, -2)
        construccion.levantar(
            parcela, solar, activas=[], celdas=13, now=AHORA, ajustes=settings)
        segundos = self.segundos(solar, 0, celdas=13, anillo=3)
        self.assertEqual(parcela.ready_at, AHORA + timedelta(seconds=segundos))
        construccion.terminar(parcela)

        construccion.subir(parcela, celdas=13, now=AHORA, ajustes=settings)
        segundos = self.segundos(solar, 1, celdas=13, anillo=3)
        self.assertEqual(parcela.ready_at, AHORA + timedelta(seconds=segundos))

    def test_acelerar_una_obra_cuesta_como_mucho_lo_de_siempre(self):
        solar = self.PLANOS['solar']
        parcela = ParcelaDeObra(1, 0)
        construccion.levantar(
            parcela, solar, activas=[], celdas=13, now=AHORA, ajustes=settings)
        entero = Decimal('120') * settings.GAME_RUSH_FACTOR
        self.assertEqual(
            construccion.precio_de_acelerar(parcela, AHORA, ajustes=settings), entero)
        mitad = AHORA + (parcela.ready_at - AHORA) / 2
        self.assertEqual(
            construccion.precio_de_acelerar(parcela, mitad, ajustes=settings), entero / 2)


class MotorPuroTests(SimpleTestCase):

    PROHIBIDOS = ('django.db', 'marsform.models')

    def importados(self, ruta, raiz):
        """Los nombres completos de lo que importa este fichero, con los relativos resueltos."""
        paquete = ['marsform', *ruta.relative_to(raiz).parts[:-1]]
        for nodo in ast.walk(ast.parse(ruta.read_text(encoding='utf-8'))):
            if isinstance(nodo, ast.Import):
                yield from (alias.name for alias in nodo.names)
            elif isinstance(nodo, ast.ImportFrom):
                base = paquete[:len(paquete) - nodo.level + 1] if nodo.level else []
                modulo = '.'.join(base + ([nodo.module] if nodo.module else []))
                yield modulo
                # `from django import db` y `from .. import models` importan un módulo.
                yield from (f'{modulo}.{alias.name}' for alias in nodo.names)

    def test_el_motor_no_toca_la_base_de_datos(self):
        """Ni directamente ni a través de los módulos de `marsform` que use."""
        raiz = Path(__file__).resolve().parent
        pendientes = sorted((raiz / 'motor').rglob('*.py'))
        self.assertTrue(pendientes)
        vistos = set()
        while pendientes:
            ruta = pendientes.pop()
            if ruta in vistos:
                continue
            vistos.add(ruta)
            for nombre in self.importados(ruta, raiz):
                for prohibido in self.PROHIBIDOS:
                    self.assertFalse(
                        nombre == prohibido or nombre.startswith(prohibido + '.'),
                        f'{ruta.name} importa {nombre}')
                partes = nombre.split('.')
                if partes[0] == 'marsform' and len(partes) > 1:
                    modulo = raiz.joinpath(*partes[1:]).with_suffix('.py')
                    if modulo.exists():
                        pendientes.append(modulo)
        self.assertIn(raiz / 'support.py', vistos)
        self.assertIn(raiz / 'motor' / 'toma.py', vistos)
