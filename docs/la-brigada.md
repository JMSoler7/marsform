# La brigada: conquistar sin tablero

> **Estado: implementado y encendido por omisión.** Tomar una celda es una obra en el mapa. El tower
> defence **no se ha borrado**: vive detrás de `GAME_CONQUEST_MODE=siege`, con sus pruebas en verde.
>
> | qué | dónde |
> | --- | --- |
> | el modelo, las fases y los oficios | `operations.py` |
> | el estado que se guarda | `models.Operation` / `models.OperationUnit`, `migrations/0035` |
> | el reloj | `views._advance_operations`, colgado de `_tick` |
> | el premio, compartido con el asedio | `views._take_cell` |
> | los extremos | `operations/start/`, `operations/assign/`, `operations/abandon/` |
> | el interruptor | `settings.GAME_CONQUEST_MODE` |
> | la prisa de la apertura | `settings.GAME_OPERATION_HASTE`, `Operation.haste`, `migrations/0036` |
> | el panel | `components/OperationPanel.jsx`, `game/operations.js` |
> | el tutorial | `game/tutorial.js`, `components/Coach.jsx`, y la marca en `MapCanvas` |
> | las puertas del mapa | `operations.PHASES` (`ring`), `phases_for`, `game/locks.js` |
> | la obra en el mapa | `render/worksite.js`, y la cacería mudada en `MapCanvas` |
> | las pruebas | `OperationTests` (modo obra) y `ColonyTests` y subclases (modo asedio) |

---

## 0. El diagnóstico: el tablero te saca del mapa

El asedio funcionaba y estaba medido. Lo que tenía en contra no era el balance:

> Pulsas una celda, se funde a negro, y apareces en un tablero de 13×11 que no tiene tu muralla, ni
> tus edificios, ni el nido que llevabas veinte minutos mirando. Todo lo que la dirección artística
> construyó para que el sitio importe se apaga justo en el instante en que se decide algo.

Y encima el tower defence pedía una cosa que este juego no quiere pedir: estar delante. Una colonia
con economía de caudal, obras de seis horas y una cámara que se pasea por un planeta es un juego de
**volver**, no de sentarse a jugar tres oleadas.

Así que la pregunta no fue «qué género en vez de tower defence» sino **«cómo se pelea sin salir del
mapa»**.

---

## 1. El modelo: las máquinas tienen oficio

Los seis chasis dejan de ser un ejército y pasan a ser una **brigada**. Cada uno es un verbo:

| máquina | en el asedio | como oficio |
| --- | --- | --- |
| Zumbador | presta alcance | **prospecta** — es lo único que ve lo que hay debajo |
| Oruga | daño en área | **rompe** — abre el suelo y derriba la quitina |
| Trípode | dispara | **escolta** — lo único que mantiene la obra viva |
| Rodillo | aplasta lo pegado | **allana** — sella túneles y deja la celda construible |
| Nevera | congela | **enfría** — un túnel hondo echa gas caliente y hay que bajarlo |
| Remachadora | recose control | **apuntala** — una galería grande se hunde si no se apuntala |

Y tomar una celda es una obra de **las fases que su anillo haya abierto**, cada una con su oficio y
sin la cual no avanza:

```
  anillo   fases                                                 chasis que pide
   1-5     limpieza                                              Trípode
   6-7     enfriado · limpieza                                    + Nevera
   8-9     enfriado · brecha · limpieza                           + Oruga
  10-12    prospección · enfriado · brecha · limpieza             + Zumbador
  13-16    ... · consolidación                                    + Rodillo
   17+     ... · apuntalado                                      + Remachadora
```

**Y la apertura no es solo de la conquista.** Construir es instantáneo mientras falte un eslabón
(`opening_build`), y el **primer ascenso de un puesto** también lo es mientras la colonia siga en la
apertura (`opening_upgrade`). El segundo hace falta porque el último paso del tour es subir el
taller del Trípode, y ahí la cadena ya está montada: la prisa está apagada justo entonces, así que
el tour hacía todo al momento y se quedaba clavado nueve minutos en el paso once, más de lo que dura
el resto del tutorial junto. Por eso se mide con otra regla y no tocando `haste`: la prisa habla de
la cadena, y esto habla de que es el primer ascenso de la partida. Lo que no cambia en ningún caso
es **el precio**: la apertura siempre ha sido de reloj y nunca de cartera.

**Ésta es la escalera del juego, y es la frontera del modelo.** Un asedio se podía *perder*, así que
había celdas imposibles; una obra solo tarda, así que sin puertas el anillo 30 es el anillo 1 con
siete horas de paciencia. Aquí lo que te para no es un número: es que esa celda tiene fase de
enfriado y todavía no has encontrado la Nevera.

Tres reglas la sostienen, y las tres tienen prueba:

* **Cada fase aparece detrás de la banda donde se desentierra su chasis.** La Oruga cae entre el 5 y
  el 7, así que la brecha empieza en el 8 — `test_no_phase_arrives_before_its_machine`.
* **Las celdas de la apertura tienen una sola fase**, la del Trípode: es la zona del tutorial y de la
  primera cadena, y una puerta ahí sería un muro — `test_the_opening_cells_have_one_phase`.
* **Y del 6 en adelante hay puerta**, que abre con la máquina de su banda —
  `test_only_tripods_cannot_take_the_whole_map`.

Los **rasgos** siguen contando, y de una forma más limpia: una celda velada trae prospección aunque
su anillo no la traiga, una acorazada trae brecha y una con prole trae consolidación. Es la variedad
dentro de un anillo — y cuando esa fase ya venía puesta, el rasgo no añade nada y la celda es la de
siempre.

El peso de cada fase **se normaliza sobre las que la celda tiene**, así que el trabajo total no
cambia: sigue siendo la defensa por `GAME_OPERATION_WORK`. Lo que cambia es en cuántos tramos viene
y quién puede hacerlos.

**Y se ve en el mapa.** Una celda que pide una máquina que no tienes lleva la chapa de la que le
falta —la misma que el mapa le pone a cada taller— apagada, con un aro rojo y un candado. El cliente
lo calcula de las coordenadas como la defensa o los hallazgos, con la escalera de fases que viaja en
`/config/`; ver `game/locks.js`.

**Abrir una obra es mandar la cuadrilla.** Al abrirla se manda **una máquina de cada oficio que la
celda pide**, y si no se puede poner una de cada, la obra no se abre — el botón se apaga y dice qué
falta, y el servidor rechaza lo mismo.

Antes se abría vacía y el jugador la iba llenando a mano, y eso producía el peor estado del modelo:
obras abiertas que no avanzaban. Ocupaban frente, salían en el mapa con su corro de andamios, y no
eran nada — una lista de deberes. Lo que se decide al abrir una obra es **dónde**, no con qué: con
qué se decide después, moviendo máquinas entre frentes, y eso sigue igual (la segunda plaza, «máx»,
traerse una de vuelta). Esto solo garantiza que ninguna obra nace muerta.

