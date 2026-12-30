# El diseño de MarsForm 2: terraformar sin final

> **Estado: decidido, por construir (23/12/2026).** Este documento **manda sobre todos los
> demás**. Los otros documentos de `docs/` son la historia de cómo se llegó hasta aquí: valen
> por los porqués y por las medidas, pero si alguno contradice lo que está escrito aquí, gana
> este. La sección 1 dice, documento por documento, qué sigue vigente.
>
> Si eres un agente: lee esto entero antes de tocar nada. Las secciones 2 y 3 son las
> decisiones que no se discuten; la 10 es cómo se trabaja; la 12 es lo que todavía está abierto
> y **no** se decide por tu cuenta.

| | |
| --- | --- |
| **La frase** | Empiezas con once personas y una muralla en Marte. No acabas nunca. |
| **Qué cambia** | El juego deja de ser un mapa que se completa y pasa a ser un planeta que se transforma, y después otros |
| **Qué se queda** | La ficción, los autómatas, la obra por oficios, el arte hecho con código y la costumbre de medir |
| **Qué se va** | El asedio (tower defence), la arena con WASD y el robot de la Fragua |
| **El ritmo** | De sesión: se puede estar media hora o una hora jugando, con esperas cortas. Lo largo, solo para lo grande (sección 9, cambiado el 26/12/2026) |
| **Quién lo construye** | Tú, y agentes que trabajan de noche en un servidor de casa (sección 10) |

---

## Índice

