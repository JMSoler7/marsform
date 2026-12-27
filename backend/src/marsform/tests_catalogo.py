"""El catálogo en ficheros de datos: ver `catalogo/__init__.py`."""
import json
import shutil
import tempfile
from decimal import Decimal
from io import StringIO
from pathlib import Path
from unittest import mock

from django.apps import apps
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from . import catalogo
from .apps import cargar_tras_migrar
from .models import BuildingBlueprint, Familia, Parcel, Player, SoldierType
from .motor import planos
from .serializers import serialize_blueprint, serialize_parcel


def foto():
    return (list(SoldierType.objects.order_by('pk').values()),
            list(BuildingBlueprint.objects.order_by('pk').values()))


class CatalogoTests(TestCase):

    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.directorio = Path(temporal.name)
        for nombre in (catalogo.CHASIS, catalogo.EDIFICIOS):
            shutil.copy(catalogo.DIRECTORIO / nombre, self.directorio / nombre)

    def editar(self, nombre, cambio):
        ruta = self.directorio / nombre
        filas = json.loads(ruta.read_text(encoding='utf-8'))
        cambio({fila['key']: fila for fila in filas}, filas)
        ruta.write_text(json.dumps(filas), encoding='utf-8')

    def falla(self, mensaje):
        """La carga falla diciendo `mensaje` y no deja nada a medias."""
        antes = foto()
        with self.assertRaisesMessage(catalogo.CatalogoError, mensaje):
            catalogo.cargar(self.directorio)
        self.assertEqual(foto(), antes)

    def test_cargar_dos_veces_no_cambia_nada(self):
        catalogo.cargar()
        antes = foto()
        call_command('cargar_catalogo', stdout=StringIO())
        self.assertEqual(foto(), antes)

    def test_un_edificio_nuevo_entra_sin_migracion(self):
        def cambio(por_key, filas):
            filas.append({**por_key['solar'], 'key': 'eolica', 'name': 'Aerogenerador'})

        self.editar(catalogo.EDIFICIOS, cambio)
        catalogo.cargar(self.directorio)
        self.assertEqual(BuildingBlueprint.objects.get(key='eolica').name, 'Aerogenerador')

    def test_el_fichero_manda_y_no_se_borra_lo_que_no_esta(self):
        BuildingBlueprint.objects.filter(key='solar').update(name='Otra cosa')
        self.editar(catalogo.EDIFICIOS,
                    lambda por_key, filas: filas.remove(por_key['banco']))
        catalogo.cargar(self.directorio)
        self.assertEqual(BuildingBlueprint.objects.get(key='solar').name, 'Placa solar')
        self.assertTrue(BuildingBlueprint.objects.filter(key='banco').exists())

    def test_el_edificio_de_los_bancos_no_se_llama_almacen(self):
        # «Almacén» es lo que guarda reservas (diseño §5). Sobre una base con el nombre viejo,
        # cargar el catálogo lo cambia sin migración.
        BuildingBlueprint.objects.filter(key='almacen').update(name='Almacén')
        catalogo.cargar()
        self.assertEqual(BuildingBlueprint.objects.get(key='almacen').name, 'Silo de banco')
        self.assertFalse(BuildingBlueprint.objects.filter(name='Almacén').exists())

    def test_referencia_a_un_chasis_que_no_existe(self):
        # El chasis cambia antes de llegar al error: tampoco eso puede quedarse.
        self.editar(catalogo.CHASIS,
                    lambda por_key, filas: por_key['raso'].update(name='Cuadrúpedo'))
        self.editar(catalogo.EDIFICIOS,
                    lambda por_key, filas: por_key['raso'].update(soldier_type='fantasma'))
        self.falla('edificios.json, «raso»: el chasis «fantasma» no existe')

    def test_dos_talleres_para_un_chasis(self):
        self.editar(catalogo.EDIFICIOS,
                    lambda por_key, filas: por_key['cryo'].update(soldier_type='raso'))
        self.falla('el chasis «raso» ya lo levanta «raso»')

    def test_campo_desconocido(self):
        self.editar(catalogo.CHASIS,
                    lambda por_key, filas: por_key['raso'].update(vida=10))
        self.falla('chasis.json, «raso»: campo desconocido: vida')

    def test_campo_que_falta(self):
        self.editar(catalogo.EDIFICIOS,
                    lambda por_key, filas: por_key['solar'].pop('base_rate'))
        self.falla('edificios.json, «solar»: falta el campo: base_rate')

    def test_familia_que_no_existe(self):
        self.editar(catalogo.EDIFICIOS,
                    lambda por_key, filas: por_key['solar'].update(familia='magia'))
        self.falla('edificios.json, «solar»: familia solo admite')

    def test_con_el_esquema_a_medias_no_se_carga(self):
        with mock.patch('marsform.apps.MigrationExecutor.migration_plan', return_value=['falta']), \
                mock.patch.object(catalogo, 'cargar') as cargar:
            cargar_tras_migrar(sender=apps.get_app_config('marsform'), using='default')
        cargar.assert_not_called()