Y tiene una consecuencia que se nota y que es la correcta: con las dos plazas del Trípode de salida
**caben dos frentes**, no tres. La moneda se gasta al abrir, que es donde se decide.

Tres cosas hacen que esto no sea un juego de esperar, y las tres son de reparto:

1. **Las máquinas son de un frente a la vez.** Las plazas las da la escalera del taller, y una
   plaza ocupada en una obra no está en otra. Con tres frentes abiertos —el tope— la brigada se
   reparte y siempre hay algo que va despacio.
2. **Los contratiempos.** A mitad de fase la celda pide una máquina concreta; si no está en el
   sitio, se rehace un tramo. Son deterministas por celda, así que se leen en el informe antes de
   empezar y volver preparado es una jugada. Y **solo piden oficios que la celda ya pedía**: el
   sorteo se hace entre los contratiempos de sus propias fases, no entre los seis. Sin eso, una
   celda de anillo 1 —una fase, limpieza, la del Trípode— sacaba una veta de gas y pedía una Nevera
   que la colonia no desentierra hasta el anillo 5. Un peaje que no se puede pagar no es un peaje:
   es un muro, y encima uno que contradice lo que el mapa acababa de prometer. Donde muerde es
   donde el reparto duele — tres fases son tres oficios, y con dos plazas por taller no caben los
   tres a la vez.
3. **El trabajo se queda, pero se cura.** Levantar una obra deja lo hecho como defensa derribada
   —la misma regla que un asedio perdido, `Parcel.record_assault`— y desde ahí se regenera.

---

## 2. Los números, y de dónde salen

**Y la apertura corre, mientras la colonia no se sostenga.** La condición no es un contador de
celdas: es **la cadena**. Mientras falte uno de los tres —placa, banco y fábrica de piezas— el
trabajo se divide por **doce**; con los tres en pie, se acaba el tramo del tutorial.

(Eran cuatro con el pozo y el huerto, dos cuando la economía pasó a ser la escalera de los
componentes, y tres desde que el módulo dejó de regalar piezas: sin piezas de regalo, **subir el
taller pide una fábrica**, así que la fábrica es lo último que hay que tener y el último paso del
tour. Ver `docs/edificios-y-obra.md` 10 y `GAME_ORIGIN_PARTS`.)

**Y después la prisa baja en rampa, no de golpe.** Esto lo pidió una medición y no una intuición —
ver más abajo—: con el acantilado, la cuarta celda de una partida tardaba cinco segundos y la quinta
setenta, justo cuando el jugador acaba de aprender a jugar y quiere jugar.

```
  cadena a medias   ÷12    el tour
  hasta 6 celdas    ÷4     el primer viaje: ir a desenterrar la primera máquina
  hasta 12 celdas   ÷2
  más               ÷1     el precio de siempre
```

Las obras de **construcción** no tienen rampa: se cortan en seco al acabar la cadena, porque la
ficha del catálogo promete «al momento» y el tour dice «esto solo pasa ahora». Alargarlo a las doce
primeras celdas convertiría las dos frases en una mentira a plazos. Ver `operations.learning`.

```
  con la cadena a medias    la celda más blanda del anillo 1   ~22 s de una máquina, 11 s de dos
  con la cadena montada                                        los 5 min de siempre
```

El divisor es doce y no seis por el tour: cuatro conquistas de veinte segundos son minuto y medio de
tutorial, y de cincuenta eran tres minutos y medio mirando barras. La apertura no es contenido, es la
clase de conducir.

Atarlo a lo construido y no a un número hace que el descuento **se apague en el mismo momento en que
el tour del arranque termina** — una sola condición, sin dos reglas que puedan discrepar. Y de paso,
quien se salte la cadena para farmear celdas baratas se queda sin economía, que es su problema; con
un tope de ocho celdas por si acaso.

La razón es de las que no se discuten: cinco minutos para la primera celda es lo que tarda en cerrar
el juego alguien que acaba de aterrizar. **La primera conquista no es contenido, es el tutorial** —
hay que poder hacerla, verla terminar y entender el bucle antes de que la paciencia se acabe. Se
congela en la obra al abrirla, como la defensa.

**Y lo mismo con los edificios**, que eran el poste largo de verdad: cuando esto se escribió una
placa tardaba un minuto y un banco **una hora**, con una sola
cuadrilla y en fila. Setenta y ocho minutos para acabar el tutorial. Primero se les puso un tope de
dos minutos y luego se fueron a cero: mientras la cadena no esté en pie, **construir es pulsar y ya
está** (`opening_build`). Con los relojes de obra ya en segundos —la tabla entera bajó, ver
`docs/edificios-y-obra.md` 5.0— la cadena en fila serían unos cinco minutos, y sigue valiendo la
pena ahorrárselos: cinco minutos de barras son más de lo que dura el resto del tour. Con la cadena
montada vuelven los relojes de siempre, que son lo que hace que el ejército y la economía compitan
por la misma cuadrilla — una tensión de partida en marcha y no de tutorial.


`GAME_OPERATION_WORK = 60` máquina-segundos por punto de defensa. La cifra sale de ponerla al lado
del otro reloj del juego, el de obra, que hoy mide lo mismo que esto: quince segundos una placa,
cuatro minutos la batería. Los dos relojes viven por fin en la misma escala, y eso no es cosmética
—es lo que hace que «pongo el banco o abro otro frente» sea una pregunta y no una comparación entre
un minuto y una tarde:

```
  anillo  defensa   una máquina nv1   tres máquinas nv5
       1      5,0            5 min             40 s
       5     15,3           15 min            2,6 min
      12     73,0           73 min             12 min
      20    435,0            7,2 h            1,2 h
```

La frontera cercana se toma en lo que dura un recado; la lejana es una tarde de dos o tres frentes.
Y el resto de la palanca está en la brigada: `+0,4` de rendimiento por nivel de taller (una máquina
de nivel 10 rinde 4,6 veces una recién montada) y **×2** por hacer su oficio.

Lo que **no** cambia: la defensa de la celda sigue siendo la única medida de lo dura que es, el
botín sigue siendo `defensa × GAME_CONQUEST_LOOT`, la experiencia sigue saliendo por punto de
defensa, y la batería sigue ablandando la celda antes de empezar. La conquista cambió de forma, no
de economía.

---

## 3. Qué se recicló

Casi todo, y por eso el cambio cabe en una sesión:

* **El mapa entero.** Es el tablero nuevo. La muralla, la niebla, los nidos, los hallazgos
  enterrados, el suelo devorado: todo sigue significando lo mismo.
* **La cacería.** Lo que se hizo para que el mapa contara algo pasa de decorado a mecánica: una obra
  en fase de limpieza **es un puesto de guardia** para `planHunt` — las máquinas asignadas son los
  guardias y las casillas de alrededor son la muralla— así que los bichos salen del polvo hacia la
  obra y mueren antes de llegar, con su sangre y su cadáver, sin una línea nueva de animación.
