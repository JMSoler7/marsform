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

## Lo que cambia la partida

Nada. «Reconocer a pie» se quitó con el explorador: ganar una celda despeja sus vecinas
(`diseno.md` §13). «Ayudar en una obra» se quitó con la conquista por espera (#488): el visor todavía
trae su código, pero ninguna celda lo ofrece.

## Forzar los parámetros

La terraformación se quitó del juego (#830) y el servidor ya no manda parámetros, umbrales ni etapas:
el visor pinta siempre el Marte de partida. Para las capturas sigue admitiendo
`/planeta/?parametros=temperatura:8,presion:20,agua:20,oxigeno:2`, o `--parametros=...` en `captura.sh`,
que cambian el cielo y el hielo. Como ya no hay umbrales, el agua no llega a verse líquida.

## Un ejemplo

Una partida recién creada. De las 1.681 celdas solo se enseñan cuatro (la última, en la niebla,
es una en la niebla):

```json
{
  "radio": 20,
  "personas": 11,
  "celdas": [
    {"x": -20, "y": -20, "estado": "reconocida", "dureza": "7441.8", "yacimiento": "minerales"},
    {"x": 0, "y": 0, "estado": "nucleo"},
    {"x": 0, "y": 1, "estado": "conquistada", "dureza": "4.2", "yacimiento": "metales",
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
| `personas` | La población de la partida (la tripulación más los colonos), la misma cifra que ve la consola. Es un número, no una cadena. |
| `celdas` | **Todas** las celdas del sector, por filas: primero `y`, dentro `x` |
| `maquinas` | Una entrada por máquina |

### Las celdas

`x` crece hacia el este e `y` hacia el sur, como en el mapa web. El Núcleo está en `(0, 0)`.

| `estado` | qué es |
| --- | --- |
| `niebla` | Solo se sabe que existe: no trae nada del terreno (ver «La niebla») |
| `reconocida` | Fuera de la niebla y no es tuya |
| `conquistada` | Es de la colonia |
| `nucleo` | El módulo de aterrizaje. No se conquista |

| campo | cuándo viaja | qué es |
| --- | --- | --- |
| `dureza` | salvo en `niebla` y `nucleo` | La defensa completa del terreno. Sale de las coordenadas y no cambia |
| `yacimiento` | si lo hay y la celda no está en `niebla` | `hielo`, `metales` o `minerales` |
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
| `en` | Siempre `taller` |
| `x`, `y` | La celda donde está |
| `taller` | `[x, y]` de su taller |

## La niebla

De las celdas en la niebla de `diseno.md` §13 (`motor/niebla.py`) no se dice nada del terreno:
`{"x": 7, "y": 7, "estado": "niebla"}`. Las partidas empezadas sin niebla, o con `GAME_NIEBLA=0`,
contestan todo el sector.

## Tamaño

Unos 100 KB sin comprimir en una partida nueva, casi todo celdas. Está pensada para pedirse al
entrar y de vez en cuando, no en cada fotograma.
