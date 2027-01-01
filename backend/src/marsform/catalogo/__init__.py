"""El catálogo de edificios y chasis: los ficheros JSON de esta carpeta y quien los carga.

**El fichero manda sobre la base.** Cada carga hace `update_or_create` por `key`, así que lo que
se haya cambiado a mano (en el admin, por ejemplo) en una fila del fichero se pierde. Lo que no
está en el fichero no se toca ni se borra.

Cada entrada lleva **todos** los campos del modelo, y `soldier_type` es la `key` del chasis. Un
campo que faltase se quedaría con lo que hubiera en cada base, y dos partidas con el mismo
fichero jugarían con cifras distintas. La excepción son los de `OPCIONALES`: si faltan, se cargan
con su valor de ahí, que es el mismo en todas las bases.

Se carga solo al acabar `migrate` (ver `apps.py`) y a mano con `manage.py cargar_catalogo`.
Ver `docs/diseno.md` §10.

Aquí está también `yacimientos.json`, las
clases de yacimiento y sus frecuencias, que lee `terrain.py` de la misma forma. Y `historia.json`,
el fragmento de la historia que revela cada hito de `HITOS`: se lee aquí, al importar, y tampoco va a
la base. Igual que `muralla.json`, las cifras de la conquista
jugada (`motor.muralla`).
"""
import json
from pathlib import Path

from django.core.exceptions import ValidationError
from django.db import DEFAULT_DB_ALIAS, DatabaseError, transaction

from ..motor import planeta

# Los modelos se importan dentro de `cargar`, que este módulo se lee antes de que estén.

DIRECTORIO = Path(__file__).resolve().parent
CHASIS = 'chasis.json'
EDIFICIOS = 'edificios.json'
# Los campos de un edificio que se pueden omitir, con lo que valen entonces.
OPCIONALES = {'extrae_por_hora': '0.00', 'sube_techo': '0.00'}
# Los hitos que revelan historia, con su nombre. Cuándo se alcanza cada uno lo dice
# `serializers.hitos_alcanzados`.
HITOS = {'primeros_colonos': 'Primeros colonos', 'puerto': 'Puerto'}


class CatalogoError(Exception):
    """El catálogo está mal escrito. El mensaje dice en qué fichero, qué entrada y por qué."""


def cargar(directorio=DIRECTORIO, using=DEFAULT_DB_ALIAS):
    """Lleva los dos ficheros a la base, entero o nada. Devuelve (chasis, edificios) cargados."""
    from ..models import BuildingBlueprint, Familia, SoldierType

    directorio = Path(directorio)
    chasis = _leer(directorio / CHASIS, SoldierType)
    edificios = [
        {**OPCIONALES, **fila}
        for fila in _leer(directorio / EDIFICIOS, BuildingBlueprint, opcionales=set(OPCIONALES))
    ]
    tipos = SoldierType.objects.db_manager(using)
    planos = BuildingBlueprint.objects.db_manager(using)

    with transaction.atomic(using=using):
        for fila in chasis:
            _guardar(tipos, fila, CHASIS)

        # Se sueltan antes de repartirlos: un chasis solo puede tener un taller, y sin esto pasarlo
        # de un edificio a otro chocaría a media carga.
        planos.filter(key__in=[fila['key'] for fila in edificios]).update(soldier_type=None)

        for fila in edificios:
            if fila['familia'] not in Familia.values:
                raise CatalogoError(
                    f'{EDIFICIOS}, «{fila["key"]}»: familia solo admite {", ".join(Familia.values)}')
            referencia = fila['soldier_type']
            if referencia is not None:
                donde = f'{EDIFICIOS}, «{fila["key"]}»'
                tipo = tipos.filter(key=referencia).first()
                if tipo is None:
                    raise CatalogoError(f'{donde}: el chasis «{referencia}» no existe')
                otro = planos.filter(soldier_type=tipo).first()
                if otro is not None:
                    raise CatalogoError(
                        f'{donde}: el chasis «{referencia}» ya lo levanta «{otro.key}»')
                fila = {**fila, 'soldier_type': tipo}
            _guardar(planos, fila, EDIFICIOS)

    return len(chasis), len(edificios)