* **Los seis chasis, sus niveles y sus plazas.** Lo que compra un nivel ha cambiado de daño a ritmo;
  la escalera, la cochera y los hitos siguen intactos.
* **Los rasgos y sus llaves.** Traducidos a requisitos de obra, arriba.
* **El premio.** `_take_cell` es la misma función para los dos modelos: la misma celda, el mismo
  botín, la misma experiencia y el mismo hallazgo. Que no haya dos versiones de eso es lo que impide
  que el modo de conquista se convierta en una forma de cobrar.
* **La economía, la obra, las cuadrillas, los edificios de apoyo.** Sin tocar.

Lo que queda sin usar en modo obra: los cuatro tableros de `boards.py`, las oleadas, el marcador de
control, la colocación libre y `SiegeCanvas`. Unas 3.500 líneas, **en pie y probadas**.

---

## 4. El interruptor

```
GAME_CONQUEST_MODE=operations   # el que se juega
GAME_CONQUEST_MODE=siege        # el tower defence, entero
```

Decide **por qué puerta se entra**: `sieges/start/` contesta 409 en modo obra y `operations/start/`
contesta 409 en modo asedio. Todo lo demás de cada modelo sigue funcionando, así que no hay migración
ni datos que convertir, y una partida a medias conserva lo que tenga abierto hasta que lo cierre.

El cliente lo lee de `/config/` y cambia entero: el panel de una celda libre, la ficha del parque
—«rinde 1,4 · escolta» en vez de «4 por ronda · 2 casillas»— y media ayuda. Recuperar el asedio es
cambiar la variable y recargar.

Y las pruebas del asedio son parte del interruptor: `ColonyTests` y sus catorce subclases corren con
`@override_settings(GAME_CONQUEST_MODE='siege')`, así que el tower defence no se puede podrir en
silencio.

---

## 5. Lo que este modelo no hace, y es una decisión

**No ataca la colonia.** Hubo una idea gemela —que la infestación avanzara, infestara celdas vecinas
y llegara a la muralla— y está descartada a propósito: *dentro del muro no pasa nada*. La ciudad es
el sitio tranquilo, el riesgo está siempre en la obra, y lo único que se puede perder ahí fuera es
trabajo. Un frente perdido cuesta tiempo, nunca producción.

---

## 5bis. Cómo se enseña, y lo que se aprendió intentándolo

La primera versión del panel **explicaba la obra escribiéndola**: un párrafo sobre el rendimiento,
uno por cada requisito de la celda, y cuatro más para los contratiempos con su frase entera. Catorce
líneas de texto para decidir a qué celda mandas dos máquinas, delante de un mapa al que el jugador
ya estaba mirando. Era honesto y no se leía — y no leerlo era lo correcto.

Lo que hay ahora son dos piezas, y ninguna es prosa.

**El plan de la obra** (`PhasePlan`) es una fila por fase, y **la misma pieza antes y durante**:
antes las barras están vacías y después se llenan. Cada fila dice cuatro cosas sin una frase:

* **el número**, que es lo que dice que esto es una secuencia y no un menú;
* **la chapa del oficio**, la misma que el mapa le pone a cada taller, o sea **la única máquina que
  trabaja ahí**;
* **el ancho de la barra**, que es su parte del trabajo — la limpieza es casi la mitad y se ve antes
  de leer ningún número;
* **las marcas**: un candado si la celda exige una máquina —rojo si no la tienes, ámbar si la tienes
  en casa, verde si está en la obra— y un aviso gris donde cae un contratiempo, apagado cuando ya ha
  pasado.

Las frases no se han ido: viven en el `title` de cada marca, que es donde se busca una explicación
**cuando ya sabes qué mirar**.

**Y la brigada solo lista lo que puede trabajar en esta celda.** Antes salían las seis máquinas de la
colonia en cualquier obra, porque una máquina fuera de su fase rendía la mitad. Esa mitad hacía dos
cosas mal: no había forma de saber cuáles servían ahí —seis filas, cinco inútiles— y convertía el
reparto de la brigada en «manda todo lo que tengas», que es el modelo entero reducido a llenar el
frente que tienes delante. Ahora **fuera de su fase una máquina rinde cero**, la lista se queda con
los oficios que la celda pide, y la lista corta *es* la explicación.

De la misma pieza sale que **al acabar su fase, la máquina vuelve a casa sola**. Una celda de anillo
8 tiene enfriado, brecha y limpieza; cuando el enfriado acaba, la Nevera se quedaba de pie con su
plaza ocupada hasta que te acordabas de traerla — y con una o dos plazas por chasis, eso es
administración. Se va la que ya no hace falta y se queda la que alguna fase que queda todavía pide.

Y con ella **se va su fila**. El filtro de la lista no son las fases de la celda, son las que
**quedan**: si no, la Nevera desaparecía de la obra pero su fila seguía ahí con el `+` vivo,
invitando a mandarla otra vez a hacer algo que ya está hecho, donde rendiría cero. Por lo mismo, el
candado de una fase cumplida se apaga en vez de ponerse ámbar — ámbar se leería como «te falta una
máquina» justo cuando ha pasado lo contrario.

**Y la brigada va en el orden del plan, con el número de su fase delante.** Las dos listas, la de
fases y la de máquinas, en el mismo orden y con el mismo número — la chapa del oficio ya era la
misma — así que «¿este autómata para qué fase es?» se contesta emparejando dos filas a la misma
altura, sin leer nada. El número es el de la fase en el plan y no la posición en la lista: si el
enfriado está hecho y su fila se ha ido, el Trípode sigue siendo el de la fase 3.

**Encima de la lista, «todo»**: llena la obra con cada plaza libre que le sirva, de una vez. Una
celda de tres fases con dos Trípodes, una Nevera y una Oruga libres se llena en un clic en vez de en
seis. Se pensó como una segunda forma de abrir —«abrir» y «abrir con todo»— y va aquí a propósito:
al abrir se decide **dónde**, y con qué se decide mirando el plan de fases, que solo existe con la
obra ya abierta. Un botón de «con todo» en el informe habría hecho la decisión antes de tener
delante la información. Y «todo» quiere decir **todo lo que sirve**: los oficios que la obra todavía
necesita, no los de una fase cumplida — ésos rendirían cero y volverían a casa en el siguiente tick.

**Y cada fila tiene cuatro botones, en dos por dos:** `−` y `+` de una en una, `máx` para mandar
todas las plazas libres de ese chasis de golpe y `mín` para **dejar una sola y traer las demás**.
Los dos de palabra son la misma idea por los dos lados: la jugada normal no es «una más», es «este
taller, entero, aquí» — y cuando hace falta recoger, lo que se quiere no es contar de uno en uno
hasta quedarse a cero, es **dejar la obra andando** con una máquina y llevarse el resto a otro
frente. Con una sola la fase sigue avanzando, así que la celda se completa igual, solo más despacio.

