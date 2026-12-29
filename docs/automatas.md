# Los Autómatas — qué es la colonia de MarsForm

> **Documento de trabajo · v2 · implementado.** Las tres fases están hechas: el renombrado, el
> arte de los seis chasis y los tres roles nuevos. Lo que sigue describe el diseño *y* lo que se
> construyó, con las tres desviaciones respecto a la propuesta señaladas donde toca — las tres por
> el mismo motivo, y merece la pena leerlas: **nada en el tablero tiene puntos de vida**, así que
> los roles que la v1 pedía no cabían tal cual.
>
> Sustituye a la lectura de «soldados» que tenían `SoldierType`, `Soldier` y el blueprint `raso`.
> Complementa `docs/direccion-artistica.md` §6, que habla de la ficción del *suelo libre*; esto
> habla de la ficción de la *colonia*.
>
> Dónde vive: `migrations/0017_automatas.py` (datos), `game/muralla/automatas.js` (los seis chasis; el mapa y los iconos usan su imagen, `render/piezas3d.js`),
> `render/buildings.js:workshop` (el taller), `siege.py` (los tres roles nuevos) y
> `tests.py:AutomataTests`.

| | |
| --- | --- |
| **La frase** | Nada humano sale de la muralla. Fuera mandas máquinas. |
| **Qué sustituye** | Soldados. El jugador no tiene ejército, tiene un **parque de máquinas** |
| **Por qué esta y no otra** | Es la única ficción que hace *coherente* el modelo que ya está escrito |
| **Coste real** | Fase 1: una migración de datos. Fase 2: `render/automata.js`. Fase 3: tres ramas en el bucle de asedio |
| **Referencia de tono** | *Alien* y *Moon* antes que *Starship Troopers*. Chatarra industrial, no ejército |

---

## Índice