- [0. Por qué hacía falta](#0-por-qué-hacía-falta)
- [1. Qué sigue vigente de los otros documentos](#1-qué-sigue-vigente-de-los-otros-documentos)
- [2. Las decisiones](#2-las-decisiones)
- [3. La línea principal: terraformar](#3-la-línea-principal-terraformar)
- [4. Para qué sirve el terreno](#4-para-qué-sirve-el-terreno)
- [5. La riqueza son reservas](#5-la-riqueza-son-reservas)
- [6. La población](#6-la-población)
- [7. Los bichos cambian con el planeta](#7-los-bichos-cambian-con-el-planeta)
- [8. Sin final: otros planetas](#8-sin-final-otros-planetas)
- [9. El ritmo: un juego de volver](#9-el-ritmo-un-juego-de-volver)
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

1. **Es un juego de un jugador.** No hay rivales ni multijugador. La competencia es contra el
   planeta.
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
5. **No hay final.** Terraformar Marte entero no acaba el juego: hay otros planetas (sección 8).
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

---

## 3. La línea principal: terraformar

Terraformar deja de ser el decorado y pasa a ser **el objetivo**. Es la ley III de la dirección
de arte —«fuera óxido, dentro verde»— y la frase «el mapa entero es la barra de progreso»
llevadas hasta el final.

### Los parámetros del planeta

Cada planeta tiene cuatro números globales que suben despacio, durante días, con lo que
construyes en el terreno conquistado:

| parámetro | qué lo sube (ejemplos) | qué lo baja |
| --- | --- | --- |
| **Temperatura** | calefactores, espejos orbitales, gases de efecto invernadero | tormentas de polvo |
| **Presión** | liberar gas del subsuelo, sublimar los casquetes | la fuga a la atmósfera, lenta |
| **Oxígeno** | algas, invernaderos, después el terreno verde | la industria pesada |
| **Agua** | condensadores, deshielo de los depósitos | la evaporación si hace frío |

Los nombres y las cifras son provisionales: lo que se decide es que **son pocos, globales y
lentos**, y que cada uno se mueve por cosas distintas para que haya decisiones entre ellos.

### Los umbrales cambian las reglas

Los parámetros no son una barra de experiencia: al cruzar ciertos umbrales, **el juego cambia**.
Es lo que hace que valga la pena volver. Ejemplos, todos por medir:

- Con presión suficiente, el agua puede estar líquida: aparecen recursos y edificios nuevos.
- Con temperatura y agua, las primeras plantas fuera de la muralla.
- Con algo de atmósfera, los autómatas trabajan más rápido (menos polvo, menos frío).
- **El gran hito: con aire respirable, las personas pueden salir de la muralla.** Rompe la regla
  más fuerte de la ficción («nada humano sale de la muralla», `automatas.md`) justo cuando te lo
  has ganado, y abre oficios humanos fuera.

### Las etapas de una celda

Cada celda conquistada pasa por etapas, y **se ve**: regolito → suelo estabilizado → húmedo →
primeras plantas → verde. Una celda avanza de etapa según lo que tiene alrededor y según los
parámetros del planeta, no sólo por lo que construyes en ella. El mapa entero va cambiando de
color con los días, y al abrir el juego se nota cuánto has hecho.

**El suelo madura solo** (decisión #320, 26/12/2026): no hay orden de trabajar la tierra. Las
celdas conquistadas suben de etapa por sí mismas, poco a poco y empezando por la muralla, hasta
donde deje el clima.

---

## 4. Para qué sirve el terreno

Una celda vale por tres cosas, y ninguna es «llegar a la siguiente»:

1. **Lo que hay debajo.** Depósitos de hielo, metales y minerales que se **extraen y se
   acumulan** (sección 5). El subsuelo ya importaba —los chasis enterrados (`automatas.md`
   §5ter)—; ahora importa siempre. Una celda con un buen depósito vale una obra difícil.
2. **Lo que construyes encima.** Producción, terraformadores, almacenes, viviendas. Las reglas
   de los edificios de apoyo de `support.py` (adyacencia, «contra el mapa, porcentajes; en tu
   bolsillo, sumas») siguen igual.
3. **En qué se convierte.** El terreno verde rinde más, cuesta menos de mantener y empuja los
   parámetros del planeta. Una colonia que sólo conquista y no transforma se queda pobre.

El dinero pasa a ser **un medio**: sirve para conquistar, construir y mantener. La riqueza de
verdad son las reservas, la gente y el planeta que has cambiado.

---

## 5. La riqueza son reservas

Hoy sólo se guarda el dinero; la energía y los seis componentes son flujos, producción contra
consumo por hora, sin almacén (`models.py`, `Resource`; `can_support`). Para que se note que
eres más rico al volver, **las materias primas pasan a ser reservas**:

- **Reservas**: hielo, metales, minerales y lo que venga. Se extraen de los depósitos, **se
  acumulan** y se ven en grande («12.400 t de hielo»). Se guardan en **almacenes con techo**:
  ampliar el almacén es una decisión, y llegar al techo es una razón para volver.
- **Flujos**: la energía sigue siendo un flujo, porque «no puedes construir lo que no puedes
  sostener» (`can_support`) es de lo mejor de la economía actual.
- **Los seis componentes**: está abierto si siguen como flujo o pasan a reserva (sección 12).

La regla de diseño: **lo que se acumula, se ve; lo que se ve, crece mientras no estás.**

---

## 6. La población

Las once personas son, hoy, el límite de la colonia: perder una es perder «un noveno»
(`automatas.md` §2). En el juego nuevo, **la gente es la recompensa más lenta y más valiosa**:

- Cuando el planeta se vuelve más habitable, **llegan colonos**: naves de la Tierra que sólo
  aterrizan si hay casillas habitables, viviendas y comida.
- Cada persona aumenta la capacidad: más mecánicos, que acortan las averías, más talleres
  atendidos, y, después del gran hito, oficios fuera de la muralla.
- Once que se convierten en cincuenta y luego en doscientas es la curva larga del juego: se
  cuenta en semanas, no en horas.

---

## 7. Los bichos cambian con el planeta

Los bichos no desaparecen: **responden a lo que haces**. Al cambiar el clima, unas castas
retroceden, otras mutan y aparecen rasgos nuevos. El enemigo evoluciona con tu planeta, y cada
planeta tiene los suyos (o ninguno).

Todo dentro de la gramática de `cerraduras-y-llaves.md`: un rasgo nuevo es una cerradura, y
**tiene que llegar con al menos dos llaves** entre los chasis y los oficios existentes. Ningún
rasgo hace a nada invulnerable. Es la regla que más va a usar el turno de noche.

---

## 8. Sin final: otros planetas

### La idea

Marte es el primero, no el único. **Al llegar a un hito** (provisional: la primera atmósfera
estable, o una población concreta), la colonia puede preparar el salto a otro cuerpo: una luna,
otro planeta, y más adelante mundos generados. **No hace falta terminar el anterior**: si no,
volveríamos a tener un final, sólo que más lejos.

### Cada planeta es distinto

Cada uno tiene sus reglas de partida, y eso es lo que lo hace nuevo y no un Marte con otro
color:

| | ejemplos de lo que cambia |
| --- | --- |
| **El punto de partida** | atmósfera, temperatura y agua iniciales; un planeta casi sin aire, otro con demasiado |
| **El subsuelo** | qué depósitos hay y cuánto rinden |
| **La vida local** | bichos distintos, o ninguno, o algo que no se comporta como bichos |
| **Las reglas** | gravedad, días más largos, tormentas constantes: modificadores que cambian qué conviene construir |

Primero cuerpos inventados con nombre propio, escritos a mano; después **mundos generados**,
que es donde el contenido deja de tener fin (sección 10).

### Los planetas avanzan en paralelo

Todos los planetas siguen produciendo, terraformándose y creciendo a la vez, cada uno con su
reloj. Es la sensación de imperio que se buscaba: al volver, miras cómo va cada uno.

### Las conexiones

Los planetas no viven aislados. **Las rutas** entre ellos mueven:

- **Reservas**: Marte, ya rico en hielo, alimenta la primera colonia de una luna seca.
- **Colonos**: un planeta verde es el que más gente exporta.
- **Autómatas**: una brigada veterana que se envía para abrir un mundo nuevo.

Un envío tarda **horas o días**, y las rutas se construyen (un puerto en cada extremo) y se
amplían. Un planeta ya terraformado no se apaga: **pasa a abastecer a los demás**, y ahí tiene
sentido seguir mejorándolo.

### Lo que esto pide del código desde el principio

Aunque los planetas lleguen tarde (sección 11), el modelo tiene que nacer con ellos: **el
planeta es una entidad**, con su semilla, sus parámetros, sus celdas y su reloj. La pista ya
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
- **El reloj mueve el mundo; tu fuerza sale de jugar** (el dueño, 29/12/2026, #727). Construir y
  mejorar es inmediato en cuanto se paga. La única obra con reloj es levantar el Puerto (6 horas).
  Con reloj siguen también Marte, la noche y las tormentas, la nave a Ceniza y los averiados. La
  grúa y los colonos no dan obras en paralelo: reparan, y acortan las averías, igual que los
  umbrales del planeta.
- **El progreso offline es un regalo, no el motor.** Con el juego cerrado, bancos (y subvención) y
  perforadoras siguen un rato y se paran al llegar a un tope pequeño: es **un extra con tope**, y al
  volver eres un poco más rico (el dueño, 29/12/2026, #726). El tope cuenta desde la última partida
  jugada (celda, incursión o saqueo), entre todos los de cada clase, y vale unos dos o tres saqueos
  de tu nivel; más niveles de banco o de perforadora lo suben algo. Lo que ya tienes no se quita.
  Pero **nada del juego te obliga a esperar ni a volver**: ni
  temporizadores pensados para traerte de vuelta, ni recompensas por conectarte cada X horas,
  ni límites diarios, ni esperas que solo se saltan pagando.
- **Lo que suene a idle se revisa.** Curvas que se disparan con el anillo, recursos que solo
  llegan a ritmo de horas (colonos, naves), avisos de «mientras no estabas» que interrumpen
  mientras juegas: cada uno se mide con las reglas de abajo y se acorta o se cambia por algo
  que decidir.
- **Encaja con cómo se hace el juego:** cada mañana hay contenido nuevo del torno, y eso se
  disfruta jugando, no esperando.

### Qué quiere decir

- **Una sesión puede durar media hora o una hora** y en toda ella hay cosas que hacer y algo
  que decidir.
- **Construir y subir de nivel no se esperan.** Lo que se espera es corto: que se repare un
  autómata averiado.
- **Lo largo es poco y es grande**: un hito del planeta, una celda lejana, una nave de colonos.
  Eso sí puede tardar horas, y es lo que hace que volver al día siguiente tenga premio.
- **La terraformación sigue siendo lenta**, pero se ve moverse mientras juegas.
- **No hay toques de relleno** (decisión #320): la faena (un toque cada 30 minutos) se quitó. No
  se entendía y muchas veces no cambiaba nada a la vista. Lo que daba pasa solo (§3).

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

El servidor no tiene reloj propio: pone la colonia al día cuando se le pregunta
(`Player.advance`, `_tick` en `views.py`), con el tiempo real. Es como funciona cualquier
juego de este tipo y vale tal cual. Lo que cambia es que hay que poner al día **todos los
planetas** de la partida, no una colonia.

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
   primer umbral de presión, entre el día 3 y el 5». El agente ajusta hasta cumplirlos.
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

Las especies de plantas y algas de cada etapa, con su arte; las mutaciones de los bichos; los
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
| **2. Reservas y terraformación de Marte** | Depósitos y almacenes; los cuatro parámetros; las etapas de las celdas; los primeros umbrales; el ritmo de horas | El núcleo nuevo, en un solo planeta |
| **3. La población** | Colonos, viviendas, comida, el gran hito de salir de la muralla | La curva larga |
| **4. El segundo planeta y las rutas** | El planeta como entidad de la partida, un segundo cuerpo escrito a mano, los envíos | El juego deja de tener final |
| **5. El turno de noche a pleno** | Especies, mutaciones, acontecimientos, historia y mundos generados, noche tras noche | El juego crece solo |
| **6. La niebla** (puede ir ya, en paralelo a la fase 2) | La niebla en el mapa, que se despeja con incursiones (secciones 13 y 19) | Cada conquista descubre algo |
| **7. El planeta a pie** (aparcada, #196) | El proyecto Godot, la lectura de la partida, el terreno y el cielo según los parámetros; después conectarse a un autómata y ayudar en una obra (sección 14) | El planeta que transformas, visto desde dentro |

---

## 12. Lo que queda abierto

Estas preguntas **no las decide un agente**: se proponen en una issue y se hablan.

1. **Los seis componentes**: ¿siguen siendo flujos, como la energía, o pasan a reserva?
2. **Los parámetros**: ¿cuatro (temperatura, presión, oxígeno, agua) o menos? ¿Con qué
   umbrales y con qué efectos exactos?
3. **El hito que abre el segundo planeta**, y cuál es ese planeta.
4. **El tamaño de un planeta**: con un juego sin final, ¿sigue siendo un sector de radio 20, o
   cada planeta es más grande y la terraformación es lo que marca el progreso?
5. ~~**El dinero**~~: resuelta el 29/12/2026: la fuente fuerte de monedas y material es el saqueo
   (sección 20).
6. **La apertura**: cuánto dura la primera hora rápida y cómo se pasa al ritmo de horas.
7. ~~**La niebla**~~: resuelta el 28/12/2026 (sección 13).
8. **El 3D** (aparcado, #196: estas preguntas no se tocan mientras siga así): cuánto acelera una obra el autómata que la ayuda, qué pasa si se queda sin
   batería lejos de la muralla, y qué se ve del 3D desde el móvil (nada, una foto, o el
   visor entero).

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
| **Conquistada** | todo | construir, como ahora |

- **La niebla se reparte en zonas** de varias celdas, cada una con su nido. El reparto sale de la
  semilla. La zona de la colonia se ve desde el principio y no tiene nido.
- **Se despeja destruyendo el nido** (§19): se abre la zona entera, desde el nido y sin ventanas.
  Ganar una celda no despeja las vecinas. Lo visto no vuelve a la niebla.
- **Los nidos a tiro se ven sobre la niebla**: los de las zonas que tocan por un lado algo ya
  descubierto, sea o no de la colonia. Mientras quede niebla, hay alguno.
- **Toda la niebla se puede señalar** (el dueño, 30/12/2026): se ilumina la zona entera, en azul si
  se puede entrar y en gris si aún no colinda. Se pulsa en cualquier punto de ella.
- **La torre de vigía no despeja:** de las zonas a tres pasos dice qué hay antes de entrar
  (terrenos, depósitos y bichos).
- **En la niebla se intuyen cosas:** en las celdas pegadas a lo conocido se ve un brillo si hay
  nido o gigante y una veta si hay depósito. Sin cifras ni tipo. Más allá, niebla sin más.
  «Gigante» es el que guarda lo enterrado: desde el tercer anillo toda celda trae el suyo, y ése
  no brilla.

La regla se decide en `motor/niebla.py`.

## 14. El planeta a pie: la consola y el autómata en 3D

> **Aparcado (25/12/2026, decisión #196).** El dueño lo ha probado y no le ve sentido: se sale y
> se mira, pero no aporta nada a la partida. **No se planifica ni se construye nada más del 3D**,
> y la consola ya no ofrece bajar al planeta. No se borra: `planeta/`, `/planeta/` y la API se
> conservan. Lo que sigue en esta sección describe lo que se quería hacer.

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
   instalaciones (energía, terraformación, extracción, población, obra) tiene su color y su
   icono, iguales en el mapa, en la consola y en los indicadores. Si hace falta un texto para
   saber de qué familia es algo, el diseño ha fallado.
5. **Los indicadores de terraformación, mínimos:** un icono, una barra y la marca del siguiente
   umbral. Lo demás, al tocar.
6. **El tutorial es opcional** y se ofrece al empezar una partida, una sola vez por cuenta.
7. **Es un juego de navegador de escritorio** (el dueño, 27/12/2026): ratón, teclado y pantalla
   grande. **El móvil queda aparcado**: lo que ya hay no se borra, pero no se desarrolla más, y
   ninguna propuesta se recorta para que quepa en él. Donde otra sección hable de jugar desde el
   móvil, manda esta.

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
  El verde llega solo al terraformar.
- **Matar levanta el muro** (el dueño, 28/12/2026, #604): cada bicho muerto, lo mate quien lo
  mate, sube un trozo. Entre toda la horda, gigantes incluidos, suman justo lo que faltaba al
  empezar, y el gigante vale mucho más que un bicho menudo.
- **Los autómatas pelean y eligen dónde sube:** el material va al tramo abierto que tenga un
  autómata quieto al lado (con varios, según lo que construye cada uno) y, si no hay ninguno, al
  más avanzado. Lo que sobra de un tramo pasa a otro. No construyen con el tiempo.
- **Llegan bichos** desde fuera: roen los tramos sin cerrar y muerden a los autómatas. Lo que
  roen, o lo que tumba un gigante, vuelve al muro al matarlos. Un
  autómata con la vida a cero queda averiado y otro lo repara acercándose.
- **Un muro a medias protege, pero no del todo** (el dueño, 28/12/2026, #597): los bichos pueden
  saltar un tramo sin cerrar; cuanto más alto está, más tardan en cada intento y más veces fallan.
  El salto se ve: suben y caen al otro lado. Un tramo al 100 % no lo salta ni lo atraviesa nadie, y
  las piedras paran igual. El gigante no salta: tumba.
- Cada autómata tiene **una habilidad** con recarga: Trípode, cañonazo (y dispara solo); Nevera,
  congelar; Rodillo, embestir; Remachadora, atraer a su tramo durante unos segundos el material de
  los que caen. Combos al llevarse varios.
- **Gigantes** en las celdas duras: golpe de área con aviso, que tumba tramos.
- **La horda tiene un número** (el dueño, 28/12/2026, #582: «una sensación más Starship Troopers»):
  se fija al empezar y crece con el anillo y con la brigada que entra (hasta la de referencia). Son muchos y débiles de uno
  en uno, y el Trípode dispara en ráfaga. Vienen en oleadas muy seguidas (cada 2 segundos, más o
  menos), aunque no se cierre ningún tramo.
- **La horda que espera es una masa que rodea la celda** (el dueño, 28/12/2026, #607), por los tres
  lados de fuera; por el de la colonia no hay nadie. Se arremolina y se va cerrando, siempre más
  allá de lo que ve la cámara (en pantallas anchas, más lejos), y no se dibuja en 3D. El minimapa
  pinta un punto por bicho, donde está; los gigantes que faltan, más grandes. El que sale es el que
  se veía: se desprende un trozo por el lado del hueco y entra andando desde su sitio. La masa se
  vacía y no se rellena: los que esperan más los que pelean son el número que se enseña.
- **La horda y el muro acaban a la vez** (el dueño, 28/12/2026, #604): el último bicho cierra el
  último hueco. Para que el final no se arrastre, los últimos vienen directos y más deprisa, y los
  gigantes salen según sale la horda, suba o no el muro. Se pierde si caen todos los autómatas.
- **Cada tramo que se cierra suelta una oleada**, cada vez mayor, contra los huecos que quedan: el
  último hueco es el momento más intenso.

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
  puesto fijo. No camina por la celda: nada humano sale de la muralla hasta el gran hito.
- Dispara en ráfaga adonde se apunta, a toda la celda y a lo que llega de fuera; el muro no le
  tapa. **Se puede fallar.** Los menudos caen con uno o dos impactos y salen despedidos.
- **El arma se calienta:** sin soltar, se bloquea un momento. Hay que elegir a qué se dispara.
- No construye, y en esta versión los bichos no le atacan. El gigante aguanta bien sus balas: para
  tumbarlo hacen falta las habilidades.
- Sus cifras (daño, cadencia, calor, enfriado, radio de impacto) están en `catalogo/muralla.json` y
  las manda el servidor al empezar, listas para que algún día las suban edificios. Cuáles, sin
  decidir. Sin equilibrar todavía: primero se pule cómo se juega.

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
- **Juegas con los autómatas que tienes** libres en la colonia, a su nivel: subir talleres se
  nota dentro de la partida (más vida, más daño, recargas más cortas). Un chasis nuevo es una
  habilidad nueva en la partida.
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

La economía, los edificios, los planetas. Las máquinas ya no se «mandan» a una obra: se juega con
ellas.

### El taller da los autómatas y las cocheras los mejoran

Decidido el 29/12/2026 por el dueño (#704: con las cocheras se juntaban más de 40 autómatas).

- **El número lo da el nivel del taller.** El del Trípode empieza con dos y suma uno en cada uno de
  los dos niveles siguientes: cuatro. Los demás chasis, uno y otro más adelante. Los niveles que dan
  máquina cuestan bastante más (`precio`, en los hitos de `catalogo/chasis.json`).
- **Cada cochera da una mejora a todos los de su taller.** Se elige al construirla y se puede
  cambiar. Cada mejora va una vez por taller, y su fuerza la da el nivel de la cochera (1 a 5).

  | mejora | qué hace | a quién |
  | --- | --- | --- |
  | Blindaje | más vida | todos |
  | Cadencia | ráfagas más rápidas | Trípode |
  | Doble disparo | cada tiro alcanza a un segundo bicho | Trípode |
  | Recarga | la habilidad vuelve antes | todos |
  | Carga pesada | la habilidad abarca más | todos |

- Se ven en el cuerpo del autómata y en su disparo, y sus cifras salen en la ficha del taller. No
  cuentan para la dificultad. Las cifras, en `catalogo/muralla.json`, puestas a ojo.

---

## 19. La incursión al nido

> **Decidido el 29/12/2026** por el dueño, después de jugar el prototipo (rama
> `prototipo-incursion`): le ha «gustado mucho». Cómo se despeja la niebla, en la §13.

Entras en un cañón con tus autómatas, llegas al nido, pones la carga y sales antes de que reviente.

- **Se ve desde arriba**, con los bichos, los efectos, el sonido y los autómatas de la muralla.
- **Tres fases:** la **ida** (se puede pasar de puntillas entre los que duermen; el tiro
  despierta), la **carga** (hay que quedarse junto al nido mientras sale la horda) y la **huida**
  (cuenta atrás hasta la salida).
- **Los túneles sueltan bichos** hasta que se sellan a tiros. Sellarlos no es obligatorio y
  **los sellados se quedan sellados** para el siguiente intento.
- **Llevas tú el Trípode** y te siguen hasta dos autómatas de los libres, a elegir, con sus
  cifras según el taller. La habilidad de cada uno va en su versión más simple y la usan solos.
  Entrando solo, o con uno, hay menos bichos. En un planeta sin Trípode manda el primero que haya.
- **La primera es corta y fácil** y explica los mandos sobre la marcha, sin ventanas.
- **Ganada:** revienta el cañón, se vuelve directo al mapa, sin resumen, y la zona se abre.
- **Perdida o retirada** (cae tu Trípode, o no sales a tiempo): los caídos quedan averiados unos
  minutos y se puede volver a intentar.

| mando | qué hace |
| --- | --- |
| **W A S D** o las flechas | andar |
| **Clic izquierdo** mantenido | dispara |
| **Espacio** o **Q** | cañonazo, hacia el ratón |
| **Mayús** | impulso |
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
  reservas (hielo, metales o minerales). Cambian a la vuelta de cada saqueo.
- **Las vetas** son finitas y están numeradas en el minimapa desde el principio: cuanto más alta, más
  vale, más tarda en picarse y más bichos duermen junto a ella.
- **El ruido trae hordas.** Picar, disparar y los cañonazos llenan una barra, que además sube sola
  poco a poco. Al llenarse, unas flechas dicen por dónde vienen y en cuántos segundos.
- **Te vas cuando quieras:** **F** en cualquier sitio, aguantas 10 s y subes a la nave. Vaciadas las
  seis, viene sola y paga un 25 % de propina. Si caes, se salva un quinto. Recargar a medias cuenta
  igual que caer: se salva un quinto.
- **Tus autómatas:** llevas tú el Trípode y te siguen hasta dos, como en la incursión, con sus cifras
  y las mejoras de la cochera. Los caídos quedan averiados. **Sin ningún Trípode en pie se puede ir
  igual**, con uno de repuesto de nivel 1.
- **La dificultad sigue a tus talleres:** el nivel del campo sale de la fuerza de los que entran y
  sube más despacio que ellos. Uno de los tres destinos va tres niveles por encima y paga la mitad
  más.
- **Cuánto paga:** se mide contra la siguiente mejora del taller del Trípode. Irse con tres o cuatro
  vetas da una parte clara de ella; vaciar el campo, casi toda. Lo que no cabe en el almacén se
  pierde, y se dice.
- **Es la fuente fuerte; bancos y perforadoras, un extra con tope** (§9). Jugando seguido, a ojo,
  una quinta parte de las monedas sale de los bancos.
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

En las dos llevas tú el Trípode y te sigue tu escuadra.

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
- Se pierde si cae el Trípode (o quien mande, si en la escuadra no hay ninguno) o si los bichos os
  echan. **Una celda perdida empieza de cero.**

### La oruga

Al dueño «la oruga le encanta», aunque la encontró muy difícil. **No basta con que llegue viva a la
muralla: tiene que sobrevivir al asedio.**

- **La travesía:** la oruga cruza un campo abierto hacia nuestra muralla. Llegan hordas por los
  lados, su ruido despierta las madrigueras del camino y hay recambios que la reparan.
- **El asedio:** se planta delante de la muralla y levanta otra más afuera, tramo a tramo. Llega con
  la vida que le hayas salvado. **Mientras la muerden, la obra se para**; si la destruyen, se pierde.
- **La descarga** (**F**): quita de encima a los que la muerden, cada 20 s. La lanza el jugador. Un
  consejo la enseña la primera vez que la muerden.
- Acompañarla sin que nadie la muerda la repara despacio.
- Se pierde si la destruyen o si cae el Trípode. **Una celda perdida empieza de cero.**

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
| **1–3** y las fichas | eligen a uno de la escuadra |
| **Clic derecho** / **E** | va ahí el elegido (o todos) / vuelve |
| **P** o **Esc**, **M** | pausa y silencio |

En las dos, la dificultad crece con el anillo (fácil en el 1 y el 2, normal del 3 al 5, difícil después) y con
menos brigada vienen menos bichos. Las cifras de los pilones están en `catalogo/pilones.json`, puestas a ojo y **a
propósito por lo fácil**; las reglas, en `frontend/src/game/pilones/simulacion.js`. «Los gemelos»
(dos guaridas y un gigante) se quedan en la rama del prototipo hasta que el dueño los pruebe.