Debajo del plan hay sitio para **un aviso rojo, y solo uno**: lo que hay que hacer *ahora*. Los dos
que había se estorbaban, y de la peor manera. `blocked` viaja como **lista** de roles que faltan, y
una lista vacía es `true` en JavaScript, así que la línea «Limpieza no avanza. Manda un&nbsp;&nbsp;a
esta obra» salía en todas las obras, siempre, sin máquina que nombrar. Un aviso rojo que aparece
cuando no pasa nada no es un aviso: es un entrenamiento para no leerlos — y encima aparecía en las
celdas del tutorial, donde el jugador todavía no sabe qué es normal. El mismo error de tipo estaba
en el mapa (una obra en marcha se dibujaba parada, y la cacería de la limpieza no llegaba a empezar
nunca) y en el panel del parque. Y el segundo aviso, el del contratiempo, **calla mientras la obra
está parada**: los dos hablan de la misma máquina que falta —en una celda de una sola fase son
literalmente el mismo Trípode— y dos líneas rojas para un problema se leen como dos problemas.

**Y el rojo es para lo que va mal, no para lo que falta por hacer.** Con el fallo de arriba
arreglado quedaba el caso legítimo, y seguía leyéndose mal: abres la obra, no has hecho todavía
ningún gesto, y lo primero que sale es un cartel rojo diciendo que la obra no avanza y que mandes un
Trípode. Es verdad y es una acusación — en el primer minuto de la partida, además. Así que ahora
depende de si hay brigada dentro:

* **sin máquinas** la obra no está *parada*, está **sin empezar**: aviso ámbar, y es una invitación
  —«la limpieza la hace un Trípode: mándalo desde la brigada»—, el rótulo dice «sin empezar» y el
  parque marca el frente como «sin brigada»;
* **con máquinas y sin avanzar** sí es rojo, porque ahí sí hay algo que has hecho mal: trajiste la
  máquina equivocada, o te la llevaste a otro frente y aquí se está perdiendo el tiempo.

El color no es decoración: es la diferencia entre «te toca» y «vas mal», y es lo único que el
jugador lee antes de leer.

La moraleja es de tipos y es aburrida, pero es la que hay: cuando algo pasa de ser *un rol* a ser
*una lista de roles*, hay que ir a buscar todos los sitios que preguntaban `if (cosa)`. El harness
tenía el `mock` con la forma antigua, así que era el único sitio donde el fallo no se veía.

**Y hay tres botones de depuración en la esquina del mapa**, que solo existen con `GAME_DEBUG_TOOLS`
y son los tres para esto: obra al momento, reiniciar sin preguntar y **saltar el tutorial**. El
tercero (`views.skip_tutorial`) deja la partida donde el tour la deja —cuatro celdas tomadas, la
cadena en pie, el banco cobrado y el taller en serie 2— y lo hace **por las mismas puertas que el
jugador**: el botín se paga con `_take_cell` y los edificios se cobran de la cartera, así que lo que
queda es una partida que se podría haber jugado a mano. Es la diferencia entre una herramienta para
mirar lo que viene *después* del tutorial y un estado de laboratorio que no prueba nada.

**El tour del arranque** (`game/tutorial.js` y `Coach.jsx`) no es un tutorial de la obra: es **la
apertura entera**, y hoy son siete pasos que se completan jugando.

```
  conquista → placa → conquista → banco
                                    ↓
      explora ← sube el taller ← cobra el banco
```

Eran once, con el pozo y el huerto en medio. Los perdió por donde había que perderlos: **la economía
dejó de ser una lista y pasó a ser una elección** (la escalera de los componentes), y una elección
no se enseña con un foco. Lo que el tour tiene que dejar montado es lo único que ninguna colonia
puede no tener —electricidad y monedas— y soltar al jugador justo cuando empieza lo interesante: la
fábrica de piezas, otro banco, o subir el taller.

Y no hay que inventarse deberes para que encaje: **cada conquista da una celda vacía y cada celda
vacía pide el siguiente eslabón de la cadena**, así que el tour va detrás del bucle que el juego ya
tenía. Acaba donde acaba la parte guiada — el taller subido y el mapa por explorar — que es cuando
el jugador ya puede decidir por su cuenta.

Un objetivo son **varios pasos**, y cada paso ilumina lo que está contando: pulsa la celda, lee de
qué va una obra, ábrela, manda **las dos** plazas del Trípode, mírala trabajar. El de construir
ilumina **dos cosas a la vez** —la ficha del catálogo y la celda donde hay que soltarla— porque lo
que enseña es un arrastre, y un arrastre tiene origen y destino: pulsar la ficha con la parcela ya
seleccionada también construye, pero lo que funciona siempre y en toda la partida es arrastrar, y
enseñar el atajo en vez del gesto deja al jugador sin saber poner un edificio donde quiere.

Los pasos no tienen botón de siguiente: avanzan cuando el jugador hace la cosa, porque un tutorial
que se pasa dándole a «siguiente» enseña a darle a «siguiente». Solo los que explican en vez de
pedir llevan «entendido».

Y el paso que cuenta de qué va una obra **ilumina el plan de las cuatro fases**, no el botón de al
lado. Era el fallo de la versión anterior: explicaba las cuatro fases con las cuatro fases a
oscuras.

**Todos los pasos apagan el resto de la pantalla**, de principio a fin: una máscara oscura con un
agujero encima de lo único que hay que pulsar, y lo de fuera del agujero deja de aceptar clics. Una
versión anterior soltaba el foco al acabar la primera obra y dejaba los demás pasos como sugerencias
— y con la pantalla viva, señalar es una sugerencia.

La excepción es el paso de **mirar la obra**, que es el único en el que no hay nada que pulsar: ahí
el agujero es **la consola entera**, así que se puede ver la barra, mandar la otra plaza del Trípode
o leer lo que pide cada fase. Lo que no se puede es irse. Eso también se aprendió
mirando — la primera versión era una tarjeta discreta en una esquina, del color de la chapa del HUD,
y sobre un desierto naranja con doscientos bichos encima eso es paisaje. Con la pantalla apagada no
se puede hacer la cosa equivocada, así que no hay que explicar cuál es la correcta.

El agujero se hace con **cuatro rectángulos** —arriba, abajo, izquierda y derecha— y no con un
recorte: cuatro divs que capturan el ratón dejan el hueco de verdad vivo. Se mide cada fotograma,
porque en el mapa tiene que seguir a la celda cuando se arrastra o se hace zoom; la posición en
pantalla la manda el bucle de dibujo, que es el único que conoce la cámara. Y si el objetivo no está
a la vista **no se bloquea nada**: sale la tarjeta sola, porque encerrar a alguien apuntando a un
sitio que no existe es la única forma de que esto haga daño.

