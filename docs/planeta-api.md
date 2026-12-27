# La API del planeta: lo que lee el visor 3D

El 3D no tiene estado propio: pinta la partida que lee de aquí (`diseno.md` §14). El código está en
`backend/src/marsform/visor.py`; quien cambie el formato cambia también este documento.

## La petición

```
GET /api/marsform/planeta/
Authorization: Bearer <token de acceso>
```

El token es el mismo de la web (`POST /api/auth/token/`, y `POST /api/auth/token/refresh/` cuando
caduca).
Sin él contesta `401`. Solo admite `GET`.

Devuelve **la partida que la cuenta está jugando**. Antes de contestar pone la colonia al día, como
las demás lecturas: las obras vencidas salen ya terminadas. Una colonia sin aterrizar no tiene celdas
conquistadas ni máquinas; aterrizar es cosa de la web (`/api/marsform/player/`).

## Quién la lee

El visor de `planeta/`, que se exporta con `planeta/scripts/exporta.sh` y se sirve con el juego en
`/planeta/` (`frontend/vite-planeta.js`). En el navegador usa el token que guarda la consola. Para
mirarlo sin navegador, `manage.py volcar_planeta usuario partida.json` escribe esta misma respuesta en
un fichero y `planeta/scripts/captura.sh` la pinta.

## Conectarse a un autómata

La consola abre `/planeta/?automata=<id>` con el botón «Conectarse» de cada autómata del parque (en el
móvil no sale: desde el móvil no se ve el 3D). El visor empieza en la celda `x`, `y` de la máquina con
ese `automata`, mirando a ella, con un rótulo con su `nombre` y si está en el taller o en una obra. Si
el identificador se repite, elige la que está en obra. Sin el parámetro, o si no hay tal máquina,
arranca como siempre. En `captura.sh` es `--automata=<id>`, y manda sobre `--vista`.

## Reconocer a pie

Con «Ayudar en una obra», lo único del visor que cambia la partida (`diseno.md` §13 y §14).

```
POST /api/marsform/planeta/reconocer/
Authorization: Bearer <token de acceso>
Content-Type: application/json

{"x": 0, "y": 3, "automata": 1}
```

`x`, `y` es la celda y `automata`, el de la máquina a la que se está conectado. Las condiciones son
las del explorador de la consola: la celda está en la niebla, es vecina de una conocida y no va nadie
hacia ella; y el autómata tiene una plaza libre. Si vale, contesta `201` con `{"segundos": 180}`, lo
que va a tardar (`GAME_SCOUT_FOOT_SECONDS`, provisional). Es una exploración como las demás: ocupa esa
plaza, la consola la enseña y la celda queda reconocida en la primera lectura después de la hora. Si
no vale, `400` con `{"error": "..."}`, una frase para el jugador. El servidor no sabe dónde está el
autómata dentro del 3D, así que la cercanía a la celda no se comprueba.

El visor la ofrece, con la tecla R o su botón, a 3 m o menos del borde de una celda `reconocible`, y
solo si está conectado a un autómata. Cuenta atrás con `segundos` y al acabar vuelve a leer la
partida.

## Ayudar en una obra

```
POST /api/marsform/planeta/ayudar/
Authorization: Bearer <token de acceso>
Content-Type: application/json

{"x": 0, "y": 3, "automata": 1}
```

`x`, `y` es la celda de la obra y `automata`, el de la máquina a la que se está conectado. Quita un
20 % del trabajo que queda (`GAME_HELP_SHARE`), **una vez por celda**: abandonar la obra y reabrirla
no da otra. No pasa del comienzo de una fase cuyo oficio no está en la brigada, así que puede quitar
menos; los contratiempos que caían en el trabajo quitado ya no ocurren. Vale si la obra está abierta,
el autómata es una de sus máquinas y no se ha ayudado ya. Contesta `200` con `{"quitado": 20}`, el
tanto por ciento de lo que quedaba que se ha quitado, redondeado. Si no vale, `400` con
`{"error": "..."}`, una frase para el jugador. Con la obra parada por una máquina que falta también es
`400`, y la ayuda no se gasta. Como al reconocer, la cercanía no se comprueba.

El visor la ofrece, con la tecla E o su botón, dentro de la celda o a 3 m o menos de su borde, si el
autómata conectado está en esa obra y la celda trae `ayuda`. Después vuelve a leer la partida.

## Forzar los parámetros

Para las capturas (y para asomarse a lo que viene), el visor admite
`/planeta/?parametros=temperatura:8,presion:20,agua:20,oxigeno:2`, o `--parametros=...` en
`captura.sh`. Lo que no se nombra sigue como en la partida, y los umbrales se vuelven a mirar con
`minimos`. Solo cambia el dibujo: al servidor no llega nada. `planeta/scripts/tira.sh` saca el mismo
sitio en cuatro momentos.

## Un ejemplo

Una partida recién creada. De las 1.681 celdas solo se enseñan cuatro (la última, en la niebla,
es una en la niebla):

