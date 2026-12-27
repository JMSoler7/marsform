"""El puerto: el edificio que se paga con reservas tras las primeras plantas."""
from decimal import Decimal

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from . import terrain
from .bootstrap import bootstrap_colony
from .models import BuildingBlueprint, Parcel, Planeta, Player
from .motor import economia, planeta, planos, reservas


class PrecioDelPuertoTests(SimpleTestCase):

    def test_pide_ampliar_el_almacen_y_cabe_con_una_nave_de_acopio(self):
        catalogo = planos.leer()
        coste = catalogo['puerto'].cost_at(0)
        base = reservas.CATALOGO['techo_base']

        self.assertEqual(set(coste), {economia.MONEY, *reservas.CLASES})
        for clase in reservas.CLASES:
            with self.subTest(clase=clase):
                self.assertGreater(coste[clase], base)
                self.assertLessEqual(coste[clase], base + catalogo['acopio'].sube_techo)


# La subvención entra sola en la cartera: parada, para comparar monedas al céntimo.
@override_settings(GAME_STIPEND_RATE=Decimal('0'))
class LevantarElPuertoTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='portuaria', password='portuaria123')
        self.player = Player.objects.create(user=user)
        bootstrap_colony(self.player)
        Player.objects.filter(pk=self.player.pk).update(money=50000)
        token = RefreshToken.for_user(user).access_token
        self.client.defaults['HTTP_AUTHORIZATION'] = f'Bearer {token}'
        ocupadas = set(self.player.parcels.values_list('x', 'y'))
        libres = [
            (x, y) for x in range(-6, 7) for y in range(-6, 7)
            if terrain.cell_ring(x, y) >= 1 and (x, y) not in ocupadas]
        # La cadena del tutorial en pie: sin ella las obras terminan al momento. El banco no da
        # nada, que sus monedas entran solas y aquí se compara al céntimo.
        BuildingBlueprint.objects.filter(key='banco').update(base_rate=0)
        for celda, key in zip(libres, ('solar', 'banco', 'piezas')):
            self.parcela(celda, key, 1)
        self.vacia, self.otra = self.parcela(libres[3]), self.parcela(libres[4])
        self.coste = planos.leer()['puerto'].cost_at(0)
        self.con_plantas()
        self.dar(**{clase: self.coste[clase] for clase in reservas.CLASES})

    def parcela(self, celda, key=None, level=0):
        return Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=celda[0], y=celda[1], level=level,
            blueprint=key and BuildingBlueprint.objects.get(key=key))

    def dar(self, **cantidades):
        Planeta.de(self.player)
        Planeta.objects.filter(partida=self.player).update(**cantidades)

    def con_plantas(self, si=True):
        minimos = planeta.todos_los_umbrales()['primeras_plantas']['minimos']
        self.dar(**(minimos if si else dict.fromkeys(minimos, Decimal('-60'))))

    def hay(self):
        mundo = Planeta.de(self.player)
        self.player.refresh_from_db()
        return (self.player.money, *(getattr(mundo, clase) for clase in reservas.CLASES))

    def levantar(self, parcela):
        return self.client.post(
            '/api/marsform/parcels/build/',
            data={'x': parcela.x, 'y': parcela.y, 'blueprint': 'puerto'},
            content_type='application/json')

    def rechazado(self, parcela, frase):
        antes = self.hay()
        respuesta = self.levantar(parcela)
        self.assertEqual(respuesta.status_code, 400, respuesta.content)
        self.assertEqual(respuesta.json()['error'], frase)
        self.assertEqual(self.hay(), antes)

    def test_sin_las_primeras_plantas_se_rechaza(self):
        self.con_plantas(False)
        self.rechazado(self.vacia, 'Necesita primeras plantas')

    def test_sin_reservas_suficientes_se_rechaza(self):
        self.dar(hielo=self.coste['hielo'] - 1)
        self.rechazado(self.vacia, 'Te faltan 1 t de hielo')

    def test_al_construirlo_se_descuentan_las_reservas_y_la_obra_es_de_horas(self):
        antes = timezone.now()

        respuesta = self.levantar(self.vacia)

        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        self.assertEqual(self.hay(), (50000 - self.coste['money'], 0, 0, 0))
        self.vacia.refresh_from_db()
        self.assertGreaterEqual((self.vacia.ready_at - antes).total_seconds(), 3 * 3600)

    def test_el_segundo_se_rechaza_aunque_el_primero_siga_en_obra(self):
        self.assertEqual(self.levantar(self.vacia).status_code, 200)
        self.dar(**{clase: self.coste[clase] for clase in reservas.CLASES})
        frase = 'Este planeta ya tiene un puerto: solo cabe uno'

        self.rechazado(self.otra, frase)

        Parcel.objects.filter(pk=self.vacia.pk).update(level=1, pending_level=0, ready_at=None)
        self.rechazado(self.otra, frase)
