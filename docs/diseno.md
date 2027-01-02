# El diseño de MarsForm 2: conquistar sin final

> **Estado: construido y en juego (puesto al día el 1/1/2027).** Lo que falta se dice en su sitio y en la
> sección 12. Este documento **manda sobre todos los
> demás**. Los otros documentos de `docs/` son la historia de cómo se llegó hasta aquí: valen
> por los porqués y por las medidas, pero si alguno contradice lo que está escrito aquí, gana
> este. La sección 1 dice, documento por documento, qué sigue vigente.
>
> Si eres un agente: lee esto entero antes de tocar nada. Las secciones 2 y 3 son las
> decisiones que no se discuten; la 10 es cómo se trabaja; la 12 es lo que todavía está abierto
> y **no** se decide por tu cuenta.

| | |
| --- | --- |
| **La frase** | Empiezas con un Trípode y una ametralladora en lo alto de una muralla en Marte. No acabas nunca. |
| **Qué cambia** | El juego deja de ser un mapa que se completa y pasa a ser un sector que se conquista jugando, celda a celda, y después otros |
| **Qué se queda** | La ficción, los autómatas, la obra por oficios, el arte hecho con código y la costumbre de medir |
| **Qué se va** | El asedio (tower defence), la arena con WASD y el robot de la Fragua |
| **El ritmo** | De sesión: se puede estar media hora o una hora jugando, con esperas cortas. Lo largo, solo para lo grande (sección 9, cambiado el 26/12/2026) |
| **Quién lo construye** | Tú, y agentes que trabajan de noche en un servidor de casa (sección 10) |

---

## Índice