Y no guarda estado: **el paso se deduce de la partida**, igual que todo lo demás en este juego. Si
no hay obra abierta y hay una celda libre seleccionada, toca abrirla. Cerrar el juego a mitad y
volver mañana deja el tutorial donde estaba porque *la partida* está donde estaba. Lo único que se
recuerda —en `localStorage`, que es de este navegador y de nadie más— son los dos avisos que solo
explican, y el «no me lo enseñes más».

El tutorial **se apaga solo con la segunda celda de la colonia**: eso ya es un jugador que ha
conquistado.

Y la marca de «mira aquí» va **en el mapa**, no en una flecha sobre la interfaz: es el mismo marco
de objetivo que usan las baterías, en ámbar y latiendo. Lo que el tutorial enseña es a leer el mapa,
así que enseñarlo en el mapa es parte de la lección — y ese marco se vuelve a ver más adelante,
apuntando un cañón.

---

## 5ter. El reloj es del servidor, y el cliente lo sabe

El servidor no tiene reloj propio: cuenta el trabajo de una obra —y cierra las de construcción—
**cuando le llega una petición**, cualquiera (`views._tick`). Eso es lo que hace que una obra avance
con la pestaña cerrada y que no haga falta ni un proceso en segundo plano ni una tarea programada.

Y tiene un único punto flojo: **el instante en el que algo termina**. La barra del cliente llega al
final, la celda sigue sin ser tuya, y no lo será hasta la siguiente sincronización periódica — hasta
veinte segundos mirando una barra llena.

La respuesta no es preguntar más a menudo: sería multiplicar las peticiones de toda la partida para
arreglar un segundo. El cliente **ya sabe cuánto le queda** a cada cosa —lo extrapola para mover la
barra— así que arma un solo aviso para lo primero que vaya a terminar y pide justo ahí. Con medio
segundo de margen y un suelo de uno: sin el suelo, un navegador con el reloj adelantado entraría en
bucle.

Y por eso `Operation.eta` **redondea hacia arriba**: con el truncado, una obra a la que le quedaban
cuatro décimas decía «cero», el cliente pedía antes de que el servidor la cerrara y tenía que volver
a preguntar. Lo fija `test_the_eta_never_says_zero_with_work_left`.

---

## 5quater. Que el tour se pueda pagar

El tour pide cuatro celdas, la cadena entera y el primer ascenso del taller. La cuenta:

```
  la cadena            820   (placa 120 · banco 700)
  el primer ascenso    567
  ─────────────────────────
  hacen falta        1.387
  las dos celdas que el tour señala pagan ~350 de botín
```

Con la cartera de aterrizaje en 600 se llegaba al último paso con cincuenta monedas y un ascenso de
567 delante: **cuarenta minutos mirando el banco**, que hace veinte céntimos por segundo. Así que la
cartera subió a 1.400 y la suma salía —195 de margen— **y el juego seguía atascándose**. (Con la
cadena en dos eslabones sobra de largo, pero el número se queda: lo que compra ahora es la primera
fábrica, que es la jugada siguiente.) La lección
está en cómo se vigilaba: la prueba sumaba precios contra la cartera, y una suma no sabe de un
jugador que se compra una placa de más por su cuenta ni de qué celdas señala el tour de verdad. Así
que ahora la prueba **juega el tour** —toma las cuatro celdas con la brigada, construye la cadena en
ellas— y mira la cartera al final; y la cartera es de **2.000**, que deja el ascenso pagado y otro
ascenso de margen. Un margen que no aguanta una compra no es un margen.

Y por si acaso, el paso también tiene suelo: **mientras falte caja, el tour no señala el botón
apagado**. Vuelve al banco con la cifra que falta, que es lo único que hace monedas y lo único que
siempre avanza. Con la cartera de ahora no debería pasar nunca, pero «no debería pasar» y una
pantalla bloqueada no caben en la misma frase.

Y nada de esto afloja la presión que ese número existía para crear: la colonia aterriza con **una
sola parcela**, así que el dinero no compra edificios si no hay dónde ponerlos. Lo que aprieta en la
apertura es el terreno, no la cartera.

---

## 6. Lo que es una primera versión

Dicho para que no se descubra jugando:

* **La estimación no cuenta los contratiempos.** «Queda 12 m» es lo que tardaría sin ninguno, a
  propósito: incluir trabajo que quizá no ocurra no es una estimación. Pero significa que el reloj
  se pasa de largo cuando se cruza uno sin cubrir.
* **Un contratiempo se resuelve por estar, no por reaccionar.** Se cruza mejor o peor según quién
  esté en el sitio en ese momento; no hay una ventana de segundos que obligue a mirar. Es lo que
  mantiene el modelo jugable a ratos, y es también lo que le quita tensión: si algún día se quiere
  tensión, la ventana es el sitio donde ponerla.
* **La obra no se puede apurar con dinero.** La construcción sí (`GAME_RUSH_FACTOR`). Aquí no, y
  está sin decidir: sería el sumidero de dinero más natural del juego tardío.
* **Los nidos de jefe siguen siendo neutros.** `GAME_BOSS_DEFENCE` y `GAME_BOSS_LOOT` valen 1, así
  que una celda de jefe es una celda con mejor dibujo. Es el hueco más grande que queda.
* **No hay banco de pruebas.** `manage.py balance` mide asedios de verdad y no sabe de obras. Lo que
  hay que medir aquí no es si una celda se puede tomar —siempre se puede, con tiempo— sino **cuánto
  tarda la frontera** con una brigada plausible, que es una tabla distinta y no está escrita.

---

## 7. La primera hora, medida

La sensación era «me cuesta mucho avanzar», y una sensación no se arregla opinando. Así que se
escribió un robot que juega una hora con las reglas de verdad y escribe un renglón cada cinco
minutos: `tests_hour.py`. Lo que salió la primera vez:

```
  0m  celdas  1  serie 1  dinero  2000  {raso}
 30m  celdas 38  serie 3  dinero   328  {raso, solar×25, piezas×4, banco×7}
 60m  celdas 63  serie 3  dinero   368  {raso, solar×40, piezas×4, banco×17}
```

Sesenta y tres celdas en una hora, **cuarenta placas solares**, y ni una máquina nueva. El problema
no era el ritmo: era que el ritmo no llevaba a ninguna parte. Tres cosas salieron de ahí, y las tres
están medidas antes y después:

**1. El acantilado de la prisa.** El tutorial va a ÷12 y en el instante en que la cadena queda en
pie el trabajo se multiplica por doce: la quinta celda de una partida costaba catorce veces la
cuarta. Ahora baja por tramos (arriba), y el tramo cubre justo el primer viaje de verdad.

**2. La conquista no tenía destino.** El robot expandía en círculo cogiendo siempre la celda más
blanda, y en una hora no desenterró **ni una** máquina. No porque estén lejos —la primera está a
cinco celdas y se toma en dos minutos— sino porque nada decía que estuvieran ahí. Las máquinas se
dibujan en el mapa desde siempre, niebla incluida, pero eso solo sirve si el jugador mira. Así que
ahora el parque lleva **el manifiesto del convoy**: lo que falta por desenterrar, a cuántas celdas,
en qué dirección, y un botón que lleva la cámara. Con eso, el mismo robot desentierra cuatro
máquinas en los primeros veinticinco minutos.