```json
{
  "radio": 20,
  "marte": {"temperatura": "-60.0000", "presion": "0.6000", "oxigeno": "0.0000", "agua": "0.0000"},
  "umbrales": [],
  "minimos": {"agua_liquida": {"presion": "0.8"}, "primera_escarcha": {"presion": "1.5"}, "aire_denso": {"presion": "18"}},
  "personas": 11,
  "celdas": [
    {"x": -20, "y": -20, "estado": "reconocida", "dureza": "7441.8", "yacimiento": "minerales"},
    {"x": 0, "y": 0, "estado": "nucleo", "etapa": 1},
    {"x": 0, "y": 1, "estado": "conquistada", "dureza": "4.2", "yacimiento": "metales", "etapa": 1,
     "edificio": {"clave": "raso", "nivel": 1, "en_obra": false, "lado": 1}},
    {"x": 7, "y": 7, "estado": "niebla"}
  ],
  "maquinas": [
    {"automata": 1, "chasis": "raso", "nombre": "Trípode", "oficio": "shooter",
     "nivel": 1, "en": "taller", "x": 0, "y": 1, "taller": [0, 1]},
    {"automata": 1, "chasis": "raso", "nombre": "Trípode", "oficio": "shooter",
     "nivel": 1, "en": "taller", "x": 0, "y": 1, "taller": [0, 1]}
  ]
}
```

## El formato

Las cifras con decimales viajan como **cadenas**, como en el resto de la API. Un campo que no
aplica **no viaja**: no llega como `null`.

| campo | qué es |
| --- | --- |
| `radio` | El sector va de `-radio` a `radio` en `x` y en `y` |
| `marte` | Los cuatro parámetros: `temperatura` (°C), `presion` (kPa), `oxigeno` (kPa) y `agua` (km³). Las unidades y los valores de salida están en `catalogo/planeta.json` |
| `umbrales` | Las claves de los umbrales ya cruzados (`agua_liquida` y `aire_denso`) |
| `minimos` | Lo que pide cada umbral, cruzado o no: por clave de umbral, el mínimo de cada parámetro |
| `personas` | La población de la partida (la tripulación más los colonos), la misma cifra que ve la consola. Es un número, no una cadena. Con el umbral `aire_respirable` el visor dibuja ante el portón hasta 12 de ellas |
| `celdas` | **Todas** las celdas del sector, por filas: primero `y`, dentro `x` |
| `maquinas` | Una entrada por máquina |

### Las celdas

`x` crece hacia el este e `y` hacia el sur, como en el mapa web. El Núcleo está en `(0, 0)`.

| `estado` | qué es |
| --- | --- |
| `niebla` | Solo se sabe que existe: no trae nada del terreno (ver «La niebla») |
| `reconocida` | Se sabe qué hay, y no es tuya |
| `en_conquista` | No es tuya todavía: hay una obra de conquista abierta |
| `conquistada` | Es de la colonia |
| `nucleo` | El módulo de aterrizaje. No se conquista |

| campo | cuándo viaja | qué es |
| --- | --- | --- |
| `ayuda` | en `en_conquista`, si admite ayuda | `true`. No se ha ayudado en esa celda y la obra no está parada |
| `reconocible` | en `niebla`, si se puede mandar a alguien | `true`. Vecina de una conocida y sin nadie en camino |
| `explorando` | en `niebla`, si va alguien hacia ella | `automata` (puede faltar o ser `null` si ya no existe) y `segundos` que quedan |
| `dureza` | salvo en `niebla` y `nucleo` | La defensa completa del terreno. Sale de las coordenadas y no cambia |
| `yacimiento` | si lo hay y la celda no está en `niebla` | `hielo`, `metales` o `minerales` |
| `etapa` | en `conquistada`; en `nucleo` si la muralla lo toca | La terraformación: 0 regolito, 1 explanada, 2 suelo húmedo, 3 líquenes, 4 verde con agua. La misma regla que el mapa web, con el tope que pone el planeta: 1 sin agua líquida y 2 con ella |
| `edificio` | si hay uno | `clave` del plano, `nivel`, `en_obra` y `lado` (casillas de lado) |
| `patio_de` | en las casillas que cubre un edificio grande | `[x, y]` de la casilla que lleva el edificio |

Un edificio de `lado` 2 está en su casilla de arriba a la izquierda y cubre hacia el este y el sur.
`nivel` 0 con `en_obra` es un edificio que se está levantando o mudando; con `nivel` mayor que 0 y
`en_obra`, está subiendo de nivel y sigue en pie.

No hay un tipo de terreno (dunas, basalto, hielo): el servidor no lo tiene, y el paisaje que dibuja
la web es decorativo. El visor genera el relieve por su cuenta.

### Las máquinas

| campo | qué es |
| --- | --- |
| `automata` | Identificador del autómata. **Se repite**: un taller puede tener varias máquinas iguales, y salen una a una |
| `chasis` | La clave del chasis (`raso`...) |
| `nombre` | El nombre del chasis, como lo enseña la consola |
| `oficio` | Su oficio, con la clave interna (`shooter`, `scout`...) |
| `nivel` | El de su taller |
| `en` | `taller` (en casa) u `obra` (en una obra de conquista) |
| `x`, `y` | La celda donde está |
| `taller` | `[x, y]` de su taller |

## La niebla

De las celdas en la niebla de `diseno.md` §13 (`motor/niebla.py`) no se dice nada del terreno:
`{"x": 7, "y": 7, "estado": "niebla"}`, más `reconocible` o `explorando` cuando toca. Las partidas empezadas sin niebla, o con `GAME_NIEBLA=0`,
contestan todo el sector.

## Tamaño

Unos 100 KB sin comprimir en una partida nueva, casi todo celdas. Está pensada para pedirse al
entrar y de vez en cuando, no en cada fotograma.
