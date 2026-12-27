# El ritmo: dónde espera el que juega seguido

> Medido el 26/12/2026: primero sin cambiar nada (issue #255) y después de acortar los relojes
> (issue #256). Se vuelve a medir con `python backend/manage.py simular --ritmo --partidas 20`
> (ahora tarda bastante más de 10 minutos, porque la colonia crece mucho más) y, espera a espera,
> con `python backend/manage.py simular --ritmo --semilla 1`. El código, en
> `backend/src/marsform/ritmo.py`. Los objetivos son los de `diseno.md` §9.

## En corto

- **Los objetivos de §9 se cumplen** en las 20 semillas, ya sin la faena (#322).
- La primera hora, la espera más larga es de **93 s** en la partida mediana (116 s en la peor); en
  las primeras 5 horas, de **3 min** (4,3), con una mediana de **33 s**.
- El límite y la mediana de las primeras 5 horas los vigila un test (`RitmoTests`, semilla 1,
  «nada útil que hacer»).
- El precio: la partida **avanza mucho más deprisa** (ver «Lo que mueve de paso»).

## Explorar frente a conquistar (#428)

Medido el 27/12/2026. El dueño: «me cuesta muy poco conquistar pero muchísimo reconocer». La
exploración baja de 37 s × 1,45 por anillo a **20 s × 1,4** (`catalogo/tiempos.json`). Se sigue
multiplicando por los pasos hasta la muralla, con 2 sondas al empezar y 4 h de máximo.

**La primera hora por la API** (cuentas nuevas con niebla, reloj adelantado de 15 en 15 s, se pulsa
lo que ofrece «ahora» y cada obra se llena con todas las máquinas libres). Sondas a un paso:

| anillo | conquistar una celda: antes → ahora | reconocerla: antes → ahora |
| --- | --- | --- |
| 2 | 30 s → 30 s | 53 s → **28 s** |
| 3 | 30 s → 30 s | 77 s → **39 s** |
| 4 | 45 s → 45 s | 112 s → **54 s** |
| 5 | (no se llegaba) → 45–60 s | 163 s → **76 s** |

Celdas al acabar la hora: 80 antes (tres cuentas), unas 100 ahora (101 en la que dio el recuento).

**Qué frena la conquista** (conectado de `ritmo`, semillas 1 a 20; reparto del tiempo). «Niebla» es
un Trípode libre sin celda reconocida; «máquinas», celdas reconocidas sin Trípode libre; lo que
falta hasta 100 es el Trípode ocupado y nada más reconocido, o un Trípode libre que no abre.

| minutos | niebla: antes → ahora | máquinas: antes → ahora |
| --- | --- | --- |
| 0–15 | 76 % → 0 % | 14 % → 96 % |
| 15–30 | 100 % → 11 % | 0 % → 49 % |
| 30–45 | 100 % → 0 % | 0 % → 55 % |
| 45–60 | 100 % → 0 % | 0 % → 91 % |

Las monedas y el caudal no frenaban: por la API, la cuadrilla estaba libre sin nada que pagar en
menos del 10 % del primer cuarto de hora y nunca después.

**Lo que mueve** (conectado de `ritmo`):

| | antes | ahora |
| --- | --- | --- |
| Primera hora: espera más larga, mediana (peor) de 20 semillas | 93 s (116 s) | 77 s (107 s) |
| Primeras 5 h: espera más larga, peor de 20 semillas | 4,3 min | 4 min |
| Primeras 5 h: mediana de las esperas | 33 s | 22 s |
| Anillo 4 cerrado (semillas 1 a 3) | 54 min | 31 min |
| Anillo 6 | 3,2–3,4 h | 2,0–2,1 h |
| Anillo 10 | 20–24 h | 17–18 h |
| «Agua líquida» y «Primera escarcha» | 1,1 h y 5 h | igual |

**Lo que no mide:** reconocer a dos pasos de la muralla (adelantarse) cuesta el doble, y el
jugador simulado nunca lo hace.

## El primer cambio de Marte (#354)

Medido el 26/12/2026. «Agua líquida» pide **0,8 kPa** de presión (antes, 6). Marte sale con 0,6 y el
extractor sube 0,2 por hora, menos 0,02 de fuga. Radio 20. Hay dos jugadores conectados, y se
distinguen en que solo el de `simular` compra obras de planeta:

| cuándo cruza «Agua líquida» | antes (6 kPa) | ahora (0,8 kPa) |
| --- | --- | --- |
| conectado de `ritmo`, semillas 1 a 20 | no en la primera hora y media | minuto **67–70** (mediana 68) |
| conectado de `simular`, semillas 1 a 5 | 16,5–16,8 h | minuto **35–51** (mediana 45) |
| cada 8 horas, radio 3, semillas 1 a 9 | 38 h | 9 h |

- Los dos ponen el extractor en el primer minuto. El de `simular` se adelanta porque compra una
  «Voladura polar» (+0,15 kPa). Sin ella no se baja de la hora.
- El test (`AguaLiquidaTests`) usa el de `ritmo`, semillas 1 a 5, y pide entre 45 y 90 min.
- La espera más larga de la primera hora no cambia: 93 s de mediana y 116 s en la peor.

Los hitos siguientes apenas se mueven:

| | conectado (`simular`, semilla 1): antes → ahora | cada 8 h, radio 3: antes → ahora |
| --- | --- | --- |
| Aire denso | 74,3 h → 74,4 h | 105 h → 105 h |
| Primeras plantas | 103 h → 103 h | 182 h → 181 h |
| Aire respirable (semilla 1) | 386 h → 386 h | 441 h → 441 h |

Del primer cambio a «Aire denso» pasan unos **3 días** de juego conectado. En medio está ahora
«Primera escarcha».

## El hito intermedio (#420)

Medido el 27/12/2026, radio 20. «Primera escarcha» pide **1,5 kPa** de presión y deja las obras en
0,9, que con el 0,8 de «Aire denso» da 0,72.

| cuándo cruza «Primera escarcha» | |
| --- | --- |
| conectado de `ritmo`, semillas 1 a 20 | minuto **300–313** (mediana 303, unas 5 h) |
| conectado de `simular`, semilla 1 | **2,5 h** |
| cada 8 horas, radio 3, semillas 1 a 9 | 13 h |

- El objetivo (entre 4 y 6 h) es el del de `ritmo`, y lo vigila `PrimeraEscarchaTests` con las
  semillas 1 a 3.
- El de `simular` llega antes porque gasta las monedas que le sobran en obras de planeta. Quien
  compre voladuras polares también lo adelantará.

Los hitos siguientes, con y sin él:

| | conectado (`simular`, semilla 1): sin → con | cada 8 h, radio 3 (medianas): sin → con |
| --- | --- | --- |
| Aire denso | 73,6 h → 73,4 h | 104,7 h → 104,7 h |
| Primeras plantas | 101,6 h → 101,6 h | 180,9 h → 180,9 h |
| Aire respirable | 386,6 h → 387,2 h | 437,8 h → 437,8 h |

## Sin la faena (#322)

Medido el 26/12/2026, al quitar la faena (decisión #320). Semillas 1 a 20, radio 20. Las tablas
que hay más abajo son anteriores y todavía la cuentan.

**El suelo madura solo:** un paso cada 30 min (`segundos_por_paso`, en `catalogo/etapas.json`) para
una celda del planeta, empezando por la muralla y cada una hasta el verde. Es la cadencia de quien
daba la faena cada vez que podía (la del jugador conectado del simulador), así que el verde llega
más o menos igual. Quien entraba solo de vez en cuando ahora tiene más verde que antes, porque el
tiempo fuera también cuenta.

**Un reloj retocado:** sin la faena, la semilla 1 esperaba 122 s en la primera hora y la peor, 124 s.
La exploración base (`catalogo/tiempos.json`) baja de 40 a **37 s**.

| «nada útil que hacer» | espera más larga: mediana (peor) | mediana de las esperas |
| --- | --- | --- |
| primera hora | 93 s (116 s); semilla 1: 93 s | 24 s |
| horas 1–5 | 3 min (4,3 min) | 40 s |
| primeras 5 horas | 3 min (4,3 min) | 33 s |

Los objetivos de §9 para la primera hora y las primeras 5 horas se cumplen en las 20 semillas. De
la hora 5 en adelante no se ha vuelto a medir.

## La primera hora, después de explorar en paralelo

Medido el 26/12/2026, ya con la #310 (el explorador no ocupa máquina). Semillas 1 a 20, radio 20,
con la partida cortada poco después de la primera hora. Las tablas de más abajo son de antes.

| primera hora | semilla 1: más larga | 20 semillas: la más larga, mediana (peor) |
| --- | --- | --- |
| Nada que pulsar | 76 s | 72 s (111 s) |
| **Nada útil que hacer** | **76 s** | **72 s (111 s)** |
| Nada útil, sin contar la faena | 122 s | 76 s (124 s) |

El límite de 2 min de §9 lo vigila un test (`RitmoTests`, en `tests_simulador.py`) con la
semilla 1 y la lectura «nada útil que hacer». La peor semilla se queda a 9 s del límite.

## El segundo Trípode (issue #318)

«Segundo Trípode» puede ser dos cosas, porque el taller es único y lo que se gana son **plazas**.
Ninguna de las dos pide hielo. Medido el 26/12/2026.

| qué | pide | antes | después |
| --- | --- | --- | --- |
| Dos a la vez (2 plazas) | nada: el taller aterriza con ellas | minuto 0 | minuto 0 |
| Tercera plaza (serie 3) | solo monedas, dos subidas (567 y 765) y caudal de piezas y luz | minuto 3 | minuto 3 |
| Plaza de cochera | antes 2.200 monedas y **100 t de metales**; ahora solo las monedas (más caudal) | no antes de horas | **minuto 6,5–7** |

- **Las reservas, antes:** 100 t de metales son **4 h** de una perforadora (25 t/h), que además tiene
  que caer en un yacimiento de metales y costar 800 monedas. En la partida por la API, al minuto 20
  no había ni 1 t.
- **Las monedas:** se juntan en los primeros 5 minutos. No eran el freno.
- **Partida por la API** (cuentas nuevas, con niebla, reloj adelantado de 15 en 15 s, tres partidas):
  pulsa lo que ofrece «ahora», sube el Trípode en cuanto puede y, con serie 3, guarda cuadrilla y
  monedas para la cochera. Se coloca hacia el minuto 4 y está en pie entre el 6,5 y el 7.
- **Simulador** (20 semillas): la tercera plaza llega en el minuto 2,5 de mediana y en el 6 la peor.
  El jugador simulado no pone cocheras, así que ni mide la cuarta plaza ni cambia su ritmo.
- **Ojo:** el precio es el mismo para todas las cocheras, así que ninguna pide ya metales; las
  frenan las monedas, el suelo junto al taller, la luz y las piezas.

## Frente a los objetivos de §9

Con la lectura «nada útil que hacer», y entre paréntesis la peor de las 20 semillas.

| objetivo | antes | después |
| --- | --- | --- |
| Primera hora: ninguna espera de más de 2 min | 30 min (30 min) | **1 min (1 min)** |
| Primeras 5 h: ninguna de más de 10 min | 30 min (30 min) | **5 min (6 min)** |
| Primeras 5 h: mediana por debajo de 1 min | 1 min | **25 s** |
| Decisiones por hora, horas 5–24 | 7 | **42** |

## Qué se ha cambiado

Las cifras están en `backend/src/marsform/catalogo/tiempos.json`. Las tres crecen
multiplicando en cada anillo, sin saltos.

| reloj | antes | ahora | anillo 2 / 5 / 10 / 15 |
| --- | --- | --- | --- |
| **Explorar** (pegado a la muralla) | 1 h por paso, de 1 a 4 h | 40 s × 1,45 por anillo, × pasos hasta la muralla, máx. 4 h | 1 min / 3 min / 19 min / 2 h |
| **Conquistar**, pasadas 12 celdas (una máquina nv1 por oficio) | de 1 a 8 h, en línea recta | 1 min × 1,55 por anillo, máx. 8 h | 1,5 min / 6 min / 52 min / 7,7 h |
| **Construir**, pasadas 12 celdas (nivel 0) | 1 h + 15 min por nivel + 7,5 min por anillo, máx. 8 h | 1 min × 1,3 por nivel × 1,25 por anillo, máx. 8 h (nunca menos que lo que pide el plano al levantarlo) | 1,3 min / 2,4 min / 7,5 min / 23 min |

La faena no se tocó entonces (se quitó después, en la #322). El Puerto,
las naves de colonos, la expedición y los umbrales del planeta tampoco cambian.

## Lo que mueve de paso

Semilla 1, jugador conectado:

- **Los anillos llegan mucho antes:** el 4 a la hora de juego, el 6 a las 4 h y el 9 a las 17 h.
  Antes, el anillo 4 se cerraba pasado el primer día.
- **Las monedas se disparan:** unos 3 millones a las 23 h, frente a unas 29.000. Sale del botín
  de muchas más celdas. Antes ya sobraban; ahora, mucho más (`diseno.md` §12.5, abierto).

## La primera media hora, jugada por la API

Una cuenta de pruebas con el reloj adelantado, que solo pulsa lo que ofrece «ahora»:

| minutos | celdas al acabar | qué hace |
| --- | --- | --- |
| 0–5 | 12 | 12 conquistas, 10 placas, 15 subidas, 3 exploraciones, 1 faena |
| 5–10 | 16 | 5 conquistas, 4 placas, 3 subidas, 4 exploraciones |
| 10–15 | 20 | 4 conquistas, 4 placas, 3 subidas, 4 exploraciones |
| 15–20 | 24 | 3 conquistas, 4 placas, 3 subidas, 4 exploraciones |
| 20–25 | 26 | 3 conquistas, 2 placas, 4 subidas, 2 exploraciones |
| 25–30 | 29 | 2 conquistas, 2 placas, 3 subidas, 3 exploraciones |

El hueco más largo sin nada que pulsar fue de **76 s**. Ojo: «ahora» solo le propuso construir
placas solares y el Trípode seguía en serie 1 a la media hora. Hay cosas que pulsar, pero poco
variadas.

## Cómo se mide

El jugador es el conectado del simulador (mismas decisiones, mismo orden), actuando en cuanto
puede: el reloj no salta más de 30 segundos. Radio 20, hasta completar el anillo 4 (y al menos
24 h). Una **espera** es un rato seguido, y cuenta entera en el tramo en el que empieza. Se lee de
dos maneras:

| lectura | se espera mientras… | para qué sirve |
| --- | --- | --- |
| **Nada que pulsar** | las reglas no dejan empezar nada | el suelo: ni queriendo se puede hacer algo |
| **Nada útil que hacer** | el jugador simulado no hace nada | lo que nota quien juega con cabeza |

La verdad de quien juega está entre las dos. Hasta la #322 había una tercera, «sin contar la
faena», que es la que sale en las tablas antiguas.

## Las cifras, después

20 partidas (semillas 1 a 20). Cada celda es **«mediana / más larga (la peor semilla)»**.

| tramo | dura | Nada que pulsar | Nada útil que hacer | Nada útil, sin contar la faena | decisiones/h (sin faena) |
| --- | --- | --- | --- | --- | --- |
| primera hora | 1.0 h | 18 s / 1 min (1 min) | 17 s / 1 min (1 min) | 17 s / 1 min (1 min) | 209 (207) |
| horas 1–5 | 4.0 h | 20 s / 1 min (2 min) | 35 s / 5 min (6 min) | 36 s / 5 min (6 min) | 92 (90) |
| horas 5–24 | 19.0 h | 46 s / 2 min (3 min) | 2 min / 9 min (11 min) | 2 min / 9 min (11 min) | 42 (40) |
| primeras 5 horas | 5.0 h | 19 s / 1 min (2 min) | 25 s / 5 min (6 min) | 25 s / 5 min (6 min) | 116 (114) |
| anillo 1 | 47 s | 9 s / 11 s (11 s) | 10 s / 13 s (13 s) | 10 s / 13 s (13 s) | 1149 (1072) |
| anillo 2 | 10 min | 18 s / 58 s (58 s) | 17 s / 58 s (58 s) | 17 s / 58 s (58 s) | 219 (219) |
| anillo 3 | 19 min | 19 s / 38 s (1 min) | 19 s / 38 s (1 min) | 19 s / 38 s (1 min) | 207 (207) |
| anillo 4 | 31 min | 18 s / 59 s (1 min) | 18 s / 59 s (1 min) | 18 s / 59 s (1 min) | 185 (182) |

## Las cifras, antes

| tramo | dura | Nada que pulsar | Nada útil que hacer | Nada útil, sin contar la faena | decisiones/h (sin faena) |
| --- | --- | --- | --- | --- | --- |
| primera hora | 1.0 h | 15 s / 1 min (5 min) | 11 s / 30 min (30 min) | 10 s / 59 min (59 min) | 22 (20) |
| horas 1–5 | 4.0 h | 4 min / 30 min (30 min) | 4 min / 30 min (30 min) | 5 min / 46 min (59 min) | 8 (6) |
| horas 5–24 | 19.0 h | 6 min / 30 min (30 min) | 6 min / 30 min (30 min) | 7 min / 49 min (54 min) | 7 (5) |
| primeras 5 horas | 5.0 h | 2 min / 30 min (30 min) | 1 min / 30 min (30 min) | 34 s / 59 min (59 min) | 11 (9) |
| anillo 1 | 47 s | 9 s / 11 s (11 s) | 10 s / 13 s (13 s) | 10 s / 13 s (13 s) | 1149 (1072) |
| anillo 2 | 7.7 h | 6 min / 30 min (30 min) | 7 min / 30 min (30 min) | 6 min / 59 min (59 min) | 7 (5) |
| anillo 3 | 12.7 h | 6 min / 30 min (30 min) | 6 min / 30 min (30 min) | 7 min / 48 min (54 min) | 7 (5) |
| anillo 4 | 13.2 h | 6 min / 29 min (30 min) | 6 min / 29 min (30 min) | 6 min / 36 min (51 min) | 8 (6) |

## Qué provocaba las esperas largas (antes)

Largas: más de 2 min en la primera hora, más de 10 min después. De las 20 partidas:

| | nada que pulsar | nada útil que hacer | sin contar la faena |
| --- | --- | --- | --- |
| Horas por partida en esperas largas | 20,4 | 21,8 | 25,4 |
| La acaba: **descansa la faena** | 47 % | 49 % | — |
| La acaba: **vuelve un explorador** | 19 % | 18 % | 43 % |
| La acaba: **cae una celda** (conquista) | 18 % | 17 % | 28 % |
| La acaba: **termina una obra** | 15 % | 14 % | 27 % |
| La acaba: se juntan monedas o reservas | 0 % | 1 % | 2 % |
| Al empezar: ninguna plaza de taller libre | 100 % | 99 % | 100 % |
| Al empezar: la cuadrilla de obra ocupada | 100 % | 96 % | 97 % |
| Al empezar: ninguna celda reconocida por tomar (niebla) | 94 % | 94 % | 94 % |
| Al empezar: algún explorador fuera | 79 % | 81 % | 80 % |

(Los porcentajes son del tiempo de espera larga. Los de «al empezar» se solapan.)

Las causas, de más a menos:

1. **Las plazas.** Casi toda la partida temprana es con un solo taller (el Trípode, tres plazas),
   que reparten conquistas y exploradores. El segundo chasis no aparece hasta la hora 14–19 en las
   semillas 1 y 2, y en la 3 no había salido a las 35 h.
2. **La niebla.** Explorar cuesta 1 h como mínimo (`GAME_SCOUT_MIN_SECONDS`), aunque la celda
   esté pegada a la muralla. Los tres exploradores salen a la vez y, mientras, no hay plaza ni
   celda que conquistar. §9 y §13 piden minutos para la niebla cercana; la decisión #78 puso horas.
3. **La obra de construcción.** Una cuadrilla, y pasadas las 12 celdas (hacia la hora de juego)
   cada obra dura de 1 a 8 h. Subir el Trípode: 1,5 h a serie 4, 3 h a serie 9.
4. **La conquista.** Pasadas las 12 celdas, 1 h por máquina y oficio como mínimo: con tres
   máquinas en una celda cada una, 25–50 min sin nada más.
5. **La faena** es lo único que rompe esos ratos, y descansa 30 min: por eso la espera más larga
   con faena es casi siempre de 30 min justos.
6. **Los recursos, no.** Ni monedas ni reservas están entre las causas.

## Lo que esta medida no ve

El jugador simulado no hace tres cosas que una persona sí puede, y que recortarían alguna espera:

- **Acelerar obras** pagando. Con las monedas que sobran es la salida más a mano.
- **Construir cocheras** (más plazas) y **reforzar** una conquista ya abierta.
- **Repartir de otra forma** las plazas: él quiere 4 celdas reconocidas por delante
  (`RECONOCIDAS_DE_MARGEN`), y por eso a veces las gasta todas en explorar.

Tampoco cuenta mirar el mapa, mover edificios ni bajar al planeta.