**3. La progresión era horizontal.** Más terreno, más ladrillo, la misma máquina: el taller se
quedaba en la serie 3 toda la hora porque las plazas —lo único que cambia el ritmo— estaban en el
nivel 5, a cuatro ascensos del tutorial. La tercera plaza baja al **nivel 3** y la cuarta al 12
(`0043_la_tercera_plaza_mas_pronto`). El tour acaba enseñando el primer ascenso; dos ascensos más
allá hay una máquina más en el tablero.

Después de las tres, la misma hora:

```
  5m  celdas 12  serie 1  Nevera desenterrada
 10m  celdas 14  serie 2  + recolector
 15m  celdas 16  serie 2  + vigía
 25m  celdas 21  serie 2  + Oruga
```

Menos celdas —la rampa no compensa haber ido en línea recta hacia las máquinas en vez de a lo
barato— y **cuatro juguetes nuevos** en los primeros veinticinco minutos, cada uno con su fábrica
que construir y su anillo que abrir. Eso es lo que la primera hora no tenía.

El robot se queda en el repositorio con tres afirmaciones —veinte celdas, una máquina, serie 2— para
que la próxima vez que alguien toque la prisa, el precio de un ascenso o dónde está enterrada la
primera máquina, se rompa una prueba y no una partida. Y con `MARSFORM_TRACE=1` imprime la hora
entera, que es como se usa cuando lo que se quiere es mirar.

---

## 8. Lo que se ve en la obra

La limpieza es «vaciar el nido», y durante un tiempo eso fue una barra. El primer intento de
enseñarlo fue apuntar la cacería de la muralla a las obras: las máquinas hacían de guardias y las
celdas de alrededor de puestos, así que los bichos **morían en las celdas de al lado**. La obra era
un corro de máquinas de espaldas al sitio que venían a limpiar, disparando a cosas que pasaban por
ahí. No contaba nada.

Lo que hay ahora es **un cerco y una limpieza**:

* **Un muro provisional.** La celda se cierra con estacas y alambre, con dos huecos y un par de
  trapos de cinta ondeando. Nada de piedra: esto se levanta en una tarde y se abandona, y a la
  primera ojeada se distingue de la muralla de la ciudad.
* **Un claro más claro que el campo.** La tierra removida va en arena pálida a propósito: la celda
  está rodeada de regolito infestado, y con el mismo tono el cerco y su gente se leían como parte de
  la plaga de al lado.
* **El nido dentro, y su número es el progreso.** Seis bichos a cero, ninguno al final. Cada uno
  tiene su sitio fijo en la celda —del hash, como todo el paisaje— y cuando el trabajo cruza su
  sexto, ahí mismo lo remata un trazador y se queda su cascarón. La celda se vacía de bichos y se
  llena de restos, así que **una obra a medias dice cuánto le queda sin un número**.
* **La sangre, en las dos últimas bajas.** Con una mancha por muerto la celda acababa siendo un
  charco de esquina a esquina, y además contaba mal: lo que queda de una baja de hace un minuto es
  un caparazón seco. La sangre fresca es lo que dice «esto está pasando ahora».
* **Las máquinas dentro del cerco y de cara al centro**, y a dos tercios de su tamaño de tablero: a
  tamaño de mapa una máquina **es** la celda, y tapaba el cerco, el nido y los restos — todo lo que
  la escena tiene que contar.
* **Fuego de sujeción entre muerte y muerte.** Un trazador cada segundo y pico contra uno de los
  vivos, que se encoge y sigue. Una celda del anillo diez son minutos de obra: sin esto, mirarla es
  mirar una foto.

Y solo pelea la limpieza. En las otras fases el cerco está y las máquinas trabajan de cara al centro
sin disparar, porque ahí no hay nada a lo que disparar: la limpieza es la fase que se pelea, y es
la única que se ve pelear.

Y de paso, **los edificios ocupan menos celda**: `FILL` bajó de 0,78 a 0,64. La medida se había
elegido mirando un edificio suelto, y una ciudad llena se lee por sus calles tanto como por sus
casas: con 0,78 las naves se tocaban entre ellas y el verde del recinto desaparecía. Lo único que
sigue rebasando la celda es la altura, que es el rebase que da profundidad.


## 9. Un reloj por fase

El panel tenía **un** reloj: lo que quedaba de obra entera. Y con eso, la pregunta que se hace uno
mirando una obra de veinte minutos no tiene respuesta: *¿de quién es la culpa?*

Ahora cada fase del plan lleva el suyo (`game/operations.phaseTimes`), y son tres estados con tres
acciones distintas detrás:

| lo que dice | qué significa | qué se hace |
| --- | --- | --- |
| `4 m` | lo que le queda **con lo que hay puesto** | esperar, o mandar otra máquina de ese oficio |
| ✓ | fase cumplida | nada; su máquina ya se fue a casa sola |
| `—` en ámbar | **no hay ninguna máquina de su oficio en esta obra** | traerla, o esta fase no empieza |

El tercero es el que hacía falta y no existía. Una obra puede estar avanzando la fase 1 con dos
Trípodes y tener la 3 sin nadie, y el único reloj que había decía «queda un rato» sin decir que ese
rato, tal y como está la brigada, es infinito.

### Por qué se calcula en el cliente

Cada fase la trabaja **su oficio y nadie más** (`operations.machine_yield`), así que el ritmo de una
fase es la suma de lo que rinden las máquinas de ese oficio que están en esta obra. Eso cambia con
cada `+` y con cada `mín`, o sea varias veces por segundo mientras se reparte la brigada, y pedirlo al
servidor sería una petición por pulsación para mover un número. La fórmula de lo que rinde una máquina
es la misma que usa el mapa de calor y viaja en la configuración (`yield_step`, `verb_factor`), así
que no hay dos aritméticas que mantener de acuerdo: hay una, y el servidor manda el trabajo hecho.

Lo que **no** cuenta, igual que `operations.eta`: los contratiempos. Son trabajo que puede no
ocurrir, y una estimación que incluye lo que quizá no pase no es una estimación.


## 10. Marcar celdas y dejarlo trabajando

> «Si selecciono más de una celda con ctrl, el programa debe calcular, con las unidades disponibles,
> hasta cuántas celdas puedo iniciar la obra. La idea es que voy a dejar el juego un rato y dejo
> conquistando el máximo de celdas posible.»

**Ctrl+clic marca**. Las marcas salen en el mapa con un marco cian y **un número**, y el número es el
orden: cuando la brigada no llega para todas, se abren las primeras. Una barra baja dice «4 de 7» con
el motivo de las otras tres, y un botón las abre de golpe.

Tres decisiones dentro:

