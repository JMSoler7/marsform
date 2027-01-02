# El equilibrio: lo que mide el jugador tipo (#844)

Medido el 30/12/2026 con `npm --prefix frontend run mide -- --larga` (1800 partidas, unos 12 minutos
en los 4 núcleos de zion). **Se mide, no se ajusta**: no se ha cambiado ninguna cifra del juego.

## Cómo se mide

| orden | qué hace |
| --- | --- |
| `npm --prefix frontend run mide` | la pasada corta: 180 partidas, unos 80 s en 4 núcleos |
| `… -- --larga` | diez veces más partidas |
| `… -- --modo=oruga --anillo=6` | un solo modo o anillo (o varios, con comas) |
| `… -- --partidas=20` | las partidas por casilla y jugador |

Las mismas semillas dan las mismas tablas.

- **El jugador tipo** (`marsform/jugador_tipo.py`, con sus suposiciones escritas arriba) toma todas las
  celdas anillo a anillo con las reglas de verdad, monta cada módulo en la máquina de su chasis que
  menos tenga y gasta las monedas en la barra más barata. No saquea.
- **La dificultad** sale del motor (`marsform/medida.py`); Node solo juega y cuenta.
- **Dos jugadores**, los de las pruebas. En la muralla, `muralla-ia.mjs` (bueno) y `muralla-torpe.mjs`
  (torpe). A pie, el `ia.js` de cada modo con `torpe` 0 y 1.
- **Veredicto:** «sobra» si hasta el torpe supera el objetivo, «no llega» si ni el bueno llega y
  «dentro» si el objetivo queda entre los dos.

## Los objetivos, y qué se cumple

Aprobados por el dueño el 30/12/2026: ganar a la primera el 90 % en los anillos 1-2, el 70 % del 3 al
5 y el 50 % del 6 en adelante; y **una mejora del tirador cada 1 o 2 batallas**.

| modo | ganar a la primera |
| --- | --- |
| Muralla | **No se cumple: es más fácil en todos los anillos.** Ni el torpe baja del 70 % |
| Pilones | **Más fácil en todos:** 100 % los dos, del 1 al 20 |
| Oruga | **Más fácil en todos:** 100 % los dos, sin una sola máquina averiada |
| Nido | Dentro en el anillo 2 (90 / 80 %; el primer nido, 100 %). Desde el 3, más fácil |
| Saqueo (volver en la nave) | Anillo 1, **no llega** (83 / 23 %); anillo 2, dentro (97 / 37 %). Desde el 3, más fácil |

| economía | 1 mejora cada 1 o 2 batallas |
| --- | --- |
| Conquistando | Se cumple en los anillos 1-3 (1,1 a 1,5 celdas). No desde el 5: 3,6 celdas, 21 en el 10 y 83 en el 20 |
| Saqueando | Se cumple, por los pelos, del 2 al 6 (1,8 a 2,0). En el 1 son 2,5; en el 8, 2,3; desde el 10, de 4 a 21 |

## Las dos preguntas

### ¿Pilones y oruga dejan de endurecerse en el anillo 6?

**Confirmado en las cifras; las victorias no lo pueden mostrar.** El último escalón de `niveles` es
`dificil`, desde el 6. Las diferencias de ritmo y daño entre el 6 y el 10 de las tablas son la rebaja
por llevar menos `fuerza` que la brigada de referencia; con ella completa se quedan en ritmo 1,2, vida
1,6 y daño 0,55 hasta el 20. Mientras, el jugador tipo pasa de 119 niveles de módulo a 3642.

Pero el jugador simulado gana el 100 % ya en el anillo 1: con esta medida, los dos modos no es que
dejen de ser difíciles en el 6, es que no llegan a serlo en ningún anillo.

En los otros modos el tope llega más tarde: la muralla sigue creciendo hasta el anillo 19 (la horda) y
los túneles del nido, hasta el 11.

### ¿Compensa a la larga saquear en vez de conquistar?

**En monedas, sí, desde el anillo 5; pero no crece sin fin.**

- Una celda se queda en 400 de botín desde el anillo 3 (540 a 680 de media con los cofres) y se cobra
  una vez. Un saqueo paga 1,9 veces eso en el anillo 5 y unas 5 veces en el 10, dura parecido y se
  repite sin límite.