def _leer(ruta, modelo, opcionales=frozenset()):
    """Las entradas de un fichero, con sus campos comprobados contra los del modelo."""
    campos = {campo.name for campo in modelo._meta.concrete_fields if not campo.primary_key}
    return comprobar_entradas(leer_json(ruta), campos, ruta.name, opcionales)


def leer_json(ruta):
    try:
        return json.loads(ruta.read_text(encoding='utf-8'))
    except (OSError, ValueError) as error:
        raise CatalogoError(f'No se puede leer {ruta}: {error}') from error


def leer_yacimientos(ruta=DIRECTORIO / 'yacimientos.json'):
    """Las clases de yacimiento, con su frecuencia en cada cuerpo, y hasta qué anillo se garantiza
    una de cada."""
    datos = leer_json(ruta)
    if not isinstance(datos, dict) or set(datos) != {'anillo_cercano', 'clases'}:
        raise CatalogoError(f'{ruta.name}: tiene que tener «anillo_cercano» y «clases»')
    clases = comprobar_entradas(datos['clases'], {'key', 'name', 'por_mil'}, ruta.name)
    anillo = datos['anillo_cercano']
    if type(anillo) is not int or anillo < 1:
        raise CatalogoError(f'{ruta.name}: «anillo_cercano» tiene que ser un entero desde 1')
    for clase in clases:
        por_mil = clase['por_mil']
        if not isinstance(por_mil, dict) or set(por_mil) != set(planeta.CUERPOS):
            raise CatalogoError(
                f'{ruta.name}: «por_mil» tiene que traer justo estos cuerpos: '
                f'{", ".join(planeta.CUERPOS)}')
        if not all(type(valor) is int and valor >= 0 for valor in por_mil.values()):
            raise CatalogoError(f'{ruta.name}: «por_mil» tiene que ser un entero desde 0')
    for cuerpo in planeta.CUERPOS:
        if sum(clase['por_mil'][cuerpo] for clase in clases) > 1000:
            raise CatalogoError(f'{ruta.name}: las frecuencias de {cuerpo} suman más de 1000 por mil')
    return datos


def leer_historia(ruta=DIRECTORIO / 'historia.json'):
    """El fragmento de cada uno de `HITOS`, `{key: {'titulo', 'texto'}}`."""
    filas = comprobar_entradas(leer_json(ruta), {'key', 'titulo', 'texto'}, ruta.name)
    for fila in filas:
        donde = f'{ruta.name}, «{fila["key"]}»'
        if fila['key'] not in HITOS:
            raise CatalogoError(f'{donde}: no es un hito; solo hay {", ".join(HITOS)}')
        for campo in ('titulo', 'texto'):
            if not isinstance(fila[campo], str) or not fila[campo].strip():
                raise CatalogoError(f'{donde}: «{campo}» no puede estar vacío')
    historia = {fila['key']: {'titulo': fila['titulo'], 'texto': fila['texto']} for fila in filas}
    if faltan := [key for key in HITOS if key not in historia]:
        raise CatalogoError(f'{ruta.name}: falta el fragmento de: {", ".join(faltan)}')
    return historia


