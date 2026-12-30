# El ritmo: dónde espera el que juega seguido

> **Aviso (30/12/2026, #830):** la terraformación, los bancos y la subvención se han quitado del juego. Lo
> que se cuenta aquí de ellos es historia: esas medidas no se han repetido.

> Medido el 26/12/2026: primero sin cambiar nada (issue #255) y después de acortar los relojes
> (issue #256). Se vuelve a medir con `python backend/manage.py simular --ritmo --partidas 20`
> (ahora tarda bastante más de 10 minutos, porque la colonia crece mucho más) y, espera a espera,
> con `python backend/manage.py simular --ritmo --semilla 1`. El código, en
> `backend/src/marsform/ritmo.py`. Los objetivos son los de `diseno.md` §9.

## La conquista se juega (#488)

> Desde aquí ya no hay conquista por espera. **Todo lo que sigue a esta sección se midió con las
> obras de conquista** y vale como historia, salvo «La muralla en las primeras horas», que mide partidas.

Medido el 28/12/2026. Primera hora y primeras 5 horas: `ritmo`, semillas 1–3, radio 20. Las
esperas: `simular --ritmo --semilla 1`.

### Cómo lo simula

- Cada celda es una partida. La probabilidad de ganar y lo que dura salen de
  `catalogo/calibracion.json`: 12 partidas por caso, jugadas sin pantalla por la IA del prototipo
  (`python backend/manage.py calibra_muralla`), según anillo, nido o guardia, autómatas y nivel,
  con la dificultad que da el motor (la de #569, que cuenta los autómatas que entran) y las reglas
  de la #580 y la #581. Si cambian las reglas de la partida, hay que volver a calibrar.
- **El rato jugando no es espera** (§9, §18): solo se espera cuando no hay partida que empezar ni
  nada que construir, subir o explorar.
- Al perder se averían los caídos (de 30 s a 3 min, según el anillo) y queda parte del muro, que sube la probabilidad
  siguiente. Esa subida es una aproximación del simulador, no está medida con la IA.

### La primera hora

| | a la hora | a las 5 h |
| --- | --- | --- |
| celdas propias | 82 (antes 121) | 288–308 (antes 254) |
| partidas jugadas | 80 | 293–307 |
| partidas ganadas | 80 | 286–306 |
| espera más larga sin nada que hacer | ninguna | 3 min |
| mediana de las esperas | — | 5–54 s |

- Se juega casi sin parar: cada partida dura menos de un minuto y entre una y otra se
  construye, se sube y se explora.
- El anillo 1 se cierra en 4 min; el 2, en 10 más; el 3, en 18.
- Los objetivos de §9 se cumplen: ninguna espera en la primera hora, y en las primeras 5 ninguna
  pasa de 10 min, con la mediana por debajo de 1 min.

### Lo que esta medida no dice

- La IA es sencilla: una persona probablemente gane antes. Con la dificultad de la #569 gana casi
  todo hasta el anillo 6, así que de las primeras horas no sale ninguna señal de reto.
- A partir del anillo 11 la IA ya pierde a menudo con pocos autómatas de nivel 1.

## La muralla con horda: ráfaga y oleadas (#582)

Medido el 28/12/2026 con `npm --prefix frontend run muralla:mide -- --inicio` (las máquinas a nivel 1;
la tabla con niveles 3 y 6 tarda ya más de dos horas), 40 partidas por casilla y los mismos dos
jugadores que abajo. **Las tablas de la sección siguiente son de antes de la horda** y quedan de historia.

### Qué cambia

- **El Trípode dispara en ráfaga:** 7 disparos por segundo (`cadencia`) de 6 de daño; antes, uno cada
  0,42 s de 7. Un bicho menudo cae en uno o dos en los primeros anillos; lejos, en hasta tres.
- **Muchos más bichos y más débiles:** vida de la menuda de 20 a 11 y de la gorda de 46 a 28; muerden y
  roen bastante menos. El gigante, de 620 a 900, que la ráfaga lo tumbaba.
- **La horda tiene un número** (`dificultad.horda`): 220 más 22 por anillo, hasta 600, antes de ajustar
  por la brigada que entra (`brigada.exponente_horda`). El 35 % sale por tiempo y el 65 % lo sueltan los
  tramos al cerrarse, cada oleada mayor que la anterior.
- **El tope de vivos** pasa de 20 más 3 por anillo (máx. 44) a 34 más 4 (máx. 80).
- **Antes:** alrededor de 1 bicho vivo de media en el anillo 1 (máximo 6) y 14–27 en toda la partida.

### La horda

Con la IA, celda normal; de media por partida, **bichos que salen · máximo de vivos a la vez**. Con un
solo Trípode no se llega a 40 vivos ni en el anillo 8; la partida nueva entra con dos.

| parque | anillo 1 | anillo 2 | anillo 3 | anillo 4 | anillo 5 | anillo 6 | anillo 7 | anillo 8 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 Trípode, nivel 1 | 126 · 19 | 138 · 21 | 151 · 24 | 164 · 26 | 176 · 28 | 189 · 31 | 199 · 33 | 214 · 36 |
| 2 Trípodes, nivel 1 | 158 · 25 | 170 · 28 | 186 · 32 | 208 · 35 | 227 · 38 | 227 · 41 | 242 · 44 | 264 · 47 |
| 3 Trípodes, nivel 1 | 195 · 30 | 212 · 33 | 235 · 37 | 253 · 40 | 274 · 44 | 290 · 47 | 313 · 50 | 332 · 55 |
| 3 Trípodes y 1 Nevera, nivel 1 | 206 · 31 | 226 · 35 | 247 · 40 | 267 · 43 | 288 · 46 | 309 · 49 | 329 · 53 | 348 · 58 |

### Victorias y duración

Victorias y duración media de las ganadas. En negrita, menos del 50 % o más de 3 minutos. Los anillos 1
y 2 cumplen: 37–44 s y 100 % con la IA, 100 % con el torpe.

| anillo | celda | parque | IA | torpe |
| --- | --- | --- | --- | --- |
| 1 | normal | 1 Trípode | 100 % · 40 s | 100 % · 46 s |
| 1 | normal | 2 Trípodes | 100 % · 37 s | 100 % · 41 s |
| 2 | normal | 1 Trípode | 100 % · 40 s | 100 % · 45 s |
| 2 | guardada | 1 Trípode | 100 % · 43 s | 100 % · 48 s |
| 2 | con nido | 1 Trípode | 100 % · 44 s | 100 % · 49 s |
| 2 | normal | 2 Trípodes | 100 % · 37 s | 100 % · 41 s |
| 2 | guardada | 2 Trípodes | 100 % · 39 s | 100 % · 43 s |
| 2 | con nido | 2 Trípodes | 100 % · 40 s | 100 % · 44 s |
| 3 | normal | 1 Trípode | 100 % · 50 s | 85 % · 56 s |
| 3 | guardada | 1 Trípode | 95 % · 54 s | **43 % · 63 s** |
| 3 | con nido | 1 Trípode | 85 % · 56 s | **33 % · 64 s** |
| 3 | normal | 2 Trípodes | 100 % · 46 s | 85 % · 55 s |
| 3 | guardada | 2 Trípodes | 100 % · 48 s | 80 % · 66 s |
| 3 | con nido | 2 Trípodes | 100 % · 49 s | 65 % · 65 s |
| 4 | normal | 1 Trípode | 98 % · 55 s | 90 % · 63 s |
| 4 | guardada | 1 Trípode | 90 % · 58 s | 63 % · 70 s |
| 4 | con nido | 1 Trípode | 73 % · 60 s | **38 % · 71 s** |
| 4 | normal | 2 Trípodes | 100 % · 50 s | 80 % · 58 s |
| 4 | guardada | 2 Trípodes | 100 % · 52 s | 70 % · 84 s |
| 4 | con nido | 2 Trípodes | 98 % · 53 s | 58 % · 69 s |
| 5 | normal | 1 Trípode | 100 % · 59 s | 93 % · 65 s |
| 5 | guardada | 1 Trípode | 100 % · 62 s | 70 % · 72 s |
| 5 | con nido | 1 Trípode | 73 % · 63 s | **15 % · 77 s** |
| 5 | normal | 2 Trípodes | 100 % · 54 s | 80 % · 67 s |
| 5 | guardada | 2 Trípodes | 100 % · 58 s | 58 % · 76 s |
| 5 | con nido | 2 Trípodes | 98 % · 59 s | 63 % · 77 s |
| 6 | normal | 1 Trípode | 100 % · 62 s | 68 % · 68 s |
| 6 | guardada | 1 Trípode | 93 % · 67 s | **18 % · 77 s** |
| 6 | con nido | 1 Trípode | 68 % · 67 s | **0 %** |
| 6 | normal | 2 Trípodes | 100 % · 58 s | 68 % · 72 s |
| 6 | guardada | 2 Trípodes | 100 % · 62 s | **35 % · 85 s** |
| 6 | con nido | 2 Trípodes | 98 % · 63 s | **15 % · 91 s** |
| 7 | normal | 1 Trípode | 98 % · 64 s | **38 % · 73 s** |
| 7 | guardada | 1 Trípode | 90 % · 69 s | **3 % · 90 s** |
| 7 | con nido | 1 Trípode | 80 % · 69 s | **0 %** |
| 7 | normal | 2 Trípodes | 100 % · 61 s | 70 % · 78 s |
| 7 | guardada | 2 Trípodes | 98 % · 66 s | **43 % · 96 s** |
| 7 | con nido | 2 Trípodes | 90 % · 69 s | **30 % · 91 s** |
| 8 | normal | 1 Trípode | 100 % · 68 s | **18 % · 80 s** |
| 8 | guardada | 1 Trípode | 53 % · 76 s | **0 %** |
| 8 | con nido | 1 Trípode | **30 % · 75 s** | **0 %** |
| 8 | normal | 2 Trípodes | 100 % · 64 s | **43 % · 84 s** |
| 8 | guardada | 2 Trípodes | 95 % · 73 s | **20 % · 100 s** |
| 8 | con nido | 2 Trípodes | 93 % · 75 s | **15 % · 105 s** |

### Lo que cuesta un paso

Con 80 bichos vivos (el tope), `paso` tarda 0,4 ms de media y 1,5 ms el peor, en zion, sin pintar. No
hace falta repartir los bichos en casillas.

## La muralla en las primeras horas: cuánto se gana y cuánto dura (#544, #569, #580)

> El guion `muralla:mide` se retiró en la #844: hoy se mide con `npm --prefix frontend run mide`
> y los resultados están en [`equilibrio.md`](equilibrio.md).

Medido el 28/12/2026 con `npm --prefix frontend run muralla:mide`: 40 partidas por casilla (margen de
unos ±15 puntos), siempre las mismas semillas y con el muro intacto. Cada casilla es el porcentaje de
victorias y la duración media **de las ganadas**. En negrita, menos del 50 % o más de 3 minutos.
Dificultad y estadísticas salen de `motor/muralla`. La Nevera va al mismo nivel que los Trípodes.

Juegan dos, y **ninguno es una persona** (no esquivan el golpe del gigante ni dejan la obra para
defender):

- **La IA** (`muralla-ia.mjs`) mueve todos los autómatas a la vez y usa la habilidad en cuanto puede.
- **El torpe** (`muralla-torpe.mjs`) manda un solo autómata cada vez (los demás siguen donde
  estaban), tarda alrededor de 1 s en decidir y deja pasar la mitad de las habilidades.

### Qué cambia (#580)

Las conquistas duraban demasiado, sobre todo al principio. En `catalogo/muralla.json`:

- **La referencia de construir depende del anillo** (`brigada.construir`): 0,22 en los anillos 1 y 2,
  y baja poco a poco (0,195 · 0,175 · 0,16 · 0,148 · 0,14 · 0,14 · 0,132) hasta el 0,125 de antes,
  del anillo 10 en adelante.
- **Anillos 1 y 2, bichos más flojos** (`dificultad.primeras`): ritmo y tope ×0,7 y vida ×0,55,
  también la del gigante de un nido o de la guardia. Sin esto, el torpe con un Trípode se quedaba en
  el 76-78 % en el nido y la guardia del anillo 2.
- **Duración mínima que admite el servidor** (`duracion`): de 20 s más 2 por anillo a 6 s, igual en
  todos (menos cuanto menos muro falte). Una brigada grande llega a cerrar en 9 s y el mínimo anterior
  le habría rechazado la victoria.

### Antes y después, con la colonia de inicio

| anillo | celda | parque | IA antes | IA ahora | torpe antes | torpe ahora |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | normal | 1 Trípode | 100 % · 65 s | 100 % · 40 s | 100 % · 69 s | 100 % · 45 s |
| 1 | normal | 2 Trípodes | 100 % · 62 s | 100 % · 37 s | 100 % · 66 s | 100 % · 40 s |
| 2 | normal | 1 Trípode | 100 % · 65 s | 100 % · 40 s | 100 % · 69 s | 100 % · 45 s |
| 2 | normal | 2 Trípodes | 100 % · 62 s | 100 % · 37 s | 98 % · 66 s | 100 % · 40 s |
| 2 | guardada | 1 Trípode | 100 % · 67 s | 100 % · 42 s | 75 % · 74 s | 98 % · 47 s |
| 2 | guardada | 2 Trípodes | 100 % · 66 s | 100 % · 38 s | **48 % · 81 s** | 100 % · 42 s |
| 2 | con nido | 1 Trípode | 100 % · 67 s | 100 % · 42 s | 60 % · 74 s | 98 % · 47 s |
| 2 | con nido | 2 Trípodes | 100 % · 67 s | 100 % · 38 s | **45 % · 79 s** | 100 % · 42 s |
| 3 | normal | 1 Trípode | 100 % · 67 s | 100 % · 47 s | 65 % · 73 s | 75 % · 52 s |
| 3 | normal | 2 Trípodes | 100 % · 66 s | 100 % · 44 s | 75 % · 81 s | 95 % · 49 s |
| 3 | guardada | 1 Trípode | 95 % · 78 s | 100 % · 53 s | **5 % · 87 s** | **33 % · 59 s** |
| 3 | guardada | 2 Trípodes | 100 % · 74 s | 100 % · 47 s | **35 % · 107 s** | **48 % · 60 s** |
| 3 | con nido | 1 Trípode | 85 % · 79 s | 100 % · 53 s | **8 % · 103 s** | **35 % · 61 s** |
| 3 | con nido | 2 Trípodes | 100 % · 76 s | 100 % · 48 s | **18 % · 107 s** | 63 % · 63 s |
| 4 | normal | 1 Trípode | 100 % · 67 s | 100 % · 51 s | 70 % · 74 s | 68 % · 58 s |
| 4 | normal | 2 Trípodes | 100 % · 67 s | 100 % · 48 s | 72 % · 81 s | 88 % · 58 s |
| 4 | guardada | 1 Trípode | 92 % · 81 s | 100 % · 58 s | **10 % · 91 s** | **20 % · 70 s** |
| 4 | guardada | 2 Trípodes | 100 % · 76 s | 100 % · 53 s | **15 % · 118 s** | **35 % · 72 s** |
| 4 | con nido | 1 Trípode | 82 % · 84 s | 100 % · 58 s | **5 % · 93 s** | **13 % · 71 s** |
| 4 | con nido | 2 Trípodes | 95 % · 78 s | 100 % · 54 s | **5 % · 102 s** | **33 % · 77 s** |
| 5 | normal | 1 Trípode | 100 % · 67 s | 98 % · 55 s | 60 % · 74 s | 65 % · 61 s |
| 5 | normal | 2 Trípodes | 100 % · 67 s | 100 % · 53 s | **38 % · 78 s** | 63 % · 62 s |
| 5 | guardada | 1 Trípode | 90 % · 82 s | 100 % · 64 s | **5 % · 104 s** | **10 % · 76 s** |
| 5 | guardada | 2 Trípodes | 98 % · 78 s | 98 % · 59 s | **2 % · 143 s** | **15 % · 79 s** |
| 5 | con nido | 1 Trípode | 85 % · 84 s | 100 % · 64 s | **5 % · 96 s** | **8 % · 74 s** |
| 5 | con nido | 2 Trípodes | 88 % · 84 s | 95 % · 60 s | **0 %** | **0 %** |
| 6 | normal | 1 Trípode | 100 % · 68 s | 100 % · 58 s | 52 % · 74 s | 55 % · 65 s |
| 6 | normal | 2 Trípodes | 92 % · 68 s | 100 % · 58 s | **22 % · 81 s** | **40 % · 67 s** |
| 6 | guardada | 1 Trípode | 98 % · 83 s | 98 % · 69 s | **8 % · 96 s** | **5 % · 85 s** |
| 6 | guardada | 2 Trípodes | 98 % · 84 s | 93 % · 69 s | **0 %** | **0 %** |
| 6 | con nido | 1 Trípode | 62 % · 84 s | 90 % · 71 s | **2 % · 89 s** | **8 % · 85 s** |
| 6 | con nido | 2 Trípodes | 72 % · 91 s | 73 % · 70 s | **0 %** | **0 %** |
| 7 | normal | 1 Trípode | 100 % · 68 s | 98 % · 62 s | **45 % · 74 s** | 65 % · 69 s |
| 7 | normal | 2 Trípodes | 98 % · 69 s | 100 % · 61 s | **12 % · 92 s** | **20 % · 69 s** |
| 7 | guardada | 1 Trípode | 62 % · 83 s | 90 % · 74 s | **2 % · 87 s** | **10 % · 92 s** |
| 7 | guardada | 2 Trípodes | 75 % · 90 s | 83 % · 78 s | **0 %** | **0 %** |
| 7 | con nido | 1 Trípode | 58 % · 87 s | 73 % · 77 s | **0 %** | **3 % · 90 s** |
| 7 | con nido | 2 Trípodes | 60 % · 95 s | 65 % · 82 s | **0 %** | **0 %** |
| 8 | normal | 1 Trípode | 85 % · 84 s | 85 % · 74 s | **5 % · 101 s** | **3 % · 88 s** |
| 8 | normal | 2 Trípodes | 90 % · 81 s | 100 % · 72 s | **0 %** | **3 % · 115 s** |
| 8 | guardada | 1 Trípode | 60 % · 95 s | 65 % · 84 s | **0 %** | **3 % · 99 s** |
| 8 | guardada | 2 Trípodes | **25 % · 99 s** | **23 % · 91 s** | **0 %** | **0 %** |
| 8 | con nido | 1 Trípode | 50 % · 95 s | **43 % · 88 s** | **0 %** | **3 % · 103 s** |
| 8 | con nido | 2 Trípodes | **8 % · 117 s** | **15 % · 93 s** | **0 %** | **0 %** |

- **Anillos 1 y 2:** la IA gana siempre, en 37-42 s; el torpe, el 98 % o más, en 40-47 s.
- **Desde el anillo 3** la duración de la IA crece de 3 a 7 s por anillo, con un salto de unos 12 s en
  el 8, donde entra el segundo gigante.
- **El torpe con la colonia de inicio sufre del anillo 3 en adelante**, sobre todo en guardadas y
  nidos. Ya pasaba antes y no se ha tocado: la issue pedía los anillos 1 y 2.

### Todos los parques, después (en cada casilla, IA / torpe)

| parque | nivel | celda | anillo 1 | anillo 2 | anillo 3 | anillo 4 | anillo 5 | anillo 6 | anillo 7 | anillo 8 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 Trípode | 1 | normal | 100 % · 40 s / 100 % · 45 s | 100 % · 40 s / 100 % · 45 s | 100 % · 47 s / 75 % · 52 s | 100 % · 51 s / 68 % · 58 s | 98 % · 55 s / 65 % · 61 s | 100 % · 58 s / 55 % · 65 s | 98 % · 62 s / 65 % · 69 s | 85 % · 74 s / **3 % · 88 s** |
| 1 Trípode | 1 | guardada | 100 % · 40 s / 100 % · 45 s | 100 % · 42 s / 98 % · 47 s | 100 % · 53 s / **33 % · 59 s** | 100 % · 58 s / **20 % · 70 s** | 100 % · 64 s / **10 % · 76 s** | 98 % · 69 s / **5 % · 85 s** | 90 % · 74 s / **10 % · 92 s** | 65 % · 84 s / **3 % · 99 s** |
| 1 Trípode | 1 | con nido | 100 % · 40 s / 100 % · 45 s | 100 % · 42 s / 98 % · 47 s | 100 % · 53 s / **35 % · 61 s** | 100 % · 58 s / **13 % · 71 s** | 100 % · 64 s / **8 % · 74 s** | 90 % · 71 s / **8 % · 85 s** | 73 % · 77 s / **3 % · 90 s** | **43 % · 88 s** / **3 % · 103 s** |
| 1 Trípode | 3 | normal | 100 % · 40 s / 100 % · 45 s | 100 % · 40 s / 100 % · 45 s | 100 % · 47 s / 85 % · 52 s | 100 % · 51 s / 85 % · 57 s | 100 % · 54 s / 68 % · 59 s | 100 % · 57 s / 75 % · 64 s | 100 % · 60 s / 75 % · 66 s | 98 % · 72 s / **13 % · 86 s** |
| 1 Trípode | 3 | guardada | 100 % · 40 s / 100 % · 45 s | 100 % · 41 s / 100 % · 46 s | 100 % · 52 s / **28 % · 60 s** | 100 % · 57 s / **25 % · 68 s** | 100 % · 62 s / **15 % · 72 s** | 98 % · 68 s / **15 % · 82 s** | 95 % · 72 s / **5 % · 91 s** | 95 % · 80 s / **8 % · 86 s** |
| 1 Trípode | 3 | con nido | 100 % · 40 s / 100 % · 45 s | 100 % · 41 s / 95 % · 47 s | 100 % · 53 s / **38 % · 61 s** | 100 % · 57 s / **35 % · 68 s** | 98 % · 62 s / **15 % · 74 s** | 100 % · 69 s / **3 % · 85 s** | 90 % · 75 s / **10 % · 85 s** | 73 % · 83 s / **3 % · 98 s** |
| 1 Trípode | 6 | normal | 100 % · 40 s / 100 % · 45 s | 100 % · 40 s / 100 % · 45 s | 100 % · 45 s / 95 % · 50 s | 100 % · 49 s / 93 % · 54 s | 100 % · 53 s / 78 % · 58 s | 100 % · 57 s / 80 % · 62 s | 100 % · 59 s / 73 % · 65 s | 100 % · 71 s / **23 % · 82 s** |
| 1 Trípode | 6 | guardada | 100 % · 40 s / 100 % · 45 s | 100 % · 40 s / 100 % · 46 s | 100 % · 51 s / 53 % · 58 s | 100 % · 56 s / **33 % · 65 s** | 100 % · 61 s / **30 % · 69 s** | 100 % · 67 s / **20 % · 78 s** | 98 % · 71 s / **13 % · 80 s** | 100 % · 74 s / **15 % · 86 s** |
| 1 Trípode | 6 | con nido | 100 % · 40 s / 100 % · 45 s | 100 % · 40 s / 98 % · 46 s | 100 % · 52 s / **38 % · 60 s** | 100 % · 57 s / **38 % · 67 s** | 100 % · 62 s / **28 % · 67 s** | 100 % · 67 s / **10 % · 76 s** | 98 % · 72 s / **15 % · 87 s** | 98 % · 77 s / **8 % · 87 s** |
| 2 Trípodes | 1 | normal | 100 % · 37 s / 100 % · 40 s | 100 % · 37 s / 100 % · 40 s | 100 % · 44 s / 95 % · 49 s | 100 % · 48 s / 88 % · 58 s | 100 % · 53 s / 63 % · 62 s | 100 % · 58 s / **40 % · 67 s** | 100 % · 61 s / **20 % · 69 s** | 100 % · 72 s / **3 % · 115 s** |
| 2 Trípodes | 1 | guardada | 100 % · 37 s / 100 % · 40 s | 100 % · 38 s / 100 % · 42 s | 100 % · 47 s / **48 % · 60 s** | 100 % · 53 s / **35 % · 72 s** | 98 % · 59 s / **15 % · 79 s** | 93 % · 69 s / **0 %** | 83 % · 78 s / **0 %** | **23 % · 91 s** / **0 %** |
| 2 Trípodes | 1 | con nido | 100 % · 37 s / 100 % · 40 s | 100 % · 38 s / 100 % · 42 s | 100 % · 48 s / 63 % · 63 s | 100 % · 54 s / **33 % · 77 s** | 95 % · 60 s / **0 %** | 73 % · 70 s / **0 %** | 65 % · 82 s / **0 %** | **15 % · 93 s** / **0 %** |
| 2 Trípodes | 3 | normal | 100 % · 37 s / 100 % · 40 s | 100 % · 37 s / 100 % · 40 s | 100 % · 44 s / 100 % · 50 s | 100 % · 48 s / 100 % · 55 s | 100 % · 52 s / 98 % · 59 s | 100 % · 57 s / 90 % · 66 s | 100 % · 60 s / 60 % · 70 s | 100 % · 67 s / **20 % · 89 s** |
| 2 Trípodes | 3 | guardada | 100 % · 37 s / 100 % · 40 s | 100 % · 39 s / 100 % · 42 s | 100 % · 46 s / 95 % · 67 s | 100 % · 52 s / 88 % · 77 s | 100 % · 57 s / 60 % · 99 s | 100 % · 63 s / **25 % · 92 s** | 100 % · 69 s / **20 % · 98 s** | 85 % · 77 s / **0 %** |
| 2 Trípodes | 3 | con nido | 100 % · 37 s / 100 % · 40 s | 100 % · 38 s / 100 % · 42 s | 100 % · 47 s / 83 % · 83 s | 100 % · 52 s / 73 % · 89 s | 100 % · 58 s / **35 % · 82 s** | 98 % · 65 s / **15 % · 93 s** | 100 % · 72 s / **8 % · 102 s** | 78 % · 81 s / **0 %** |
| 2 Trípodes | 6 | normal | 100 % · 37 s / 100 % · 40 s | 100 % · 37 s / 100 % · 40 s | 100 % · 43 s / 100 % · 49 s | 100 % · 47 s / 100 % · 52 s | 100 % · 51 s / 100 % · 61 s | 100 % · 56 s / 98 % · 66 s | 100 % · 59 s / 95 % · 67 s | 100 % · 64 s / 90 % · 94 s |
| 2 Trípodes | 6 | guardada | 100 % · 37 s / 100 % · 40 s | 100 % · 38 s / 100 % · 41 s | 100 % · 45 s / 90 % · 52 s | 100 % · 50 s / 95 % · 72 s | 100 % · 55 s / 88 % · 81 s | 100 % · 61 s / 93 % · 96 s | 100 % · 64 s / 75 % · 90 s | 100 % · 69 s / **23 % · 95 s** |
| 2 Trípodes | 6 | con nido | 100 % · 37 s / 100 % · 40 s | 100 % · 39 s / 100 % · 41 s | 100 % · 45 s / 100 % · 64 s | 100 % · 50 s / 95 % · 75 s | 100 % · 55 s / 85 % · 81 s | 100 % · 60 s / 63 % · 96 s | 100 % · 65 s / **45 % · 94 s** | 98 % · 71 s / **10 % · 125 s** |
| 3 Trípodes | 1 | normal | 100 % · 37 s / 100 % · 42 s | 100 % · 37 s / 100 % · 42 s | 100 % · 44 s / 98 % · 52 s | 100 % · 49 s / 83 % · 57 s | 100 % · 53 s / **33 % · 65 s** | 100 % · 59 s / **8 % · 71 s** | 95 % · 64 s / **8 % · 71 s** | 73 % · 80 s / **0 %** |
| 3 Trípodes | 1 | guardada | 100 % · 37 s / 100 % · 42 s | 100 % · 39 s / 100 % · 44 s | 100 % · 52 s / **35 % · 84 s** | 95 % · 60 s / **8 % · 107 s** | 98 % · 69 s / **3 % · 83 s** | 75 % · 77 s / **0 %** | 70 % · 86 s / **0 %** | **33 % · 96 s** / **0 %** |
| 3 Trípodes | 1 | con nido | 100 % · 37 s / 100 % · 42 s | 100 % · 39 s / 100 % · 44 s | 100 % · 52 s / **10 % · 75 s** | 98 % · 61 s / **3 % · 89 s** | 85 % · 73 s / **0 %** | 75 % · 81 s / **0 %** | **45 % · 90 s** / **0 %** | **13 % · 104 s** / **0 %** |
| 3 Trípodes | 3 | normal | 100 % · 37 s / 100 % · 42 s | 100 % · 37 s / 100 % · 42 s | 100 % · 44 s / 98 % · 50 s | 100 % · 48 s / 100 % · 55 s | 100 % · 53 s / 95 % · 61 s | 100 % · 57 s / 58 % · 65 s | 100 % · 60 s / 60 % · 69 s | 100 % · 69 s / **10 % · 110 s** |
| 3 Trípodes | 3 | guardada | 100 % · 37 s / 100 % · 42 s | 100 % · 38 s / 100 % · 43 s | 100 % · 50 s / 88 % · 86 s | 100 % · 55 s / 85 % · 77 s | 100 % · 61 s / **45 % · 94 s** | 100 % · 66 s / **15 % · 86 s** | 95 % · 72 s / **8 % · 100 s** | 70 % · 84 s / **0 %** |
| 3 Trípodes | 3 | con nido | 100 % · 37 s / 100 % · 42 s | 100 % · 39 s / 100 % · 43 s | 100 % · 50 s / 78 % · 97 s | 100 % · 56 s / 60 % · 79 s | 100 % · 63 s / **20 % · 87 s** | 98 % · 69 s / **13 % · 96 s** | 95 % · 77 s / **0 %** | 63 % · 89 s / **0 %** |
| 3 Trípodes | 6 | normal | 100 % · 37 s / 100 % · 42 s | 100 % · 37 s / 100 % · 42 s | 100 % · 43 s / 100 % · 48 s | 100 % · 48 s / 100 % · 53 s | 100 % · 52 s / 100 % · 57 s | 100 % · 56 s / 100 % · 61 s | 100 % · 59 s / 100 % · 65 s | 100 % · 65 s / 98 % · 82 s |
| 3 Trípodes | 6 | guardada | 100 % · 37 s / 100 % · 42 s | 100 % · 38 s / 100 % · 43 s | 100 % · 46 s / 95 % · 59 s | 100 % · 52 s / 98 % · 67 s | 100 % · 56 s / 93 % · 73 s | 100 % · 61 s / 98 % · 80 s | 100 % · 65 s / 93 % · 87 s | 100 % · 70 s / **43 % · 93 s** |
| 3 Trípodes | 6 | con nido | 100 % · 37 s / 100 % · 42 s | 100 % · 38 s / 100 % · 43 s | 100 % · 47 s / 93 % · 61 s | 100 % · 52 s / 98 % · 68 s | 100 % · 58 s / 98 % · 77 s | 100 % · 62 s / 88 % · 80 s | 100 % · 66 s / 80 % · 87 s | 100 % · 71 s / **15 % · 131 s** |
| 3 Trípodes y 1 Nevera | 1 | normal | 100 % · 37 s / 100 % · 41 s | 100 % · 37 s / 100 % · 41 s | 100 % · 44 s / 98 % · 53 s | 100 % · 49 s / 63 % · 73 s | 100 % · 52 s / **30 % · 74 s** | 100 % · 57 s / **18 % · 94 s** | 100 % · 60 s / **5 % · 112 s** | 93 % · 78 s / **0 %** |
| 3 Trípodes y 1 Nevera | 1 | guardada | 100 % · 37 s / 100 % · 41 s | 100 % · 39 s / 100 % · 45 s | 100 % · 49 s / **40 % · 81 s** | 98 % · 57 s / **5 % · 92 s** | 98 % · 66 s / **3 % · 129 s** | 95 % · 75 s / **0 %** | 90 % · 80 s / **0 %** | 70 % · 89 s / **0 %** |
| 3 Trípodes y 1 Nevera | 1 | con nido | 100 % · 37 s / 100 % · 41 s | 100 % · 39 s / 100 % · 45 s | 100 % · 51 s / **20 % · 83 s** | 100 % · 63 s / **0 %** | 95 % · 70 s / **0 %** | 88 % · 79 s / **0 %** | 85 % · 83 s / **0 %** | 53 % · 96 s / **0 %** |
| 3 Trípodes y 1 Nevera | 3 | normal | 100 % · 37 s / 100 % · 41 s | 100 % · 37 s / 100 % · 41 s | 100 % · 43 s / 100 % · 51 s | 100 % · 48 s / 93 % · 58 s | 100 % · 51 s / 88 % · 66 s | 100 % · 55 s / 60 % · 68 s | 100 % · 58 s / **43 % · 78 s** | 100 % · 66 s / **13 % · 109 s** |
| 3 Trípodes y 1 Nevera | 3 | guardada | 100 % · 37 s / 100 % · 41 s | 100 % · 38 s / 100 % · 45 s | 100 % · 48 s / 95 % · 77 s | 100 % · 53 s / 68 % · 82 s | 100 % · 57 s / 50 % · 94 s | 100 % · 64 s / **18 % · 91 s** | 98 % · 71 s / **3 % · 86 s** | 100 % · 78 s / **0 %** |
| 3 Trípodes y 1 Nevera | 3 | con nido | 100 % · 37 s / 100 % · 41 s | 100 % · 38 s / 100 % · 45 s | 100 % · 48 s / 85 % · 72 s | 100 % · 55 s / **48 % · 85 s** | 100 % · 61 s / **33 % · 100 s** | 100 % · 67 s / **0 %** | 98 % · 73 s / **0 %** | 88 % · 81 s / **0 %** |
| 3 Trípodes y 1 Nevera | 6 | normal | 100 % · 37 s / 100 % · 41 s | 100 % · 37 s / 100 % · 41 s | 100 % · 43 s / 100 % · 49 s | 100 % · 47 s / 100 % · 54 s | 100 % · 50 s / 100 % · 59 s | 100 % · 52 s / 100 % · 64 s | 100 % · 52 s / 100 % · 65 s | 100 % · 56 s / 93 % · 81 s |
| 3 Trípodes y 1 Nevera | 6 | guardada | 100 % · 37 s / 100 % · 41 s | 100 % · 37 s / 100 % · 44 s | 100 % · 45 s / 98 % · 60 s | 100 % · 49 s / 100 % · 73 s | 100 % · 54 s / 95 % · 74 s | 100 % · 56 s / 100 % · 82 s | 100 % · 58 s / 95 % · 83 s | 100 % · 61 s / **45 % · 98 s** |
| 3 Trípodes y 1 Nevera | 6 | con nido | 100 % · 37 s / 100 % · 41 s | 100 % · 38 s / 100 % · 44 s | 100 % · 44 s / 98 % · 60 s | 100 % · 49 s / 98 % · 67 s | 100 % · 55 s / 90 % · 76 s | 100 % · 57 s / 95 % · 81 s | 100 % · 58 s / 80 % · 81 s | 100 % · 61 s / **38 % · 103 s** |

## Las primeras 5 horas, después de los cambios del arranque (#475)

Medido el 27/12/2026 con el jugador de `simular --ritmo`, 20 semillas, radio 20, ya con los bancos a
la cartera (#457), los topes (#458), los colonos al momento y cada módulo más caro (#462, #463,
#466), sin comida (#467) y con cuatro grúas (#474). La batería (#455) no entra: el jugador simulado
no la usa. Cada celda es la mediana de las 20 partidas.

| a las | 30 min | 1 h | 3 h | 5 h |
| --- | --- | --- | --- | --- |
| Celdas | 77 | 121 | 216 | 254 |
| Cuadrillas | 4 | 5 | 7 | 8 |
| Colonos llegados (módulos) | 30 (5) | 30 (5) | 48 (7) | 60 (9) |
| Monedas en cartera | 2.700 | 1.300 | 12.500 | 33.000 |
| Lo más caro: el siguiente módulo | 9.100 | 9.100 | 20.500 | 46.100 |
| Lo más caro sin contar módulos | 4.000 | 4.600 | 11.400 | 20.800 |
| Antes (#445): en cartera / lo más caro | 17.300 / 4.000 | 30.100 / 4.000 | 90.000 / 4.600 | 213.500 / 6.300 |
| Espera más larga desde el aterrizaje, mediana (peor) | 44 s (53 s) | 54 s (80 s) | 93 s (2 min) | 3 min (5 min) |
| Mediana de las esperas | 12 s | 12 s | 20 s | 23 s |

Las esperas son las de «nada útil que hacer». Las monedas de «antes» son de las semillas 1 a 5 (con
esas mismas, ahora: 4.200, 1.900, 12.300 y 17.200).

| cuándo (mediana; de la primera semilla a la última) | ahora | antes |
| --- | --- | --- |
| Primera grúa | 9 min (1–49) | 9 min (#474) |
| Segunda y tercera grúa | 29 y 58 min | 29 y 58 min (#474) |
| Segundo chasis (Criobomba) | 18 min (7–50) | hora 14–19 (antes de #256) |
| Primer colono | 11 min (8–15) | ninguno en 24 h (#430) |
| «Agua líquida» | 68 min (67–69) | 68 min (67–70, #354) |
| «Primera escarcha» | 5,0 h | 5,0 h (#420) |

### Frente a §9 y lo que se ha disparado

**§9 se cumple** en las esperas: ninguna de más de 2 min en la primera hora ni de 10 en las primeras
5 horas, y la mediana, muy por debajo de 1 min. Lo que sí llama la atención:

1. **Los módulos se paran entre la media hora y las 2 horas.** Los cinco primeros caen en los
   minutos 11, 15, 20, 24 y 28; el sexto, a las 2,1 h (semillas 1 a 5). En ese hueco solo llegan los 6
   de «Agua líquida». Causa: ×1,5 por módulo (#466), el sexto cuesta 9.100, y el jugador simulado no
   ahorra para él.
2. **El módulo pasa a ser, con diferencia, lo más caro:** 46.100 a las 5 h, unos 38 min de lo que dan
   los bancos entonces, y el doble que la subida de taller más cara. Cada uno sube un 50 % más. Misma
   causa.
3. **Las monedas ya no sobran** (de 213.500 a 33.000 a las 5 h). No incumple nada: se van en módulos
   (unas 90.000 en 5 h) y en más obras, porque hay 8 cuadrillas donde las grúas solas daban 4.
4. **`simular` contaba el módulo a 1.200** al decidir cuánto le sobraba para obras de planeta, y
   gastaba en ellas lo que costaba el siguiente. Corregido (`_precio_mas_caro`). En las primeras 6 h,
   semillas 1 a 3: obras de 7–15 a 0–1, y «Primera escarcha» de las 3,7–4,2 h a las 5,0 h. `ritmo` no
   las compra, así que las tablas de arriba no cambian. Las de `simular` de más abajo son anteriores.

## En corto

- **Los objetivos de §9 se cumplen** en las 20 semillas, ya sin la faena (#322).
- La primera hora, la espera más larga es de **93 s** en la partida mediana (116 s en la peor); en
  las primeras 5 horas, de **3 min** (4,3), con una mediana de **33 s**.
- El límite y la mediana de las primeras 5 horas los vigila un test (`RitmoTests`, semilla 1,
  «nada útil que hacer»).
- El precio: la partida **avanza mucho más deprisa** (ver «Lo que mueve de paso»).

## Una grúa donde estaba el Recolector (#474)

Medido el 27/12/2026, 20 semillas, radio 20, con el jugador de `simular --ritmo`. La cuarta grúa
está en los anillos 4–6 (decisión #470). «Antes» son las tres de siempre. Los demás hallazgos no se
mueven.

| cuándo llega (mediana, y de la primera a la última semilla) | antes, 3 grúas | ahora, 4 grúas |
| --- | --- | --- |
| 1.ª grúa | 9 min (1 min–1,0 h) | 9 min (1 min–49 min) |
| 2.ª grúa | 38 min (10 min–1,9 h) | **29 min** (10 min–1,4 h) |
| 3.ª grúa | la lejana | **58 min** (19 min–1,9 h) |
| La lejana (anillos 13–17) | 39 h (23–60 h) | 39 h (23–60 h) |

| celdas propias (mediana, mínima–máxima) | antes | ahora |
| --- | --- | --- |
| a la hora | 121 (114–122) | 121 (114–122) |
| a las 5 h | 253 (242–259) | 254 (244–256) |

| esperas, «mediana / más larga (peor semilla)» | antes | ahora |
| --- | --- | --- |
| primera hora, nada que pulsar | 11 s / 52 s (1 min) | 11 s / 48 s (1 min) |
| primera hora, nada útil que hacer | 12 s / 56 s (1 min) | 12 s / 54 s (1 min) |
| horas 1–5, nada que pulsar | 16 s / 1 min (2 min) | 13 s / 47 s (1 min) |
| horas 1–5, nada útil que hacer | 34 s / 4 min (6 min) | 36 s / 3 min (5 min) |
| horas 5–24, nada que pulsar | 32 s / 4 min (6 min) | 27 s / 2 min (6 min) |
| horas 5–24, nada útil que hacer | 56 s / 6 min (8 min) | 57 s / 6 min (8 min) |

- **Acelera menos de lo que avisaba la #470:** las celdas a la hora y a las 5 h casi no cambian. Lo
  que se nota es que las esperas más largas de las primeras horas se acortan.
- Los anillos 1 a 4 duran lo mismo (47 s, 6, 10 y 16 min).
- La tercera grúa cercana llega en la primera hora en la partida mediana.
- La lejana no cabe en las 24 h de `ritmo`: su fila es del jugador de `simular`, radio 17, mismas 20
  semillas, hasta que cae la última grúa.

## Cada módulo de vivienda, más caro (#466)

Medido el 27/12/2026, semillas 1 a 3, radio 30, primeras 24 h con el jugador conectado de `simular`,
que levanta un módulo (uno cada vez) en cuanto puede pagarlo. Cuentan los módulos en pie o en obra
de **ese planeta** (decisión #461). El factor está en `catalogo/poblacion.json`
(`encarece_por_modulo`).

| módulo | antes (sin subida) | ×1,35 | **×1,5** (el que queda) |
| --- | --- | --- | --- |
| 1.º | 1.200 | 1.200 | **1.200** |
| 2.º | 1.200 | 1.620 | **1.800** |
| 3.º | 1.200 | 2.187 | **2.700** |
| 4.º | 1.200 | 2.952 | **4.050** |
| 5.º | 1.200 | 3.986 | **6.075** |
| 6.º | 1.200 | 5.381 | **9.113** |
| 7.º | 1.200 | 7.264 | **13.669** |
| 8.º | 1.200 | 9.807 | **20.503** |

Cuándo se termina cada uno (mediana de las tres semillas):

| módulo | antes | ×1,35 | **×1,5** |
| --- | --- | --- | --- |
| 1.º | 11 min | 11 min | **11 min** |
| 2.º | 15 min | 15 min | **15 min** |
| 3.º | 19 min | 19 min | **20 min** |
| 4.º | 23 min | 24 min | **24 min** |
| 5.º | 27 min | 28 min | **34 min** |
| 6.º | 31 min | 32 min | **1,96 h** |
| 7.º | 34 min | 1,99 h | **2,83 h** |
| 8.º | 37 min | 2,69 h | **4,03 h** |
| Módulos a las 24 h | 121–163 | 16 | **12** |
| Colonos a las 24 h | 738–990 | 108 | **84** |

- **Se queda ×1,5** y no el ×1,35 de partida: a las 24 h deja 5 cuadrillas de colonos en vez de 7.
- Los dos frenan; sin subida, la colonia acaba el día con decenas de cuadrillas.
- Los primeros cuatro no se notan: en la primera hora las monedas sobran.
- El anillo 10 y «Primera escarcha» cambian de una semilla a otra más que entre ×1,35 y ×1,5
  (anillo 10: 13,3–13,9 h y 11,8–14,8 h).

## Topes de 30 y 15 minutos (#458)

Medido el 27/12/2026, semilla 1, radio 20 (decisión #450: solo topes). Conquistar y construir pasan
de 8 h a **30 min** como mucho, y explorar, de 4 h a **15 min** (`catalogo/tiempos.json`). Las bases y
los multiplicadores no cambian. Al levantar un plano que pide más (el Puerto), manda el plano.

| cuándo | `ritmo`: antes → ahora | `simular`: antes → ahora |
| --- | --- | --- |
| Anillo 4 cerrado | 31 min → 31 min | 0,51 h → 0,51 h |
| Anillo 6 | 1,9 h → 1,9 h | 2,05 h → 2,05 h |
| Anillo 10 | 13,0 h → **10,7 h** | 14,1 h → **11,6 h** |
| «Agua líquida» | 1,15 h → 1,15 h | 0,33 h → 0,33 h |
| «Primera escarcha» | 5,0 h → 5,0 h | 4,21 h → 4,21 h |
| «Aire denso» | — | 81,4 h → 81,1 h |
| «Primeras plantas» | — | 117,8 h → 113,4 h |
| «Aire respirable» | — | 394,8 h → 388,7 h |
| Puerto | — | 122,2 h → 117,7 h |
| El mapa entero (anillo 20) | — | 968 h → **89 h** |

- `ritmo` es el jugador de `simular --ritmo`, cortado a las 24 h; `simular`, el de
  `simular --semilla 1` (con `--dias 28` para los umbrales de después).
- **La primera hora no cambia**, ni las primeras 5 horas (`simular --ritmo --semilla 1`).
- **El final del mapa se acerca muchísimo:** de 40 días a menos de 4. Del anillo 13 en adelante casi
  todo tarda lo mismo, como avisaba la decisión.
- **Horas 5–24** (`ritmo`, «nada que pulsar»): la espera más larga pasa de 2 a 8 min, y la mediana, de
  40 a 59 s. En «nada útil que hacer», de 9 a 8 min y de 2 a 1 min.
- **Ojo:** hasta acabar el mapa (89 h), el conectado de `simular` pasa el 39 % del tiempo sin nada
  que empezar, en ratos de 8 min como mucho. Antes era el 0,8 %, pero sobre las 968 h enteras, así
  que las dos cifras no miden el mismo tramo.

## La batería en minutos (#455)

Medido el 27/12/2026. La batería tardaba 4 h en ablandar su celda, y las celdas se toman en minutos.

| cifra | antes | ahora |
| --- | --- | --- |
| Hasta el tope (31 %, un anillo) | 4 h | **5 min** (`BATTERY_FULL_SECONDS`) |
| Munición a la hora, mientras gasta | 120 | **5.760** |
| Un bombardeo entero | 480 monedas | **480 monedas** (`BATTERY_AMMO`) |
| Después de llegar al tope | seguía gastando 120 a la hora | **no gasta** y la celda sigue ablandada |

- **Lo que quita**, según lo que lleve disparando: 1 min, 6,2 %; 2,5 min, 15,5 %; 5 min, 31 %. Antes,
  5 min eran un 0,6 %.
- **Por qué deja de gastar:** a 5.760 a la hora, seguir cobrando haría que diez minutos de olvido
  costaran 960 monedas, el doble que el bombardeo entero.
- En una obra, el 31 % menos de defensa es un 31 % menos de trabajo: en una celda de 5 min (horas
  4–5) ahorra 1,5 min y en una de 16 min (a las 24 h), 5 min. Sale a cuenta apuntarla mientras se
  hace otra cosa, no esperarla mirando.
- Ojo: el jugador simulado no usa la batería, así que no se ha medido con `simular`. El tiempo y el
  gasto los fijan `test_a_battery_reaches_its_ceiling_in_five_minutes` y `tests_motor`.

## El suelo que se ve madurar (#452)

Medido el 27/12/2026. El suelo madura **un paso cada 5 min** (`segundos_por_paso`, de 1800 a 300) y
**primero donde se ve**: las celdas por debajo del tope que deja el clima. Cuando no queda ninguna,
los pasos se guardan como antes, desde la muralla y hasta el verde.

**Bajar el reloj no bastaba.** Con «Agua líquida» el tope es 2 y casi toda la colonia ya está en 2 por
sus edificios: los pasos se gastaban en celdas que no podían cambiar a la vista.

**Celdas que cambian a la vista por madurar, en la hora siguiente a «Agua líquida»** (conectado de
`ritmo`, radio 20, semillas 1 a 3; cruzan en el minuto 68–69):

| | orden de antes | primero donde se ve |
| --- | --- | --- |
| un paso cada 30 min | 0 | 2 |
| un paso cada 5 min | 0 | **12** |

Lo de las 10 celdas lo vigila `RitmoDelSueloTests` (semilla 1). El margen es corto: hay 12 pasos por
hora, así que con un paso cada más de 6 min no se llega.

**Los umbrales no se mueven** (antes → ahora):

| conectado de `simular`, semilla 1, radio 20 | |
| --- | --- |
| «Agua líquida», «Primera escarcha», «Aire denso» | 0,3, 4,3 y 81,7 h → igual |
| «Primeras plantas» | 117,8 → 117,8 h |
| «Aire respirable» | 395,5 → 394,9 h |
| Primer colono, Puerto y colonos al final | 130 h, 122 h y 140 → igual |

El que vuelve cada 8 horas (radio 3, semillas 1 a 3) tampoco cambia: «Aire denso» a las 105 h y, en la
semilla 3, «Primeras plantas» a las 174 h.

**Las celdas verdes** llegan cuando antes, con «Primeras plantas», pero **llegan de golpe**:

| verdes / propias | antes | ahora |
| --- | --- | --- |
| al cruzar «Primeras plantas» (117,8 h) | 321 / 969 | **968 / 969** |
| al cruzar «Aire respirable» | 889 / 1267 | 1266 / 1266 |

- **Lo que dan:** cada verde rinde ×1,25 y da 4 raciones. Ahora, desde «Primeras plantas», lo tiene
  casi toda la colonia (unas 3.900 raciones frente a 1.300). En la partida medida no adelanta colonos
  ni hitos.
- **Ojo:** como se guardan 12 pasos por hora durante días, después de «Primeras plantas» casi no queda
  suelo por madurar: solo cambian las celdas recién tomadas. Que se vea también entonces pide no
  guardar tantos pasos, y eso toca la decisión #320.

## Las reservas en minutos (#449)

Medido el 27/12/2026. Con 25 t/h, el metal frenaba los talleres desde la primera hora y una subida a
nivel 6 pedía 3 h.

| cifra | antes | ahora |
| --- | --- | --- |
| Lo que saca una perforadora | 25 t/h | **300 t/h** (50 t en 10 min) |
| Subidas de bancos, placas y fábricas (base en reservas) | 4 t | **1 t** |
| Depuradora | 80 + 80 t | **25 + 25 t** |
| Batería de sitio | 150 + 100 t | **30 + 20 t** |
| Techo de cada reserva | 200 t | **300 t** |
| Cada nave de acopio | +800 t | **+2.100 t** |

**Lo que tarda en juntarse cada precio con una perforadora** (dos reservas: una detrás de otra):

| precio | antes | ahora |
| --- | --- | --- |
| Taller, a nivel 6 / 7 | 13 / 18 t: 31 / 43 min | 13 / 18 t: **3 / 4 min** |
| Banco, placa o fábrica, a nivel 6 | 76 t: 3 h | 19 t: **4 min** |
| Banco, placa o fábrica, a nivel 7 | 136 t: 5,4 h | 34 t: **7 min** |
| Depuradora | 160 t: 6,4 h | 50 t: **10 min** |
| Batería de sitio | 250 t: 10 h | 50 t: **10 min** |
| Banco, placa o fábrica, a nivel 8 / 9 / 10 | 245 / 441 / 793 t, sobre el techo base | 61 / 110 / 198 t: 12 / 22 / 40 min |
| **Puerto** (no cumple los 10 min, a propósito) | 1.500 t: 60 h | 1.500 t: **5 h** (2 h con tres perforadoras) |

El Puerto es de «lo largo y grande» (§9) y no se ha tocado; la carga de la expedición, tampoco
(1.100 t: de 44 h a menos de 4 h). Lo de los 10 minutos hasta el nivel 7 lo vigila
`PreciosDelCatalogoTests`. No cuenta el rato de levantar la perforadora ni el de tener un yacimiento.

**Lo que tarda en llenarse el almacén** (una perforadora por reserva):

| | antes | ahora |
| --- | --- | --- |
| Sin naves | 8 h | **1 h** |
| Con una nave | 40 h | **8 h** |

Sin naves aguanta una sesión; con una, una noche. El Puerto sigue pidiendo una nave.

**Lo que mueve** (conectado de `ritmo`, radio 20, semillas 1 a 3, 24 h):

| | antes | ahora |
| --- | --- | --- |
| Nivel del taller del Trípode a las 6 h (semillas 1 a 4) | 9–10 | 14 |
| Nivel del taller del Trípode a las 24 h | 14 | 17 |
| Monedas en cartera a las 6 h (mediana, semillas 1 a 10) | 278.000 | 32.000 |
| Monedas en cartera a las 24 h | 2,5 millones | 0,4 millones |
| Anillo 6 / 9 / 10 | 2,1 / 12 / 17,5 h | 1,9 / 8,3 / 13 h |
| «Agua líquida» y «Primera escarcha» | 1,15 y 5,1 h | igual |

El metal era lo que paraba los talleres: ahora se pagan con las monedas que sobraban y, a partir de
la hora 6, el mapa avanza bastante más deprisa.

**Los objetivos de §9 se siguen cumpliendo** («nada útil que hacer»):

| tramo | mediana de las esperas: antes → ahora | la peor espera: antes → ahora |
| --- | --- | --- |
| primera hora | 13 s → 13 s | 90 s → 80 s |
| horas 1–5 | 37 s → 39 s | 3,5 min → 3,4 min |
| horas 5–24 | 107 s → 90 s | 6,2 min → 8,8 min |

El jugador simulado no sube bancos ni fábricas ni levanta depuradoras o baterías: esos precios salen
de la cuenta de arriba, no del simulador.

## Que sobren menos monedas (#445)

Medido el 27/12/2026. Jugador conectado de `ritmo` (no compra obras de planeta, así que no esconde
el sobrante), radio 20, semillas 1 a 5, medianas.

**La palanca: el botín tiene un tope de 400 monedas por celda** (`GAME_CONQUEST_LOOT_CAP`). El
cofre se calcula sobre lo pagado, así que baja con él. Precios, bancos e interfaz no cambian. Los
anillos 1 y 2 no llegan al tope; el 3, solo en parte; del 4 en adelante, casi todas.

| a la hora de juego | en cartera: antes → ahora | lo más caro que se puede comprar |
| --- | --- | --- |
| 30 min | 26.700 → 17.300 (65 %) | 4.000 |
| 1 h | 62.900 → 30.100 (48 %) | 4.000 |
| 3 h | 220.500 → 90.000 (41 %) | 4.600 |
| 5 h | 457.000 → 213.500 (47 %) | 6.300 |

- **El sobrante venía del botín:** con las semillas 1 a 5, a la hora daba entre 81.500 y 89.700
  monedas y a las 5 h, entre 333.000 y 377.000.
- **Sigue sobrando** muchas veces lo más caro. A las 5 h, buena parte son ya los bancos (más de 100,
  unas 80.000 por hora): bajar más pide tocar también su rendimiento.
- Las celdas tomadas a la hora y a las 5 h son las mismas.
- El techo a la hora 1 y a la 5 lo vigila `MonedasTests` (semillas 1 a 3).

**Por qué un tope y no pagar menos por punto de defensa:** con `GAME_CONQUEST_LOOT` de 40 a 15
también se cumplía, pero el que vuelve cada 8 horas (radio 3, semillas 1 a 9) pasaba las
«Primeras plantas» de 181 h a 210 h, fuera de su objetivo de 5 a 8 días. Con el tope son 182 h.
Ojo: en radio 3 casi ninguna celda llega a él.

**Lo que sí mueve:** el conectado de `simular` compra obras de planeta con lo que le sobra, y ahora
compra menos (semillas 1 a 3, primeras 6 h: de 40–42 a 27–30). «Primera escarcha» le llega a las
2,5–2,7 h en vez de a las 1,7–1,8 h.

**Los objetivos de §9 se siguen cumpliendo** (`simular --ritmo --partidas 20`, «nada útil que
hacer»), sin ninguna espera larga:

| tramo | mediana de las esperas | la más larga: mediana (peor) |
| --- | --- | --- |
| primera hora | 13 s | 1 min (2 min) |
| horas 1–5 | 37 s | 3 min (4 min) |
| primeras 5 horas | 22 s | 3 min (4 min) |
| horas 5–24 | 2 min | 6 min (6 min) |

## Lo que todavía funciona como un idle (#430)

Inventario del 27/12/2026, frente al pilar de §9 («un juego de sesión, no un idle de móvil»). No
cambia ninguna cifra del juego. Quedan fuera explorar frente a conquistar en la primera hora (#428),
qué dan los colonos y qué les falta (#429) y las cuadrillas.

### Cómo se ha medido

Con el jugador conectado de `ritmo`, radio 20: semillas 1 a 10 hasta la hora 1, y semillas 1 a 3
hasta la hora 24. Las esperas «nada útil que hacer» ya cumplen §9 (tablas de más abajo), así que
aquí se mira cuánto tarda **cada cosa**, no solo si hay algo más que hacer mientras.

Lo que tarda lo que se empieza en cada hora (mediana y, entre paréntesis, la más larga):

| hora de partida | conquistar una celda | un explorador | una obra |
| --- | --- | --- | --- |
| 0–1 | 79 s (3 min) | 54 s (2 min) | 2,4 min (4 min) |
| 4–5 | 5 min (5,5 min) | 3,5 min (3,5 min) | 5 min (14 min) |
| 11–12 | 8 min (10 min) | 5 min (7 min) | 5 min (16 min) |
| 23–24 | 16 min (17 min) | 10 min (13 min) | 8 min (62 min) |

El jugador simulado cobra a cada paso, no usa la batería, solo sube talleres y terraformadores y no
ve ventanas: lo de silos, batería y avisos sale de las reglas y del código, no del simulador.

### El inventario, de más a menos peso

| # | qué | dónde | peso en una sesión de 30–60 min | propuesta |
| --- | --- | --- | --- | --- |
| 1 | **Reservas a ritmo de horas** (hecho en la #449, arriba). Una perforadora saca 25 t/h. Desde el nivel 6 las subidas piden reservas: taller del Trípode 13 y 18 t (31 y 43 min); banco, placa o fábrica 76 t (3 h), y 245 t en 7→8, por encima del techo de 200 t. Depuradora 80 + 80 t y batería 150 + 100 t | `catalogo/edificios.json`, `catalogo/reservas.json` | **Alto.** El Trípode llega a la serie 5–6 en la primera hora y ahí lo frena el metal: a los 60 min hay 2,5 t (mediana) | Acortar (issue A) |
| 2 | **Curvas por anillo y por nivel** (topes puestos en la #458, arriba). Conquistar ×1,55 por anillo (anillo 10, 52 min; 14, 5 h; tope 8 h); obra ×1,25 por anillo y ×1,3 por nivel (nivel 9 en el anillo 5, 26 min); explorar ×1,4 (tope 4 h). Cifras con máquinas de nivel 1 | `catalogo/tiempos.json` | **Nada en la primera hora; alto desde la hora 4:** una celda pasa de 79 s a 5 min, y a 16 min a las 24 h | Decisión (issue D) |
| 3 | **Silos que se llenan.** Cada banco se llena en 50 min a cualquier nivel, y la subvención en 33 min; llenos, dejan de producir. Hay que pulsar «Cobrar» hasta encontrar el Recolector | `motor/economia.py`, `support.py` (`STORE_FACTOR`), `GAME_STIPEND_CAP` | **Bajo en monedas:** en la primera hora, bancos y subvención dan 6.900 y el botín 87.000 (7 %), con 23 bancos. Es un toque de relleno y castiga no volver (§9, regla 3) | Decisión (issue E) |
| 4 | **El suelo madura un paso cada 30 min** (hecho en la #452, arriba) en todo el planeta | `catalogo/etapas.json` | **Medio:** 2 pasos por hora con 120 celdas; a los 60 min, 1. No se ve moverse, que es lo que pide §9 | Acortar (issue B) |
| 5 | **Colonos y naves.** La comida sale de celdas verdes, que piden «Primeras plantas» (unas 100 h). Después, 2 personas cada 12 h: 4 días por cada 15 colonos | `catalogo/poblacion.json`, `catalogo/planeta.json` | **Cero:** 0 colonos a la hora y a las 24 h | Decisión (issue F) |
| 6 | **Recarga forzosa** a los 5 s de publicarse una versión, aunque estés jugando | `components/News.jsx` | Poco frecuente, pero corta lo que se esté haciendo | Cambiar (issue C) |
| 7 | **La batería** (hecho en la #455, arriba) tarda 4 h en hacer todo su efecto («se deja puesta y se vuelve») | `support.py` (`BATTERY_PER_HOUR`) | **Cero:** en una celda de 5 min quita un 0,6 % de defensa, y pide 6 h de una perforadora | Acortar (issue G) |

### Lo que se queda

| qué | por qué |
| --- | --- |
| Umbrales del planeta (1 h, 5 h, 74 h, 103 h, 386 h) | Lo largo y grande de §9. Entre la hora 5 y la 74 no hay ninguno: se menciona en la issue D |
| Puerto (6 h de obra) y expedición a Ceniza (8 h) | Lo largo y grande; llegan pasados varios días |
| Obras de planeta (pagar monedas por empujar un parámetro) | Ya es una decisión |
| Ventana de vuelta | Solo tras 10 min fuera (`GAME_PARTE_SEGUNDOS`); jugando, los avisos se van solos a los 4 s |
| Chasis recuperado, salir de la muralla y «¿Tutorial?» (ventanas) | Salen unas pocas veces en toda la partida |
| Acelerar pagando | Con monedas del juego, y es opcional |
| Tormentas de polvo y noche de Ceniza (20 + 8 min, #298) | No obligan a esperar ni a volver |
| Avisos fuera del juego (notificaciones, título de la pestaña) | No hay ninguno |

### Issues de seguimiento (por crear)

El turno no tiene acceso a GitHub. Van en orden de impacto.

**A. Ritmo: las reservas llegan en minutos, no en horas** (`ready-for-agent`)
Por qué: con 25 t/h, el metal frena el taller del Trípode desde la primera hora y las subidas de
nivel 6 de bancos, placas y fábricas piden de 3 h en adelante. Qué: subir `extrae_por_hora` o bajar los precios para que, con una
perforadora, cualquier precio hasta el nivel 7 se junte en 10 min como mucho, y que quepa en el
techo. Revisar de paso lo que tarda en llenarse el almacén. Hecho cuando: tabla antes y después en
`docs/ritmo.md`, con tests y simulador en verde.

**D. Decisión: hasta dónde crecen las esperas con el anillo** (`decision`)
A las 4 h una celda son 5 min y a las 24 h, 16 min.
- A. Suavizar las tres curvas a la vez (conquistar 1,55 → 1,4 y las otras en proporción, sin romper
  la #428). A favor: sin saltos. En contra: el mapa se acaba mucho antes; hay que medirlo.
- B. Solo topes (conquistar y obra, 8 h → 30 min; explorar, 4 h → 15 min). A favor: la primera hora
  no cambia. En contra: pasado cierto anillo todas las celdas tardan igual.
- C. Dejarlo: hay varias cosas en paralelo y §9 se cumple en esperas. En contra: el pilar pide
  acortar las curvas que se disparan.
Aparte: entre «Primera escarcha» (5 h) y «Aire denso» (74 h) no hay ningún hito.

**E. Decisión: qué pasa con los silos** (`decision`)
- A. Sin techo: los bancos pasan solos a la cartera desde el principio. A favor: fuera un toque de
  relleno. En contra: el Recolector, el Silo de banco y «Cobrar» se quedan sin función (#351, #358).
- B. El silo aguanta una noche (8 h en vez de 50 min). A favor: no volver no castiga. En contra: el
  Silo de banco importa aún menos.
- C. Como está. En contra: irse más de 50 min es perder producción.
Y la pregunta pendiente de la #412: ¿el Silo de banco, además de ampliar, hace que sus bancos ganen
más deprisa? (Sí: deja de ser inútil con el Recolector. No: un edificio menos que equilibrar.)

**B. Ritmo: que el suelo se vea madurar mientras juegas** (`ready-for-agent`)
Por qué: un paso cada 30 min en todo el planeta. Qué: bajar `segundos_por_paso` de 1800 a unos 300,
midiendo cuándo llegan las celdas verdes y lo que dan. Hecho cuando: en una sesión de una hora
cambian al menos 10 celdas una vez cruzada «Agua líquida», los umbrales no se mueven, y está en
`docs/ritmo.md`.

**F. Decisión: a qué ritmo llegan los colonos** (`decision`)
No es lo que cubrió la #429 (entenderlo), sino cuándo y cada cuánto.
- A. Antes y más a menudo: vivienda con comida propia desde el principio y una nave cada 10–15 min
  hasta llenar. A favor: se juega con ellos en la primera sesión. En contra: rehace la población y
  adelanta cuadrillas.
- B. Naves por hito: cada umbral del planeta y cada módulo nuevo traen gente al momento. A favor:
  premio claro, sin temporizador. En contra: pocos momentos entre la hora 5 y la 74.
- C. Dejarlo como «lo largo y grande». En contra: el pilar nombra las naves como resto de idle.

**C. UX: la versión nueva no recarga mientras juegas** (`ready-for-agent`)
Por qué: `News.jsx` recarga la página a los 5 s con la pestaña delante. Qué: recargar solo al ocultar
la pestaña o al volver a ella; delante, un botón «Recargar» que no tape nada. Hecho cuando: con la
pestaña visible no se recarga sola, con capturas.

**G. Ritmo: la batería hace efecto en minutos** (`ready-for-agent`)
Por qué: tarda 4 h y las celdas se toman en minutos. Qué: que llegue al 31 % en unos 5 min, con el
mismo tope, y ajustar la munición para que un bombardeo entero cueste parecido. Depende de A para
poder pagarla. Hecho cuando: test del tiempo hasta el tope y cifras en `docs/ritmo.md`.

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
