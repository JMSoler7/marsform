"""Cada partida guarda con qué se entró: los módulos de las máquinas y las barras del tirador (#843)."""
from decimal import Decimal

from django.test import override_settings

from .models import (
    BuildingBlueprint, ConquistaAutomata, ConquistaJugada, Incursion, IncursionAutomata, Parcel,
    Planeta, Player, Saqueo, SaqueoAutomata, Soldier,
)
from .tests_incursion import API, ApiBase


@override_settings(GAME_NIEBLA=True)
class ConQueSeEntraTests(ApiBase):

    def setUp(self):
        super().setUp()
        self.tripode = Soldier.objects.get(parcel__owner=self.player)
        parcel = Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=4, y=4,
            blueprint=BuildingBlueprint.objects.get(key='cryo'), level=1)
        self.nevera = Soldier.objects.create(parcel=parcel)

    def post(self, ruta, **datos):
        return self.client.post(API + ruta, datos, content_type='application/json')

    def equipar(self):
        Soldier.objects.filter(pk=self.tripode.pk).update(modulos={'blindaje': 2, 'municion': 1})
        Player.objects.filter(pk=self.player.pk).update(tirador={'dano': 3})

    def mejorar(self):
        """Montar un módulo en cada máquina y comprar una mejora, por donde lo hace el jugador."""
        Player.objects.filter(pk=self.player.pk).update(
            money=Decimal('1000000'), modulos_guardados=[
                {'chasis': 'raso', 'modulo': 'blindaje', 'niveles': 1},
                {'chasis': 'cryo', 'modulo': 'blindaje', 'niveles': 1}])
        for soldier in (self.tripode, self.nevera):
            response = self.post('maquinas/montar/', indice=0, soldier=soldier.pk)
            self.assertEqual(response.status_code, 200, response.content)
        response = self.post('tirador/mejorar/', barra='dano')
        self.assertEqual(response.status_code, 200, response.content)

    def comprueba(self, partidas, automatas, empezar):
        """`empezar` abre una partida con las dos máquinas. Lo guardado no cambia después."""
        self.equipar()
        empezar()

        def guardado():
            return (partidas.objects.get().tirador,
                    {one.soldier_id: one.modulos for one in automatas.objects.all()})

        esperado = (
            {'dano': 3},
            # La Nevera no llevaba nada: se sabe, y no es lo mismo que no saberlo.
            {self.tripode.pk: {'blindaje': 2, 'municion': 1}, self.nevera.pk: {}})
        self.assertEqual(guardado(), esperado)
        self.mejorar()
        self.assertEqual(guardado(), esperado)

    def test_conquista(self):
        def empezar():
            # Una celda pegada a la colonia y fuera de la niebla.
            celda = self.jugador()['celdas_libres'][0]
            response = self.post(
                'conquista/empezar/', x=celda['x'], y=celda['y'], escuadra=['raso', 'cryo'])
            self.assertEqual(response.status_code, 201, response.content)

        self.comprueba(ConquistaJugada, ConquistaAutomata, empezar)
        self.assertEqual(ConquistaJugada.objects.get().dificultad['tipo'], 'muralla')

    def test_incursion(self):
        def empezar():
            nido = self.nidos()[0]
            response = self.post(
                'incursion/empezar/', x=nido['x'], y=nido['y'],
                escolta=[self.tripode.pk, self.nevera.pk])
            self.assertEqual(response.status_code, 201, response.content)

        self.comprueba(Incursion, IncursionAutomata, empezar)

    def test_saqueo(self):
        def empezar():
            response = self.post('saqueo/empezar/', destino=0, escolta=[self.nevera.pk])
            self.assertEqual(response.status_code, 201, response.content)

        self.comprueba(Saqueo, SaqueoAutomata, empezar)

    def test_sin_mejoras_se_guarda_que_no_llevaba_nada(self):
        response = self.post('saqueo/empezar/', destino=0, escolta=[])
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(Saqueo.objects.get().tirador, {})
        self.assertEqual(SaqueoAutomata.objects.get().modulos, {})