def leer_muralla(ruta=DIRECTORIO / 'muralla.json'):
    """Las cifras de la conquista jugada. Ver `motor.muralla`."""
    datos = leer_json(ruta)
    secciones = {
        'formas_iniciales', 'dificultad', 'duracion', 'averia',
        'recarga_minima', 'brigada', 'automatas', 'tirador', 'escuadra', 'plagas',
        'modulos', 'tirador_mejoras'}
    if not isinstance(datos, dict) or set(datos) != secciones:
        raise CatalogoError(f'{ruta.name}: tiene que tener justo: {", ".join(sorted(secciones))}')
    if type(datos['escuadra']) is not int or datos['escuadra'] < 1:
        raise CatalogoError(f'{ruta.name}: «escuadra» es cuántos autómatas entran, desde 1')
    formas = datos['formas_iniciales']
    # Las alturas, como las guarda el servidor al perder (`motor.muralla.revisar`): si no, una
    # celda intacta dejaría de parecerlo.
    if (not isinstance(formas, list) or not 4 <= len(formas) <= 5
            or not all(isinstance(forma, list) and len(forma) == 7 for forma in formas)
            or not all(type(a) in (int, float) and (a == 1 or 0 <= a < 0.99) and round(a, 3) == a
                       for forma in formas for a in forma)
            or not all(sum(forma) / len(forma) < 0.5 for forma in formas)
            or len({tuple(forma) for forma in formas}) != len(formas)):
        raise CatalogoError(
            f'{ruta.name}: «formas_iniciales» son cuatro o cinco formas distintas de siete tramos, '
            'cada tramo cerrado (1) o de 0 a menos de 0.99, con tres decimales como mucho, y '
            'menos de la mitad de muro de media')
    tope = datos['tirador_mejoras'].get('gigante_a_pie')
    if type(tope) not in (int, float) or tope < 0:
        raise CatalogoError(f'{ruta.name}: «gigante_a_pie» es un número de 0 en adelante')
    averia = datos['averia']
    if (not isinstance(averia, dict) or set(averia) != {'base', 'por_anillo', 'max'}
            or not all(type(valor) is int for valor in averia.values())
            or not (0 < averia['base'] <= averia['max'] and averia['por_anillo'] >= 0)):
        raise CatalogoError(
            f'{ruta.name}: «averia» lleva «base», «por_anillo» y «max», enteros en segundos, '
            'con 0 < base <= max y por_anillo desde 0')
    construir = datos['brigada'].get('construir')
    if (not isinstance(construir, list) or not construir or not all(v > 0 for v in construir)
            or construir != sorted(construir, reverse=True)):
        raise CatalogoError(
            f'{ruta.name}: «brigada.construir» es una lista por anillos, de más a menos')
    cifras = {'dano', 'cadencia', 'calor', 'enfriado', 'vuelve', 'radio', 'gigante'}
    arma = datos['tirador']
    if (not isinstance(arma, dict) or set(arma) != cifras
            or not all(type(valor) in (int, float) and valor > 0 for valor in arma.values())
            or not (arma['calor'] <= 1 and arma['vuelve'] < 1 and arma['gigante'] <= 1)):
        raise CatalogoError(
            f'{ruta.name}: «tirador» lleva justo {", ".join(sorted(cifras))}, mayores que 0; '
            '«calor» y «gigante», hasta 1, y «vuelve», menos de 1')
    comprobar_entradas(
        datos['automatas'],
        {'key', 'fuerza', 'vida', 'dano', 'disparo', 'recarga', 'velocidad', 'construir', 'habilidad',
         'cadencia'},
        ruta.name, opcionales={'cadencia'})
    plagas = datos['plagas']
    if (not isinstance(plagas, dict) or set(plagas) != {'sin', 'castas', 'tipos'}
            or type(plagas['sin']) is not int or plagas['sin'] < 2):
        raise CatalogoError(
            f'{ruta.name}: «plagas» lleva «castas», «tipos» y «sin», un entero desde 2')
    for tipo in comprobar_entradas(
            plagas['tipos'], {'key', 'nombre', 'desde_anillo', 'partes', 'aviso'}, ruta.name):
        partes = tipo['partes']
        if not partes or not set(partes) <= set(plagas['castas']) or not 0 < sum(partes.values()) < 1:
            raise CatalogoError(
                f'{ruta.name}, «{tipo["key"]}»: «partes» reparte menos de 1 entre '
                f'{", ".join(sorted(plagas["castas"]))}')
    return datos