0. [La decisión](#0-la-decisión)
1. [Por qué «soldados» chirriaba](#1-por-qué-soldados-chirriaba)
2. [La ficción](#2-la-ficción)
3. [El vocabulario](#3-el-vocabulario)
4. [Los chasis](#4-los-chasis)
5. [Los niveles son series, y son la mitad del juego](#5-los-niveles-son-series-y-son-la-mitad-del-juego)
5bis. [La dificultad, medida](#5bis-la-dificultad-medida)
5ter. [La máquina perdida: un chasis se encuentra, no se compra](#5ter-la-máquina-perdida-un-chasis-se-encuentra-no-se-compra)
6. [Legibilidad: geometría contra quitina](#6-legibilidad-geometría-contra-quitina)
7. [Qué gana el juego](#7-qué-gana-el-juego)
8. [Los riesgos](#8-los-riesgos)
9. [Lo que hay que decidir](#9-lo-que-hay-que-decidir)
10. [Las tres fases, y qué costó cada una](#10-las-tres-fases-y-qué-costó-cada-una)

---

## 0. La decisión

La colonia de MarsForm es una **contrata de terraformación con once personas dentro** y un taller
lleno de chatarra reciclada de los módulos de aterrizaje. La gente no sale del recinto. Lo que sale
a pelear son autómatas: chasis remendados, cada uno con un apaño distinto, que se plantan en el
campo, disparan, y vuelven al taller a que los repasen.

Todo lo demás de este documento sale de ahí.

---

## 1. Por qué «soldados» chirriaba

No era una cuestión de gusto. **El modelo que ya está escrito no describe soldados**, y lo dice él
mismo. De `backend/src/marsform/models.py`, en la clase `Soldier`:

> *No tiene vida, y por eso no tiene estado propio. Lo que se pierde en un asedio es el control
> del terreno, no gente: los soldados son torretas que se colocan, disparan y vuelven a casa
> enteras.*

Y tres decisiones más, todas ya tomadas, apuntan al mismo sitio:

| Lo que hace el modelo hoy | Lo que eso es, si es un soldado | Lo que eso es, si es una máquina |
| --- | --- | --- |
| No tiene puntos de vida | Raro. Un soldado muere | **Normal.** Se abolla y se arregla |
| Vuelve entero de todos los asedios | Inverosímil | **Normal.** Es una herramienta |
| Su nivel es el nivel de su **puesto** | Confuso: ¿el cuartel hace veteranos? | **Normal.** Es la calidad del taller |
| El alcance **no** escala con el nivel | Arbitrario | **Normal.** El chasis es el chasis |
| Sin convalecencia ni heridos | Se quitó por plomería | **Normal.** No hay heridos, hay averías |

Y hay una cuarta pista, en los nombres. De las tres unidades que existen hoy —
`backend/src/marsform/migrations/0015_cryo_and_mortar.py` — dos ya son maquinaria sin
disimulo: la **Criotorreta**, cuyo puesto «bebe agua y luz para mantener el compresor en
marcha», y el **Mortero**. El único que sigue siendo una persona es el `raso`, que es el que
llegó primero. La ficción ya estaba a medio camino; esto solo la termina.

Es decir: **el juego ya implementó lógica de autómata y la llamó soldado.** Renombrarlo no es
maquillaje, es dejar de mentir sobre lo que el código hace. Y de paso desaparece la pregunta
incómoda que el jugador se hace la primera vez que gana un asedio imposible: *¿cómo es que no ha
muerto nadie?* Porque no había nadie.

---

## 2. La ficción

**Once personas.** El número importa y tiene que ser pequeño y concreto. Once es lo bastante poco
para que cada una sea irremplazable y lo bastante para que la colonia funcione. No hay reemplazos:
la nave siguiente llega cuando llegue.

**Nada humano sale del muro.** No es heroísmo al revés, es aritmética: perder a una persona es
perder un noveno de la capacidad de terraformar un planeta. Así que el reglamento de la contrata lo
prohíbe, y la primera vez que el jugador ve el mapa está viendo una decisión ya tomada.

**El taller.** Lo que sale fuera se construye dentro, con lo que hay: chasis de los módulos de
aterrizaje, actuadores de la maquinaria de obra, ópticas de los instrumentos de prospección. Cada
**taller** — lo que hoy es un puesto de soldado — mantiene **un** autómata y solo uno. Por eso una
parcela es una unidad: no es una abstracción de juego, es que un taller no da para más.

**Por qué vuelven enteros.** Porque no se rinden y no huyen, y porque lo que un asedio decide es
quién controla la celda, no quién sobrevive. Un autómata que aguanta hasta el final vuelve
abollado; uno que se queda tirado se recupera con la grúa cuando el frente se mueve. En los dos
casos vuelve, y eso ya está implementado.

**Lo que gana la plaga.** Muchísimo. Si la colonia no puede permitirse mandar a una persona ahí
fuera, lo de ahí fuera es de verdad terrible. La misma información — «Marte es hostil» — pasa de
estar en un texto de ayuda a estar en cómo juegas.

---

## 3. El vocabulario

Lo primero que habría que cambiar, y lo más barato. Ningún concepto nuevo: los mismos, con el
nombre correcto.

| Hoy | Autómatas | Dónde vive |
| --- | --- | --- |
| Soldado | **Autómata** | `Soldier`, panel de ejército, briefing |
| Soldado raso | **Trípode** (ver §4) | blueprint `raso`, `SoldierType.name` |
| Puesto de soldado | **Taller** | `BuildingKind.SOLDIER`, tarjetas de construcción |
| Tipo de soldado | **Chasis** | `SoldierType` |
| Ejército | **Parque** | pestaña del panel lateral, `armyTotals` |
| Desplegar | **Sacar al campo** | `sieges/deploy/` |
| Coste de despliegue | **Carga de baterías** | `SoldierType.deploy_cost` |
| Potencia | **Daño** — o mejor, **pegada** | `SoldierType.power` |
| Nivel del puesto | **Serie** (§5) | `Parcel.level` |
| Mantenimiento | **Repuestos y consumo** | `BuildingBlueprint.upkeep_lvl1` |

**Los motes por encima de la nomenclatura.** Un autómata se llama *el Trípode*, no *AT-3 Sentinel
Mk. II*. Los nombres los pusieron once personas aburridas, no un departamento de marketing, y eso es
la mitad del encanto que tiene la referencia de *Bloons*. Si en algún sitio hace falta una
designación técnica — la ficha del chasis, por ejemplo — va debajo y en gris.

---

## 4. Los chasis

Cada chasis es **un rol, una silueta y un mote**. La regla dura: dos chasis no pueden compartir
silueta, porque en el tablero de asedio la casilla mide entre 26 y 72 px y ahí lo único que se lee
es la forma.

### Los tres que ya existían, rebautizados

`SoldierRole` tiene los tres roles implementados y **las tres unidades ya están creadas** en la
migración `0015_cryo_and_mortar`. Así que esta tabla no añade nada al juego: le pone el nombre
correcto a lo que ya se puede construir.

| Hoy (`SoldierType.key`) | Mote | Chasis | Rol | Qué hace | Silueta |
| --- | --- | --- | --- | --- | --- |
| `raso` · Soldado raso | **Trípode** | Tres patas altas, torreta arriba, óptica única | `shooter` | Dispara a lo más cercano, alcance 2. La unidad de medida contra la que se leen las demás | Alta y estrecha. La más vertical del juego |
| `cryo` · Criotorreta | **Nevera** | Cuba cilíndrica escarchada sobre orugas cortas | `freezer` | No hace daño: enfría lo que tiene a tiro y le dobla el tiempo de cruzar una casilla | Baja, ancha, redonda. Con vaho |
| `mortero` · Mortero | **Oruga** | Tren de rodaje largo con un tubo corto y grueso | `mortar` | Cada seis rondas revienta la casilla con más bichos, radio 1. Alcance 5 | Horizontal. La más larga |

Que la criogénica sea una **nevera de verdad** — la purga del circuito de refrigeración de la
planta, montada sobre un chasis — es el tipo de detalle que hace que el arma no parezca un arma de
videojuego. Nadie la diseñó para pelear.

### Los tres nuevos, y las tres desviaciones

Estos tocan el motor de asedio (`siege.py` y el tablero del cliente). **Los tres tuvieron que
cambiar respecto a la propuesta de la v1**, y las tres veces por la misma razón: en este tablero
nada tiene puntos de vida, así que un rol que dependa de recibir daño o de romperse no cabe. Vale
la pena dejar constancia, porque la invariante va a seguir mordiendo a cada rol futuro.

| Mote | Chasis | Rol | Qué hace de verdad | Qué pedía la v1, y por qué no pudo ser |
| --- | --- | --- | --- | --- |
| **Zumbador** | Dron pequeño, dos rotores, sin blindaje | `scout` | No pega: da **una casilla más de alcance** a todo lo amigo dentro de su radio (3) | Quería despejar niebla, que es una habilidad del *mapa*. En el tablero no habría hecho nada, y el tablero es donde se compra |
| **Rodillo** | Cilindro macizo y chasis achaparrado, con franja de peligro | `roller` | Alcance 1, mucha pegada, golpea a **todo** lo que tiene pegado a la vez, y es el único que se planta **en el camino** | Quería taponar la casilla y «hay que matarlo», y eso pide vida. La colocación que buscaba — ponerse en medio del paso — se consigue igual sin que nada pueda morir |
| **Remachadora** | Brazo articulado en L sobre base fija | `mender` | Cada 4 rondas devuelve 4,5 de **control** a la cabeza de puente, con tope en el control inicial | Quería reparar autómatas y muralla. No hay nada con vida que reparar, así que repara lo único que sí se rompe: el marcador |

**Por qué el alcance del explorador es +1 y no +2.** Una casilla de alcance es enorme aquí: el
área que cubre un tirador pasa de nueve casillas a veinticinco. Con +2 el Zumbador sería la
respuesta única a todo, y volveríamos a tener una jugada dominante — que es exactamente lo que la
variedad de roles vino a romper. Y **no apila**: lo cubran uno o cuatro exploradores, el bonus es
uno. Hay una prueba para eso.

**Por qué el rodillo puede estar en el camino.** La prohibición general viene de que un autómata
en la ruta no frena a nadie — `_downhill` solo mira los escombros — así que ocupar el camino era
pedir cobertura gratis. El rodillo es la excepción **porque su alcance es 1**: ahí fuera no llega
a nada, y en el camino golpea todo lo que le pasa al lado pero de uno en uno. Se paga en riesgo lo
que se gana en posición. Vive en `siege.ON_ROUTE_ROLES`, y el cliente enciende las casillas del
camino al coger un rodillo — que es la única forma de que alguien descubra la excepción.

**El premio de las celdas de jefe, resuelto.** `terrain.boss_reward()` está puesto y devuelve
`None` a propósito, con una nota que dice que lo que no debería ser es recursos a secas. Aquí hay
una respuesta buena: **un plano de chasis que no se consigue de otra forma**, recuperado del pecio
de una máquina que se quedó ahí. Cuadra con la ficción, es memorable, y es un premio que no se
puede comprar con dinero.

---

## 5. Los niveles son series, y son la mitad del juego

El nivel vive en el **taller**, no en la unidad: es la **serie** que ese taller sabe fabricar. Un
*Trípode serie 1* lleva chapa remachada y óptica de repuesto; un *serie 15*, tolerancias buenas y
blindaje soldado. Subir un taller no es entrenar, es **reacondicionar**.

### El taller es único, y de ahí cuelga todo

**Uno por chasis y por colonia.** Es la decisión de la que depende el resto de este apartado, así
que conviene ver qué arregla.

Cuando se podía levantar un taller por parcela, subir de nivel era *siempre* la opción mala:
comparado con «otra parcela, otro autómata» —200 monedas y ya tienes el doble de ejército— un tramo
de daño no compite con nada. Así que el juego premiaba extender, el nivel era decoración, y la
economía no hacía falta para nada.

Con el taller único, **la única forma de tener más ejército es mejor ejército**. Y eso se paga con
dinero, que solo dan los bancos, que ocupan parcelas, que se conquistan con autómatas. El bucle
cierra por donde tenía que cerrar: construir economía pasa a ser el camino a la conquista.

### La escalera: tramos de daño y saltos que cambian qué hace

Un tramo de daño no se recuerda. «Al nivel 5, dos autómatas» sí. Así que cada chasis alterna las
dos cosas, y los saltos van escalonados entre chasis a propósito — si los seis dieran plaza en el
5, subir cualquiera sería la misma decisión.

Vive en `SoldierType.milestones`, como datos: `{"5": {"slots": 2}}`. Un hito nuevo es una fila
editada, no código.

| chasis | escalera |
| --- | --- |
| **Trípode** | 3 alcance 3 · 5 **dos máquinas** · 10 **dos objetivos** · 12 alcance 4 · 15 **tres máquinas** · 20 tres objetivos |
| **Nevera** | 4 alcance 3 · 7 **enfría ×3** · 10 dos máquinas · 14 estela ×2 · 18 alcance 4 |
| **Oruga** | 4 cadencia 5 · 8 **radio 2** · 11 dos máquinas · 15 cadencia 4 · 19 radio 3 |
| **Zumbador** | 5 **presta 2 de alcance** · 9 radio 4 · 13 dos máquinas · 17 radio 5 |
| **Rodillo** | 6 **alcance 2** · 11 dos máquinas · 16 tres máquinas |
| **Remachadora** | 5 cadencia 3 · 9 dos máquinas · 13 **cadencia 2** · 17 tres máquinas |

Las plazas son el eje común y cada chasis tiene además el suyo: subirle el daño a una Nevera no
significaría nada, porque su daño es cero. Ella mejora enfriando más, más lejos y más rato.

### Dos consecuencias que el modelo ya tenía escritas

1. **Dos autómatas del mismo chasis valen cosas distintas** — `Soldier` es una fila por unidad
   precisamente por esto.
2. **El alcance no escala con el nivel automáticamente.** Sube solo donde un hito lo dice, y eso
   es lo que impide que un chasis se convierta en otro por acumulación.

---

## 5bis. La dificultad, medida

«Que conquistar se sienta difícil, pero no desmesurado» no se puede cumplir a ojo: depende de cinco
cosas que se multiplican entre sí. Así que hay un banco de pruebas —`marsform/balance.py`, se mira
con `manage.py balance`— que **juega asedios de verdad** con el motor de verdad y la configuración
que hay en la base de datos. Lo único simulado es el jugador, y se simula el competente: planta
todo lo que tiene a distancia segura del camino y reparte por cobertura.

### El hallazgo que cambió el diseño

La primera vez que se ejecutó, la tabla salió así:

```
 nivel     daño  plazas  anillo
     1     2.00       1       2
     2     2.70       1       2  ← muro
     3     3.64       1       2  ← muro
     4     4.92       1       2  ← muro
     5     6.64       2      12  ← salto
```

Tres niveles seguidos que el jugador paga y que no le abren **ni una celda**. Y después uno que le
abre diez anillos.

La causa: una máquina dispara **una vez por tick** y el daño se acumula en el objetivo, así que lo
que mata es `min(1, daño / vida) × objetivos` bichos por tick. **En cuanto el daño iguala la vida de
un bicho, subirlo más no mata a nadie más: sobra.** Y la vida de un bicho crece con la raíz de la
defensa de la celda —un 12 % por anillo— mientras el daño crecía un 35 % por nivel, porque el coste
y el daño compartían `level_growth`. El daño se despegaba en el nivel 5 y de ahí al 20 media
escalera era decoración.

Había además un techo que el daño no puede tocar: con **una** máquina de alcance 2, el anillo 2. Lo
que no cubre su alcance no lo dispara nunca.

### Los dos arreglos

1. **`power_growth`, separado de `level_growth`.** El coste sigue creciendo un 35 % por nivel —el
   grindeo de dinero tiene que doler— y el daño un 20 %, lo justo para no despegarse nunca de la
   vida del bicho. Compartir un número era elegante y costaba media escalera.
2. **Dos escalones de alcance en el Trípode**, niveles 3 y 12. No estaban en el diseño: los pidió
   la medición, y son los que quitan el techo del anillo 2.

Cómo quedó, en celdas tomables de los anillos 1 a 16:

```
 nivel  daño  alc  plz  obj  anillo   celdas
     1  2.00    2    1    1       2   14/64
     2  2.40    2    1    1       2   15/64
     3  2.88    3    1    1       4   27/64
     4  3.46    3    1    1       4   31/64
     5  4.15    3    2    1      11   49/64
    10 10.32    3    2    2      17   64/64
```

Los saltos de los niveles 5, 10, 15 y 20 siguen ahí **y se quedan**: son el diseño. Lo que ya no hay
son niveles que no se noten.

### El coste, y por qué es alto a propósito

El dinero es lo único que se gasta en toda la colonia — los edificios de recursos no suben de nivel
— así que la curva del coste de subir un taller *es* la curva de la partida. Crece un 35 % por
nivel, y el ingreso crece con **cuántos bancos tienes**, o sea con las celdas conquistadas:

```
 nivel     coste   6 bancos   12 bancos   24 bancos
     5     1.883       26m        13m         6m
    10     8.445      2,0 h      58m         29m
    15    37.867      8,8 h      4,4 h       2,2 h
    20   169.795     39,3 h     19,7 h       9,8 h
```

Cuarenta horas para el último nivel es deliberado, y la razón está en las tres columnas: **cada vez
que se dobla la banca, el tiempo se parte por dos.** El jugador tiene la palanca en la mano todo el
rato, y esa palanca es conquistar. Con un coste bajo, el último nivel se alcanzaba sin necesitar más
terreno y el juego se quedaba sin razón para seguir empujando; con el coste alto, cada nivel que
tarda demasiado es una invitación a ir a por más celdas. El grindeo largo no es la penalización: es
lo que mantiene el bucle girando.

### Una trampa de la propia herramienta

La primera tabla marcaba los niveles 16 a 20 como muros — cero anillos nuevos entre los cinco, por
340.000 monedas — y era **mentira de la medición**: el comando tenía el techo de anillos en 24 y la
frontera ya andaba por ahí, así que cortaba la cuenta antes de donde llegan. Midiendo con margen, el
tramo alto sigue vivo: anillo 21 en el nivel 13, 25 en el 15, 27 en el 18 y 31 en el 20.

Así que `manage.py balance` mide hasta el anillo 32 por defecto y **distingue el tope de la regla del
muro del juego**: cuando la frontera toca el techo lo dice con otra etiqueta. Una tabla que informa
de un muro que no existe es peor que no tener tabla — invita a arreglar lo que no está roto.

### Lo que las pruebas fijan

`tests.py:DifficultyTests` juega asedios y garantiza cuatro propiedades, para que tocar
`GAME_DEFENCE_GROWTH`, `GAME_SIEGE_PRESSURE`, un `power_growth` o una escalera salte en rojo en vez
de descubrirse jugando:

- **La apertura es jugable**: con lo que se aterriza se puede tomar terreno.
- **La frontera endurece rápido**: el nivel 1 no llega al anillo 4.
- **Ningún tramo muerto seguido**: no hay dos niveles consecutivos que no abran nada.
- **El daño no se despega de la vida del bicho**, que es la causa raíz de todo lo anterior.

---

## 5ter. La máquina perdida: un chasis se encuentra, no se compra

Hay **una** máquina perdida por chasis. Una en todo el mapa, medio enterrada en el suelo libre, y
tomar esa celda es lo que enseña a la colonia a montarla. Encontrarla es el juego.

| banda de anillos | chasis |
| --- | --- |
| 3–5 | Nevera |
| 6–8 | Oruga |
| 10–12 | Zumbador |
| 14–16 | Rodillo |
| 19–21 | Remachadora |

El Trípode no está en la tabla: se aterriza con él, ya montado y dentro de la muralla. Es lo único
con lo que se puede empezar a tomar terreno, así que no puede estar detrás de un desbloqueo.

**Y el taller no se desbloquea: se levanta ahí mismo.** Tomar la celda no añade una entrada al menú
de construcción — el menú **no lista talleres en absoluto** — sino que monta el taller alrededor de
la máquina, en la casilla que acabas de conquistar. Es la diferencia entre encontrar una máquina y
comprarla: lo que hay ahí es la máquina. Si estorba donde está, se muda como cualquier otro
edificio.

### Es *tuya*, no del mapa

Y esa es la parte que no es obvia. Una única celda **compartida** no sería difícil, sería **roto**:
una celda conquistada no se puede robar — `start_siege` rechaza las que ya tienen dueño — así que
la primera colonia que llegara dejaría a todas las demás sin ese chasis para siempre.

Así que la máquina perdida es de cada colonia: el mismo mapa, un sitio distinto para cada jugador,
sorteado del hash de su semilla. Y la ficción sale gratis y encaja mejor que la anterior: **no son
restos de nadie, son piezas del propio convoy**, las que se desviaron en la entrada. Por eso hay una
de cada, por eso están cerca de donde aterrizaste, y por eso el vecino no puede quedarse con la
tuya.

Cero almacenamiento, como el resto del mapa: sale del hash, y el cliente calcula lo mismo. Eso
último es la costura peligrosa de todo esto — si las dos mitades cayeran en celdas distintas, el
jugador conquistaría lo que ve y no recibiría nada — así que **el cliente hace la aritmética exacta
del servidor**, incluso donde podría hacerla mejor: usa el anillo absoluto y no resta el origen,
porque es lo que hace `terrain.cell_ring`. Se verificó comparando las dos implementaciones celda a
celda para varias semillas.

### Las bandas son estrechas, y eso importa

Tres anillos cada una. Con **una sola** máquina, el ancho de la banda es literalmente cuánto
terreno hay que barrer: tres anillos son entre cien y quinientas celdas, que se recorren con la
cámara buscando el destello.

La primera versión le daba a la Remachadora los anillos 19 a 60, y su máquina podía caer en el
anillo 50 — defensa cuatrocientas mil, más allá de donde llega un taller de nivel máximo. El chasis
existía en el catálogo y no se podía conseguir. Hay dos pruebas para eso: que cada banda tenga
exactamente una máquina, escaneando la banda **entera** y no una ventana, y que ninguna banda sea
más ancha ni más lejana de lo que el juego puede alcanzar.

### Cómo se ve

Es el único objeto del mapa cuyo trabajo es **dar curiosidad**, así que está resuelto al revés que
todo lo demás: todo se dibuja para leerse claro y esto para leerse a medias.

- **Recortada por una línea de arena**, no semitransparente. Lo que sobresale es un fragmento
  reconocible; una silueta completa translúcida se leería como un fantasma de interfaz.
- **Con el polvo por encima.** Cambiar la paleta del chasis no bastaba: los detalles que cada
  máquina pinta con color fijo —la boquilla de la Nevera, la franja del Rodillo— se quedaban recién
  salidos de fábrica. Un lavado de arena sobre todo lo dibujado lo arregla sin tocar los seis
  dibujos.
- **Con la óptica encendida y latiendo**, y dibujada *después* del polvo. Es lo que separa «hay
  chatarra» de «hay algo que todavía funciona», y es la mitad de la razón para acercarse.
- **También bajo la niebla.** Con una sola máquina en todo el mapa, buscarla necesita que haya algo
  que se pueda llegar a ver: la bruma la deja en una silueta con un destello dentro. Eso no cuenta
  nada que la niebla deba esconder — de quién es una celda y qué hay construido siguen siendo
  secreto — porque esto sale de las coordenadas, como el resto del paisaje.
- **Se apaga al aprenderla.** Una vez montado el chasis ya no indica nada, así que el mapa deja de
  dibujarla.

### Y cuando se encuentra, se dice

Faltaba la otra mitad. La máquina se desenterraba, su taller aparecía en la celda tomada y **nadie
lo contaba**: la única señal era una ficha nueva en el parque, que el jugador solo ve si le da por
abrir el panel. Encontrar un chasis es lo único del juego que cambia *qué puedes hacer* en un
asedio, y pasaba en silencio.

Ahora sale un cartel — `components/DiscoveryNotice.jsx` — con tres cosas y en este orden:

1. **Qué es.** El chasis dibujado grande, con la misma función que lo pinta en el tablero, y su
   chapa de función junto al nombre. Es la ocasión en la que el pictograma se aprende, así que va
   con su frase al lado: las dos cosas juntas una vez valen más que la leyenda del panel de ayuda
   diez veces.
2. **Qué hace.** Su descripción, y una línea diciendo que el taller ya está en pie en la parcela
   que se acaba de tomar y que se puede mudar. Sin eso, el jugador busca en «Construir» un taller
   que ya no se construye.
3. **Qué gana si lo sube.** Los tres primeros hitos de su escalera, en frases. Es la parte que
   convierte el hallazgo en un plan: un chasis nuevo sin escalera es un juguete, y con ella es una
   razón para farmear. Las frases salen de `game/ladder.js`, que traduce los hitos crudos del
   servidor una sola vez para toda la interfaz — o el jugador acabaría leyendo dos nombres para la
   misma cosa.

Dos decisiones de fontanería que no se ven pero deciden si el cartel sale:

- **Se enseña al volver al mapa, no dentro del asedio.** Dentro, el jugador está mirando el tablero
  y un cartel encima se cierra sin leerlo; y el taller del que habla está en el mapa, así que
  conviene que se vean a la vez.
- **Se detecta comparando el parque, no leyendo la respuesta del asedio.** La noticia podría venir
  en la respuesta de `settle_wave`, que es donde se toma la celda — pero cerrar la pestaña a mitad
  de oleada se la comería: el servidor liquida esa grabación en la siguiente petición que llegue,
  sea cual sea, y esa ya no es la del asedio. Comparando el parque contra lo que había, la noticia
  sale de cualquier sincronización que la traiga. Los talleres son únicos, así que un chasis nuevo
  en el parque *es* un chasis nuevo, sin más comprobaciones.

---

## 6. Legibilidad: geometría contra quitina

Es la mejor propiedad de esta elección, y hay que gastarla a fondo. El mapa ya tiene, fuera del
muro, una familia entera de siluetas **orgánicas, oscuras, cálidas y mates**: los artrópodos de
`render/fighters.js` y los nidos de `render/holdings.js`. Los autómatas son su contrario exacto en
todos los ejes a la vez:

| | Los bichos | Los autómatas |
| --- | --- | --- |
| **Forma** | Curva, asimétrica, patas articuladas | Recta, con planos, ángulos rectos |
| **Temperatura** | Cálida — marrones de quitina | Fría — metal y azul de facción (`P.mine`) |
| **Superficie** | Mate | Metal con reflejo y un punto emisivo |
| **Silueta** | Baja, ancha, pegada al suelo | Vertical, o compacta y rodada |
| **Movimiento** | Tijereteo continuo | Servo: quieto, gira de golpe, quieto |

Reglas que hay que respetar, y salen de la dirección artística:

- **El sol a 315°.** Faceta clara arriba-izquierda, sombra de contacto abajo-derecha, contorno de
  tinta en la silueta y más fino en el detalle. Igual que todo lo demás.
- **El punto emisivo es la óptica, y va en frío** — cian, `#7FD8F7`. Los ojos del bicho son
  naranjas encendidos. Si las dos familias tuvieran un acento cálido, el mapa perdería el único
  canal de color que separa lo tuyo de lo suyo de un vistazo.
- **A 26 px y en escala de grises.** Es el criterio de aceptación de cada chasis, no un extra de
  accesibilidad: en el tablero de asedio esa es la escala real.
- **Chatarra, no escaparate.** Óxido en las juntas, una placa de otro color, un remiendo atado con
  cinta. Son reciclaje, y eso es lo que los saca del robot genérico.
- **No hay muerte.** Un autómata al que le dan suelta chispas, se le apaga la óptica y **sigue en
  pie**. No hay animación de caída, y eso es coherente con que no tenga puntos de vida.

### La chapa de función, encima de cada taller

Seis chasis distinguibles no bastan: saber *cuál es cuál* no es saber *qué hace cada uno*. Y la
cifra que el panel enseñaba — daño por ronda — no lo contesta, porque **una Nevera y un Zumbador
pegan los dos cero y hacen cosas opuestas**. Así que cada taller lleva encima una chapa con un
pictograma de su función: diana, copo, arco con estallido, ondas, flechas hacia dentro, flecha
sobre una barra.

Cuatro reglas, y las cuatro salieron de mirar capturas:

1. **Pictograma, nunca letra.** Dentro del mapa no hay texto, y una inicial en un círculo es texto
   con disfraz.
2. **Marco constante, gesto variable.** La misma chapa para los seis: el marco es lo que enseña al
   ojo dónde mirar, y a partir de ahí solo hay que leer el interior.
3. **Cian, no ámbar.** El ámbar es el color de los avisos. Una ciudad con seis chapas ámbar se
   lee como una ciudad con seis alarmas.
4. **Un gesto tiene que ganarse sus trazos.** El tirador empezó siendo flecha + diana y a quince
   píxeles era un borrón con forma de llave; la diana sola dice lo mismo con un tercio de los
   trazos. El mortero, en cambio, **conserva el arco** aunque cueste: sin él, su estallido y las
   flechas del rodillo eran la misma mancha, y son justo las dos que no se pueden confundir —
   una alcanza al fondo del tablero y la otra solo a lo que tiene pegado.

Y la parte que no es opcional: **una chapa que nadie puede descifrar es adorno**. La leyenda está
en el panel de ayuda, dibujada con la misma función que el mapa (`RoleBadge`), y la frase de cada
rol sale de `ROLE_HINT`, que vive pegado al pictograma — si el dibujo dice una cosa y el texto
otra, la chapa deja de ser información. La misma chapa aparece en la ficha de construcción, encima
de las cifras, porque es ahí donde se elige.

---

## 7. Qué gana el juego

**Deja de haber una mentira.** El sistema entero — sin vida, vuelven enteros, el nivel en el
edificio — pasa de ser un conjunto de simplificaciones a ser la descripción correcta de lo que hay.

**El mantenimiento cambia de forma, y a mejor.** Hoy el puesto `raso` consume comida, agua y
energía. Una máquina no come. Si el mantenimiento pasa a **energía y repuestos**, la economía
cambia de sombra: los soldados competían con la gente por la comida — que es una tensión difusa —
y los autómatas compiten con los edificios por la **energía**, que es la primera cosa que el
jugador construye y la que mejor entiende. *(Decisión abierta, §9.)*

**La gente sigue existiendo, pero dentro.** Las once personas son las caras del HUD, los nombres
de los menús, y los colonos que caminan por las sendas de la ciudad — la idea de «vida en la
ciudad» de la dirección artística §S-06. Los registros quedan repartidos limpiamente: **personas
dentro del muro, máquinas fuera**, y cada uno con su lenguaje visual.

**Hay un sitio evidente para crecer.** Un chasis nuevo es una fila y un dibujo. Un rol nuevo es una
decisión de diseño con una imagen ya escrita. La ficción no se agota.

---

## 8. Los riesgos

**Los robots son fríos.** Es el riesgo real: una colonia cuyas unidades son maquinaria puede
quedarse sin nadie con quien encariñarse. Dos antídotos, y los dos hay que aplicarlos:

1. Los motes y los remiendos. Un chasis con una placa de otro color y un mote de cocina tiene más
   personalidad que un soldado uniformado.
2. La gente **se ve** dentro del muro. Si la ciudad está poblada, que lo de fuera sea maquinaria
   deja de ser frialdad y pasa a ser contraste.

**El robot de mecha es un camino muy pisado.** Lo que salva a estos es que no son de guerra: son de
obra, reciclados, y ninguno fue diseñado para lo que hace. Cuanto más se parezca a un chasis
industrial y menos a un mecha, mejor.

**La jerga.** Un juego que llama a las cosas *unidad de supresión térmica UST-4* ya perdió. Nevera.

---

## 9. Lo que hay que decidir

Ninguna de estas bloquea empezar por la fase 1.

1. ~~**El mantenimiento.**~~ **Cerrada.** Los talleres consumen **solo energía**, y la
   incoherencia de que una máquina comiera se fue con la migración `0020`. Se cerró sola al
   convertir los recursos en capacidad: dejó de ser un cambio de equilibrio — no había existencias
   que reequilibrar — y pasó a ser la misma comprobación de caudal que el resto. Ahora el parque
   compite con los edificios por la **energía**, que es lo primero que el jugador construye y lo
   que mejor entiende.
2. **¿Se puede perder un autómata?** Hoy no, y funciona. Si alguna vez sí, tiene que ser un evento
   raro y narrado — un chasis que se queda en el campo — y no una tasa de bajas.
3. **¿Cuántas personas hay?** Once es la propuesta. Sea cual sea, el número tiene que aparecer en
   la interfaz: es lo que hace que la premisa se lea sin un texto que la explique.
4. **¿Un taller, un chasis?** Hoy sí, y es lo que hace que el terreno sea el límite del parque.
   Merece la pena defenderlo.
5. **Los nombres definitivos.** Los de §4 ya están en la base de datos, así que cambiarlos es una
   migración de datos de tres líneas. El criterio sigue siendo que los pusieron once personas
   cansadas.
6. **«Parque» como nombre de la pestaña.** Es el término que fija este documento y el panel lo
   enseña en su texto vacío, pero **Máquinas** sería más literal para quien entra sin leer nada.
   Una palabra en `SidePanel`.
7. **`raso`.** Es la clave del blueprint de partida y aparece en `bootstrap.py`, en los tests y en
   las migraciones. Renombrar la clave es una migración; renombrar solo lo que se ve, no. Empezar
   por lo segundo.

---

## 10. Las tres fases, y qué costó cada una

### Fase 1 · El renombrado — hecha

`migrations/0017_automatas.py`. Solo datos y textos: `SoldierType.name` y `description` de las tres
unidades que ya existían, `BuildingBlueprint.name` y `description` de sus tres puestos, y las
etiquetas de la interfaz — la pestaña **Ejército** pasa a **Parque**, «puesto» a «taller»,
«soldado» a «autómata» y «ascender» a «serie».

Las claves — `raso`, `cryo`, `mortero` — **no se tocan**. Están en `bootstrap.STARTING_POST`, en
las pruebas y en tres migraciones anteriores, así que renombrarlas sería una migración con riesgo a
cambio de nada que se vea. Lo que el jugador lee es `name`.

Y la migración es reversible de verdad: `unbrand` restaura los textos de 0009, 0013 y 0015 al pie
de la letra, para que bajar y volver a subir deje la base como estaba y no en un tercer estado.

### Fase 2 · El arte — hecha

`render/automata.js`, seis chasis. `drawSoldier` — 246 líneas de figura humana — se borró de
`render/fighters.js`, que se queda con los bichos y los efectos; `SoldierArt` pasó a
`AutomatonArt`; y el puesto de campaña de `render/buildings.js` pasó a ser un **taller**: losa,
pórtico con polipasto, banco, bidón de repuestos, cable de alimentación y el chasis aparcado
delante.

Tres cosas que solo se vieron mirando capturas y no leyendo el código:

- **La máquina tiene que ir delante del pórtico, y grande.** En la primera versión iba dentro y
  pequeña, y los seis talleres eran el mismo dibujo: el marco se comía al asunto.
- **El pertrecho del taller se cae con la celda pequeña.** Polipasto, banco, bidón y cable son
  cuatro objetos alrededor de la máquina, y a tamaño de ficha competían con ella por el mismo
  sitio. El chasis es la información; eso es ambiente, y el ambiente es lo primero que se cae.
- **Un anillo y no dos en el Zumbador con la celda pequeña.** A 26 px los dos se tocaban y el
  conjunto se leía como un charco en vez de como un radio.

El criterio de aceptación de §6 se comprueba con una hoja de contactos a 26, 48 y 72 px y su
versión en escala de grises. Los seis se distinguen por silueta sin mirar un color.

### Fase 3 · Los roles nuevos — hecha

`SoldierRole` gana `scout`, `roller` y `mender`; `siege.simulate_wave` gana una rama por cada uno;
`placeable` se parte en `standable` + `placeable(role)` para que el camino dependa del rol; y el
frame gana `mends`, para que el cliente le saque las chispas a la remachadora — un marcador que
sube sin nada que lo explique se lee como un fallo.

Nueve pruebas nuevas en `tests.py:AutomataTests`, más una de extremo a extremo en
`DeploymentTests` para el rodillo en el camino: la regla vive en `siege.placeable`, pero quién le
pasa el rol vive en `views.deploy_unit`, y esa costura necesitaba su propia prueba.

---

## Apéndice · Qué habría que actualizar de la dirección artística

`docs/direccion-artistica.md` se escribió con colonos humanos, y hay tres sitios que quedarían
desalineados:

- **§6 · La ficción** habla de la colonia como colonos. La parte del suelo libre ya está corregida
  — son artrópodos —, la de la colonia no.
- **§8 · S-06 Unidades** pide «colonos como personajes» con disparo, impacto y caída. Sigue
  valiendo salvo la caída, que con autómatas no existe.
- **§9.5 · Unit assets** lista las unidades a comprar. La lista pasa a ser por chasis.