- [0. Por qué hacía falta](#0-por-qué-hacía-falta)
- [1. Qué sigue vigente de los otros documentos](#1-qué-sigue-vigente-de-los-otros-documentos)
- [2. Las decisiones](#2-las-decisiones)
- [3. La línea principal: conquistar el sector](#3-la-línea-principal-conquistar-el-sector)
- [4. Para qué sirve el terreno](#4-para-qué-sirve-el-terreno)
- [5. La riqueza son reservas](#5-la-riqueza-son-reservas)
- [6. La población](#6-la-población)
- [7. Los bichos cambian con el planeta](#7-los-bichos-cambian-con-el-planeta)
- [8. Sin final: otros planetas](#8-sin-final-otros-planetas)
- [9. El ritmo: un juego para jugar, no solo para volver](#9-el-ritmo-un-juego-para-jugar-no-solo-para-volver)
- [10. Cómo crece el juego: el turno de noche](#10-cómo-crece-el-juego-el-turno-de-noche)
- [11. El plan de obra](#11-el-plan-de-obra)
- [12. Lo que queda abierto](#12-lo-que-queda-abierto)
- [13. La niebla](#13-la-niebla)
- [14. El planeta a pie: la consola y el autómata en 3D](#14-el-planeta-a-pie-la-consola-y-el-autómata-en-3d)
- [15. Todo con Claude: sin servicios de pago](#15-todo-con-claude-sin-servicios-de-pago)
- [16. Lo que ha visto el dueño jugando](#16-lo-que-ha-visto-el-dueño-jugando)
- [17. La interfaz: menos es más](#17-la-interfaz-menos-es-más)
- [18. La conquista se juega: «La muralla avanza»](#18-la-conquista-se-juega-la-muralla-avanza)
- [19. La incursión al nido](#19-la-incursión-al-nido)
- [20. El saqueo](#20-el-saqueo)
- [21. Las conquistas a pie: los pilones y la oruga](#21-las-conquistas-a-pie-los-pilones-y-la-oruga)
- [22. Conquistar es descubrir: talleres, módulos y el tirador](#22-conquistar-es-descubrir-talleres-módulos-y-el-tirador)
- [23. Construir dentro del muro: extractores y módulos](#23-construir-dentro-del-muro-extractores-y-módulos)
- [24. Los módulos, pegados a su taller](#24-los-módulos-pegados-a-su-taller)

---

## 0. Por qué hacía falta

MarsForm 1 funciona y tiene carácter, pero tenía tres problemas que ningún ajuste de números
arreglaba:

1. **Se acababa.** Radio 20 y defensa a ×1,45 son **74 horas** para completar el mapa
   (`edificios-y-obra.md` §15). Después no había nada, así que la riqueza no tenía dónde
   acumularse ni en qué gastarse a largo plazo.
2. **Conquistar era un fin en sí mismo.** Una celda servía para poner un banco y para llegar a
   la siguiente celda. Terraformar era el nombre del juego, no lo que se hacía en él.
3. **No sabía qué ritmo quería.** `la-brigada.md` lo llamaba «un juego de volver», y
   `edificios-y-obra.md` §5 bajó los tiempos a segundos porque esperar «pedía cerrar el juego y
   volver mañana». Las dos cosas no caben a la vez.

Y una cuarta que no es del juego sino de cómo se construye: el contenido vivía en migraciones,
las reglas en las vistas y no había forma de jugar una partida entera sin servidor. Eso impide
que el juego crezca solo (sección 10).

---

## 1. Qué sigue vigente de los otros documentos

| Documento | Qué vale | Qué ya no |
| --- | --- | --- |
| `direccion-artistica.md` | **Todo lo visual**: las siete leyes, la paleta «Óxido y Verde», el HUD de equipo de campaña, el sol a 315°, la jerarquía por contorno y saturación, el presupuesto de rendimiento | Los apéndices del asedio. La frase de S-07 de que los productores no suben de nivel (ya lo hacían, `edificios-y-obra.md` §11) |
| `automatas.md` | La ficción de la colonia, los seis chasis y sus motes, «un chasis se encuentra, no se compra», las series del taller | Nada de lo que cuelga del asedio |
| `la-brigada.md` | Nada: es la historia de la conquista por espera | La obra por oficios entera: la conquista se juega (sección 18) |
| `edificios-y-obra.md` | Las cuatro reglas de los edificios de apoyo, la curva de coste (×1,35), la escalera de los productores | La obra con reloj entera (tiempos, cuadrillas, cancelar y acelerar, §9) y el tamaño del sector de §15 como final del juego |
| `cerraduras-y-llaves.md` | **El principio**: cada celda pide una herramienta, no más fuerza; ningún rasgo hace a nada invulnerable; cada cerradura tiene al menos dos llaves. Es la gramática del contenido nuevo (sección 7) | Los números, que eran del asedio |
| `el-automata.md` | Nada | El robot, la Fragua y la arena: se quitan (sección 2) |
| `mas-automatas-y-tablero.md` | Nada | Es del tablero del asedio |

---

## 2. Las decisiones

Tomadas el 23/12/2026. No se reabren sin hablarlo.

1. **Es un juego de un jugador.** No hay rivales ni multijugador. La competencia es contra los
   bichos del sector.
2. **Fuera el asedio.** El tower defence (`GAME_CONQUEST_MODE=siege`, `siege.py`, `boards.py`,
   la pantalla de batalla) se quita. Ojo: `operations.py` todavía importa las castas y los
   rasgos de `siege.py`; eso se mueve a su propio módulo antes de borrar nada.
3. **Fuera la arena y el robot.** La pelea con WASD es otra habilidad, de mando, y es la única
   parte del juego que no se puede medir ni equilibrar con una simulación. Se van la arena, la
   Fragua y el robot. Lo que escondían las celdas de arena (artefactos, cofres) pasa a ser un
   hallazgo de la obra, como los chasis enterrados.
   El tirador de la muralla (§18, 28/12/2026) no la trae de vuelta: no hay WASD ni pelea aparte,
   dispara dentro de la misma partida y se mide con la simulación.
4. **El ritmo es de sesión** (cambiado el 26/12/2026; antes era «de horas»). Se puede jugar un rato largo seguido; volver más tarde y ser un poco más rico sigue existiendo, pero no es lo único (sección 9).
5. **No hay final.** Conquistar Marte entero no acaba el juego: hay otros planetas (sección 8).
6. **El juego crece de noche.** Agentes en un servidor de casa proponen, construyen y miden
   contenido; tú decides qué entra (sección 10).

Tomadas el 24/12/2026:

7. **Hay niebla.** Más allá de lo conocido no se sabe qué hay. No se explora con esperas: se
   despeja jugando, destruyendo nidos (cambiado el 29/12/2026, secciones 13 y 19).
8. **El planeta también se pisa, en 3D.** El juego web es la consola de la colonia; el 3D es lo
   que ve un autómata ahí fuera. **Todo se puede jugar solo con la consola**: el 3D acelera y
   descubre, nunca es obligatorio (sección 14).
9. **Todo lo hace Claude.** Ni para el código, ni para el arte, ni para los textos se usa
   ningún otro servicio de pago (sección 15).

Tomada el 30/12/2026 (#830):

10. **Fuera la terraformación y los bancos.** Se quitan los parámetros del planeta, los umbrales, las
    etapas del suelo y el verde, los edificios que los movían y los que daban monedas solos. El
    objetivo es conquistar el sector y mejorar los autómatas (sección 3). Donde otro documento, o
    una cita antigua de éste, hable de terraformar, gana esta decisión.

Tomadas el 30/12/2026 (#831), todas en la sección 22:

11. **No se construye nada.** Fuera el menú de construir y todos los edificios colocados a mano, y
    con ellos la energía, las piezas, las reservas de material y los colonos.
12. **Un taller es una máquina, y está en el mapa.** Hay 24, cuatro por chasis; se ven a través de la
    niebla y se ganan tomando su celda. Desaparece el nivel de taller.
13. **Cada celda guarda un módulo, y cuál no se sabe hasta ganarla.** Los módulos son la fuerza de
    las máquinas.
14. **Una sola moneda, para el tirador.** Las monedas solo mejoran su ametralladora, con coste
    exponencial.
15. **Fuera el 3D de Godot** (`planeta/`), aparcado desde la #196. El mapa y las batallas son el 3D.
16. **Ceniza y el Puerto, para una ampliación** (DLC). Del código queda el planeta; el del Puerto y la
    expedición se quitó en la limpieza (#950) y está en el historial.

Donde una sección anterior contradiga estas seis, gana la 22.

Tomadas el 1/1/2027, en la sección 23:

17. **Dentro del muro se vuelve a construir:** extractores, donde el jugador quiera, y módulos (dónde,
    la 18). Cambia las decisiones 11 y 13, y en parte la 14.

Donde la 22 contradiga la 23, gana la 23.

Tomada el 1/1/2027, después de jugarlo, en la sección 24:

18. **Los módulos se construyen pegados a su taller**, en un 3×3, y suben de nivel con monedas y
    material.

Donde la 22 o la 23 contradigan la 24, gana la 24.

---

## 3. La línea principal: conquistar el sector

> **Cambiado el 30/12/2026** (#830). Antes la línea principal era terraformar. Si vuelve más
> adelante, y cómo, está abierto (sección 12).

El objetivo es **conquistar el sector y mejorar los autómatas**, y lo uno empuja a lo otro:

- **Cada celda se gana jugando** (secciones 18 y 21). Da monedas, material y, a veces, un **plano** de
  módulo o un taller con su máquina (secciones 22 a 24).
- **Los módulos hacen más fuertes a las máquinas; las monedas pagan al tirador y a los módulos.**
- **Con más fuerza se llega más lejos**: celdas más duras, planos nuevos, talleres nuevos,
  nidos que abren la niebla (sección 19) y saqueos que pagan más (sección 20).

**El mapa es la barra de progreso:** cuánto sector es tuyo se ve de un vistazo. Lo conquistado es
**siempre desierto dentro del muro**, en el mapa y en la batalla: no reverdece.

---

## 4. Para qué sirve el terreno

> **Cambiado el 30/12/2026** (#831) y el **1/1/2027** (secciones 23 y 24). Antes una celda valía por su
> depósito y por lo que se construía encima.

Una celda vale por **lo que guarda**, que se gana con ella (monedas, material y, a veces, un plano o un
taller con su máquina), y por **el sitio**: en una celda tuya y vacía se levanta un extractor o, si está
pegada a un taller, un módulo de su máquina (sección 24).

---

## 5. La riqueza son reservas

> **Retirada el 30/12/2026** (#831). No hay reservas, ni energía, ni componentes, ni almacenes. La
> única moneda son las monedas, y solo mejoran al tirador (sección 22).
>
> **El 1/1/2027 vuelven los materiales** (hielo, metales y minerales), sin menas, energía ni almacenes, y
> las monedas pagan también los módulos (secciones 23 y 24).

---

## 6. La población

> **Retirada el 30/12/2026** (#831). No hay colonos ni viviendas. Dentro del muro hay máquinas, y en
> lo alto, el tirador. El tono es de puesto avanzado en guerra, no de ciudad.

---

## 7. Los bichos cambian con el planeta

Los bichos no son iguales en todas partes: **cuanto más lejos del Núcleo, más castas y más duras**
(sección 18). Cada planeta tiene los suyos (o ninguno).

Todo dentro de la gramática de `cerraduras-y-llaves.md`: un rasgo nuevo es una cerradura, y
**tiene que llegar con al menos dos llaves** entre los chasis y los oficios existentes. Ningún
rasgo hace a nada invulnerable. Es la regla que más va a usar el turno de noche.

---

## 8. Sin final: otros planetas

### La idea

> **Para una ampliación (DLC), 30/12/2026** (#831): Ceniza y el Puerto no son accesibles en el juego.
> Lo que sigue es la idea, para cuando se retome.

Marte es el primero, no el único. **Al llegar a un hito** (abierto, sección 12), la colonia puede preparar el salto a otro cuerpo: una luna,
otro planeta, y más adelante mundos generados. **No hace falta terminar el anterior**: si no,
volveríamos a tener un final, sólo que más lejos.

### Cada planeta es distinto

Cada uno tiene sus reglas de partida, y eso es lo que lo hace nuevo y no un Marte con otro
color:

| | ejemplos de lo que cambia |
| --- | --- |
| **El subsuelo** | qué depósitos hay y cuánto rinden |
| **La vida local** | bichos distintos, o ninguno, o algo que no se comporta como bichos |
| **Las reglas** | gravedad, días más largos, tormentas constantes: modificadores que cambian qué conviene construir |

Primero cuerpos inventados con nombre propio, escritos a mano; después **mundos generados**,
que es donde el contenido deja de tener fin (sección 10).

### Los planetas avanzan en paralelo

Todos los planetas siguen produciendo y creciendo a la vez, cada uno con su
reloj. Es la sensación de imperio que se buscaba: al volver, miras cómo va cada uno.

### Las conexiones

Los planetas no viven aislados. **Las rutas** entre ellos mueven:

- **Reservas**: Marte, ya rico en hielo, alimenta la primera colonia de una luna seca.
- **Colonos**: el planeta con más viviendas es el que más gente exporta.
- **Autómatas**: una brigada veterana que se envía para abrir un mundo nuevo.

Un envío tarda **horas o días**, y las rutas se construyen (un puerto en cada extremo) y se
amplían. Un planeta ya conquistado no se apaga: **pasa a abastecer a los demás**, y ahí tiene
sentido seguir mejorándolo.

### Lo que esto pide del código desde el principio

Aunque los planetas lleguen tarde (sección 11), el modelo tiene que nacer con ellos: **el
planeta es una entidad**, con su semilla, sus celdas y su reloj. La pista ya
está en el código: las tres partidas por cuenta son, en la práctica, tres planetas con su
semilla (`Parcel.game`, migración `0049_un_planeta_por_partida`). Lo que cambia es que dejan de
ser tres partidas separadas y pasan a ser los planetas de una sola.

---

## 9. El ritmo: un juego para jugar, no solo para volver

> **Cambiado el 26/12/2026.** El dueño, jugando: «no quiero 1 minuto para hacer 4 acciones y
> esperar un día entero; quiero que puedas estar tiempo en el juego». El marco mental no es el
> de un juego de móvil de esperas largas, sino un juego **más síncrono, con esperas cortas**.
> Esta sección sustituye al «ritmo de horas».

### El pilar: un juego de sesión, no un idle de móvil

> **Decidido el 27/12/2026** por el dueño: «estamos virando hacia un juego síncrono… lo
> enfocamos de esta manera». Es un pilar: manda sobre cualquier otra sección.

- **Lo principal es jugar.** MarsForm es un juego de gestión para sentarse 30–60 minutos
  seguidos, con decisiones todo el rato: cómo repartir la brigada, qué conquistar, qué construir
  y qué subir.
- **Tu fuerza sale de jugar** (el dueño, 29/12/2026, #727). Construir, subir, mover y demoler es
  inmediato. Lo único que espera al reloj son las averías.
- **Con el juego cerrado no se produce nada** (el dueño, 1/1/2027, §23). Lo que tienes no se quita, y
  **nada del juego te obliga a esperar ni a volver**: ni temporizadores pensados para traerte de
  vuelta, ni recompensas por conectarte cada X horas, ni límites diarios, ni esperas que solo se
  saltan pagando.
- **Lo que suene a idle se revisa.** Curvas que se disparan con el anillo, recursos que solo
  llegan a ritmo de horas, avisos de «mientras no estabas» que interrumpen
  mientras juegas: cada uno se mide con las reglas de abajo y se acorta o se cambia por algo
  que decidir.
- **Encaja con cómo se hace el juego:** cada mañana hay contenido nuevo del torno, y eso se
  disfruta jugando, no esperando.

### Qué quiere decir

- **Una sesión puede durar media hora o una hora** y en toda ella hay cosas que hacer y algo
  que decidir.
- **Construir y subir de nivel no se esperan.** Lo que se espera es corto: que se repare un
  autómata averiado.
- **No hay toques de relleno** (decisión #320): la faena (un toque cada 30 minutos) se quitó. No
  se entendía y muchas veces no cambiaba nada a la vista.

### Las reglas del ritmo

1. **Nunca se espera sin poder hacer nada.** Es la regla que manda. Si todo lo que hay en
   marcha tarda más de unos minutos, al jugador le faltan cosas que hacer: hay que dárselas
   (tareas cortas, cosas que decidir), no alargar la espera.
2. **Las esperas crecen poco a poco con el avance y con la distancia**, nunca de golpe. El paso
   de un anillo al siguiente no puede ser un muro.
3. **Volver tiene premio, pero no volver no tiene castigo.**
4. **Las cifras se miden.** El simulador, con un jugador «conectado» que juega sin parar:
   - en la primera hora, **ninguna espera sin nada que decidir de más de 2 minutos**;
   - en las primeras 5 horas de juego, **ninguna de más de 10 minutos**, y la mediana, por
     debajo de 1 minuto;
   - una decisión al menos cada pocos minutos durante toda la sesión.
   Son provisionales: se ajustan jugando.

### El modelo de tiempo se queda

El servidor no tiene reloj propio: al preguntarle, cierra las partidas que se quedaron abiertas y borra
las averías pasadas (`_tick` en `views.py`). Nada más avanza con el tiempo.

---

## 10. Cómo crece el juego: el turno de noche

### La idea

El juego crece con **agentes (Claude Code) que trabajan de noche** en el servidor de casa,
usando lo que sobra de la suscripción. Proponen contenido, lo construyen, lo miden y lo dejan
listo para revisar. **Nunca fusionan nada solos**: tú eres el filtro de gusto.

La razón de fondo de este diseño: **un agente no sabe si algo es divertido, pero sabe
construir sistemas y medirlos.** Por eso el juego se apoya en sistemas que generan contenido y
en métricas que se pueden simular, y no en ajustar a mano cómo se siente algo.

### Lo que hace falta antes (una sola vez)

1. **Un motor puro.** Las reglas tienen que poder jugar una partida entera en memoria, sin
   servidor ni base de datos. Hoy están repartidas entre los modelos y `views.py` (3.600
   líneas). Sacarlas a un motor es **la inversión principal**: sin él no hay simulación, y sin
   simulación el agente equilibra a ciegas.
2. **El catálogo en ficheros de datos.** Edificios, chasis, castas, especies y planetas en
   ficheros (YAML o JSON) que se cargan al arrancar, no en migraciones. Hoy 36 de las 54
   migraciones reescriben el catálogo: añadir un edificio no puede ser una migración.
3. **Un simulador con métricas** que juegue cientos de partidas con políticas de jugador
   (`runway.py` y `brigade.py` son el principio) y dé cifras: tiempo hasta cada hito, rato sin
   decisiones, curva de reservas, estrategias que dominan a todas las demás.
4. **Objetivos que fijas tú**, del tipo «nunca más de una sesión sin una decisión nueva» o «el
   segundo anillo cerrado, en la primera sesión». El agente ajusta hasta cumplirlos.
5. **Capturas automáticas** de las páginas de prueba (`mapcheck.html` y compañía), para que el
   agente vea lo que ha hecho. Las páginas ya existen; falta el script que las recorra.

### Los papeles

| papel | qué hace |
| --- | --- |
| **Diseñador** | Propone contenido dentro de este documento y de la gramática de cerraduras y llaves. Abre una issue con el porqué |
| **Constructor** | Lo implementa en una rama: datos, arte con código, tests |
| **Equilibrador** | Lo simula y ajusta los números hasta cumplir los objetivos |
| **Crítico** | Revisa las capturas contra las leyes de `direccion-artistica.md` y el contenido contra la gramática |
| **Cronista** | Deja por la mañana el **parte nocturno**: qué ha entrado, las capturas y cómo se han movido las métricas |

### Las reglas del turno

- **La cola son las issues de GitHub** con la etiqueta `ready-for-agent`, como en Soul Debt.
- **Una issue, una rama, un PR pequeño.** Si las comprobaciones pasan, el torno lo fusiona en
  `master` y lo despliega en zion, sin esperar al dueño (28/12/2026). `nit` ya no se usa.
- **Los tests y el simulador tienen que pasar** antes de abrir el PR, y el PR dice qué
  métricas ha movido.
- **Nada contra este documento.** Si una idea lo contradice, se abre una issue para hablarlo,
  no se implementa.
- **Presupuesto**: el turno se para cuando se acaba la ventana de uso de la suscripción, y
  sigue en la siguiente.

### Lo que el turno sabe hacer bien

Las mutaciones de los bichos; los
depósitos y las rarezas del subsuelo; los acontecimientos (tormentas de polvo, una nave de
colonos con problemas, una sonda antigua enterrada); los planetas nuevos; y **la historia**:
qué son los bichos, de dónde sale la chatarra, quién estuvo antes. Cada hito puede revelar un
trozo, y escribirla es un buen uso de los tokens.

---

## 11. El plan de obra

Cada fase deja el juego jugable. Las fases 0 y 1 son también las primeras tareas del turno de
noche.

| fase | qué | resultado |
| --- | --- | --- |
| **0. Limpieza** | Quitar el asedio, la arena, el robot y la Fragua (moviendo antes las castas que usa `operations.py`); aplanar las migraciones en un esquema nuevo; el catálogo a ficheros de datos | Menos código, y el contenido donde un agente lo puede tocar |
| **1. El motor y el simulador** | Sacar las reglas de `views.py` y de los modelos a un motor puro; el simulador con métricas; las capturas automáticas | El juego se puede jugar y medir sin servidor |
| **2. Reservas** | Depósitos y almacenes. (Llevaba también la terraformación de Marte, que se hizo y se quitó: #830) | El núcleo nuevo, en un solo planeta |
| **3. La población** | Colonos y viviendas | La curva larga |
| **4. El segundo planeta y las rutas** | El planeta como entidad de la partida, un segundo cuerpo escrito a mano, los envíos | El juego deja de tener final |
| **5. El turno de noche a pleno** | Especies, mutaciones, acontecimientos, historia y mundos generados, noche tras noche | El juego crece solo |
| **6. La niebla** (puede ir ya, en paralelo a la fase 2) | La niebla en el mapa, que se despeja con incursiones (secciones 13 y 19) | Cada conquista descubre algo |
| **7. El planeta a pie** (aparcada, #196) | El proyecto Godot, la lectura de la partida, el terreno y el cielo; después conectarse a un autómata y ayudar en una obra (sección 14) | El sector que conquistas, visto desde dentro |

---

## 12. Lo que queda abierto

Estas preguntas **no las decide un agente**: se proponen en una issue y se hablan.

1. ~~**Si vuelven las menas**~~: resuelta el 1/1/2027: no vuelven; los materiales, sí, por extractores
   (sección 23).
2. **Si la terraformación vuelve más adelante** (se quitó en la #830) y, si vuelve, con qué forma. Hasta
   que se decida, no se construye nada de ella.
3. **Cómo se abre Ceniza**, el segundo planeta: irá en una ampliación (DLC, #831). Hay que rediseñarlo
   desde cero (#838).
4. **El tamaño de un planeta**: con un juego sin final, ¿sigue siendo un sector de radio 20, o
   cada planeta es más grande?
5. ~~**El dinero**~~: resuelta el 29/12/2026: la fuente fuerte de monedas y material es el saqueo
   (sección 20).
6. **La apertura**: cuánto dura la primera hora rápida y cómo se pasa al ritmo de horas.
7. ~~**La niebla**~~: resuelta el 28/12/2026 (sección 13).
8. **Más barras para el tirador**: la perforación (una bala atraviesa a más de un bicho) y el
   bombardeo (una carga que se lanza donde se apunta) se propusieron y no se han hecho (#831).
9. **El equilibrio** de módulos, premios y precios: las cifras van a ojo.
10. ~~**Qué hay dentro del muro**~~ en el mapa: resuelta el 1/1/2027: lo que el jugador construye
    (sección 23). Detrás de la muralla, en la batalla, sigue abierto.
11. ~~**Los talleres y los módulos por máquina**~~: resuelta el 1/1/2027: los talleres siguen en el mapa
    y cada módulo es de una máquina, la del taller al que está pegado (sección 24).
12. ~~**Los tipos de módulo**~~: resuelta el 1/1/2027: los ocho de la §22.
13. ~~**Los huecos del 3×3 que fallan**~~: resuelta el 1/1/2027: dos talleres no comparten huecos, ni al
    repartirlos ni al moverlos, y el taller que no tiene sitio se mueve (sección 24).
14. ~~**Qué planos salen y dónde**~~: resuelta el 1/1/2027 (sección 24, «Los planos»).

---

## 13. La niebla

> **Decidido el 29/12/2026** por el dueño: la incursión es la forma de despejar la niebla, «pero en
> lugar de una sola celda, varias, para que no se sienta tan repetitivo». Sustituye a «al ganar una
> celda se despejan sus vecinas» (28/12/2026). Es la única forma desde la decisión #757: las
> incursiones, sin interruptor.

De las celdas en la niebla no se sabe qué hay (ni el terreno, ni los bichos, ni lo que hay
debajo).

| estado de una celda | qué se sabe | qué se puede hacer |
| --- | --- | --- |
| **En la niebla** | que existe; si está pegada a lo conocido, una pista | nada |
| **Conocida** | el terreno, los bichos, si hay depósito | jugar su conquista (§18) si toca la colonia |
| **Conquistada** | todo | construir (§23 y §24) |

- **La niebla se reparte en zonas** de varias celdas, cada una con su nido. El reparto sale de la
  semilla. La zona de la colonia se ve desde el principio y no tiene nido.
- **Se despeja destruyendo el nido** (§19): se abre la zona entera, desde el nido y sin ventanas.
  Ganar una celda no despeja las vecinas. Lo visto no vuelve a la niebla.
- **Los nidos a tiro se ven sobre la niebla**: los de las zonas que tocan por un lado algo ya
  descubierto, sea o no de la colonia. Mientras quede niebla, hay alguno.
- **Toda la niebla se puede señalar** (el dueño, 30/12/2026): se ilumina la zona entera, en azul si
  se puede entrar y en gris si aún no colinda. Se pulsa en cualquier punto de ella.
- **En la niebla se intuyen cosas:** en las celdas pegadas a lo conocido se ve un brillo si hay
  nido o gigante y una veta si hay depósito. Sin cifras ni tipo. Más allá, niebla sin más.
  «Gigante» es el que guarda lo enterrado: desde el tercer anillo toda celda trae el suyo, y ése
  no brilla.

La regla se decide en `motor/niebla.py`.

## 14. El planeta a pie: la consola y el autómata en 3D

> **Retirado el 30/12/2026** (#831). Estuvo aparcado desde el 25/12/2026 (#196): el dueño lo probó y
> no le vio sentido. Se han borrado `planeta/` (el proyecto de Godot), su página `/planeta/` y su
> API. El 3D del juego es el de three.js: el mapa y las batallas. Lo que sigue describe lo que se
> quiso hacer, por si se retoma la idea; nada de ello existe ya en el código.

### La idea

**No son dos modos de juego, son dos sitios del mismo mundo.**

- **El juego web es la consola de la colonia**: lo que ven las once personas dentro de la
  muralla. El mapa de celdas, las obras, las reservas y los parámetros de Marte.
- **El 3D es la cámara de un autómata.** Desde la consola te **conectas** a uno y pasas a verlo
  todo en primera persona, en la celda donde está. Al desconectarte, vuelves a la consola. Y en
  el 3D, una terminal de la base enseña la misma consola.

El protagonista del 3D **no es una persona**: las personas no pueden salir hasta que el aire
sea respirable (el gran hito de la sección 6). Eres una máquina: te preocupa **la batería y el
frío de la noche**, te reparas con chatarra y subes por la misma escalera de chasis que la
colonia. El día que el aire sea respirable, en el 3D **las personas salen por primera vez**.

### La regla de oro

**Todo el juego se puede jugar solo con la consola.** El 3D es un regalo y un acelerador:

| | solo con la consola | bajando al planeta |
| --- | --- | --- |
| **Conquistar** | mandas la brigada y esperas | igual, pero ayudando tarda menos |
| **Bichos que bloquean** | hace falta la llave adecuada | también se despejan a mano |
| **Depósitos y chasis enterrados** | los encuentra la brigada, a veces | los buscas tú |

La consola es para entrar dos minutos desde el móvil; el 3D, para las sesiones largas en el
ordenador.

### El planeta que ves es tu partida

El 3D **no tiene estado propio**: lee la partida por la API y la pinta. Las celdas son terreno,
los edificios están donde los pusiste y los parámetros de la sección 3 cambian el mundo: con
presión, el cielo pasa del rosa al azul; con temperatura, el hielo se funde; con agua líquida,
se llenan los cráteres; con algas, se tiñen de verde. Volver por la mañana y bajar es **ver**
lo que ha pasado de noche.

Lo que se hace a pie vuelve a la partida **por la misma API y con las mismas reglas del
motor** (el servidor valida, el 3D no decide nada por su cuenta).

### Cómo se construye

- **Godot 4** (libre y gratuito), en la carpeta `planeta/` del repositorio, exportado a web y
  servido desde zion como el resto. Se juega en el navegador.
- **Todo generado con código**: el terreno a partir de las celdas, estilo *low poly*; el cielo,
  el agua y el hielo con *shaders* según los parámetros; los edificios y los autómatas con
  primitivas. La dirección de arte (`direccion-artistica.md`) vale también aquí.
- **Los agentes lo ven**: Godot sin interfaz saca capturas, y el agente UX las mira igual que
  las de la web.

### El orden

1. **El visor**: una página aparte que lee tu partida y te deja caminar por tus celdas, con el
   cielo y el hielo según los parámetros. Sin acción.
2. **Conectarse a un autómata** desde la consola, y la batería.
3. **Ayudar en una obra**. (Reconocer a pie se quitó con el explorador, sección 13.)
4. **Despejar bichos** y **buscar lo enterrado**.

## 15. Todo con Claude: sin servicios de pago

El juego lo hacen Claude y quien lo dirige, con la suscripción de Claude y nada más.

- **Nada de otros servicios de pago**: ni otros modelos de IA (de texto, imagen, voz o 3D), ni
  bancos de recursos de pago, ni APIs de terceros que cobren.
- **El arte, el sonido y los modelos se hacen con código** (SVG, Canvas, *shaders*, geometría
  procedural, síntesis de sonido) o con herramientas libres que corren en zion (Godot,
  Playwright, Blender si hiciera falta).
- **Dependencias**: solo libres y gratuitas. Si una tarea parece pedir algo de pago, se abre una
  issue para hablarlo; no se contrata nada.

## 16. Lo que ha visto el dueño jugando

Lo que ha notado quien juega y que ni los tests ni el simulador ven. Va por delante de cualquier
plan: antes de añadir contenido, se comprueba y se arregla esto.

- **25/12/2026 — El segundo anillo es un muro.** Al cerrar el primer anillo y pasar al
  siguiente, toca esperar a una sola celda muchísimo tiempo, y el juego se vuelve aburrido muy
  pronto. Se decide en la #195. Hasta entonces, cualquier cambio de tiempos o de obra
  **mide** cuánto rato pasa el jugador sin nada que decidir, sobre todo en ese tramo.
- **25/12/2026 — El 3D no tiene sentido todavía.** Sales y exploras (y no se puede saltar),
  pero no aporta nada. Un 3D que no cambia la partida es un capricho. Resuelto en la #196:
  **aparcado**.

- **25/12/2026 — La aplicación es demasiado compleja.** El dueño no entiende qué está
  pasando. Los indicadores de terraformación llevan explicaciones largas que «suenan a IA» y no
  son intuitivos. Hay que revisar **todos** los indicadores y textos (sección 17).
- **25/12/2026 — El tutorial cansa.** Sale en cada partida nueva. Pasa a ser **opcional al
  empezar una partida**, y quien ya lo ha visto o lo ha rechazado no lo vuelve a ver.
- **26/12/2026 — El ritmo sigue siendo de móvil.** Muy pronto tocan esperas muy largas: un
  minuto para hacer cuatro cosas y esperar un día. El dueño quiere un juego en el que se pueda
  estar un rato largo. La sección 9 cambia: ritmo de sesión, esperas cortas.
- **26/12/2026 — El minimalismo funciona.** La interfaz más limpia ha dado frutos: seguir por
  ese camino (sección 17).
- **25/12/2026 — Después del primer anillo solo queda esperar a la niebla.** Tenía que haber
  cosas que hacer, pero la sensación es que te comes la hora de reconocer. Va con la #195.

Para los agentes: **jugad como una persona, no solo con los tests.** El agente UX, en cada
revisión, mira también el ritmo: cuánto se espera, si al volver hay algo que decidir y en qué
momento la partida deja de tener interés.

- **(26/12/2026) El foco es el principio del juego.** Se está creando mucho contenido de
  más adelante (otros planetas, Ceniza…) mientras el principio aún no está atado. **Hasta
  nuevo aviso, el diseñador no planifica contenido nuevo de más allá del primer planeta**: las
  tareas son pulir las primeras horas. Lo que ha visto el dueño:
  - El **segundo Trípode** pide demasiado hielo para lo pronto que se necesita.
  - Cada vez que se despeja niebla sale la ventana de «mientras no estabas», aunque estés
    jugando. Esa ventana es solo para cuando vuelves de verdad.
  - **No se entiende la mecánica de regar** (la faena: regar y sembrar). Resuelto en la #320:
    **quitada**.

## 17. La interfaz: menos es más

Decidido el 25/12/2026, después de que el dueño viera la aplicación «muy compleja». Manda sobre
cualquier propuesta de interfaz, también las del agente UX.

1. **Primero quitar, después añadir.** Una propuesta de interfaz que añade un elemento tiene que
   quitar o fusionar otro, o explicar por qué no se puede. Se mide en elementos y en palabras en
   pantalla: tienen que bajar.
2. **Sin párrafos en pantalla.** Etiquetas de una a tres palabras; números con su unidad; nada
   de frases que expliquen el juego dentro de los paneles. El detalle, solo al tocar, y en una
   o dos frases.
3. **Nada que suene a IA.** Ni frases largas, ni tono de manual, ni «esto te permite…». Escribe
   como un juego: corto, concreto y con la voz de la colonia.
4. **Las cosas se reconocen por su forma y su color, no por un texto.** Cada familia de
   instalaciones (cada máquina, cada módulo, cada material) tiene su color y su
   icono, iguales en el mapa, en los menús y en los indicadores. Si hace falta un texto para
   saber de qué familia es algo, el diseño ha fallado.
5. **Los indicadores, mínimos:** un icono y una cifra o una barra. Lo demás, al tocar.
6. **El tutorial es opcional** y se ofrece al empezar una partida, una sola vez por cuenta.
7. **Es un juego de navegador de escritorio** (el dueño, 27/12/2026): ratón, teclado y pantalla
   grande. **El móvil queda aparcado**: lo que ya hay no se borra, pero no se desarrolla más, y
   ninguna propuesta se recorta para que quepa en él. Donde otra sección hable de jugar desde el
   móvil, manda esta.
8. **Los menús llevan el estilo del visor**, el de la batalla (el dueño, 1/1/2027): azul noche, líneas
   finas, ámbar para lo que se puede hacer y botones planos con la esquina cortada.
9. **Lo elegido se ilumina en el suelo,** no se cerca con una línea (el dueño, 1/1/2027): un taller o un
   módulo encienden las nueve celdas de su 3×3. Al arrastrar, azul el origen y verde o rojo el destino.
10. **Lo ganado se anuncia en una ventana** al volver al mapa: monedas, material, plano o máquina. La
    ficha de una celda ya conquistada no lo repite.

---

## 18. La conquista se juega: «La muralla avanza»

> **Decidido el 27/12/2026** por el dueño, después de jugar el prototipo y ver una partida
> grabada. Cambia el corazón del juego: **toda conquista de una celda es una partida** de este
> minijuego. Sustituye a «mandar máquinas y esperar» (la brigada por oficios, §13 y
> `la-brigada.md`, en la parte de conquistar). La niebla, en la §13.

> **Desde el 30/12/2026 (#754) la muralla es uno de los tipos de conquista**, no el único: hay
> celdas que se conquistan a pie (§21). Lo que sigue en esta sección es la muralla; donde dice que
> toda conquista es este minijuego, gana la §21.

### Por qué

Al quitar el tower defense se quitó lo único que podía salir mal, y no se puso nada en su lugar:
conquistar era elegir celda, mandar máquinas y esperar. El gancho que el dueño echaba de menos
(de Bloons Monkey City) era **mirar una celda y pensar «¿podré con esa?»**. Y el pilar de §9 pide
un juego de sesión: una conquista de 1–2 minutos de acción es exactamente eso.

### Cómo se juega

El prototipo está en `docs/prototipos/la-muralla-avanza.html` (three.js, un solo fichero) y es
la referencia de sensaciones, aspecto y reglas. Una IA sencilla que lo juega sola, útil para
medir y equilibrar, está en `docs/prototipos/la-muralla-avanza-ia.cjs` (en «Tranquila» gana en
unos 93 s de juego).

- La celda se ve desde arriba, pegada a la muralla de la colonia. Hay que **levantar un muro**
  alrededor, tramo a tramo; cuando se cierra el último, **la celda es tuya**: desierto dentro del muro.
- **Matar levanta el muro** (el dueño, 28/12/2026, #604): cada bicho muerto, lo mate quien lo
  mate, sube un trozo. Entre toda la horda, gigantes incluidos, suman justo lo que faltaba al
  empezar, y el gigante vale mucho más que un bicho menudo.
- **Los autómatas pelean y eligen dónde sube:** el material va al tramo abierto que tenga un
  autómata quieto al lado (con varios, según lo que construye cada uno) y, si no hay ninguno, al
  más avanzado. Lo que sobra de un tramo pasa a otro. No construyen con el tiempo.
- **El último hueco lo cierras tú** (#975): si no has disparado ni una vez, se queda a punto y no se gana.
- **Llegan bichos** desde fuera: roen los tramos sin cerrar y muerden a los autómatas. Lo que
  roen, o lo que tumba un gigante, vuelve al muro al matarlos. Un
  autómata con la vida a cero queda averiado y otro lo repara acercándose.
- **Un muro a medias estorba, pero no para** (el dueño, 28/12/2026, #597, y 31/12/2026): los
  bichos saltan un tramo sin cerrar. Cuanto más alto está, algo más tardan en cada intento y alguna
  vez más fallan, pero poco: lo que bloquea del todo es cerrarlo.
  El salto se ve: suben y caen al otro lado. Un tramo al 100 % no lo salta ni lo atraviesa nadie, y
  las piedras paran igual. El gigante no salta: tumba.
- Cada autómata tiene **una habilidad** con recarga: Trípode, cañonazo (y dispara solo); Nevera,
  congelar; Rodillo, embestir; Remachadora, atraer a su tramo durante unos segundos el material de
  los que caen. Combos al llevarse varios.
- **Gigantes** en las celdas duras: golpe de área con aviso, que tumba tramos.
- **La horda tiene un número** (el dueño, 28/12/2026, #582: «una sensación más Starship Troopers»):
  se fija al empezar y crece con el anillo y con las máquinas que tienes libres, hasta cuatro, las lleves o no (#966). Son muchos y débiles de uno
  en uno, y el Trípode dispara en ráfaga. **Llegan en goteo continuo, no en oleadas** (el dueño,
  1/1/2027, #952), aunque no se cierre ningún tramo.
- **La horda que espera es una masa que rodea la celda** (el dueño, 28/12/2026, #607), por los tres
  lados de fuera; por el de la colonia no hay nadie. Se arremolina y se va cerrando, siempre más
  allá de lo que ve la cámara (en pantallas anchas, más lejos), y no se dibuja en 3D. El minimapa
  pinta un punto por bicho, donde está; los gigantes que faltan, más grandes. El que sale es el que
  se veía: se desprende un trozo por el lado del hueco y entra andando desde su sitio. La masa se
  vacía y no se rellena: los que esperan más los que pelean son el número que se enseña.
- **La horda y el muro acaban a la vez** (el dueño, 28/12/2026, #604): el último bicho cierra el
  último hueco. Para que el final no se arrastre, los últimos vienen directos y más deprisa, y los
  gigantes salen según sale la horda, suba o no el muro. Se pierde si caen todos los autómatas.
- **Cada tramo que se cierra trae más bichos**, cada vez más, contra los huecos que quedan, repartidos en
  el tiempo y no de golpe (#952): el último hueco es el momento más intenso.

### Las plagas: tres castas nuevas

Decidido el 30/12/2026 por el dueño (#824), después de que su hija dijera «pero si esto siempre es lo
mismo» y de jugar un prototipo. Salen de la misma horda: cuentan igual para levantar el muro y el
minimapa las pinta de su color. Cada una pide jugar distinto.

| casta | qué hace | cómo se le gana |
| --- | --- | --- |
| **Alado** (azul) | vuela por encima del muro y muerde algo más flojo | los cañones de los autómatas no le dan; sí el tirador, un estallido o el hielo, que lo tumba |
| **Reventón** (verde, con saco) | al morir estalla, hiere a bichos y autómatas, y encadena; junto a su presa se hincha y revienta solo | dispararle entre los suyos; helado no estalla |
| **Escupidor** (morado) | se queda lejos y escupe ácido al tirador, que le calienta el arma; tres vivos como mucho | matarlo primero; entre los últimos, viene directo como los demás |

- **Cada celda tiene su plaga, que sale de su semilla:** una casta que manda, o la mezcla. En el
  anillo 1 no hay ninguna; desde el 2, reventones; desde el 3, alados; desde el 4, escupidores y la
  mezcla. Una de cada tres celdas, sin castas nuevas.
- **Se ve en la ficha antes de entrar** («Enjambre alado», «Reventones», «Escupidores», «De todo») y
  al empezar un aviso corto dice cómo se le gana.
- Las cifras, en `plagas` de `catalogo/muralla.json`, puestas a ojo y tirando a fácil. Solo salen en
  la muralla, no en los modos a pie.

### El tirador

Decidido el 28/12/2026 por el dueño (#587): **el jugador mata bichos con el ratón**, y es la base
de cómo se juega. **Matar levanta el muro; los autómatas pelean y eligen dónde.**

- Es una persona **en lo alto de la muralla de la colonia**, con una ametralladora pesada, en un
  puesto fijo. No camina por la celda: nada humano sale de la muralla.
- Dispara en ráfaga adonde se apunta, a toda la celda y a lo que llega de fuera; el muro no le
  tapa. **Se puede fallar.** Los menudos caen con uno o dos impactos y salen despedidos.
- **El arma se calienta:** sin soltar, se bloquea un momento. Hay que elegir a qué se dispara.
- No construye, y en esta versión los bichos no le atacan. El gigante aguanta bien sus balas: para
  tumbarlo hacen falta las habilidades.
- Sus cifras (daño, cadencia, calor, enfriado, radio de impacto, daño al gigante) están en
  `catalogo/muralla.json` y las manda el servidor al empezar. **Las suben las monedas** (sección
  22). Sin equilibrar todavía: primero se pule cómo se juega.

| mando | qué hace |
| --- | --- |
| **Clic izquierdo** mantenido | dispara |
| **Clic derecho** | el autómata elegido va ahí; mantenido, sigue al ratón. Sobre otro, lo elige |
| **1–9** y las tarjetas | eligen autómata |
| **Espacio** | su habilidad, hacia el ratón |
| **P** o **Esc**, **M** | pausa y silencio |

La mira es el cursor, y su aro enseña el calor del arma.

### Las reglas en la partida grande

- **Siempre jugando.** No hay conquista por espera. Cada celda, una partida.
- **Juegas con las máquinas que tienes** libres, con sus módulos: se notan dentro de la partida
  (más vida, más daño, recargas más cortas). Un chasis nuevo es una habilidad nueva en la partida.
- **Entran cuatro como mucho, y los eliges tú** (el dueño, 29/12/2026, #703: con muchos, «el asedio
  se convierte en un paseo e ingobernable»). En la ficha de la celda, de qué chasis y cuántos, entre
  los libres. Sale puesta la última escuadra elegida; por cada uno averiado entra otro, y al
  repararse vuelve. Conquistar sigue siendo un clic. Los que no entran siguen libres, de recambio.
  El tope es `escuadra`, en `catalogo/muralla.json`.
- **Dificultad a la vista antes de entrar**: la celda dice qué hay (cuántos bichos, de qué tipo,
  si hay gigante) y qué da. Crece con el anillo y con lo que tenga la celda (nidos, gigantes,
  terreno), y algunas celdas son un reto de verdad. El jugador decide si se atreve.
- **Si pierdes, se queda a medias:** la celda guarda los tramos que levantaste, y la siguiente
  partida empieza desde ahí. Los autómatas que cayeron vuelven **averiados unos minutos** y no
  se pueden usar. Perder cuesta, pero no se pierde todo.
- **Duración:** 1–2 minutos las normales; las duras, algo más. Las primeras celdas, menos de un
  minuto (el dueño, 28/12/2026, #580). Nada de esperas entre partidas salvo las averías.
- **Solo escritorio**, con ratón y teclado como en el prototipo. El móvil está aparcado (§17,
  punto 7): lo táctil que ya hay se queda, pero ni se desarrolla ni se prueba.
- **Calidad gráfica adaptable**: el prototipo ya baja resolución, bloom y sombras si va lento;
  en ordenadores flojos tiene que seguir siendo jugable.

### Lo que no cambia

Las máquinas no se «mandan» a una obra: se juega con ellas. (La economía y los edificios sí
cambiaron después: sección 22.)

### El taller da los autómatas y las cocheras los mejoran

> **Retirado el 30/12/2026** (#831). No hay niveles de taller ni cocheras: un taller es una máquina y
> la mejoran sus módulos (sección 22).

---

## 19. La incursión al nido

> **Decidido el 29/12/2026** por el dueño, después de jugar el prototipo (rama
> `prototipo-incursion`): le ha «gustado mucho». Cómo se despeja la niebla, en la §13.

Sales por la puerta de la muralla con tus autómatas, llegas al nido, pones la carga, que lo
revienta, y vuelves a entrar por la puerta antes de que se cierre.

- **Se ve desde arriba**, con los bichos, los efectos, el sonido y los autómatas de la muralla.
- **Tres fases:** la **ida** (se puede pasar de puntillas entre los que duermen; el tiro
  despierta), la **carga** (hay que quedarse junto al nido mientras sale la horda) y la **huida**
  (el nido revienta y lo que queda sale a por vosotros; la cuenta atrás es lo que la puerta
  espera abierta).
- **Los túneles sueltan bichos** hasta que se sellan a tiros. Sellarlos no es obligatorio y
  **los sellados se quedan sellados** para el siguiente intento.
- **Vas tú a pie** (el dueño, 30/12/2026) y te siguen hasta tres máquinas de las libres, a elegir,
  con sus cifras. **Cada una tiene su papel** (#970): el Trípode dispara
  seguido, la Nevera frena a quien le da, el Rodillo tritura lo que se le acerca, la Oruga aguanta y
  atrae los mordiscos, la Remachadora repara y el Zumbador tira de lejos. **Su habilidad la lanzas
  tú, con 1–4, hacia el ratón**, en todos los modos a pie. Van a su paso: el módulo Motor lo sube. Cuantas
  menos máquinas tengas libres, menos bichos; dejarlas en casa no los quita (#966).
- **Se sale por la puerta de nuestra muralla**, que cierra el cañón por detrás. El cañón es ancho;
  los dormidos **os oyen venir** de lejos y se levantan, primero los más cercanos al ruido, y cada bicho que tienes encima
  **te frena**: solo el impulso te saca de en medio.
- **El nido se defiende:** al acercaros os oye, se levanta entero y hay que **romperle la coraza**
  a tiros y cañonazos (lleva barra de vida) antes de poder poner la carga. Mientras aguanta, salen
  defensores de sus grietas.
- **La primera es corta y fácil** y explica los mandos sobre la marcha, sin ventanas.
- **Los dormidos se ven dormidos** (#953): echados y apagados. Al despertar se levantan.
- **Ganada:** se acaba al entrar por la puerta, que se cierra detrás con los bichos fuera (el
  dueño, 31/12/2026: siguen ahí, son las celdas por conquistar). Se vuelve directo al mapa, sin
  resumen, y la zona se abre. Si la puerta se cierra contigo fuera, pierdes.
- **Despejar un nido paga** (#940): monedas y material según su nivel, y un plano seguro; cuando no falta
  ninguno, un nivel para un módulo. La ficha lo dice antes de entrar.
- **Perdida o retirada** (caes tú, o no sales a tiempo): los caídos quedan averiados unos
  minutos y se puede volver a intentar.

| mando | qué hace |
| --- | --- |
| **W A S D** o las flechas | andar |
| **Clic izquierdo** mantenido | dispara |
| **Espacio** o **Q** | cañonazo, hacia el ratón |
| **Mayús** | impulso |
| **1–3** | la habilidad de cada máquina, hacia el ratón |
| **Clic derecho** / **E** | la escolta va ahí / vuelve contigo |
| **P** o **Esc**, **M** | pausa y silencio |

El izquierdo dispara y Espacio lanza la habilidad, como en la muralla.

El nivel del nido crece con el anillo. Las cifras están puestas a ojo, sin equilibrar: las reglas
en `frontend/src/game/incursion/simulacion.js` y los túneles y la duración en
`catalogo/incursion.json`. El servidor comprueba lo mínimo del resultado, como en la muralla.

---

## 20. El saqueo

> **Decidido el 29/12/2026** por el dueño, después de jugar el prototipo (rama `prototipo-saqueo`):
> «lo veo guapo», con una dificultad «bastante adecuada». Es **la fuente fuerte de monedas y
> material**: se repite sin límite, mientras que una celda solo paga una vez.

Sales a un campo abierto con seis vetas, coges lo que puedas y te vas en la nave.

- **Se entra desde el mapa**, siempre a mano, gratis. Tres destinos: uno da monedas y los otros dos,
  material (hielo, metales o minerales). Cambian a la vuelta de cada saqueo.
- **Las vetas** son finitas y están numeradas en el minimapa desde el principio: cuanto más alta, más
  vale, más tarda en picarse y más bichos duermen junto a ella.
- **El ruido trae hordas.** Picar, disparar y los cañonazos llenan una barra, que además sube sola
  poco a poco. Al llenarse, unas flechas dicen por dónde vienen y en cuántos segundos.
- **Te vas cuando quieras:** **F** en cualquier sitio, aguantas 10 s y subes a la nave. Vaciadas las
  seis, viene sola y paga un 25 % de propina. Si caes, se salva un quinto. Recargar a medias cuenta
  igual que caer: se salva un quinto.
- **Tus autómatas:** llevas tú el Trípode y te siguen hasta dos, como en la incursión, con sus cifras
  y sus módulos. Los caídos quedan averiados. **Sin ningún Trípode en pie se puede ir
  igual**, con uno de repuesto.
- **La dificultad sigue a lo que has conquistado** (#941): el nivel del campo sale de tu anillo más
  lejano, uno cada dos anillos y hasta 12. Uno de los tres destinos va tres niveles por encima y paga la
  mitad más.
- **Cuánto paga sale de tu anillo más lejano** y de nada más (#967): repetirlo sin avanzar no rinde más
  por ir mejorado. Es para reforzarse cuando una celda se resiste. Cada nivel, además, un 10 % más. Irse con tres o cuatro vetas da una parte clara; vaciar el
  campo, todo. No hay almacén: cabe todo.
- **Sin peso, sin viajes con la carga y sin túneles:** se probaron o se pensaron, y el dueño los
  descartó.

Los mandos son los de la incursión (§19), más **F** para llamar a la nave. El primer viaje lleva
consejos sobre la marcha, sin ventanas.

El servidor abre y cierra el saqueo, cobra cada uno una sola vez y comprueba lo mínimo del
resultado: duración, vetas, tope del botín por nivel y vetas, y caídos. Las cifras, puestas a ojo y
sin equilibrar, en `catalogo/saqueo.json` y `frontend/src/game/saqueo/simulacion.js`.

---

## 21. Las conquistas a pie: los pilones y la oruga

> **Decidido por el dueño** (#754), después de probar en la rama `prototipo-conquistas` a
> conquistar andando: «se ve bien el gameplay». La muralla se juega quieto y con la cámara fija, y a
> la tercera «siempre es lo mismo». Está para **seguir iterando sobre ello**. La oruga (#755) es el
> segundo tipo.

En las dos **vas tú a pie, el soldado de la torre**, y todas tus máquinas (hasta cuatro, el Trípode incluido) van de escolta y se pueden averiar (el dueño, 30/12/2026: «lo importante es no morir nosotros ni la oruga»). El soldado dispara, lanza la carga y esquiva como antes el Trípode que mandabas.
**Las mejoras del tirador cuentan también aquí** y en la incursión (#939); la del daño al gigante, hasta el
triple. En las dos los bichos llegan repartidos en el tiempo, no en paquetes (#952); los momentos con nombre
(blindados, estampida, gigante, reina) sí llegan juntos.

### Los pilones

Hay que **encerrar con pilones de luz la guarida de los bichos**:
encenderlos todos y aguantar 14 s sin que caiga ninguno.

- **Encender** lleva unos segundos al lado del pilón. Entre dos encendidos sube un **muro de luz**
  que los bichos no cruzan y que protege a sus pilones.
- **La guarida respira:** oleada y calma por turnos, y el marcador lo dice. En la calma se enciende; en
  la oleada se defiende.
- Los bichos **muerden los pilones**. El que se apaga conserva media carga.
- Cada cierto rato sale una **patrulla blindada**, que pide cañonazos.
- Si se tarda demasiado, **los bichos se enfurecen** y queda un minuto para cerrarlo.
- La forma sale de la celda: la guarida en medio, con cinco o cuatro pilones, o contra la pared, con
  tres.
- **Nuestra muralla está a un lado del campo** y se sale de ella (el dueño, 30/12/2026: «técnicamente
  es algo que queremos anexionar a nuestros muros»). Con la guarida en medio, **el cerco sale de
  nuestra muralla y vuelve a ella**: lo que encierra pasa a ser colonia.
- **Cada pilón contesta a su manera** la primera vez que se enciende: blindados, un túnel que se
  abre bajo los pies (un cañonazo lo derrumba), una estampida o un gigante. **El orden cambia de una
  celda a otra**, como los turnos de la reina y la forma del cerco (#971).
- **Con el cerco cerrado no se gana aún:** arden los bichos pequeños y sale **la reina** de la
  guarida. Escupe ácido donde avisan los círculos, pare y embiste en la franja roja. Se gana al
  matarla; si te alcanza a ti, se pierde.
- Se pierde si caes tú o si los bichos os
  echan. **Una celda perdida empieza de cero.**

### La oruga

Al dueño «la oruga le encanta», aunque la encontró muy difícil. **No basta con que llegue viva a la
muralla: tiene que sobrevivir al asedio.**

- **La travesía:** la oruga cruza un campo abierto hacia nuestra muralla. Llegan hordas por los
  lados, su ruido despierta las madrigueras del camino y hay recambios que la reparan.
- **Cuatro recorridos** (el dueño, #900): el de siempre, un paso estrecho entre dos madrigueras, un rodeo
  largo que se puede atajar a pie y uno con los recambios muy apartados. Cuál toca es fijo por celda y lo
  decide el servidor (`motor/oruga.py`); cada uno puede salir en espejo. Se dibujan en
  `frontend/src/game/oruga/mapa.js`. La muralla, el arco y el asedio son los mismos en los cuatro, y
  ninguna travesía dura menos que `duracion.travesia`.
- **Los recambios encienden las torres** (el dueño, #900): las tres torres de nuestra muralla empiezan
  apagadas y no disparan. Cada recambio que recoges enciende una, primero la del centro, además de
  reparar. El marcador dice cuántas van, y la flecha al recambio sale aunque la oruga esté sana. Sin
  ninguna, el asedio es bastante más duro.
- **El asedio:** llega hasta nuestra muralla y se planta **pegada a ella**: se aguanta con el muro
  a la espalda. Levanta otra más afuera, tramo a tramo, **de la muralla vieja hacia fuera**, así el
  campo de delante queda abierto hasta el final. Llega con la vida que le hayas salvado; si la
  destruyen, se pierde.
- **Matar levanta el muro** (el dueño, 30/12/2026, #910), como en la muralla (§18): la horda del
  asedio tiene un número, gigante incluido, y cuentan también los que quedaban por el campo al
  plantarse (los dormidos despiertan y van a por ella). Cada bicho muerto, lo mate quien lo mate,
  sube un trozo; el gigante vale por veinte. **El último cierra el último hueco y se gana:** sin
  matar no sube, y los últimos vienen directos y más deprisa.
- **La descarga** (**F**): quita de encima a los que la muerden, cada 20 s. La lanza el jugador. Un
  consejo la enseña la primera vez que la muerden.
- Acompañarla sin que nadie la muerda la repara despacio.
- Se pierde si la destruyen o si caes tú. **Una celda perdida empieza de cero.**

La dificultad crece con el anillo, como en los pilones, y **en los anillos 1 y 2 no hay gigante** en el
asedio. Las cifras están en `catalogo/oruga.json`, puestas a ojo y por lo fácil; las reglas, en
`frontend/src/game/oruga/simulacion.js`.

### Qué celda es de qué tipo

Es fijo por celda y lo decide el servidor (`motor/pilones.py`). Van por turnos de cuatro, para que
dos vecinas procuren no repetir: **una de cada cuatro es oruga**, y del resto hay algo más de pilones
que de murallas. **La primera conquista es siempre la muralla**, para aprender: hasta ganarla, todas
lo son. Una celda con el muro a medias sigue siendo muralla. La ficha dice el tipo, con su nombre y
su icono.

Entrar, ganar, perder y retirarse, como en la muralla: la misma escuadra elegida (§18), los mismos
premios y averías, y vuelta al mapa con la celda elegida. El servidor comprueba lo mínimo del
resultado: duración, pilones o tramos, y caídos.

### El interruptor

«Conquistas a pie», en ☰, bajo «Pruebas». Gobierna los pilones y la oruga. Es de cada partida, se guarda en el servidor, empieza
encendido y se cambia cuando se quiera. Apagado, todo es la muralla.

| mando | qué hace |
| --- | --- |
| **W A S D** o las flechas | andar |
| **Clic izquierdo** mantenido | dispara |
| **Espacio** o **Q** | cañonazo, hacia el ratón |
| **Mayús** | impulso |
| **F** | la descarga de la oruga |
| **1–4** | la habilidad de cada máquina, hacia el ratón |
| su ficha | elige a quién se manda |
| **Clic derecho** / **E** | va ahí el elegido (o todos) / vuelve |
| **P** o **Esc**, **M** | pausa y silencio |

En las dos, la dificultad crece con el anillo (fácil en el 1 y el 2, normal del 3 al 5, difícil después),
**poco a poco y sin saltos** (#944): cada nivel llega entero en los anillos 2, 4 y 8. Con
menos máquinas libres vienen menos bichos; llevar menos de las que tienes no cuenta (#966). Las cifras de los pilones están en `catalogo/pilones.json`, puestas a ojo y **a
propósito por lo fácil**; las reglas, en `frontend/src/game/pilones/simulacion.js`. «Los gemelos»
(dos guaridas y un gigante) se quedan en la rama del prototipo hasta que el dueño los pruebe.

---

## 22. Conquistar es descubrir: talleres, módulos y el tirador

> **Decidido el 30/12/2026** por el dueño (#831), tras descartar los barrios («parece una parodia»),
> las cien celdas grandes («muy pobre») y el mapa lleno de cosas («parte de la cagada de los últimos
> diseños es haber matado al minimalismo»). Dos principios mandan: **cada celda vale**, y el tono es
> **apocalíptico y militar**: bichos, autómatas y un puesto avanzado, sin vecinos ni ciudad.
>
> **Cambiada el 1/1/2027** por las secciones 23 y 24, en lo que toca a construir, módulos y monedas. Lo
> que sigue está ya corregido.

### Qué se construye

Solo **extractores y módulos** (secciones 23 y 24). No hay fábricas, energía, piezas ni colonos. El
juego es: **elegir celda, ganarla, ver qué guardaba y reforzar las máquinas**.

### Un taller es una máquina

- Hay **24 talleres**: cuatro por chasis (Trípode, Nevera, Oruga, Zumbador, Rodillo y Remachadora).
  Uno, el primer Trípode, es tuyo al empezar; los otros 23 están por el mapa, en celdas fijas para
  cada partida.
- **Se intuyen a través de la niebla**: un resplandor tenue, igual para todos, que no dice qué máquina guarda (el dueño, 30/12/2026: «más misterio… que se intuya algo y fuera»). Con los nidos, es lo único que deja ver: son el
  objetivo lejano. Al elegir el nido de su zona, se enciende y late por encima del azul (#879).
- **Tomar su celda da su máquina**, con su número («Trípode 2») y sus módulos propios. Su celda es
  más dura que las corrientes.
- **Reparto**: 4 en los anillos 1–5, 8 en los 6–12 y el resto en los 13–20. Nunca dos en celdas
  vecinas ni en el anillo del aterrizaje. Los chasis nuevos llegan pronto; las copias, lejos.
- Se puede tener cuatro del mismo: «si quieres ir con 4 neveras es tu problema». En batalla siguen
  entrando cuatro como mucho.
- **No hay nivel de taller.** La fuerza de una máquina son sus módulos.

### Los módulos y sus planos

- **Conquistar da monedas, material y, a veces, un plano** (§23). Los planos están escondidos en el
  mapa: cuál guarda una celda no se sabe hasta ganarla. **Primero salen los de las máquinas que ya
  tienes**; los de las demás, cuando no falta ninguno de los tuyos (#974). Con la misma partida, la misma celda da siempre
  lo mismo.
- **Ocho módulos**: blindaje (vida), cadencia, munición (daño), refrigeración (la habilidad vuelve
  antes), óptica (la habilidad abarca más), motor (velocidad), reparación (averías más cortas) y la
  **pieza propia** de cada chasis (el segundo cañón del Trípode, por ejemplo). Cada chasis usa los
  que le sirven.
- **Cada plano es de un tipo de autómata**, y cómo se construye y se sube su módulo, en la §24.
- **La pieza propia**, solo del anillo 6 en adelante.
- **El módulo se ve en el mapa**, en su celda, pegado a su taller (§24), y en la ficha de su máquina.

Las cifras, en `catalogo/muralla.json` (`modulos`); las reglas, en `motor/modulos.py`.

### Las monedas

- Las **monedas** salen de ganar celdas y del saqueo (sección 20). Aparte están los tres materiales
  (§23).
- **Mejoran la ametralladora del tirador**, en barras que se compran al momento: daño,
  cadencia, calor por disparo, enfriamiento, radio del impacto y daño al gigante.
- **El coste es exponencial**: cada nivel cuesta un 35 % más que el anterior.
- **El tirador no recibe módulos.** Los módulos son de las máquinas, y las monedas también los
  construyen y los suben (§24).

### La pantalla

- La barra de abajo: **Máquinas**, **Saqueo**, el sector y la ayuda. «Máquinas» enseña al tirador con
  sus barras y cada máquina con sus módulos. Construir tiene su menú (§24).
- «Máquinas» va por **pestañas**: «Tú», abierta al entrar, y una por tipo de autómata, con candado en los que
  faltan.
- Arriba, las monedas y los materiales.
- Al ganar una celda se vuelve al mapa y una ventana dice lo que guardaba (§17).
- **Conquista rápida**, en ☰: gana la celda o despeja el nido sin jugar, para probar. Solo la ven los
  administradores y las cuentas de `GAME_TESTERS`; el servidor lo comprueba (#948).

### El tutorial: una sola batalla

Ganar la celda marcada, construir el módulo de su plano, conocer los extractores y comprar la primera
mejora del tirador.
Después, tres tarjetas: la niebla y sus talleres, el saqueo y el cierre. Sigue siendo opcional.

### Las partidas anteriores

Empiezan de cero: el mapa cambia de raíz y no hay conversión con sentido (confirmado por el dueño).

---

## 23. Construir dentro del muro: extractores y módulos

> **Decidido el 1/1/2027** por el dueño, que no sabía qué hacer con el terreno entre muros y quería
> una economía para reforzar las unidades. Construida (#896 a #899). **El mismo día, jugándola, cambió
> dónde van los módulos y cómo suben:** la sección 24.

### El bucle

**Conquistar** (monedas, material y, a veces, un plano) → **construir** extractores o módulos →
**ganar batallas** produce material → llegar a celdas más duras.

### Las reglas

- **El jugador decide qué construir y dónde.** En cada celda suya cabe un extractor o un módulo; el
  módulo, solo pegado a su taller (§24).
- **Conquistar** da monedas, material y, a veces, un **plano** de módulo.
- **Construir un módulo** pide su plano, monedas y materiales.
- **Un extractor se construye en cualquier celda,** sin menas, y se elige qué saca: hielo, metales o
  minerales.
- **Cada extractor cuesta más que el anterior** (#968), un 20 %: llenar el mapa de ellos no compensa.
- **Los extractores producen cada vez que se gana una batalla,** no con el tiempo.
- **Con el juego cerrado no se produce nada.** Los autómatas averiados sí se siguen reparando.
- **No hay techo de almacén** ni almacenes.
- **El saqueo vuelve a dar material,** además de monedas.
- **Un módulo tiene su propio nivel, hasta 10,** y se sube con monedas y material (§24).
- **En batalla, cuatro máquinas como mucho.**
- **Los 24 talleres siguen en el mapa:** conquistar uno da su máquina (§22).
- **Cada módulo construido es de una máquina,** la de su taller (§24), y solo la mejora a ella. Todos
  los suyos hacen efecto a la vez.
- **Los módulos son los ocho de la §22.** Cada plano es de un tipo de autómata (§24).
- **Producen las tres batallas al ganarlas:** saqueo, conquista e incursión.
- **No vuelven las fábricas, la energía ni los colonos.**
- **Al conquistar un planeta entero** se pasa a otros, y las máquinas se pueden llevar (§8).

### Qué cambia de lo decidido antes

| Antes | Ahora |
| --- | --- |
| No se construye nada (§22) | Extractores y módulos |
| Cada celda guarda un módulo (§22) | Los módulos se construyen; la celda da, a veces, su plano |
| Una sola moneda (§22) | Monedas y tres materiales |
| Las monedas solo mejoran al tirador (§22) | También pagan los módulos |
| El saqueo no da material (§20, §22) | Vuelve a darlo |
| El progreso con el juego cerrado es un regalo con tope (§9) | No hay |

Lo demás de la §22 sigue igual: las barras del tirador, los talleres en el mapa y los ocho módulos.

### Lo que cambia de una celda a otra

Dentro de un anillo no todas valen lo mismo (#942):

- **El material** cambia de clase y de cantidad; la ficha lo dice antes de entrar.
- **Una de cada cinco está infestada**, desde el anillo 3: se pelea como si estuviera dos anillos más
  lejos y paga un 75 % más.
- **Las que no tocan un taller** sirven para extractores. Como subir pide material, hacen falta (#938).

### Mover y demoler

- **Lo construido se arrastra,** gratis y al momento (el dueño, 1/1/2027). Un taller se lleva sus módulos;
  un módulo solo cambia de hueco en su taller; un extractor va a cualquier celda tuya vacía.
- **Demoler** un extractor o un módulo devuelve la mitad de lo gastado. **Un taller no se demuele:** se
  perdería su máquina.

### Cómo se ve

- **Una familia:** plataformas hexagonales con parapeto, acero claro y luz azul, como la muralla.
- **Talleres, «reductos»:** su máquina en grande sobre el pedestal. **Módulos, «bastiones»:** la pieza de
  cada módulo, del color de su material, y las luces de su nivel. **Extractores, «pozos»:** la torre de
  perforar, del color de lo que saca.
- **El Núcleo es la nave del aterrizaje, fortificada,** y lo primero que se ve: más grande, blanca y con un
  haz de luz.
- **El Núcleo está siempre dentro del muro** (el dueño, 1/1/2027): se empieza con dos celdas, la del
  primer taller y la que lo une con él.

### Cuidado al construirlo

- **El mapa sigue siendo minimalista** (§22): lo construido se reconoce por forma y color, sin texto.
- **Un extractor tiene que tardar bastantes batallas en pagarse.** Si se amortiza enseguida, lo
  óptimo es llenar primero de extractores y no hay elección.

---

## 24. Los módulos, pegados a su taller

> **Decidido el 1/1/2027** por el dueño, jugando, y construido. Antes los módulos se construían en cualquier celda, la máquina se elegía en una lista, para
> subir un nivel había que gastar otra celda y en el mapa no se veía qué era de quién.

### Los planos

- **Están escondidos en el mapa:** salen al conquistar celdas, como hasta ahora.
- **Cada plano es de un tipo de autómata** (decidido por el dueño): «Blindaje · Trípode» sirve para
  todos tus Trípodes y para ningún otro.
- **Salen solo de los autómatas que tienes o que puedes encontrar cerca,** y **más espaciados cuanto más
  lejos** (#943), para que no se acaben a mitad de mapa.
- **Cuando no falta ninguno,** las celdas que los guardarían suben un nivel a un módulo construido.
- **La ficha de la celda dice que hay un plano, no cuál.** Una celda con taller se anuncia bien visible.

### Dónde se construye

- **En una de las ocho celdas que rodean el taller de su máquina,** diagonales incluidas, y el módulo
  queda anexionado a ella. La celda tiene que ser tuya y estar vacía.
- **La máquina sale del sitio:** no se elige en una lista.
- **Taller y módulos forman un 3×3.** Una máquina lleva como mucho uno de cada tipo. Hay ocho tipos y
  ocho huecos; la cadencia es solo del Trípode, así que a los demás les sobra un hueco, que puede ser
  un extractor.
- **Se construye desde el taller o desde el menú «Construir»,** no desde la ficha de una celda suelta.
- **Taller y módulos abren la misma ficha** (el dueño, 1/1/2027): el 3×3 y la lista de los ocho, cada uno con
  su nombre, su barra y lo que se puede hacer: construir, subir, demoler, o por qué no.

### Construir y subir

| | pide | queda |
| --- | --- | --- |
| **Construir** | plano, monedas y material | a nivel 1 |
| **Subir un nivel** | monedas y el material del módulo (#937) | sin gastar más celdas; tope, 10 |

- **Cada nivel cuesta más que el anterior:** un 35 % más de monedas y 10 t más de material.
- **El nivel ya no es cuántos hay construidos** (§23).

### Lo que no cambia

**Los extractores** van en cualquier celda tuya vacía.