def leer_incursion(ruta=DIRECTORIO / 'incursion.json'):
    """Las cifras de las incursiones. Ver `motor.incursion`."""
    datos = leer_json(ruta)
    secciones = {'tuneles': {'base', 'cada_niveles', 'max'},
                 'premio': {'monedas', 'monedas_por_nivel', 'material', 'material_por_nivel'},
                 'duracion': {'minima', 'maxima', 'margen'}}
    if not isinstance(datos, dict) or set(datos) != set(secciones):
        raise CatalogoError(f'{ruta.name}: tiene que tener justo: {", ".join(sorted(secciones))}')
    for seccion, claves in secciones.items():
        valores = datos[seccion]
        if (not isinstance(valores, dict) or set(valores) != claves
                or not all(type(valor) is int and valor > 0 for valor in valores.values())):
            raise CatalogoError(
                f'{ruta.name}: «{seccion}» lleva justo {", ".join(sorted(claves))}, enteros '
                'mayores que 0')
    return datos


def leer_saqueo(ruta=DIRECTORIO / 'saqueo.json'):
    """Las cifras del saqueo. Ver `motor.saqueo`."""
    datos = leer_json(ruta)
    claves = {'vetas', 'pica', 'tipos', 'arriba', 'nivel', 'bichos',
              'monedas_con_material', 'material', 'tope_perforadoras', 'salva', 'pleno', 'duracion'}
    if not isinstance(datos, dict) or set(datos) != claves:
        raise CatalogoError(f'{ruta.name}: tiene que tener justo: {", ".join(sorted(claves))}')
    if len(datos['vetas']) != 6 or len(datos['pica']) != 6:
        raise CatalogoError(f'{ruta.name}: «vetas» y «pica» llevan una cifra por cada una de las 6')
    for key, tipo in datos['tipos'].items():
        if set(tipo) != {'nombre', 'lema', 'paga'}:
            raise CatalogoError(f'{ruta.name}: «{key}» lleva justo lema, nombre y paga')
    return datos


def leer_pilones(ruta=DIRECTORIO / 'pilones.json'):
    """Las cifras de la conquista a pie, encerrando un nido con pilones. Ver `motor.pilones`."""
    datos = leer_json(ruta)
    secciones = {
        'mas_nidos', 'formas', 'niveles', 'lejos', 'brigada', 'reglas', 'pilon', 'respira',
        'duracion'}
    if not isinstance(datos, dict) or set(datos) != secciones:
        raise CatalogoError(f'{ruta.name}: tiene que tener justo: {", ".join(sorted(secciones))}')
    if type(datos['mas_nidos']) is not int or not 0 <= datos['mas_nidos'] <= 100:
        raise CatalogoError(f'{ruta.name}: «mas_nidos» va de 0 a 100')
    if datos['formas'] != [5, 4, 3]:
        raise CatalogoError(f'{ruta.name}: «formas» son los pilones de cada forma del mapa: 5, 4 y 3')
    niveles = comprobar_entradas(
        datos['niveles'],
        {'key', 'desde_anillo', 'pleno', 'ritmo', 'vida', 'dano', 'cosa', 'paciencia'}, ruta.name)
    desde = [nivel['desde_anillo'] for nivel in niveles]
    if not desde or desde[0] != 1 or desde != sorted(set(desde)):
        raise CatalogoError(f'{ruta.name}: «niveles» van por «desde_anillo», empezando en el 1')
    plenos = [nivel['pleno'] for nivel in niveles]
    if plenos != sorted(set(plenos)):
        raise CatalogoError(f'{ruta.name}: el «pleno» de cada nivel va después del anterior')
    _comprobar_lejos(datos['lejos'], ruta.name)
    return datos


