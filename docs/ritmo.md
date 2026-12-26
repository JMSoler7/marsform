# El ritmo: dónde espera el que juega seguido

> Medido el 26/12/2026 (issue #255), sin cambiar nada del juego. Se vuelve a medir con
> `python backend/manage.py simular --ritmo --partidas 20` (unos 6 minutos) y, espera a espera,
> con `python backend/manage.py simular --ritmo --semilla 1`. El código, en
> `backend/src/marsform/ritmo.py`. Los objetivos son los de `diseno.md` §9.

## En corto

- **Los objetivos no se cumplen.** En las primeras 5 horas la espera más larga es de **30 minutos**
  (objetivo: 10), y de **59 minutos** si no se cuenta la faena.
- **La primera espera larga llega al minuto 2**: entre el minuto 2 y la hora, la cuadrilla de obra
  está libre y los exploradores (**1 hora** como mínimo) tienen ocupadas las tres plazas.
- Después, en unos **dos tercios** del tiempo de partida se está dentro de una espera de más de
  10 minutos.
- **No es falta de dinero.** Las monedas se amontonan (miles desde la hora 3). Faltan **plazas**
  (un solo taller hasta la hora 14–19, o más), **cuadrillas de obra** (una) y los relojes son de
  horas: explorar, 1–4 h; obrar y conquistar pasadas las 12 celdas, 1–8 h.
- La medida que ya tenía el simulador **no veía casi nada de esto** en la primera hora: con una
  placa solar que sobra ya cuenta como «hay algo que decidir».

## Cómo se mide

El jugador es el conectado del simulador (mismas decisiones, mismo orden), actuando en cuanto
puede: el reloj no salta más de 30 segundos. Radio 20, hasta completar el anillo 4 (y al menos
24 h). Una **espera** es un rato seguido, y cuenta entera en el tramo en el que empieza. Se lee de
tres maneras:

| lectura | se espera mientras… | para qué sirve |
| --- | --- | --- |
| **Nada que pulsar** | las reglas no dejan empezar nada | el suelo: ni queriendo se puede hacer algo |
| **Nada útil que hacer** | el jugador simulado no hace nada | lo que nota quien juega con cabeza |
| **Sin contar la faena** | lo mismo, sin la faena (un toque cada 30 min) | cuánto hay de obra, conquista y niebla |

La verdad de quien juega está entre las dos primeras, y la tercera dice cuánto tapa la faena.

## Las cifras de hoy

20 partidas (semillas 1 a 20). Cada celda es **«mediana / más larga (la peor semilla)»**: la
mediana y la más larga de cada partida, y la mediana de eso entre las 20.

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

El anillo 1 se toma en 47 segundos. Las decisiones por hora de ese tramo no dicen nada: son unas
pocas en menos de un minuto.

### Frente a los objetivos de §9

| objetivo | nada que pulsar | nada útil que hacer | sin contar la faena |
| --- | --- | --- | --- |
| Primera hora: ninguna espera de más de 2 min | se cumple en la partida mediana (1 min); la peor, 5 min | **no**: 30 min | **no**: 59 min |
| Primeras 5 h: ninguna de más de 10 min | **no**: 30 min | **no**: 30 min | **no**: 59 min |
| Primeras 5 h: mediana por debajo de 1 min | **no**: 2 min | **no**: 1 min, por poco | se cumple (34 s) |
| Una decisión cada pocos minutos | **a medias**: 7–8 por hora pasada la primera, pero a rachas | | |

La mediana engaña: al acabar algo se hacen varias cosas seguidas, con esperas de segundos, y
luego viene media hora. **Lo que hay que vigilar es la más larga.**

## Qué provoca las esperas largas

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

## Las primeras 5 horas, espera a espera (semilla 1, «nada útil que hacer»)

| empieza | dura | en marcha al empezar | la acaba |
| --- | --- | --- | --- |
| 0.04 h | 28 min | cuadrilla libre; explorando 59 min, 60 min, 1.0 h; plazas 0/3; reconocidas libres 0; faena 28 min; 322 monedas | descansa la faena |
| 0.50 h | 30 min | cuadrilla libre; explorando 31 min, 32 min, 32 min; plazas 0/3; reconocidas libres 0; faena 30 min; 488 monedas | descansa la faena |
| 1.05 h | 12 min | Banco n1 (1 min); explorando 59 min, 60 min, 1.0 h; plazas 0/3; reconocidas libres 0; faena 27 min; 491 monedas | se juntan monedas o reservas |
| 1.26 h | 15 min | Placa solar n1 (1.1 h); explorando 46 min, 47 min, 48 min; plazas 0/3; reconocidas libres 0; faena 15 min; 580 monedas | descansa la faena |
| 1.50 h | 30 min | Placa solar n1 (53 min); explorando 32 min, 33 min, 33 min; plazas 0/3; reconocidas libres 0; faena 30 min; 841 monedas | descansa la faena |
| 2.05 h | 20 min | Placa solar n1 (20 min); conquistas r2 (35 min), r2 (43 min), r2 (43 min); plazas 0/3; reconocidas libres 0; faena 27 min; 1439 monedas | termina Placa solar n1 |
| 2.77 h | 14 min | Condensador n1 (44 min); explorando 52 min, 60 min, 1.0 h; plazas 0/3; reconocidas libres 0; faena 14 min; 1969 monedas | descansa la faena |
| 3.00 h | 30 min | Condensador n1 (30 min); explorando 38 min, 46 min, 46 min; plazas 0/3; reconocidas libres 0; faena 30 min; 2217 monedas | descansa la faena |
| 3.77 h | 14 min | Taller del Trípode n4 (1.5 h); conquistas r2 (40 min), r2 (48 min), r2 (50 min); plazas 0/3; reconocidas libres 0; faena 14 min; 2016 monedas | descansa la faena |
| 4.00 h | 27 min | Taller del Trípode n4 (1.3 h); conquistas r2 (27 min), r2 (34 min), r2 (36 min); plazas 0/3; reconocidas libres 0; faena 30 min; 2264 monedas | cae una celda del anillo 2 |
| 4.61 h | 24 min | Taller del Trípode n4 (39 min); explorando 50 min, 58 min, 1.0 h; plazas 0/3; reconocidas libres 0; faena 24 min; 4546 monedas | descansa la faena |

## El primer día sin contar la faena (semilla 1)

Aquí se ve qué reloj hay detrás de cada espera.

| empieza | dura | en marcha al empezar | la acaba |
| --- | --- | --- | --- |
| 0.04 h | 59 min | cuadrilla libre; explorando 59 min, 60 min, 1.0 h; plazas 0/3; reconocidas libres 0; faena 28 min; 322 monedas | vuelve un explorador |
| 1.05 h | 12 min | Banco n1 (1 min); explorando 59 min, 60 min, 1.0 h; plazas 0/3; reconocidas libres 0; faena 27 min; 491 monedas | se juntan monedas o reservas |
| 1.26 h | 46 min | Placa solar n1 (1.1 h); explorando 46 min, 47 min, 48 min; plazas 0/3; reconocidas libres 0; faena 15 min; 580 monedas | vuelve un explorador |
| 2.05 h | 20 min | Placa solar n1 (20 min); conquistas r2 (35 min), r2 (43 min), r2 (43 min); plazas 0/3; reconocidas libres 0; faena 27 min; 1439 monedas | termina Placa solar n1 |
| 2.38 h | 15 min | Condensador n1 (1.1 h); conquistas r2 (15 min), r2 (23 min), r2 (23 min); plazas 0/3; reconocidas libres 0; faena 7 min; 795 monedas | cae una celda del anillo 2 |
| 2.77 h | 44 min | Condensador n1 (44 min); explorando 52 min, 60 min, 1.0 h; plazas 0/3; reconocidas libres 0; faena 14 min; 1969 monedas | termina Condensador n1 |
| 3.77 h | 40 min | Taller del Trípode n4 (1.5 h); conquistas r2 (40 min), r2 (48 min), r2 (50 min); plazas 0/3; reconocidas libres 0; faena 14 min; 2016 monedas | cae una celda del anillo 2 |
| 4.61 h | 39 min | Taller del Trípode n4 (39 min); explorando 50 min, 58 min, 1.0 h; plazas 0/3; reconocidas libres 0; faena 24 min; 4546 monedas | termina Taller del Trípode n4 |
| 5.26 h | 11 min | Taller del Trípode n5 (2.0 h); explorando 11 min, 19 min, 21 min; plazas 0/3; reconocidas libres 0; faena 15 min; 3856 monedas | vuelve un explorador |
| 5.61 h | 32 min | Taller del Trípode n5 (1.7 h); conquistas r2 (32 min), r2 (39 min), r2 (43 min); plazas 0/3; reconocidas libres 0; faena 24 min; 4231 monedas | cae una celda del anillo 2 |
| 6.31 h | 49 min | Taller del Trípode n5 (57 min); explorando 49 min, 57 min, 1.0 h; plazas 0/3; reconocidas libres 0; faena 11 min; 6021 monedas | vuelve un explorador |
| 7.31 h | 27 min | Placa solar n1 (1.1 h); conquistas r2 (27 min), r3 (29 min), r3 (32 min); plazas 0/3; reconocidas libres 0; faena 11 min; 6981 monedas | cae una celda del anillo 2 |
| 7.85 h | 32 min | Placa solar n1 (32 min); explorando 55 min, 57 min, 1.0 h; plazas 0/3; reconocidas libres 0; faena 9 min; 8510 monedas | termina Placa solar n1 |
| 8.38 h | 23 min | Perforadora n1 (1.1 h); explorando 23 min, 25 min, 28 min; plazas 0/3; reconocidas libres 0; faena 7 min; 8287 monedas | vuelve un explorador |
| 8.85 h | 27 min | Perforadora n1 (40 min); conquistas r3 (27 min), r3 (29 min), r3 (33 min); plazas 0/3; reconocidas libres 0; faena 9 min; 8790 monedas | cae una celda del anillo 3 |
| 9.51 h | 47 min | Placa solar n1 (1.1 h); explorando 47 min, 50 min, 53 min; plazas 0/3; reconocidas libres 0; faena 30 min; 10282 monedas | vuelve un explorador |
| 10.39 h | 14 min | Placa solar n1 (14 min); conquistas r3 (28 min), r3 (33 min), r3 (37 min); plazas 0/3; reconocidas libres 0; faena 6 min; 11238 monedas | termina Placa solar n1 |
| 10.63 h | 14 min | Fábrica de piezas n1 (1.1 h); conquistas r3 (14 min), r3 (18 min), r3 (23 min); plazas 0/3; reconocidas libres 0; faena 22 min; 11297 monedas | cae una celda del anillo 3 |
| 11.01 h | 45 min | Fábrica de piezas n1 (45 min); explorando 51 min, 56 min, 1.0 h; plazas 0/3; reconocidas libres 0; faena 29 min; 12749 monedas | termina Fábrica de piezas n1 |
| 12.01 h | 29 min | Taller del Trípode n6 (2.0 h); conquistas r3 (29 min), r3 (34 min), r3 (38 min); plazas 0/3; reconocidas libres 0; faena 29 min; 11946 monedas | cae una celda del anillo 3 |
| 12.65 h | 50 min | Taller del Trípode n6 (1.4 h); explorando 50 min, 56 min, 1.0 h; plazas 0/3; reconocidas libres 0; faena 21 min; 13806 monedas | vuelve un explorador |
| 13.65 h | 21 min | Taller del Trípode n6 (21 min); conquistas r3 (29 min), r3 (36 min), r3 (42 min); plazas 0/3; reconocidas libres 0; faena 21 min; 14886 monedas | termina Taller del Trípode n6 |
| 14.30 h | 49 min | Placa solar n1 (50 min); explorando 49 min, 55 min, 1.0 h; plazas 0/3; reconocidas libres 0; faena 12 min; 16732 monedas | vuelve un explorador |
| 15.30 h | 25 min | Taller del Trípode n7 (2.3 h); conquistas r3 (25 min), r3 (31 min), r3 (36 min); plazas 0/3; reconocidas libres 0; faena 12 min; 15270 monedas | cae una celda del anillo 3 |
| 15.91 h | 49 min | Taller del Trípode n7 (1.7 h); explorando 49 min, 55 min, 1.0 h; plazas 0/3; reconocidas libres 0; faena 6 min; 17284 monedas | vuelve un explorador |
| 16.91 h | 26 min | Taller del Trípode n7 (44 min); conquistas r3 (26 min), r3 (32 min), r3 (38 min); plazas 0/3; reconocidas libres 0; faena 6 min; 18364 monedas | cae una celda del anillo 3 |
| 17.63 h | 43 min | Fábrica de piezas n1 (1.1 h); explorando 43 min, 49 min, 54 min; plazas 0/3; reconocidas libres 0; faena 22 min; 20408 monedas | vuelve un explorador |
| 18.54 h | 13 min | Fábrica de piezas n1 (13 min); conquistas r3 (22 min), r3 (28 min), r3 (34 min); plazas 0/3; reconocidas libres 0; faena 28 min; 21383 monedas | termina Fábrica de piezas n1 |
| 19.10 h | 47 min | Placa solar n1 (47 min); explorando 48 min, 54 min, 54 min, 1.0 h; plazas 0/4; reconocidas libres 0; faena 24 min; 23366 monedas | termina Placa solar n1 |
| 20.10 h | 22 min | Taller del Trípode n8 (2.5 h); conquistas r3 (22 min), r4 (25 min), r4 (31 min); explorando 54 min; plazas 0/4; reconocidas libres 1; faena 24 min; 21014 monedas | cae una celda del anillo 3 |
| 20.63 h | 23 min | Taller del Trípode n8 (2.0 h); conquistas r4 (23 min); explorando 23 min, 54 min, 1.0 h; plazas 0/4; reconocidas libres 0; faena 22 min; 22972 monedas | vuelve un explorador |
| 21.01 h | 31 min | Taller del Trípode n8 (1.6 h); conquistas r4 (33 min); explorando 31 min, 37 min, 59 min; plazas 0/4; reconocidas libres 0; faena 29 min; 23855 monedas | vuelve un explorador |
| 21.63 h | 23 min | Taller del Trípode n8 (1.0 h); conquistas r4 (26 min), r4 (33 min); explorando 23 min, 56 min; plazas 0/4; reconocidas libres 0; faena 22 min; 24988 monedas | vuelve un explorador |
| 22.17 h | 23 min | Taller del Trípode n8 (28 min); conquistas r4 (27 min); explorando 23 min, 50 min, 1.0 h; plazas 0/4; reconocidas libres 0; faena 20 min; 28408 monedas | vuelve un explorador |
| 22.63 h | 22 min | Placa solar n1 (1.1 h); conquistas r4 (27 min); explorando 22 min, 32 min, 59 min; plazas 0/4; reconocidas libres 0; faena 22 min; 31168 monedas | vuelve un explorador |
| 23.17 h | 25 min | Placa solar n1 (35 min); conquistas r4 (25 min), r4 (31 min); explorando 27 min, 50 min; plazas 0/4; reconocidas libres 0; faena 20 min; 32264 monedas | cae una celda del anillo 4 |
| 23.76 h | 15 min | Taller del Trípode n9 (3.0 h); conquistas r4 (22 min); explorando 15 min, 50 min, 56 min; plazas 0/4; reconocidas libres 0; faena 15 min; 29313 monedas | vuelve un explorador |

## Lo que esta medida no ve

El jugador simulado no hace tres cosas que una persona sí puede, y que recortarían alguna espera:

- **Acelerar obras** pagando. Con las monedas que sobran es la salida más a mano.
- **Construir cocheras** (más plazas) y **reforzar** una conquista ya abierta.
- **Repartir de otra forma** las plazas: él quiere 4 celdas reconocidas por delante
  (`RECONOCIDAS_DE_MARGEN`), y por eso a veces las gasta todas en explorar.

Tampoco cuenta mirar el mapa, mover edificios ni bajar al planeta.
