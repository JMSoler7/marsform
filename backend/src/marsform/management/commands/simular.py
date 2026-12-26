"""Partidas simuladas sobre el motor, en la terminal.

    manage.py simular --semilla 7 --radio 8            # una partida, hito a hito
    manage.py simular --partidas 100 --radio 8         # cien semillas, resumidas
    manage.py simular --partidas 100 --radio 8 --json  # lo mismo, para comparar
    manage.py simular --partidas 100 --radio 8 --cada 8  # un jugador que vuelve cada 8 horas
    manage.py simular --radio 8 --dias 28              # sin acabar antes del día 28
    manage.py simular --ritmo --partidas 20            # las esperas del que juega seguido
    manage.py simular --ritmo --semilla 1              # y una partida, espera a espera
"""
import json
import math

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from marsform import ritmo, simulador
from marsform.motor import planeta


class Command(BaseCommand):
    help = ('Juega partidas en memoria y dice cuándo se alcanza cada anillo, chasis y umbral del '
            'planeta, cuánto rato se pasa sin decisiones y cuántas se atascan.')

    def add_arguments(self, parser):
        parser.add_argument('--semilla', type=int, default=1,
                            help='La semilla del mapa o, con --partidas, la primera.')
        parser.add_argument('--partidas', type=int,
                            help='Jugar tantas semillas seguidas y resumirlas.')
        parser.add_argument('--radio', type=int, default=settings.GAME_WORLD_RADIUS,
                            help='El radio del sector.')
        parser.add_argument('--cada', type=float, metavar='HORAS',
                            help='El jugador solo actúa cada tantas horas. Sin esto, está '
                                 'conectado todo el rato.')
        parser.add_argument('--dias', type=float,
                            help='La partida no acaba antes de este día, aunque el mapa ya esté '
                                 'entero: para ver los umbrales que tardan semanas.')
        parser.add_argument('--ritmo', action='store_true',
                            help='Medir las esperas del jugador conectado (ver `docs/ritmo.md`).')
        parser.add_argument('--json', action='store_true', help='El resumen, en JSON.')

    def handle(self, *args, **options):
        radio, partidas, semilla = options['radio'], options['partidas'], options['semilla']
        if not 1 <= radio <= settings.GAME_WORLD_RADIUS:
            raise CommandError(f'El radio va de 1 a {settings.GAME_WORLD_RADIUS}.')
        if partidas is not None and partidas < 1:
            raise CommandError('Hace falta al menos una partida.')
        cada = options['cada']
        if cada is not None and not (math.isfinite(cada) and cada * 3600 >= 1):
            raise CommandError('Entre sesiones tiene que pasar al menos un segundo.')

        dias = options['dias']
        if dias is not None and not (math.isfinite(dias) and 0 < dias <= 365):
            raise CommandError('Los días van de más de 0 a 365.')

        if options['ritmo']:
            if cada is not None or dias is not None:
                raise CommandError('--ritmo es del jugador conectado: sin --cada ni --dias.')
            self._ritmo(semilla, partidas, radio, options['json'])
            return

        if partidas is None and not options['json']:
            self._una(simulador.simular(semilla, radio, cada, dias))
            return

        resumen = simulador.resumir([
            simulador.simular(s, radio, cada, dias)
            for s in range(semilla, semilla + (partidas or 1))])
        if options['json']:
            self.stdout.write(json.dumps(resumen, indent=2, ensure_ascii=False))
        else:
            self._muchas(resumen)

    def _ritmo(self, semilla, partidas, radio, en_json):
        jugadas = ritmo.jugar(range(semilla, semilla + (partidas or 1)), radio)
        resumen = ritmo.resumir(jugadas)
        if en_json:
            self.stdout.write(json.dumps(resumen, indent=2, ensure_ascii=False))
            return
        self.stdout.write(ritmo.texto(resumen))
        if partidas is None:
            for lectura, nombre in ritmo.LECTURAS.items():
                self.stdout.write(f'\n### {nombre}: esperas largas\n')
                self.stdout.write(ritmo.detalle(jugadas[0], lectura))

    def _una(self, partida):
        self.stdout.write(self.style.MIGRATE_HEADING(
            f'\nUna partida: semilla {partida.semilla}, radio {partida.radio}'))
        hitos = [(s, f'anillo {anillo}') for anillo, s in partida.anillos.items()]
        hitos += [(s, f'chasis {clave}') for clave, s in partida.chasis.items()]
        hitos += [(s, self._umbral(clave)) for clave, s in partida.umbrales.items()]
        dias = {self._umbral(clave) for clave in partida.umbrales}
        if partida.puerto is not None:
            hitos.append((partida.puerto, 'puerto'))
            dias.add('puerto')
        for segundos, nombre in sorted(hitos):
            # Los umbrales y el Puerto, además, en días contados desde el aterrizaje (el primero es el 0).
            dia = f'  (día {segundos / 86400:.1f})' if nombre in dias else ''
            self.stdout.write(f'  {nombre:<20} {segundos / 3600:8.2f} h{dia}')
        if partida.completada:
            # Con `--dias` la partida sigue después, y la hora final ya no es la del mapa entero.
            entero = max(partida.anillos.values())
            self.stdout.write(
                f'  {"el mapa entero":<20} {entero / 3600:8.2f} h  '
                f'({partida.celdas} celdas)')
        else:
            self.stdout.write(self.style.WARNING(
                f'  atascada en el anillo {partida.anillo_atascado} con {partida.celdas} celdas '
                f'a las {partida.segundos / 3600:.2f} h'))
        for umbral in planeta.CUERPOS[planeta.MARTE]['umbrales']:
            if umbral['key'] not in partida.umbrales:
                self.stdout.write(f'  {self._umbral(umbral["key"]):<20} sin alcanzar')
        if partida.puerto is None:
            self.stdout.write(f'  {"puerto":<20} sin terminar')
        for anillo, tramo in partida.tramos.items():
            if partida.cada is None:
                decisiones = f'sin decisiones, {tramo.sin_decisiones / 3600:.2f} h seguidas'
            else:
                decisiones = (f'sin nada que decidir, {tramo.sesiones_sin_decision} de '
                              f'{tramo.sesiones} sesiones')
            self.stdout.write(
                f'  tramo del anillo {anillo}: {tramo.segundos / 3600:.2f} h; sin tomar celda, '
                f'{tramo.sin_celda / 3600:.2f} h seguidas; {decisiones}')
        for horas in simulador.MARCAS_RESERVAS:
            if horas in partida.reservas:
                cantidades = ', '.join(
                    f'{clase} {cantidad:.0f}' for clase, cantidad in partida.reservas[horas].items())
            else:
                cantidades = 'sin llegar'
            self.stdout.write(f'  {f"reservas a las {horas} h":<22} {cantidades}')
        primero = ('no llega nadie' if partida.primer_colono is None
                   else f'el primero a las {partida.primer_colono / 3600:.2f} h')
        self.stdout.write(f'  colonos: {partida.colonos} al final; {primero}')
        self.stdout.write(
            f'  explorador: {partida.exploraciones} salidas, '
            f'{partida.segundos_reconociendo / 3600:.2f} h fuera; '
            f'{partida.segundos_solo_explorando / 3600:.2f} h sin ninguna obra abierta')
        if partida.cada is not None:
            porcentaje = 100 * partida.sesiones_sin_decision / partida.sesiones
            self.stdout.write(
                f'  sesiones: {partida.sesiones}, una cada {partida.cada:g} h; '
                f'sin nada que decidir al llegar, el {porcentaje:.1f} %')
            self.stdout.write(
                f'  monedas perdidas: {partida.perdido_silos:.0f} por silos llenos y '
                f'{partida.perdido_subvencion:.0f} por la subvención llena')
            primera = (
                'nunca se llena ninguno' if partida.primer_almacen_lleno is None
                else f'el primero se llena a las {partida.primer_almacen_lleno / 3600:.2f} h')
            self.stdout.write(
                f'  almacenes: sesiones con alguno lleno al llegar, '
                f'{partida.sesiones_almacen_lleno}; {primera}')
            return
        porcentaje = 100 * partida.sin_decisiones / partida.segundos if partida.segundos else 0
        self.stdout.write(
            f'  sin decisiones: el {porcentaje:.1f} % del tiempo; '
            f'el tramo más largo, {partida.tramo_sin_decisiones / 3600:.2f} h')

    def _muchas(self, resumen):
        semillas = resumen['semillas']
        cuales = (f'1 partida: semilla {semillas[0]}' if len(semillas) == 1
                  else f'{len(semillas)} partidas: semillas {semillas[0]} a {semillas[-1]}')
        self.stdout.write(self.style.MIGRATE_HEADING(f'\n{cuales}, radio {resumen["radio"]}'))

        self._cabecera('horas hasta cada hito')
        for clave, cifras in resumen['umbrales'].items():
            self._fila(self._umbral(clave), cifras, resumen['partidas'])
        for clave, cifras in resumen['umbrales'].items():
            if cifras['partidas']:
                dias = {k: cifras[k] / 24 for k in ('mediana', 'minimo', 'maximo')}
                self._fila(
                    f'{self._umbral(clave)}, día', {**cifras, **dias}, resumen['partidas'])
        puerto = resumen['puerto']
        self._fila('puerto', puerto, resumen['partidas'])
        if puerto['partidas']:
            dias = {k: puerto[k] / 24 for k in ('mediana', 'minimo', 'maximo')}
            self._fila('puerto, día', {**puerto, **dias}, resumen['partidas'])
        for anillo, cifras in resumen['anillos'].items():
            self._fila(f'anillo {anillo}', cifras, resumen['partidas'])
        for clave, cifras in resumen['chasis'].items():
            self._fila(f'chasis {clave}', cifras, resumen['partidas'])

        for anillo, cifras in resumen['tramos'].items():
            self._cabecera(f'tramo del anillo {anillo}')
            for nombre, clave in (
                    ('horas que dura', 'horas'),
                    ('h sin tomar celda', 'horas_sin_tomar_celda'),
                    ('h sin decisiones', 'horas_sin_decisiones'),
                    ('sesiones', 'sesiones'),
                    ('sesiones sin decisiones', 'sesiones_sin_decisiones')):
                if clave in cifras:
                    self._fila(nombre, cifras[clave], resumen['partidas'])

        self._cabecera('reservas')
        for horas, clases in resumen['reservas'].items():
            for clase, cifras in clases.items():
                self._fila(f'{clase} a las {horas} h', cifras, resumen['partidas'])

        self._cabecera('población')
        for nombre, clave in (
                ('primer colono (h)', 'primer_colono_horas'),
                ('colonos al final', 'colonos_al_final')):
            self._fila(nombre, resumen['poblacion'][clave], resumen['partidas'])

        self._cabecera('obras de planeta')
        for nombre, clave in (('compradas', 'compradas'), ('monedas gastadas', 'monedas')):
            self._fila(nombre, resumen['obras_de_planeta'][clave], resumen['partidas'])

        self._cabecera('reconocer')
        for nombre, clave in (
                ('salidas', 'salidas'), ('horas de explorador', 'horas'),
                ('horas sin obra abierta', 'horas_solo_explorando')):
            self._fila(nombre, resumen['reconocer'][clave], resumen['partidas'])

        if 'sesiones' in resumen:
            self._cabecera(f'sesiones, una cada {resumen["cada_horas"]:g} h')
            for nombre, clave in (
                    ('número', 'numero'),
                    ('% sin decisiones', 'porcentaje_sin_decisiones'),
                    ('perdido en silos', 'monedas_perdidas_silos'),
                    ('perdido en subvención', 'monedas_perdidas_subvencion'),
                    ('con almacén lleno', 'con_almacen_lleno'),
                    ('primer lleno (h)', 'primer_almacen_lleno_horas')):
                self._fila(nombre, resumen['sesiones'][clave], resumen['partidas'])
        else:
            self._cabecera('rato sin decisiones')
            rato = resumen['sin_decisiones']
            self._fila('tramo más largo (h)', rato['tramo_mas_largo_horas'], resumen['partidas'])
            self._fila('% del tiempo', rato['porcentaje_del_tiempo'], resumen['partidas'])

        atascadas = resumen['atascadas']
        self.stdout.write(f'\n  partidas atascadas: {atascadas["total"]}')
        for anillo, cuantas in atascadas['por_anillo'].items():
            self.stdout.write(self.style.WARNING(f'    en el anillo {anillo}: {cuantas}'))
        if atascadas['semillas']:
            self.stdout.write(f'    semillas: {", ".join(map(str, atascadas["semillas"]))}')

    def _umbral(self, clave):
        return next(
            u['name'] for u in planeta.CUERPOS[planeta.MARTE]['umbrales']
            if u['key'] == clave).lower()

    def _cabecera(self, titulo):
        self.stdout.write(f'\n  {titulo:<24} {"mediana":>9} {"mínimo":>9} {"máximo":>9}')

    def _fila(self, nombre, cifras, total):
        valores = ' '.join(
            f'{"—":>9}' if cifras[clave] is None else f'{cifras[clave]:9.2f}'
            for clave in ('mediana', 'minimo', 'maximo'))
        # Solo se dice de cuántas sale cuando no son todas.
        nota = f'  ({cifras["partidas"]} de {total})' if cifras['partidas'] < total else ''
        self.stdout.write(f'  {nombre:<24} {valores}{nota}')