- (Antes de la #967, que ata la paga al anillo.) **El saqueo se queda clavado hacia las 2700 monedas desde el anillo 8**, y no por el precio de la
  próxima mejora: su vara (`views._paga_de_saqueo`) es la barra más barata **contando las que ya
  están al tope**. «Cañón frío» se llena en el nivel 10, su precio se queda en 5027 y con él el
  saqueo, mientras la mejora que de verdad se puede comprar llega a 55 970. No se ha tocado.
- Conquistar sigue siendo lo único que da módulos y talleres. Y las monedas solo compran el tirador,
  que solo cuenta en la muralla (ver abajo).

## Los límites de la medida

- **El jugador simulado no es una persona.** No se cansa, no aprende y no se despista. El bueno apunta
  perfecto en la muralla y el torpe de la muralla **no dispara con el tirador**, así que las barras
  compradas no le cambian nada. Aun así gana casi siempre: matan los autómatas.
- **Un 100 % no dice cuánto sobra.** Para comparar anillos en los modos a pie hará falta otra señal
  (vida que queda, por ejemplo) o un jugador peor.
- **Las barras del tirador no afectan a los modos a pie:** ahí el soldado lleva cifras fijas. Los
  módulos solo mejoran a las máquinas.
- **Pocas partidas:** 20 por casilla en muralla, pilones y oruga; 10 en el nido; 30 en el saqueo. El
  margen es de unos 20 puntos (30 en el nido). La pasada corta (1 a 3 partidas) solo sirve para ver si
  algo se ha roto o ha cambiado mucho.
- **El jugador tipo es optimista:** toma todo, gana siempre a la primera, nunca tiene máquinas
  averiadas y llega a cada anillo habiendo tomado enteros los anteriores. No saquea, así que quien
  saquee irá más adelantado en el tirador.
- **El saqueo simulado** pica cuatro vetas y se va (antes si va muy tocado), y sale por turnos a los
  tres destinos, incluido el que va tres niveles por encima. La escolta del nido y del saqueo es de
  dos, como admite el código.

## Las tablas

### El jugador tipo

Media de 4 semillas al llegar a cada anillo. La escuadra, la de la semilla 1.

| anillo | máquinas | escuadra | módulos montados (niveles) | niveles del tirador |
| --- | --- | --- | --- | --- |
| 1 | 1,0 | 1 Trípode | 0 | 0 |
| 2 | 1,0 | 1 Trípode | 7 | 4 |
| 3 | 2,0 | 2 Trípode | 22 | 15 |
| 5 | 4,0 | 2 Trípode, 1 Nevera, 1 Oruga | 72 | 38 |
| 6 | 5,0 | 3 Trípode, 1 Nevera | 119 | 47 |
| 8 | 6,8 | 3 Trípode, 1 Nevera | 266 | 60 |
| 10 | 9,5 | 3 Trípode, 1 Rodillo | 564 | 70 |
| 15 | 15,8 | 3 Trípode, 1 Rodillo | 1704 | 86 |
| 20 | 22,5 | 1 Trípode, 3 Rodillo | 3642 | 97 |

### Muralla

20 partidas por anillo y jugador. Segundos: media de las que gana el bueno. Averiadas: máquinas que caen por partida.

| anillo | objetivo | bueno | torpe | segundos | averiadas (bueno / torpe) | veredicto |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 90 % | 100 % | 100 % | 22 | 0,0 / 0,0 | sobra: fácil |
| 2 | 90 % | 100 % | 100 % | 22 | 0,0 / 0,0 | sobra: fácil |
| 3 | 70 % | 100 % | 85 % | 33 | 0,0 / 0,3 | sobra: fácil |
| 5 | 70 % | 100 % | 85 % | 38 | 0,0 / 0,6 | sobra: fácil |
| 6 | 50 % | 100 % | 100 % | 40 | 0,0 / 0,3 | sobra: fácil |
| 8 | 50 % | 100 % | 90 % | 47 | 0,0 / 0,8 | sobra: fácil |
| 10 | 50 % | 100 % | 70 % | 51 | 0,0 / 1,4 | sobra: fácil |
| 15 | 50 % | 100 % | 100 % | 59 | 0,0 / 0,3 | sobra: fácil |
| 20 | 50 % | 100 % | 100 % | 70 | 0,0 / 0,1 | sobra: fácil |

### Pilones

20 partidas por anillo y jugador. Segundos: media de las que gana el bueno. Averiadas: máquinas que caen por partida.

| anillo | objetivo | bueno | torpe | segundos | averiadas (bueno / torpe) | veredicto |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 90 % | 100 % | 100 % | 53 | 0,0 / 0,0 | sobra: fácil |
| 2 | 90 % | 100 % | 100 % | 53 | 0,0 / 0,0 | sobra: fácil |
| 3 | 70 % | 100 % | 100 % | 59 | 0,0 / 0,0 | sobra: fácil |
| 5 | 70 % | 100 % | 100 % | 55 | 0,0 / 0,0 | sobra: fácil |
| 6 | 50 % | 100 % | 100 % | 55 | 0,0 / 0,1 | sobra: fácil |
| 8 | 50 % | 100 % | 100 % | 55 | 0,1 / 0,0 | sobra: fácil |
| 10 | 50 % | 100 % | 100 % | 54 | 0,1 / 0,0 | sobra: fácil |
| 15 | 50 % | 100 % | 100 % | 54 | 0,0 / 0,0 | sobra: fácil |
| 20 | 50 % | 100 % | 100 % | 51 | 0,0 / 0,0 | sobra: fácil |

Lo que manda el motor por anillo (primera partida de cada uno):

| anillo | nivel | ritmo de los bichos | vida | daño |
| --- | --- | --- | --- | --- |
| 1 | facil | 0,5 | 1,2 | 0,129 |
| 2 | facil | 0,5 | 1,2 | 0,129 |
| 3 | normal | 0,76 | 1,4 | 0,29 |
| 5 | normal | 0,86 | 1,4 | 0,329 |
| 6 | dificil | 1,1 | 1,6 | 0,505 |
| 8 | dificil | 1,1 | 1,6 | 0,505 |
| 10 | dificil | 1,2 | 1,6 | 0,55 |
| 15 | dificil | 1,2 | 1,6 | 0,55 |
| 20 | dificil | 1,2 | 1,6 | 0,55 |

### Oruga

20 partidas por anillo y jugador. Segundos: media de las que gana el bueno. Averiadas: máquinas que caen por partida.

| anillo | objetivo | bueno | torpe | segundos | averiadas (bueno / torpe) | veredicto |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 90 % | 100 % | 100 % | 106 | 0,0 / 0,0 | sobra: fácil |
| 2 | 90 % | 100 % | 100 % | 107 | 0,0 / 0,0 | sobra: fácil |
| 3 | 70 % | 100 % | 100 % | 107 | 0,0 / 0,0 | sobra: fácil |
| 5 | 70 % | 100 % | 100 % | 107 | 0,0 / 0,0 | sobra: fácil |
| 6 | 50 % | 100 % | 100 % | 107 | 0,0 / 0,0 | sobra: fácil |
| 8 | 50 % | 100 % | 100 % | 107 | 0,0 / 0,0 | sobra: fácil |
| 10 | 50 % | 100 % | 100 % | 106 | 0,0 / 0,0 | sobra: fácil |
| 15 | 50 % | 100 % | 100 % | 106 | 0,0 / 0,0 | sobra: fácil |
| 20 | 50 % | 100 % | 100 % | 106 | 0,0 / 0,0 | sobra: fácil |

Lo que manda el motor por anillo (primera partida de cada uno):

| anillo | nivel | ritmo de los bichos | vida | daño |
| --- | --- | --- | --- | --- |
| 1 | facil | 0,69 | 1,2 | 0,179 |
| 2 | facil | 0,69 | 1,2 | 0,179 |
| 3 | normal | 0,92 | 1,4 | 0,35 |
| 5 | normal | 0,96 | 1,4 | 0,367 |
| 6 | dificil | 1,16 | 1,6 | 0,529 |
| 8 | dificil | 1,16 | 1,6 | 0,529 |
| 10 | dificil | 1,2 | 1,6 | 0,55 |
| 15 | dificil | 1,2 | 1,6 | 0,55 |
| 20 | dificil | 1,2 | 1,6 | 0,55 |

### Nido (incursión)

10 partidas por anillo y jugador. Segundos: media de las que gana el bueno. Averiadas: máquinas que caen por partida.

| anillo | objetivo | bueno | torpe | segundos | averiadas (bueno / torpe) | veredicto |
| --- | --- | --- | --- | --- | --- | --- |
| 2 | 90 % | 90 % | 80 % | 93 | 0,2 / 0,1 | dentro |
| 2 (el primer nido) | 90 % | 100 % | 100 % | 44 | 0,0 / 0,0 | sobra: fácil |
| 3 | 70 % | 100 % | 100 % | 91 | 0,1 / 0,2 | sobra: fácil |
| 5 | 70 % | 100 % | 100 % | 96 | 0,0 / 0,0 | sobra: fácil |
| 6 | 50 % | 100 % | 100 % | 103 | 0,0 / 0,0 | sobra: fácil |
| 8 | 50 % | 100 % | 100 % | 113 | 0,0 / 0,1 | sobra: fácil |
| 10 | 50 % | 100 % | 100 % | 116 | 0,0 / 0,0 | sobra: fácil |
| 15 | 50 % | 100 % | 100 % | 110 | 0,0 / 0,0 | sobra: fácil |
| 20 | 50 % | 100 % | 100 % | 105 | 0,0 / 0,0 | sobra: fácil |

### Saqueo

30 partidas por anillo y jugador. «Ganar» es volver en la nave. Segundos: media de las que gana el bueno. Averiadas: máquinas que caen por partida.

| anillo | objetivo | bueno | torpe | segundos | averiadas (bueno / torpe) | veredicto |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 90 % | 83 % | 23 % | 104 | 0,2 / 0,8 | no llega: difícil |
| 2 | 90 % | 97 % | 37 % | 110 | 0,0 / 0,6 | dentro |
| 3 | 70 % | 100 % | 87 % | 76 | 0,0 / 0,3 | sobra: fácil |
| 5 | 70 % | 100 % | 100 % | 68 | 0,0 / 0,1 | sobra: fácil |
| 6 | 50 % | 100 % | 100 % | 64 | 0,0 / 0,0 | sobra: fácil |
| 8 | 50 % | 97 % | 100 % | 66 | 0,0 / 0,0 | sobra: fácil |
| 10 | 50 % | 100 % | 97 % | 69 | 0,0 / 0,1 | sobra: fácil |
| 15 | 50 % | 100 % | 100 % | 65 | 0,0 / 0,0 | sobra: fácil |
| 20 | 50 % | 100 % | 100 % | 57 | 0,0 / 0,0 | sobra: fácil |

### La economía

Monedas, media de las semillas. La «siguiente mejora» es la barra más barata que le queda al jugador tipo al llegar. «Celda» es botín más cofre; «saqueo», lo que cobra de media el bueno y el torpe (30 saqueos cada uno).

| anillo | paga una celda | paga un saqueo (bueno / torpe) | siguiente mejora | celdas para comprarla | saqueos para comprarla (bueno / torpe) | saqueo / celda |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 199 | 101 / 25 | 250 | 1,3 | 2,5 / 9,9 | 0,5 |
| 2 | 316 | 173 / 55 | 338 | 1,1 | 2,0 / 6,1 | 0,5 |
| 3 | 400 | 326 / 271 | 598 | 1,5 | 1,8 / 2,2 | 0,8 |
| 5 | 540 | 1031 / 1032 | 1924 | 3,6 | 1,9 / 1,9 | 1,9 |
| 6 | 550 | 1549 / 1582 | 2937 | 5,3 | 1,9 / 1,9 | 2,8 |
| 8 | 559 | 2547 / 2754 | 5978 | 10,7 | 2,3 / 2,2 | 4,6 |
| 10 | 520 | 2714 / 2669 | 10858 | 20,9 | 4,0 / 4,1 | 5,2 |
| 15 | 627 | 2689 / 2788 | 26965 | 43,0 | 10,0 / 9,7 | 4,3 |
| 20 | 678 | 2650 / 2696 | 55970 | 82,6 | 21,1 / 20,8 | 3,9 |
