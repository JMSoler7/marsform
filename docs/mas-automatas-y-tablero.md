# Más autómatas, y un tablero que no se vea cuadriculado

> **Nota (23/12/2026): el asedio se quitó del juego** (issue #7; lo decide `diseno.md` §2.2). El
> tablero de batalla, el simulador de oleadas y `manage.py balance` que este documento describe ya no
> existen: conquistar es la obra (`operations.py`). Lo de abajo queda como historia.

> **Estado: los siete pasos están hechos.** Todo lo de la sección 4 está en el juego, incluido el
> paso 7: los bichos se mueven en continuo, el alcance es un círculo y los autómatas se plantan donde
> se pulse. Lo que se aprendió está en 4bis (pasos 1-6) y en 5.8 (paso 7).
>
> | qué | dónde |
> | --- | --- |
> | dos plazas de salida | `migrations/0028_dos_plazas_de_salida.py` |
> | el desplazamiento de los edificios | `buildingSpot` en `render/buildings.js` |
> | los obstáculos como zonas | `paintObstacles` en `render/arena.js` |
> | la alambrada | `support.WIRE_*`, `Siege.wires`, `paintWire`, `WireTests` |
> | el tablero con sitio | `boards.SERPIENTE` |
> | la Cochera | `support.GARAGE*`, `Soldier.extra_slots`, `migrations/0030_cochera.py` |
> | los bichos en continuo | `track_of`, `tracks_of`, `_point_at` en `siege.py` |
> | el alcance circular | `siege.distance`, `migrations/0031_alcance_circular.py` |
> | la colocación libre | `siege.spot_trouble`, `SiegeUnit.x/y`, `game/spot.js` |
> | congelado al empezar el asalto | `COMMITTED` en `views.py`, `FreePlacementTests` |

Dos quejas, y la medición dice que **son la misma**: no caben más autómatas porque no hay dónde
ponerlos, y no hay dónde ponerlos porque el tablero es pequeño. Por eso este documento las trata
juntas y propone tocarlas en un orden concreto.

---

## Índice

- [0. Lo que dice la medición](#0-lo-que-dice-la-medición)
- [1. Por qué el dinero del asedio no sirve](#1-por-qué-el-dinero-del-asedio-no-sirve)
- [2. Cuatro formas de tener más unidades](#2-cuatro-formas-de-tener-más-unidades)
- [3. El tablero: qué es pintura y qué son las reglas](#3-el-tablero-qué-es-pintura-y-qué-son-las-reglas)
- [4. Lo que yo haría, y en qué orden](#4-lo-que-yo-haría-y-en-qué-orden)
- [4bis. Lo que se aprendió haciendo los cuatro primeros](#4bis-lo-que-se-aprendió-haciendo-los-cuatro-primeros)
- [5. El paso 7: colocación libre y alcance circular](#5-el-paso-7-colocación-libre-y-alcance-circular)
- [5.8 Lo que se aprendió haciéndolo](#58-lo-que-se-aprendió-haciéndolo)

---

## 0. Lo que dice la medición

Los tres tableros, contando casillas legales:

| tablero | tamaño | suelo | colocables | **seguros (≥2 del camino)** | ruta |
| --- | --- | --- | --- | --- | --- |
| La Serpiente | 13×11 | 53 | 18 | **16** | 35 |
| Las Pinzas | 13×11 | 59 | 38 | **32** | 21 |
| El Desfiladero | 15×9 | 64 | 51 | **32** | 13 |

Y el ejército, en los dos extremos de la partida:

| momento | plazas | coste de sacarlas | presupuesto | sin gastar |
| --- | --- | --- | --- | --- |
| taller 1, jugador 1 | **1** | 40 | 120 | **80 (67 %)** |
| seis talleres a 20, jugador 20 | 15 | 865 | 975 | 110 (11 %) |

De aquí salen las tres cosas que hay que saber:

1. **Al principio, el cuello de botella son las plazas y no el dinero, con diferencia.** El
   presupuesto de partida da para tres Trípodes y el taller solo deja sacar uno. Dos tercios del
   dinero no se pueden gastar en nada.
2. **Al final, el cuello de botella es el tablero.** Un ejército completo son 15 máquinas y **La
   Serpiente tiene 16 huecos seguros**. Ya está lleno. Añadir plazas sin agrandar el tablero es
   añadir plazas que no se pueden usar.
3. **Y hay un problema más grave que el dinero.** Con una sola máquina en el tablero *no hay
   problema de colocación*: se pone en el mejor hueco y ya. La ley de este juego es que «la
   colocación es el juego», y durante las primeras horas esa ley no se aplica porque no hay nada
   que colocar. El dinero inútil es el síntoma; la falta de decisión es la enfermedad.

Reproducir la tabla de los tableros:

```
docker compose run --rm --no-deps backend pipenv run python manage.py shell -c "..."
```

(el fragmento está al final de este documento, en el apéndice)

---

## 1. Por qué el dinero del asedio no sirve

Hay **dos puertas para la misma cosa** — cuántas máquinas hay en el tablero — y no están
calibradas entre sí:

- **Las plazas**, que las da la escalera del taller: 1 al nivel 1, 2 al 5, 3 al 15.
- **El presupuesto**, que lo da el nivel del jugador: `120 + 45 × (nivel − 1)`.

Cuando una puerta es mucho más estrecha que la otra, la ancha es decoración. Y lo son en momentos
distintos: las plazas ahogan al principio, el presupuesto casi ajusta al final. El diseño del
presupuesto es deliberadamente lineal —«cada nivel compra media unidad más», ver
`levels.siege_funds`— y ese diseño es correcto; lo que está mal calibrado es la otra puerta.

Y hay un tercer sumidero que no existe: **las bajas pagan**. Matar bichos mete dinero en el
presupuesto durante la oleada, así que el jugador ve subir una cifra que ya no podía gastar.

---

## 2. Cuatro formas de tener más unidades

### 2.1 El chasis de partida sale con dos plazas

Bajar un escalón la escalera del Trípode: **2 plazas al nivel 1**, 3 al 5, 4 al 15.

Es la más pequeña de las cuatro y la que arregla lo que de verdad duele. Con dos máquinas hay por
primera vez una pregunta —¿las junto para concentrar fuego o las reparto para cubrir más camino?— y
esa pregunta es el juego. Cuesta 80 de los 120 de presupuesto, así que el dinero pasa a estar
justo en vez de sobrar, que es donde tiene que estar.

Lo que cuesta: un renglón de la migración de la escalera, y **volver a medir la frontera**. Dos
Trípodes de nivel 1 en vez de uno no dobla la frontera —el daño de sobra no vale nada, ver el
bloque de `balance.py`— pero la mueve, y probablemente uno o dos anillos hacia fuera en los
primeros niveles. Eso es exactamente lo que se quiere: los niveles 1 a 4 hoy están planos.

Riesgo: **el salto del nivel 5 se desinfla**. Hoy el 5 es un momento («dos autómatas») y si ya
tienes dos, el 5 pasa a ser el tercero, que se nota menos. Se puede compensar moviendo otro hito
al 5 — el alcance 3, que hoy está en el 3 — pero eso es afinar sobre la tabla, no decidirlo aquí.

### 2.2 El presupuesto tiene un segundo sumidero: la alambrada

Que el dinero sirva para algo que no sea sacar máquinas. Lo más barato y lo más limpio:

> **Alambrada.** 12 monedas. Se pone en una casilla del camino y **ralentiza** lo que la pisa
> durante esta oleada. No hace daño, no ocupa plaza, y se acaba con la oleada.

Es frío estático y barato: mecánicamente es una Nevera de alcance 0 clavada en el suelo. Por eso
cuesta poco implementarla — **no hace falta ningún concepto nuevo en el motor**: entra por la misma
puerta que las cargas de demolición, un apunte en el asedio que `simulate_wave` convierte en un
combatiente más. Ver `Siege.blasts`, que ya funciona así.

Y hace tres cosas a la vez: da destino a los 80 sobrantes del nivel 1, convierte el dinero de las
bajas en decisiones a mitad de oleada, y mete una jugada nueva —cablear el tramo largo— que no es
«poner otra torreta».

Lo que hay que vigilar: que no sea la respuesta a todo. Con 12 monedas y sin tope, el jugador
cablea el camino entero y el asedio se convierte en un pasillo de melaza. El tope natural es el
presupuesto —cada alambrada es una fracción de una máquina— pero si la medición dice que cablear
gana siempre, sube el precio o limita a una por tramo.

### 2.3 La Cochera: la cantidad se compra con terreno

Un edificio de apoyo más, en la línea de los ocho que ya hay:

> **Cochera.** Se levanta **pegada a un taller** y pasa a ser **parte de él**: le da **+1 plaza** a
> ese chasis, y se muda con él. Se apilan: cada cochera del taller es una plaza, y el tope es la
> geometría — las ocho casillas que lo rodean, así que un taller rodeado es una pieza de 3×3.

Esto último se escribió al revés durante un tiempo: «una por taller y no apilable, porque si no la
jugada óptima sería rodear un taller de cocheras». Y lo que pasó fue peor que la jugada óptima. Un
jugador puso **seis cocheras** alrededor de su Trípode —seis celdas, trece mil doscientas monedas— y
siguió desplegando cuatro máquinas, sin un aviso en ninguna parte: ni en el catálogo, ni en el panel
del taller, ni en el mapa. **Una regla que el juego no enseña no es una regla, es una trampa.**

Y mirada de cerca, rodear un taller de cocheras es una jugada legítima: ocho celdas que no son
bancos ni fábricas, alrededor de un taller que además hay que subir para que las máquinas valgan
algo — y con el tope de tres frentes, las plazas de más se quedan en casa. Así que apilan, y
lo que se arregló de verdad fue **hacerlo visible**:

* el mapa dibuja una **rampa de hormigón** con huellas de rodadura entre la cochera y **su** taller,
  porque dos edificios que comparten frontera no se ven conectados (`paintAprons`);
* el panel del taller dice cuántas de sus plazas vienen de cocheras (`serialize_soldier.garage`);
* y el panel de una cochera dice de qué taller es, con un botón para pasarla a otro de los que toca.

#### La cochera **pertenece** al taller, y esa es una columna

La adyacencia sola tenía un agujero que costó encontrar: una cochera plantada en la **esquina entre
dos talleres** se pagaba una vez y daba una plaza **a cada uno**. Ocho celdas bien colocadas
duplicaban dos parques por el precio de uno, y —otra vez— nada en la pantalla lo decía: el mapa
dibujaba las dos rampas y el panel decía «da una plaza a X y a Y», las dos cosas tan tranquilas.

Así que la pertenencia dejó de deducirse y pasó a ser un dato: `Parcel.attached_to`. Con eso:

* **se elige al construir.** Sin taller al lado no se puede poner —una cochera suelta no hace nada,
  y cobrarla era vender humo—, y si toca dos, el servidor se la da por omisión **al que va corto de
  plazas** y la ficha ofrece pasarla al otro con un clic (`views.attach_garage`). Preguntar antes de
  cobrar habría sido un diálogo en medio de una compra que casi siempre tiene una sola respuesta.
* **la cuenta es de uno.** `support.garage_bonus` cuenta anexos, no vecinos.
* **el conjunto se muda entero.** Mudar el taller mueve sus cocheras con la misma forma, y si el
  bloque no cabe, no se mueve nada: medio bloque mudado no es un edificio. En el mapa la pulsación
  larga levanta las nueve casillas a la vez y el fantasma enseña el bloque completo sobre el
  destino, en verde si cabe y en rojo si no. Las casillas que el propio bloque deja atrás cuentan
  como libres, así que el conjunto se puede correr una casilla o girar sobre sí mismo.
* y **una cochera no se separa de su taller**: se puede mudar sola, pero solo a otra casilla que lo
  siga tocando.

Esto es la mitad buena de «N talleres por chasis» sin su mitad rota (ver 2.4): la cantidad se paga
con **terreno**, que es la moneda de este juego, y la calidad se sigue pagando con **dinero**, que
es la escalera del taller. Dos ejes, dos monedas, y el hito «al nivel 5, dos autómatas» sigue
siendo un regalo por encima de lo que ya tengas.

**Pero esta va después de agrandar el tablero**, y no por gusto: La Serpiente tiene 16 huecos
seguros y un ejército completo ya son 15. Seis cocheras son seis plazas que no caben.

### 2.4 Volver a N talleres por chasis, y por qué no

La pregunta directa: ¿se puede volver a varios talleres del mismo chasis? La respuesta está escrita
en el código, en `BuildingBlueprint.unique`: **si se pudieran levantar diez Trípodes, subir de nivel
no tendría rival**. Con el precio que tenía el taller cuando se construía, una parcela más costaba
320 monedas y daba una máquina; llevar un taller del 1 al 5 cuesta **3.760** —567 + 765 + 1.033 +
1.395— y da una. La escalera entera se convierte en la opción mala, y con ella se cae el bucle del
juego —farmear dinero para subir talleres— y los hitos que hacen que subir se note.

La Cochera es la versión segura de la misma idea: **aditiva, tope por adyacencia, y no compite con
subir de nivel** porque no es un taller, es un anexo — literalmente, desde que la pertenencia es una
columna: la cochera es una parte del edificio del taller y se muda con él. Una cochera trae una copia más de lo que ya
tienes, al nivel que ya tenía; que las máquinas sean *mejores* sigue costando dinero.

### 2.5 Y la tabla de qué toca cada una

| propuesta | qué mueve | coste | ¿mueve la frontera medida? |
| --- | --- | --- | --- |
| 2.1 dos plazas de salida | los primeros niveles | un renglón | sí, y hay que remedirla |
| 2.2 alambrada | el dinero sobrante | pequeño, patrón conocido | sí, poco y en todos los niveles |
| 2.3 Cochera | el techo del ejército | un edificio más | sí, mucho — pide tablero mayor |
| 2.4 N talleres | nada bueno | — | rompe la escalera |

---

## 3. El tablero: qué es pintura y qué son las reglas

La idea de quitar las celdas y colocar libre es buena y va en la dirección correcta. Pero antes hay
que separar dos cosas que hoy se ven igual, porque una es barata y la otra es un proyecto.

### 3.1 El número que lo decide todo

El alcance es **distancia de Chebyshev**. Un alcance 2 cubre un cuadrado de 5×5: **24 casillas**.
El mismo alcance 2 en distancia euclídea —un círculo— cubre **12**. Exactamente la mitad.

Así que «colocar libremente» no es un cambio de interfaz: obliga a que el alcance sea un círculo, y
un círculo **le quita la mitad de la cobertura a todas las máquinas del juego**. Todos los números
de la escalera —alcance 2, 3, 4, 5; radio de estallido 1, 2, 3; «el rodillo tapona 2 casillas de
camino»— están dichos en casillas cuadradas y habría que volver a decirlos y a medirlos.

Y hay una prueba de que la cuadrícula no es solo pintura: `paintReach` dibuja **un cuadrado**,
porque el cuadrado es la verdad de la regla. La cosa más cuadriculada de la pantalla es la única
que está siendo honesta.

> **Nota posterior.** «La mitad de la cobertura» es cierto como área y **engañoso como conclusión**:
> lo que decide un asedio no es el área que cubre una máquina, es cuánto camino cubre. Medido así, la
> conversión es `r = R + 1` y no un factor de dos. Ver 5.1 y 5.2, que corrigen este párrafo.

### 3.2 Nivel 1 · Los obstáculos como zonas (pintura, y ya)

Hoy cada casilla de escombro dibuja **una pieza de nido**: un montículo, una torre, un arco. El
propio comentario de `paintStructure` cuenta el problema — «con todas las casillas llevando torre,
el laberinto se convertía en un bosque de bultos idénticos y volvía a leerse como cuadrícula» — y
lo alivió metiendo variedad, que no es lo mismo que arreglarlo.

Lo que hay que hacer es lo que ya se hizo con el suelo de la colonia y funcionó: **una sola mancha
por grupo conectado de escombro**, con el contorno orgánico, y las piezas de nido *encima* de la
mancha y no una por casilla. La maquinaria existe — `blobPath` en `shapes.js` y `paintColonyGround`
en `terrain.js` son exactamente esto — y el resultado es que un grupo de 3×3 casillas deja de ser
nueve bultos y pasa a ser **una formación rocosa**.

Lo mismo con las tres superposiciones que pintan rectángulos por casilla: la franja de peligro, la
rejilla de colocables y la mancha de alcance. Fusionadas en una región con contorno, dejan de ser
mosaicos. **Nada de esto cambia una sola regla**, y se lleva por delante la mayor parte de lo que
se ve cuadriculado.

### 3.3 Nivel 2 · Tableros más grandes y más finos (sin tocar reglas)

Duplicar la resolución: 13×11 pasa a 26×22, y los huecos seguros de 16 a unos 60. El alcance 2 pasa
a 4, el radio 1 a 2, y todo lo demás sigue igual porque el motor no sabe cuánto mide una casilla.

Lo que gana: **sitio para las unidades nuevas** de la sección 2 —que es el bloqueo real—, obstáculos
que ocupan 2×2 o 3×3 y por tanto se leen como zonas de forma natural, y una colocación que engancha
a media casilla en vez de a una entera, lo cual se nota mucho más de lo que parece.

Lo que cuesta: redibujar las tres plantillas —que son ASCII y se dibujan a mano en diez minutos—,
duplicar los números de alcance y radio en una migración, y volver a medir. Es una décima parte del
trabajo del nivel 3 y entrega buena parte de la sensación.

### 3.4 Nivel 3 · Geometría continua, y la sorpresa que hay dentro

Colocación libre de verdad. Y aquí está lo que no me esperaba al mirarlo:

**Los bichos no necesitan la cuadrícula, y casi la han dejado de usar ya.** Siguen una ruta fija que
`walked_paths` ya devuelve **ordenada** —se ordenó precisamente para que el cliente pudiera dibujar
una curva en vez de cuadrados— así que la posición de un bicho puede ser **un solo número**: cuánto
ha recorrido de la polilínea. Eso es más simple que el campo de distancias y el paso casilla a
casilla que hay hoy. La simulación no crece: se encoge.

Lo que sí cambia de verdad:

- **El alcance pasa a ser un círculo**, con la mitad de cobertura (3.1). Es el cambio grande.
- **Las plantillas ASCII se quedan** como formato de autoría —son buenísimas para eso— y en tiempo
  de ejecución se convierten en tres cosas: una polilínea suavizada para la ruta, polígonos
  suavizados para los obstáculos, y una máscara de dónde se puede plantar. Así los tres tableros
  siguen siendo tres tableros que se aprenden, que es la otra ley del asedio.
- **La legalidad se vuelve continua**: dentro de la arena, fuera de los polígonos, y a cierta
  distancia de la línea del camino. Es la misma regla de hoy dicha con números reales.
- **El rodillo** deja de «taponar N casillas» y pasa a cubrir un tramo de longitud del camino.
- **`_best_blast`** deja de elegir casilla y pasa a muestrear puntos del camino.
- **El determinismo se mantiene**: solo simula el servidor, y el cliente reproduce fotogramas. Los
  flotantes no son un problema porque nadie los recalcula en el otro lado.

### 3.5 Lo que se lleva por delante el nivel 3

Para decidirlo con los ojos abiertos:

- `siege.py` entero en su parte geométrica: `distance_field`, `walked_paths`, `chebyshev`,
  `_nearest`, `_best_blast`, `standable`, `placeable`, y el movimiento por *cooldown* de casilla.
- El renderizador de la arena (`render/arena.js`, 556 líneas, casi todo por casilla) y la interfaz
  de colocación de `SiegeCanvas`.
- `balance.competent_spots`, que es el jugador simulado con el que se mide toda la dificultad — y
  con él **todas las cifras medidas del juego**, incluido el radio del sector, que se eligió midiendo
  hasta dónde llega un ejército completo.
- Una parte grande de las 160 pruebas: las que hablan de coordenadas de tablero.

No es una razón para no hacerlo. Es la razón para hacerlo **después** de 3.2 y 3.3, y para hacerlo
como un proyecto con su propia medición, no de paso.

### 3.6 Y el mapa del mundo, que es otra cosa

Las celdas del mapa del mundo **no se pueden quitar**: la celda es la unidad de conquista, de
propiedad y de defensa. Quitarlas es quitar el juego.

Lo que sí queda cuadriculado ahí y se arregla barato: **los edificios están centrados en su celda**,
así que la ciudad se lee como una retícula de objetos. Un desplazamiento pequeño y determinista por
`cellHash` —hasta un 18 % de celda, más un pelo de escala— rompe la retícula sin mover nada de la
lógica. Son cinco líneas en `drawBuilding` y es probablemente la mejor relación entre lo que cuesta
y lo que se nota de todo este documento.

---

## 4. Lo que yo haría, y en qué orden

1. **Dos plazas de salida para el Trípode** (2.1). Un renglón, y arregla lo que de verdad duele: que
   durante las primeras horas no haya ninguna decisión de colocación. Remedir la escalera.
2. **El desplazamiento de los edificios en el mapa** (3.6). Cinco líneas, y el mapa del mundo deja
   de leerse como una retícula.
3. **Los obstáculos como zonas y las superposiciones fusionadas** (3.2). Sin tocar reglas, y se lleva
   la mayor parte de lo cuadriculado de la arena.
4. **La alambrada** (2.2). Le da destino al dinero y una jugada nueva, con un patrón que ya existe.
5. **Tableros más grandes y más finos** (3.3). Es el que abre sitio, así que va antes que la Cochera.
6. **La Cochera** (2.3), ya con sitio donde poner lo que da.
7. **Geometría continua** (3.4), como proyecto aparte y con su medición.

Del 1 al 4 son cambios pequeños que atacan las dos quejas por su lado barato. Mi apuesta es que
después del 3 el tablero ya no se vea cuadriculado, y entonces el 7 pasa a ser una decisión de gusto
y no una necesidad — que es un sitio mucho mejor desde el que tomarla.

---

## 4bis. Lo que se aprendió haciendo los cuatro primeros

**Las dos plazas no mueven el final, y eso era lo que había que comprobar.** La frontera del Trípode
pasa del anillo 2 al 4 en el nivel 1, y en los niveles 15 y 20 **no cambia nada**: con tres plazas o
con cuatro se llega al mismo sitio, porque al final el cuello de botella es el tablero y el daño de
sobra no mata a nadie más. Eso importa más de lo que parece: el radio 50 del sector se eligió
midiendo hasta dónde llega un ejército completo, así que si esto hubiera movido el techo habría
habido que mover el borde del mundo.

**Dónde poner el hito de alcance daba igual.** Se midieron las cuatro posiciones —niveles 3, 4, 5 y
6— y las tres últimas dan exactamente la misma curva. Con dos plazas, lo que decide la frontera es
el daño cruzando la vida de un bicho, no el alcance. Se quedó donde estaba: mover un número para no
cambiar nada es peor que no tocarlo.

**Y destapó un bug que llevaba tiempo escondido.** `Soldier.deployed` significa «no le quedan plazas
libres», y la mudanza de un taller se prohibía con esa pregunta. Con una sola plaza las dos
preguntas —«¿está en el frente?» y «¿no le quedan plazas?»— daban la misma respuesta, así que el
error no se veía; con dos, un taller con una máquina peleando se podía mudar. Ahora hay
`Soldier.at_front` y cada una contesta lo suyo.

**El truco de las manchas tenía una trampa.** `blobPath` llama a `beginPath`, así que un bucle de
`blobPath` no dibuja una masa: dibuja **la última mancha del bucle**. La primera versión de las
formaciones salió como un guijarro por grupo. Ahora hay `blobInto`, que añade al trazado que haya, y
`blobPath` es esa función con un `beginPath` delante.

**Y la medición se queda corta a propósito.** El jugador simulado de `balance.py` **no pone
alambradas**, así que las cifras que da son un suelo: una celda que el banco de pruebas declara
imposible puede ser tomable cableando el tramo largo. Meterlas en el simulador sería medir mejor y
también mover todas las cifras publicadas del juego; por ahora es más honesto decir que el número es
un mínimo.

**Y el paso 5 salió al revés de como estaba propuesto, por dos mediciones.**

La propuesta era duplicar la resolución: celdas más pequeñas, tablero más grande, misma forma. **No
cabe.** El camino de la Serpiente son 36 casillas y un bruto tarda tres ticks en cada una, o sea 108
de los 160 de `MAX_WAVE_TICKS`. Al doble, los bichos lentos no llegarían nunca y la oleada se
«ganaría» por agotamiento del reloj — el mismo régimen sin sentido que aparecía más allá del anillo
60 antes de cerrar el sector. Y aunque cupiera, la oleada tardaría el doble en verse: una animación
que se repite doscientas veces por partida no puede duplicar su duración.

La segunda medición dijo *dónde* estaba el problema de verdad. Los huecos útiles no son los del
tablero, son los de una **banda alrededor del camino** a distancia 2 o más:

```
 tablero        ruta   alc2   alc3   alc4
 serpiente        35     16     16     16
 pinzas           21     22     26     32
 desfiladero      13     20     32     32
```

La Serpiente estaba **tapada a 16 pase lo que pase con el alcance**: con los pliegues a una fila,
todo lo legal cae a distancia exactamente 2, así que subir el alcance no abría ni un hueco. Y
dieciséis es menos que las quince máquinas de un ejército completo más las seis que daría la
Cochera. Los otros dos tableros no eran el techo; el techo era uno, y era ése.

Así que la galería creció **hacia dentro y solo en uno de los dos pliegues**: la de abajo pasa a dos
filas —22 huecos— y la de arriba se queda fina a propósito. Engordar las dos daba 30 y se llevaba
por delante la lección del tablero: con tres filas de separación ninguna galería cubre dos tramos, y
el hueco bueno deja de existir. Ahora hay nueve casillas premium que cubren dos tramos y dieciocho
ordinarias que cubren uno, que es una decisión mejor que la que había.

Y el cambio **no mueve la dificultad**: la curva medida es idéntica antes y después, porque la
frontera la limita el daño contra la vida del bicho y no la cantidad de huecos. Lo que da es
capacidad para lo que viene.

**La Cochera obligó a decidir de dónde salen las plazas.** `Soldier.slots` no tenía forma de saber
qué hay al lado de su taller, y hacer que lo preguntara habría sido una consulta por autómata. Se
resolvió al revés: `Player.soldiers` **sella** el número al construir la lista, que es el único sitio
que ya tiene las parcelas cargadas, y el modelo solo pregunta a la base de datos si nadie se lo ha
sellado. Y el primer intento estaba mal de una forma instructiva: sellaba mirando `homes`, que son
las parcelas **con taller** — y una cochera no es un taller, así que no veía ninguna nunca.

Medido: con las seis cocheras puestas un ejército de final de partida pasa de 16 máquinas a 21 y la
frontera se mueve **un anillo**, del 52 al 53. Y caben, porque el paso 5 subió el tablero más
estrecho a 22 huecos. El borde del sector sigue en el 50, así que ahora el final de la partida lo
limpia con unos tres anillos de margen en vez de justo: si se quisiera volver a tener el borde
exactamente en el techo, es una línea en `GAME_WORLD_RADIUS`.

**Dos cosas de dibujo que sí eran reglas y se han quedado.** La mancha de alcance sigue siendo un
cuadrado, porque el alcance *es* Chebyshev y un círculo mentiría sobre cuatro esquinas —solo se le
han redondeado las esquinas para que no parezca la celda de una tabla— y las costuras de casilla
siguen dibujándose mientras se coloca, porque la colocación sigue enganchando a casillas y eso hay
que poder verlo. Cada cosa cuenta una: la región dice **dónde** y las costuras dicen **la unidad**.

---

## 5. El paso 7: colocación libre y alcance circular

Lo que se pidió, en una frase: **hoy cada autómata parece tener su parcela, y no debería.** Se colocan
en una rejilla mucho más fina —tan fina que se puedan poner casi pegados, con un límite— y disparan
en **círculo** y no en cuadrado. Y sólo al colocar: una máquina puesta no se mueve.

**Está hecho.** Lo que sigue es el plan con el que se hizo, y en 5.8 lo que se aprendió haciéndolo.

### 5.0 Antes de nada: hay una regla que no existe

Mientras se escribía esto salió una cosa que cambia el diseño, y la encontró una pregunta: *«no
entiendo lo de comer golpes; los autómatas no tienen vida»*. Correcto, y las consecuencias son tres.

**Un atacante no golpea a un autómata.** Nunca. Lo único que hace un bicho es **drenar terreno
cuando llega a la cabeza de puente** (`GAME_SIEGE_DRAIN` por el `drain` de su casta). Las tres
palancas de una casta son vida, velocidad y drenaje; ninguna toca a una máquina.

De ahí:

1. **La franja roja de peligro era mentira.** Se dibujaba alrededor del camino con este comentario
   encima: «un autómata justo fuera de la franja no recibe un golpe, uno dentro se lleva la paliza».
   Venía de un diseño anterior en el que los soldados tenían vida y sobrevivió al diseño. **Ya no
   está.** Lo único que sí es regla —no se puede plantar *encima* del camino, salvo el rodillo— ya se
   ve, porque el camino se dibuja como camino.
2. **`enemy_power` es dato muerto.** `enemy_power(ring)` se calcula, se guarda en cada bicho, viaja en
   la grabación y en el informe… y no hace nada. No se enseña en pantalla, así que no engaña a nadie,
   pero hay que quitarlo antes de que alguien lo use creyendo que significa algo.
3. **El jugador simulado se estaba atando una mano**, y da igual. `competent_spots` exige distancia 2
   o más del camino «porque un atacante solo golpea lo que tiene pegado». Como la regla no existe, la
   restricción sobra — pero **medido, no cambia nada**: con alcance de Chebyshev la cobertura a lo
   largo del camino es `2R+1` tanto desde distancia 1 como desde distancia R, y la frontera sale
   idéntica con y sin la regla (9, 14, 21, 27, 33). Con el círculo dejará de dar igual, y entonces
   hay que quitarla o el simulador medirá por debajo de lo que un jugador puede hacer.

### 5.1 Y de ahí sale la decisión nueva del asedio

Ésta es la consecuencia buena, y es el argumento de fondo para el círculo:

> **Con un cuadrado, a qué distancia del camino te pones no cambia nada. Con un círculo, sí.**

Un cuadrado de lado `2R+1` cubre `2R+1` casillas de camino sea cual sea la distancia perpendicular,
mientras quepa. Un círculo de radio `r` a distancia `d` cubre `2√(r²−d²)`: pegarse cubre más y
alejarse cubre menos. Así que la colocación libre + el círculo **crean una decisión que hoy no
existe** — y no hace falta inventar ningún castigo por acercarse, porque el castigo ya está y es la
geometría del tablero: **pegarse al camino sólo se puede donde el tablero deja**.

Y ahí los tres tableros son radicalmente distintos, medido:

```
 tablero        colocables   a distancia 1   a distancia ≥2
 serpiente              27               3               24
 pinzas                 38               6               32
 desfiladero            51              19               32
```

En La Serpiente casi no se puede pegar —sus pliegues están separados por un muro, así que lo legal
cae a distancia 2— y en El Desfiladero, que es campo abierto, se puede pegar en diecinueve sitios.
Hoy esa diferencia **no significa nada**; con el círculo, cada tablero pasa a tener su propia
respuesta a «¿me acerco?», que es justo lo que tres tableros que se aprenden tienen que tener.

El precio: las galerías de los tres se dibujaron cuando la distancia era irrelevante. Después del
círculo hay que volver a mirarlas, y probablemente a retocarlas.

### 5.2 El número de la conversión: `r = R + 1`

El alcance de hoy es Chebyshev. Para que una máquina siga cubriendo el mismo trozo de camino desde la
misma distancia hace falta `2√(r²−d²) = 2R+1`, o sea `r = √(d² + (R+½)²)`:

```
 alcance hoy   r si se mide pegado (d=1)   r si se mide a distancia 2
       2                 2,69                        3,20
       3                 3,64                        4,03
       4                 4,61                        4,92
       5                 5,59                        5,85
```

La conversión honesta está entre las dos columnas, así que **`r = R + 1`** cae dentro del rango en
toda la escalera y es la regla que se propone: alcance 2 → radio 3, 3 → 4, 4 → 5, 5 → 6. Quien se
acerque cubrirá algo más de lo que cubre hoy y quien se aleje algo menos, que es exactamente la
decisión que se quiere crear.

Los otros dos radios van aparte:

- **La salpicadura del mortero** es un área, no una longitud: `r = R·√2` (1,41 · 2,83 · 4,24), que es
  lo que hace falta para seguir cogiendo las diagonales.
- **El rodillo** («machaca lo que tiene pegado», alcance 1-2) pasa a `r = R·√2` por el mismo motivo.

Y una advertencia: esto es una conversión para *arrancar*, no un resultado. Con la distancia pasando
a decidir algo, **la escalera hay que volver a medirla entera**.

### 5.3 Cómo se coloca: rejilla fina y huella

La rejilla no desaparece del todo: **se hace muy pequeña**. Es más simple que la geometría continua
pura, hace exactamente lo que se pide —máquinas casi pegadas— y no obliga a reescribir la validación.

- **Paso de la rejilla: 1/8 de casilla.** A tamaño de juego eso es un enganche de ocho píxeles: se
  siente libre y sigue siendo un entero, así que el determinismo y la comparación de posiciones no
  cambian de naturaleza.
- **Huella: radio 0,35 casillas**, o sea 0,7 de separación mínima entre centros. Es lo que impide
  apilarlas, y es el «límite» que hay que poner. Sale del dibujo: el cuerpo de un autómata mide
  algo más de media casilla, así que 0,7 es «casi tocándose» sin solaparse.
- **La huella se ve al colocar.** Un límite invisible es un error del servidor esperando a pasar: el
  cursor lleva su círculo de huella y las máquinas puestas llevan el suyo, así que se ve dónde cabe
  la siguiente antes de pulsar.

Lo que esto le hace a la capacidad: con separación 0,7 entran del orden de dos máquinas por casilla
cuadrada, así que las 27 posiciones legales de La Serpiente pasan a ser del orden de cincuenta
sitios. **El suelo deja de ser el techo** y el techo pasa a ser el ejército —las plazas de los
talleres y las cocheras— que es donde tiene que estar. Con eso, el problema del que salió todo este
documento queda cerrado por los dos lados.

### 5.4 Y una vez puesta, no se mueve

La regla que se pide es que colocar sea definitivo. Hoy no lo es: durante una oleada no se puede
mover a nadie, pero **entre oleadas sí**, y retirar devuelve el dinero — con este motivo escrito en
`recall_unit`: «colocar es un borrador y no un compromiso; probar tres reparticiones antes de darle a
oleada tiene que ser gratis, o el jugador aprende a no probar».

Las dos cosas son razonables y no caben juntas, así que hay que elegir. Tres lecturas, de menos a más
estricta:

| regla | qué se gana | qué se pierde |
| --- | --- | --- |
| como hoy: libre entre oleadas | probar es gratis siempre | la primera colocación no compromete |
| **congelado al lanzar la primera oleada** | la colocación inicial es una decisión de verdad, y un clic mal dado antes de empezar no cuesta nada | se puede recolocar en el borrador |
| congelado al colocar | máxima tensión | un clic mal dado con precisión de un octavo de casilla se paga, y eso enseña a no probar |

**Recomiendo la del medio**, y no por prudencia: con la rejilla ocho veces más fina, un clic mal dado
deja de ser «me equivoqué de casilla» y pasa a ser «se me fue un píxel». Cobrar por eso no crea
tensión, crea cuidado — que es lo contrario de jugar. Congelado al lanzar la oleada, la decisión
sigue siendo definitiva en el único momento en el que importa: cuando empieza la pelea.

Es una línea de código en cualquiera de las tres, así que la decisión se puede cambiar después de
probarla.

### 5.5 Las fases

Cada una se entrega sola y ninguna deja el juego a medias.

**Fase 0 · Quitar lo que no existe.** La franja de peligro (hecho), el comentario que la justificaba
en `competent_spots` (hecho), y `enemy_power` con todo lo que arrastra. Va primero porque es lo que
evita balancear contra fantasmas.

**Fase 1 · Los bichos se mueven en continuo.** La ruta pasa a ser una polilínea y la posición de un
bicho, la distancia recorrida sobre ella. Desaparece el paso por *cooldown*; `distance_field` se
queda, porque es lo que convierte la plantilla ASCII en la ruta — deja de correr **por tick** y pasa a
correr una vez, al construir el tablero. Las unidades siguen en casillas enteras y el alcance sigue
cuadrado. **Se mide:** que la curva no se
mueva y que la oleada dure los mismos ticks.

**Fase 2 · El alcance se hace círculo.** La conversión de 5.2 en una migración, y `_nearest`,
`_best_blast`, el frío y el rodillo pasan a distancia euclídea. Se quita la distancia mínima de
`competent_spots`. **Se mide:** la frontera por nivel y el anillo del final. Aquí es donde las cifras
se mueven y hay que estar dispuesto a retocar la escalera **y las galerías de los tres tableros**.

**Fase 3 · La rejilla se hace fina y aparece la huella.** Las coordenadas de una unidad pasan a
octavos de casilla, la legalidad incorpora la separación mínima, y el cursor dibuja la huella.
**Se mide:** cuánto gana pegarse al camino en cada uno de los tres tableros. Si en alguno pegarse gana
siempre y sin coste, es que ese tablero necesita muro.

**Fase 4 · Los obstáculos se hacen polígonos.** La máscara de escombro pasa a contornos suavizados y
la legalidad deja de mirar casillas. Va la penúltima a propósito: el paso 3 de este documento ya hizo
que **se vean** como zonas, así que esto es precisión, no aspecto.

**Fase 5 · La limpieza.** Se van las costuras de casilla, el recuadro del hueco bajo el cursor y la
rejilla de casillas legales — los tres decían «la unidad de colocación es la casilla». `chebyshev` y
`standable` **se quedan**, degradados: ya no miden el combate, pero siguen valiendo para lo que de
verdad razona por casillas — el jugador simulado, la alambrada y la vecindad del mapa del mundo. Dos
geometrías conviviendo es peor que cualquiera de las dos, pero una regla de casillas para lo que es de
casillas no es una segunda geometría.

### 5.6 Qué se mide, siempre lo mismo

1. **La frontera por nivel** (`manage.py balance`): la diagonal suave, sin muros ni saltos nuevos.
2. **El anillo del final**, con los seis chasis al tope y las cocheras puestas: tiene que seguir
   cayendo el borde del sector.
3. **La duración de una oleada en ticks**: el techo es `MAX_WAVE_TICKS = 160` y la Serpiente ya gasta
   108 con un bruto. Es la cifra que mató la idea de duplicar la resolución del tablero.

### 5.7 Los bichos siguen sobre rieles, y está decidido

El camino de los bichos es fijo y no se desvían: lo siguen y punto. Eso está confirmado y es lo
correcto — si los bichos fueran a donde quisieran, la colocación pasaría de «cubro el camino» a
«tapono el hueco», el jugador simulado con el que se mide toda la dificultad no se podría escribir, y
los tres tableros perderían sus lecciones porque su lección *es* su camino.

Lo que la fase 1 sí da es que **se vean** libres: en continuo un bicho recorre una curva en vez de
saltar de casilla en casilla, y veinte a distintas velocidades se leen como un enjambre suelto por el
corredor y no como fichas en un tablero.

### 5.8 Lo que se aprendió haciéndolo

**La fase 1 no cambió ni una cifra, y eso era la prueba.** Los bichos pasaron de saltar de casilla a
recorrer una polilínea y la curva salió **idéntica** (4, 4, 9, 9, 12, 13, 14, 14). Es lo que tenía
que pasar: un bicho de velocidad 2 avanza media casilla por tick y llega en los mismos ticks que
antes; lo único que cambió es que existen las posiciones intermedias.

Y en el cliente hubo que **quitar** algo para que se notara. La interpolación entre fotogramas tenía
aceleración y frenada, puesta ahí para disimular el salto de casilla; con el dato ya continuo, ese
suavizado volvía a meter el tirón que venía a quitar. Ahora es lineal, y el bote de la zancada va
atado a la distancia recorrida en vez de al tick.

**La fase 2 mejoró la curva, y eso no estaba en el plan.** Con el alcance circular y la distancia
mínima fuera del jugador simulado, el muro del nivel 2 desapareció: `4, 4, 9, 9` pasó a `4, 7, 7, 9`
y el salto más grande bajó de cinco anillos a tres. El anillo del final se queda en 52, así que el
borde del sector sigue en su sitio.

**Y el «2» estaba cableado en más sitios de los que parecía.** El radio base subió de 2 a 3 al pasar
a círculos y `balance.py` seguía con `default=2`, así que el jugador simulado peleaba con un tercio
menos de alcance del que tiene y el nivel 1 dejó de poder tomar el primer anillo. La lección es la de
siempre aquí: **el banco de pruebas tiene que leer la configuración, no una copia**. Ahora
`base_reach` la lee de la base de datos, como ya hacía con el daño y con la escalera.

**La fase 3 dejó un error de media casilla suelto, y apareció tres veces:**

* Las pruebas mandaban `x=5, y=4` —una casilla— donde la API espera un punto, y un par entero es la
  **esquina**, media casilla más cerca del camino. Con eso el servidor rechazaba con razón la mitad
  de las colocaciones que las pruebas daban por buenas. Ahora hay un ayudante `at()` y la conversión
  está en un solo sitio.
* `balance.fighters_for` tenía el mismo fallo y fue más caro de ver, **porque no falla**: coloca las
  máquinas en las esquinas y la medición sale peor sin que nada se rompa. Le costó dos anillos al
  nivel 2, y solo se detectó porque la curva volvió a la de antes de la fase 2 sin motivo.
* `_fighter` sumaba medio para convertir casilla en centro, y hubo que quitarlo justo cuando las
  unidades pasaron a guardarse en continuo. Un desplazamiento que primero se añade y luego se quita
  es exactamente el tipo de cosa que se olvida en un sitio.

**La huella la fijó el dibujo, no el diseño.** Se propuso 0,7 de separación mínima. Con ese número,
dos máquinas en el mínimo legal se solapaban casi del todo en pantalla —un autómata mide 0,78 de
casilla de ancho— y eso no se lee como «apretadas», se lee como una encima de otra. Con **0,8** se
tocan y se distinguen. Y el límite se dibuja: un círculo en el cursor y otro en cada máquina puesta,
porque un tope invisible es un error del servidor esperando a pasar.

**Con la colocación libre se cayeron tres dibujos.** Las costuras de casilla, el recuadro del hueco
bajo el cursor y la rejilla de casillas legales decían todos lo mismo —«la unidad de colocación es la
casilla»— y ya no lo es. En su lugar está la huella. La rejilla de casillas legales sigue viva para lo
único del asedio que sí va por casillas: la alambrada.

**Y «una vez puesta no se mueve» quedó en la lectura del medio**, la que se recomendó: mover y
retirar se pueden hasta que se lanza la primera oleada, y a partir de ahí no. Con el cursor enganchado
a octavos, un clic mal dado deja de ser «me equivoqué de casilla» y pasa a ser «se me fue un píxel»,
y cobrar por eso no crea tensión, crea cuidado. Reforzar en caliente sigue existiendo: lo que se
congela es **mover**, no añadir.

---

## Apéndice · El fragmento que mide los tableros

```python
from marsform import boards, siege as engine

for a in boards.ARCHETYPES:
    b = boards.parse_template(a['rows'])
    b['paths'] = engine.walked_paths(b, {tuple(c) for c in b['rubble']})
    b['route'] = [list(c) for c in sorted({tuple(c) for p in b['paths'] for c in p})]
    route = [tuple(c) for c in b['route']]
    floor = placeable = safe = 0
    for x in range(b['width']):
        for y in range(b['height']):
            if [x, y] in b['rubble']:
                continue
            floor += 1
            if not engine.placeable(b, x, y):
                continue
            placeable += 1
            if min(engine.chebyshev(x, y, rx, ry) for rx, ry in route) >= 2:
                safe += 1
    print(a['key'], b['width'], b['height'], floor, placeable, safe, len(route))
```