* **La cuenta se hace en el cliente** (`game/operations.planFronts`), porque tiene que contestar
  mientras se marca: cada Ctrl+clic cambia la respuesta y una petición por clic para saber cuántas
  caben es una petición por clic. Simula la regla del servidor, que es una frase — abrir una obra
  manda una máquina de cada oficio que la celda pide — así que el botón no promete lo que no puede.
* **Las que no entran se quedan marcadas.** Es lo que lo convierte en una cola: se pulsa, se abren
  las que caben, y en cuanto vuelve una máquina se vuelve a pulsar. Borrarlas obligaría a volver a
  marcar a mano justo lo que el jugador ya había decidido.
* **Una celda imposible no para a las de detrás.** `views.start_operations` recorre la lista entera y
  devuelve las que abrió y las que no **con su motivo**. Parar en la primera que falla convertiría un
  «abre todo lo que puedas» en un «abre hasta que algo salga mal», y encima escondería la razón.

### Y el tope de frentes pasó de tres a ocho

Con tres, esta función abre tres. El tope existía por un argumento bueno —«con muchas obras la
pantalla es una lista de barras y ninguna decisión»— escrito cuando **abrir una obra era gratis**: se
abría vacía y el jugador la iba llenando. Desde que abrir *manda la cuadrilla*, el límite de verdad
son las plazas de los talleres: con quince máquinas y celdas de una a cuatro fases, la brigada se
agota sola entre la cuarta y la octava obra. El tope ya no elegía nada, solo llegaba antes. Sigue
habiendo tope —cuarenta barras no son una decisión— y sigue siendo una constante:
`GAME_OPERATION_FRONTS`.

## 11. Y el informe dice el suelo, no solo el techo

El informe de una celda decía «1.200 de trabajo · **con una máquina**». Es el techo, y sirve para
comparar celdas entre sí, pero no contesta la pregunta que uno se hace mirando *esta*: ¿cuánto tardo
**yo**? Ahora lleva las dos:

```
  TRABAJO    12 m   con una máquina
  CON TODO    3 m   con 4 máquinas
```

El suelo sale de `game/heat.js` —las plazas libres de cada oficio por el rendimiento de su serie—
que es exactamente la misma cuenta que pinta el mapa de calor, así que la cifra del panel y el color
de la celda no pueden discrepar. Si falta un oficio no hay suelo que dar y lo dice: «falta artillería»
es la respuesta correcta a «¿cuánto tardo?» cuando la respuesta es «no empieza».


## 12. El barrido: Mayús, un diálogo y una obra masiva

> «Yo no quiero tener que ir clicando celdas. Simplemente quiero que si clico con Mayús, me haga una
> introspección que comience por la celda que cliques y se extienda por celdas adyacentes (yendo a la
> siguiente que pide menos recursos) hasta acabarse.»

**Tres modificadores y tres intenciones**, y ninguna se pisa:

| gesto | qué hace |
| --- | --- |
| **Ctrl**+clic | marca celdas una a una: «éstas cuatro» (sección 10) |
| **Mayús**+clic | **propone** un área: la dibuja y abre su diálogo. No abre nada todavía |
| **Alt**+clic sobre un área en obras | manda **todas** las plazas libres allí, repartidas |

### Mayús propone, no abre

> «Cuando clicas sobre la celda con Mayús NO empieza la obra, te debe abrir un diálogo como cuando vas
> a iniciar la obra en una, y este diálogo te dirá qué vas a construir y cuánto va a durar. A parte
> del diálogo, que se vea el área que forma.»

Así que son dos cosas a la vez: **la tarjeta** dice las cifras —cuántas celdas, cuánto va a durar,
cuántas máquinas van, qué oficios pide— y **el mapa** dice la forma, con las casillas iluminadas y
el perímetro del área en cian. Ninguna de las dos sola contesta «¿quiero
esto?».

Y el área se dibuja leyendo la escena del `ref` del mapa y no la prop del cierre, que es donde falló:
el bucle de dibujo se monta una vez, así que una prop que llega **después** —y la propuesta llega
siempre después, cuando contesta el servidor— no está en su cierre. El diálogo salía y el área no. El
arnés no lo pillaba porque le daba la propuesta desde el primer fotograma; ahora la da con 300 ms de
retraso, que es como llega de verdad. Un arnés que no reproduce el momento no reproduce el fallo.

Las cifras las calcula el servidor en un **ensayo** (`sweep_operations` con `dry`) que recorre el
mismo camino que la creación: una máquina de cada oficio a cada celda, las que sobran repartidas de
dentro hacia fuera, y el reloj de cada celda preguntado a una `Operation` **sin guardar** — la misma
aritmética que usará la obra de verdad, no una fórmula parecida escrita al lado. El diálogo no puede
prometer un área y abrir otra, y eso lo fija `test_the_dry_run_and_the_real_one_agree`.

El reloj del área es **el de la celda que más tarde**: un barrido acaba cuando acaba la última, así
que dar la media sería prometer de menos.

### Cómo crece

`operations.sweep_cells`, de una en una, con tres criterios en este orden:

1. **La que más pegada esté al área** — los lados que ya tocan lo trazado. Así las escotaduras y los
   agujeros se rellenan antes de alargarse, y un hueco rodeado por los cuatro lados es lo primero que
   entra: por eso el área **nunca tiene agujeros**.
2. **La más cercana a la celda que se pulsó.** Éste es el criterio que hace que el resultado sea un
   área cerrada, y se añadió porque faltaba: sin él, entre candidatas igual de pegadas mandaba el
   precio, y como el precio baja hacia el Núcleo el barrido salía **en fila por el anillo** — «no
   puedes darme celdas sueltas», y con razón: siete celdas en línea no se leen como una obra ni con un
   cerco alrededor.
3. **Y la más barata**, que es lo que se pidió: el trabajo de la celda, de su defensa. Manda la última
   porque las dos primeras deciden la *forma* y ésta decide la *dirección*.

Se para cuando la siguiente no se puede cubrir: cada celda pide una máquina de cada oficio de sus
fases, y lo que hay es lo que hay.

**Y lo que no se puede coger va como veto, no como resta.** Las arenas, el Núcleo, una celda con obra
abierta y el borde del sector se pasan a `sweep_cells` como una función (`takeable`) para que el
crecimiento **las rodee**. Filtrándolas al final —que es como estaba— el área salía con agujeros y con
trozos sueltos al otro lado de ellos.

Está escrita con funciones como argumentos —el coste de una celda, lo que pide, y un diccionario de
plazas que se consume— para que sea aritmética pura y se pueda probar sin base de datos ni jugador.
Eso es `SweepShapeTests`: crece por la más barata, no va en diagonal, se para cuando se acaban las
máquinas, se salta la celda que pide un oficio que falta.

### Las cuatro reglas que la hacen jugable