class PlanosDelMotorTests(TestCase):

    def test_el_motor_y_el_modelo_dan_las_mismas_cifras(self):
        del_motor = planos.leer()
        del_modelo = BuildingBlueprint.objects.in_bulk(field_name='key')
        self.assertEqual(set(del_motor), set(del_modelo))
        for key, plano in del_motor.items():
            modelo = del_modelo[key]
            for campo in ('kind', 'produces', 'unique', 'footprint', 'max_level'):
                self.assertEqual(getattr(plano, campo), getattr(modelo, campo), (key, campo))
            for nivel in range(plano.max_level + 1):
                with self.subTest(plano=key, nivel=nivel):
                    for cifra in ('rate_at', 'capacity_at', 'upkeep_at', 'cost_at'):
                        self.assertEqual(
                            getattr(plano, cifra)(nivel), getattr(modelo, cifra)(nivel), cifra)
                    self.assertEqual(
                        plano.build_time(nivel, crecimiento=settings.GAME_BUILD_GROWTH),
                        modelo.build_time(nivel))


class DescripcionesTests(TestCase):

    def test_cada_descripcion_es_una_frase_de_seis_palabras_como_mucho(self):
        # Las cifras y sus unidades no cuentan.
        for edificio in BuildingBlueprint.objects.all():
            with self.subTest(edificio=edificio.key):
                palabras = [p for p in edificio.description.split()
                            if any(c.isalpha() for c in p) and p != 't']
                self.assertTrue(palabras)
                self.assertLessEqual(len(palabras), 6, edificio.description)


class FamiliasTests(TestCase):

    def test_todos_los_edificios_tienen_familia_y_la_ficha_la_manda(self):
        catalogo.cargar()
        edificios = BuildingBlueprint.objects.all()
        self.assertTrue(edificios)
        for edificio in edificios:
            with self.subTest(edificio=edificio.key):
                self.assertIn(edificio.familia, Familia.values)
                self.assertEqual(serialize_blueprint(edificio, factor=Decimal('1'))['familia'], edificio.familia)

    def test_la_parcela_manda_la_familia(self):
        # La usan el mapa y la ficha, también con los planos que el menú no trae.
        jugador = Player.objects.create(user=get_user_model().objects.create_user('mapa', password='x'))
        taller = BuildingBlueprint.objects.get(key='raso')
        parcela = Parcel.objects.create(x=1, y=1, owner=jugador, blueprint=taller, level=1)
        self.assertEqual(serialize_parcel(parcela, jugador)['familia'], 'maquinas')

    def test_el_menu_de_construccion_manda_la_familia(self):
        usuario = get_user_model().objects.create_user('colona', password='x')
        cliente = APIClient()
        cliente.force_authenticate(usuario)
        fichas = cliente.get(reverse('blueprints')).json()
        self.assertTrue(fichas)
        for ficha in fichas:
            with self.subTest(edificio=ficha['key']):
                self.assertIn(ficha['familia'], Familia.values)