def leer_oruga(ruta=DIRECTORIO / 'oruga.json'):
    """Las cifras de la conquista a pie, escoltando la oruga. Ver `motor.oruga`."""
    datos = leer_json(ruta)
    secciones = {'niveles', 'lejos', 'brigada', 'recorridos', 'reglas', 'descarga', 'duracion'}
    if not isinstance(datos, dict) or set(datos) != secciones:
        raise CatalogoError(f'{ruta.name}: tiene que tener justo: {", ".join(sorted(secciones))}')
    # Los dibuja `game/oruga/mapa.js`, en este orden.
    if not isinstance(datos['recorridos'], list) or len(datos['recorridos']) != 4:
        raise CatalogoError(f'{ruta.name}: «recorridos» son los nombres de los cuatro del mapa')
    niveles = comprobar_entradas(
        datos['niveles'],
        {'key', 'desde_anillo', 'pleno', 'ritmo', 'vida', 'dano', 'cosa', 'gigante'}, ruta.name)
    desde = [nivel['desde_anillo'] for nivel in niveles]
    if not desde or desde[0] != 1 or desde != sorted(set(desde)):
        raise CatalogoError(f'{ruta.name}: «niveles» van por «desde_anillo», empezando en el 1')
    plenos = [nivel['pleno'] for nivel in niveles]
    if plenos != sorted(set(plenos)):
        raise CatalogoError(f'{ruta.name}: el «pleno» de cada nivel va después del anterior')
    _comprobar_lejos(datos['lejos'], ruta.name)
    return datos


def _comprobar_lejos(lejos, fichero):
    """Cuánto más duras son las conquistas a pie lejos. Ver `motor.pilones.factor_de_lejos`."""
    if (not isinstance(lejos, dict) or set(lejos) != {'desde_anillo', 'paso', 'tope'}
            or type(lejos['desde_anillo']) is not int or lejos['desde_anillo'] < 1
            or not all(type(lejos[clave]) in (int, float) and 0 <= lejos[clave] < float('inf')
                       for clave in ('paso', 'tope'))):
        raise CatalogoError(
            f'{fichero}: «lejos» lleva justo desde_anillo (entero desde 1), paso y tope '
            '(números de 0 en adelante)')


def comprobar_entradas(filas, campos, fichero, opcionales=frozenset()):
    """Que sea una lista de objetos con justo esos campos y sin claves repetidas.

    Los `opcionales` son campos que pueden no estar.
    """
    if not isinstance(filas, list) or not all(isinstance(fila, dict) for fila in filas):
        raise CatalogoError(f'{fichero}: tiene que ser una lista de objetos')

    vistas = set()
    for numero, fila in enumerate(filas, start=1):
        key = fila.get('key')
        donde = f'{fichero}, «{key}»' if key else f'{fichero}, entrada {numero}'
        if desconocidos := set(fila) - campos:
            raise CatalogoError(f'{donde}: campo desconocido: {", ".join(sorted(desconocidos))}')
        if faltan := campos - set(fila) - opcionales:
            raise CatalogoError(f'{donde}: falta el campo: {", ".join(sorted(faltan))}')
        if key in vistas:
            raise CatalogoError(f'{donde}: la key está repetida')
        vistas.add(key)
    return filas


def _guardar(filas, fila, fichero):
    valores = dict(fila)
    key = valores.pop('key')
    try:
        filas.update_or_create(key=key, defaults=valores)
    except (TypeError, ValueError, ValidationError, DatabaseError) as error:
        raise CatalogoError(f'{fichero}, «{key}»: valor no válido: {error}') from error


# Al final, cuando ya está definido todo lo que usa: un fichero mal escrito no deja arrancar.
HISTORIA = leer_historia()
MURALLA = leer_muralla()
INCURSION = leer_incursion()
SAQUEO = leer_saqueo()
OBRAS = leer_json(DIRECTORIO / 'obras.json')
NOMBRES_DE_CHASIS = {one['key']: one['name'] for one in leer_json(DIRECTORIO / CHASIS)}
PILONES = leer_pilones()
ORUGA = leer_oruga()