* **Sin diagonales.** No es una decisión de reglas: es de dibujo. Dos celdas tocándose por la esquina
  dejan un perímetro que se cruza consigo mismo, y el perímetro **es** el cerco — lo único que hace
  que doce celdas se lean como una obra. Ver `render/worksite.drawSweepFence`.
* **Una celda vale si llega a la muralla por dentro del área.** La primera toca la ciudad y las demás
  tocan al área, así que el conjunto es un solo trozo pegado a la colonia. Es la regla de siempre
  —«la colonia es un recinto»— aplicada al área en vez de a cada celda.
* **Las plazas que sobran se reparten, de dentro hacia fuera.** Abrir manda una de cada oficio a cada
  celda, y siempre queda un resto: los oficios que no eran el cuello de botella. Se reparte a vueltas
  empezando por las celdas más cercanas a la muralla, porque son las que desbloquean a las de detrás.
* **Y una celda acabada que no toca la ciudad espera.** El área se trabaja entera y a la vez, así que
  la del interior puede acabar antes que la que la conecta. Se queda hecha, sin nadie dentro, y el
  tick la anexiona en cascada en cuanto una vecina le abre camino (`Operation.waiting` y
  `_settle_waiting`).
* **Y las máquinas que se liberan se quedan en el área.** Dos formas de liberarse —la celda termina, o
  la fase de esa máquina termina y allí ya no hace nada— y en las dos, si otra celda del mismo barrido
  pide su oficio y le queda trabajo, se va allí **sin pasar por casa** (`_recycle`). Si nadie la
  necesita, queda libre de verdad: un barrido no secuestra la brigada hasta el final.

### Y cuenta como un frente

Doce filas, un frente (`_open_fronts`). El tope de obras existe para que la pantalla no sea una lista
de barras, y un barrido no es una lista: es un área con un cerco. Lo que limita un barrido es la
brigada, que es la moneda de verdad — y por eso el área tiene el tamaño que tienen tus máquinas.

### En el modelo, doce filas con una etiqueta

Un barrido **no** es una obra con doce celdas dentro: son doce obras con el mismo `batch`. Con eso
queda intacto todo lo que ya funcionaba —el progreso, las fases, los contratiempos, la brigada, el
reloj por fase— y lo único nuevo es que se dibujan con un solo cerco, cuentan como un frente y llevan
una chapa en el panel. La alternativa era reescribir el progreso, la captura y el reparto para un
modelo multicelda: doce filas con una etiqueta no cuestan nada, un modelo nuevo cuesta el resto.

## 13. Dónde invertir: el cuello de botella de la brigada

> «Para que el usuario tenga idea de cómo está de balanceado y tal su partida… ¿se te ocurre alguna
> manera de que pueda ver qué es lo más sensato invertir?»

Se probó primero la respuesta obvia —una tabla de amortización— y **sale aburrida**: medida la colonia
que preguntó, levantar otro banco se paga en 0,97 h y todas las subidas de banco en 1,67 h. Gana
siempre «otro banco». Eso ya está escrito en la sección 13 de `edificios-y-obra.md` y una pantalla que
repite lo que ya sabes no es una pantalla.

La decisión de verdad aparece al **partir la obra por oficios**, porque cada fase la trabaja su oficio
y nadie más (`operations.machine_yield` devuelve cero fuera de su fase). En esa colonia:

| fase | chasis | serie | de la obra |
|---|---|---|---|
| Limpieza | Trípode | 14 | 31 % |
| Brecha | Oruga | 10 | 23 % |
| Apuntalado | **Remachadora** | **6** | 12 % |
| Prospección | Zumbador | 10 | 12 % |
| Enfriado | Nevera | 12 | 12 % |
| Consolidación | Rodillo | 8 | 12 % |

La Remachadora iba por serie 6 con el Trípode en 14, y subirla costaba 3.148 monedas para −2,4 % de
**cada** obra: 2,2 segundos ahorrados por cada mil monedas, cinco veces más que la siguiente opción.
Nada en la pantalla lo decía.

### Las tres cifras del panel

1. **El alcance** — el primer anillo cuya obra pasa de una hora, o el anillo donde te falta un chasis.
   Es «¿cómo voy?» en una línea, y en esa colonia era el 32 con la frontera en el 21.
2. **El reparto por oficios** — la tabla de arriba, ordenada por lo que se lleva cada uno.
3. **Las dos compras de cada oficio** —una plaza o una serie— con lo que ahorran, y un titular con la
   mejor de todas.

### Las dos unidades, y por qué hacen falta las dos

* **Segundos por mil monedas**, porque dos compras de precio distinto sólo se comparan con una regla
  de tres. De aquí sale el titular.
* **El ahorro en porcentaje de la obra**, porque en la frontera de una colonia madura una obra dura
  cinco minutos: «ahorra 7 segundos» suena a nada y «se come el 8 % de cada obra» es lo mismo dicho en
  una unidad que no depende de dónde estés.

Y ninguna cifra se inventa: el ahorro se calcula **volviendo a pedir la obra** con la compra hecha y
restando. Es la misma función que le dice al jugador cuánto le queda, así que el panel no puede
prometer un ahorro que la obra no vaya a dar. Ver `brigade.py`.

## 14. Las cocheras se amplían

> «Quizás deberíamos poder ampliar las cocheras (exponencialmente supongo)?»

El tope de plazas de una colonia madura había dejado de ser una decisión: medida la partida que lo
pidió, **los seis talleres tenían sus ocho cocheras** —el tope que pone la geometría—, 58 plazas, y una
renta de 201.871 monedas a la hora contra una cochera de 2.200, o sea cuatro segundos de renta. Un
freno que no se puede empujar con nada no es una elección, es el final de una escalera.

Cinco niveles, una plaza cada uno, **a ×3 el precio**: 2.200 · 6.600 · 19.800 · 59.400 · 178.200. El
último nivel de una cochera es casi una hora de renta y llenar un taller son 2,1 M. La curva de los
productores (×1,8) daría un nivel 5 a 23.000 —siete minutos de esa renta— y no sería un sumidero de
nada. Y el consumo sube con el nivel: las plazas se pagan también con lo que de verdad escasea.

### Por qué es sano

Porque **las plazas compran alcance y no anchura**. Con esa brigada, una celda del anillo 40 pide 5,6 h
y una del 50, 39 h; doblando las plazas, 2,8 h y 19,5 h. El tope de frentes sigue limitando cuántas
obras hay abiertas a la vez, así que más plazas no multiplican las celdas conquistadas: acortan la que
estás haciendo.

### Y lo que rompe, a propósito

La migración 0043 y su prueba fijaban que los de apoyo **no suben**, «porque sus números están
calibrados contra cosas concretas… una escalera ahí no es una mejora, es mover la frontera por la
puerta de atrás». La calibración de la cochera era «el tope son las ocho casillas de alrededor», y en
una colonia madura esas ocho están puestas. Mover esa frontera es lo que se quería; la prueba se queda
para los otros nueve edificios de apoyo, y el freno que queda es el tope de frentes y el caudal.
