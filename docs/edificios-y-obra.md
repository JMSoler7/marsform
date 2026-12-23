# Edificios de conquista y tiempo de obra

> **Estado: implementado.** El sector finito, el tiempo de obra con cuadrillas y los ocho
> edificios están en el juego. Los números siguen siendo puntos de partida para `manage.py balance`
> y no verdades: cada uno dice de dónde sale y con qué se mide.
>
> Dónde vive cada cosa:
>
> | qué | dónde |
> | --- | --- |
> | el borde del mundo | `settings.GAME_WORLD_RADIUS`, `terrain.in_world`, `render/sector.js` |
> | lo que hace cada edificio | `support.py` — los ocho, con sus números |
> | la obra | `Parcel.ready_at` / `pending_level`, `Player.finish_works`, `render/works.js` |
> | las siluetas | `frontend/src/render/works.js` |
> | las pruebas | `WorksTests`, `SupportTests`, `ChargeTests`, `WorldTests` |

Dos preguntas, y están más unidas de lo que parecen:

1. **¿Qué edificios ayudan a conquistar**, sin que conquistar deje de costar?
2. **¿Cuánto tarda en construirse un edificio**, para que la partida sea una campaña y no una
   tarde?

Van juntas porque la respuesta a la primera es siempre «una celda y un caudal», y la respuesta a la
segunda es «un reloj compartido». Los edificios de conquista son lo que se compra con el reloj.

---

## Índice

- [0. Lo que ya decide el juego](#0-lo-que-ya-decide-el-juego)
- [0bis. El sector, y por qué el mundo se acaba](#0bis-el-sector-y-por-qué-el-mundo-se-acaba)
- [1. Las cuatro reglas](#1-las-cuatro-reglas)
- [2. Los cinco de conquista](#2-los-cinco-de-conquista)
- [3. Los tres de apoyo](#3-los-tres-de-apoyo)
- [4. Lo que se descarta, y por qué](#4-lo-que-se-descarta-y-por-qué)
- [5. El tiempo de obra](#5-el-tiempo-de-obra)
- [6. Qué medir antes de tocar nada](#6-qué-medir-antes-de-tocar-nada)
- [6bis. Lo que cambió al construirlo](#6bis-lo-que-cambió-al-construirlo)
- [7. Orden de implementación](#7-orden-de-implementación)
- [8. La escalera de los productores](#8-la-escalera-de-los-productores)
- [9. Los hallazgos y sus jefes](#9-los-hallazgos-y-sus-jefes)
- [10. La escalera de los componentes](#10-la-escalera-de-los-componentes)
- [11. Por qué nadie subía un banco](#11-por-qué-nadie-subía-un-banco)
- [12. La auditoría del catálogo](#12-la-auditoría-del-catálogo)
- [13. Que el dinero deje de sobrar](#13-que-el-dinero-deje-de-sobrar)

---

## 0. Lo que ya decide el juego

Nada de lo que sigue puede contradecir esto, porque son decisiones tomadas y medidas.

**La defensa crece exactamente un 25 % por anillo.** `GAME_DEFENCE_GROWTH = 1.25`, y de ahí sale la
única unidad honesta para balancear una ayuda: `1 / 1.25 = 0.8`, así que **quitar el 20 % de la
defensa de una celda es retrocederla un anillo exacto**. Dos anillos son el 36 %, tres el 49 %.
Cualquier ayuda que toque al enemigo hay que expresarla así o no se sabe lo que vale.

**Dentro de un anillo, las celdas no son iguales.** `GAME_DEFENCE_SPREAD = 0.3`: cada celda tiene su
propio multiplicador, así que en el anillo 12 hay celdas que pelean como el 10 y otras como el 14.
Esto importa mucho más de lo que parece, y es la razón de ser del edificio principal de todo esto:
**las celdas que de verdad quieres tienen coordenadas fijas.** La máquina perdida de un
chasis está donde está. Si te toca la peor celda de su banda, hoy no hay nada que hacer salvo subir
un taller entero para pasar de la variación de una sola celda. La batería es lo que se hace ahora.

**La colocación es el juego.** Es la ley del asedio y está escrita en el código: el presupuesto de
un asedio es *lineal* en el nivel a propósito —«con un presupuesto exponencial el veterano llenaría
el tablero de morteros y la colocación, que es el juego, dejaría de ser una decisión»— y hay tres
tableros dibujados a mano para que se aprendan. Ninguna ayuda puede ganar un asedio desde fuera.

**No hay azar.** `simulate_wave` no tiene RNG: mismo plan, mismo resultado. Un asedio es un
rompecabezas, no una tirada. Consecuencia incómoda pero fundamental: **repetir un asedio idéntico
no puede ser una estrategia**, porque no hay nada que salga mejor la segunda vez. Cualquier ayuda
que premie insistir está premiando volver a ver la misma película.

**Los edificios de recursos no suben de nivel.** Solo los talleres, del 1 al 20 con el coste
creciendo 1,35 por nivel. Así que un edificio nuevo es una **baldosa de valor fijo**, y toda su
estrategia está en cuántos pones y dónde. Eso es una restricción buena: obliga a que cada edificio
tenga una geometría, no una curva.

**Una celda gastada es un banco que no tienes.** El dinero es lo único que se acumula, los bancos
son lo único que lo produce, y los talleres se comen el dinero a 1,35 por nivel. Así que el coste
real de cualquier edificio de conquista no es lo que cuesta construirlo: es **el banco que no está
ahí**, y por tanto los niveles de taller que llegan más tarde. Esto ya es un sistema de balance
completo y no hace falta inventarle otro.

---

## 0bis. El sector, y por qué el mundo se acaba

Esto no estaba en la propuesta y cambió todo lo demás: **el mapa es finito**. Radio 50 en distancia
de Chebyshev, 101 × 101, **10.201 celdas**.

El número no es de gusto: es donde el juego de verdad termina. Se midió jugando asedios con los seis
chasis al nivel 20 y el presupuesto de un jugador veterano — quince máquinas en el tablero — contra
muestras de cada anillo:

```
  anillo 45   las cuatro celdas de la muestra, ganadas sin perder control
  anillo 50   ganadas, pero dos de cuatro con el terreno mordido
  anillo 55   dos de cuatro perdidas
  anillo 60   las cuatro perdidas
```

Poner el borde más lejos sería poner en el mapa celdas que **nadie podrá tomar nunca**, que es
exactamente la sensación que un mundo finito viene a quitar. Ponerlo más cerca sería regalar el
final. Así que el último anillo es el último anillo: cae con todo maximizado y con los edificios de
conquista puestos, y no antes.

Y de paso arregló algo que estaba roto y no se veía: **más allá del anillo 60 la simulación mentía**.
La vida de una oleada es tan grande que la pelea la decide `MAX_WAVE_TICKS` y no el combate — los
bichos no se pueden matar, pero tampoco llegan, así que el asedio «se gana» por agotamiento del
reloj. Con el sector cerrado en 50 ese régimen sin sentido no existe.

Tres consecuencias que se notan jugando:

- **Hay porcentaje.** El HUD dice «312 / 10.201», y con denominador la cifra deja de ser un contador
  y pasa a ser un progreso. Sin total no hay porcentaje, y sin porcentaje no hay final.
- **Hay borde, y se ve.** Fuera del sector se pinta una tormenta permanente, **fría** — la paleta
  del juego es toda cálida, así que un exterior cálido se leía como más desierto con una línea
  encima. Ver `render/sector.js`.
- **`manage.py balance` se recorta al sector.** Medir el anillo 80 es medir otro juego.

---

## 1. Las cuatro reglas

De lo anterior salen cuatro reglas, y los ocho edificios las cumplen.

**Regla 1 · Una ayuda no gana un asedio: lo hace ganable.** Puede bajar el muro, puede darte más
piezas, puede perdonarte más errores. No puede disparar, no puede colocar por ti y no puede
capturar. Si un edificio hace que el asedio se gane solo, el edificio está mal.

**Regla 2 · Lo que toca al enemigo es proporción; lo que toca tu presupuesto es suma.** La defensa
de una celda es exponencial en el anillo, así que una ayuda *absoluta* contra el enemigo —«−10 de
defensa»— lo es todo en el anillo 2 y nada en el 20. Al revés con el presupuesto del asedio: es
lineal a propósito, y una ayuda *proporcional* ahí rompería la razón por la que es lineal. Regla
corta: **contra el mapa, porcentajes; en tu bolsillo, sumas.**

**Regla 3 · Efecto global, edificio único. Efecto local, repetible pero no apilable.** El flag
`BuildingBlueprint.unique` ya existe. Lo que afecta a todos tus asedios se pone una vez; lo que
afecta a un trozo de mapa se pone donde haga falta, pero dos no valen el doble sobre el mismo
objetivo. Sin esto, y sin niveles que limiten, la estrategia óptima siempre sería apilar quince.

**Regla 4 · Toda ayuda consume caudal.** Electricidad o componentes por hora. Es lo que la convierte en
una decisión: el margen que se come es margen que no tienen los bancos, y menos bancos son talleres
más lentos. La economía de caudal ya es el balanceador; solo hay que enchufarse a ella.

---

## 2. Los cinco de conquista

Cada uno entra en el motor por **un solo sitio**, y eso es a propósito: ninguno de los cinco pide
tocar `simulate_wave`.

| edificio | palanca | dónde entra | qué vale |
| --- | --- | --- | --- |
| Batería de sitio | la fuerza del enemigo | `parcel.current_defence()` | un anillo, sobre una celda |
| Arsenal | cuánto llevas | `siege.budget` | dos niveles de presupuesto |
| Búnker | cuánto aguantas | `siege.control` | las celdas que ya casi ganabas |
| Torre de vigía | lo que sabes | la niebla del mapa | cero anillos, y es lo más útil |
| Silo de cargas | un empujón, una vez | un evento en el tick, como un refuerzo | desatasca una celda |

### 2.1 Batería de sitio — la importante

**Lo que hace.** Se planta en una celda tuya, apunta a **una** celda enemiga a distancia ≤ 2 y la
bombardea. Mientras dispara, la defensa efectiva de esa celda baja progresivamente hasta un techo
del **20 % — un anillo exacto**. Si dejas de disparar o cambias de objetivo, se recupera.

**Por qué es la buena.** No mueve la frontera: mueve *qué celda de la frontera puedes tomar*. Con
`GAME_DEFENCE_SPREAD = 0.3`, la peor celda de un anillo pelea como si estuviera un anillo y pico más
afuera, y las celdas con máquina enterrada están en coordenadas fijas: te toca la que te toca. La
batería es la respuesta a *«la Remachadora está en la celda más dura de su banda»*, y esa es
exactamente la frustración que merece tener una solución comprable. Dicho en una frase: **la batería
convierte la peor celda de un anillo en una normal.**

**Cómo se implementa sin tocar nada.** `current_defence()` ya se calcula al leer, no se tickea. La
batería guarda `(objetivo_x, objetivo_y, desde)` y la supresión es función del tiempo transcurrido:

```
supresión = min(0.20, 0.05 · horas_disparando)      # 4 h para el efecto completo
defensa_efectiva = current_defence() · (1 − supresión)
```

Determinista, sin estado nuevo en la celda, y de ahí en adelante todo lo hereda solo: el informe
enseña la defensa ya bajada, `plan_waves` saca menos vida de la bolsa —el total es
`defensa · GAME_SIEGE_PRESSURE`— y el jugador ve bajar el número del poste hora a hora.

**Qué cuesta.** Energía por hora siempre (una celda que no es un banco), y **dinero por hora
mientras dispara**: la munición. El coste variable es lo que impide bombardear todo el mapa por
costumbre y obliga a decidir *qué celda merece el gasto*. Y es un sumidero de dinero, que el juego
va a necesitar cuando los bancos escalen.

**Lo que no hace.** No reduce el botín. `Parcel.loot()` se mide contra la defensa **completa** a
propósito —«machacar una celda en tres asedios paga exactamente lo que tomarla en uno»— y esa
decisión se respeta: la batería se paga con munición, por delante y a la vista, no con un recorte
escondido en la recompensa.

**El riesgo, y el freno.** Que el bombardeo se vuelva la forma normal de jugar y la dificultad se
convierta en un temporizador. Tres frenos: el techo es un anillo y no dos (con dos, la frontera se
movería), solo se apunta a una celda a la vez, y la batería tiene que estar a distancia 2 del
objetivo — cuando la frontera avanza, se queda detrás de las líneas y hay que mudarla. Ese último
freno es el bueno: **la batería no es poder, es poder *en una dirección*.**

### 2.2 Arsenal — el presupuesto

**Lo que hace.** Todos tus asedios empiezan con más dinero para desplegar. Único.

**Cuánto.** Una suma, no un porcentaje (regla 2), y expresada en la unidad en la que ya está escrito
el presupuesto: `GAME_SIEGE_FUNDS_PER_LEVEL = 45`. Propongo que el arsenal valga **dos niveles
(+90)** ≈ tres o cuatro autómatas más de despliegue, según chasis.

**Por qué hace falta.** Hay una dependencia que hoy se queda a medias: el taller de nivel 5 te da
dos autómatas, pero desplegar dos cuesta el doble. Sin arsenal, subir un taller para conseguir
plazas que no puedes pagar es un nivel que no se nota — exactamente el pecado que
`0019_measured_ladder` fue a arreglar. El arsenal es lo que hace que la escalera del taller se
pueda gastar entera.

**El riesgo.** Con el presupuesto lo bastante alto, llenas el tablero y la colocación deja de ser
una decisión. Es literalmente el peligro que el comentario de `levels.siege_funds` describe. Por eso
es **único** y por eso es una suma pequeña.

### 2.3 Búnker — el margen de error

**Lo que hace.** Tus asedios empiezan con **+25 % de control** (125 en lugar de 100). Único.

**Por qué.** No abre anillos: convierte los asedios que perdías por poco en asedios que ganas. Es la
ayuda que se siente mejor de las cinco, porque el jugador *recuerda* la celda que se le escapó con
un 4 % de terreno. Y es la más fácil de balancear, porque control es un absoluto legible: se ve en
la barra.

**La alternativa que descarto.** Reducir el daño de cada fuga (`enemy_power`, que crece con el
anillo) en lugar de subir el control. Mecánicamente es mejor —se mantiene relevante en los anillos
altos— pero es invisible: nadie ve un número que no ha llegado a bajar. Con `+25 %` de control el
jugador ve 125 y entiende lo que compró. Legibilidad gana; si en la medición resulta que se apaga
demasiado pronto, se cambia a la otra forma sin cambiar la ficción.

### 2.4 Torre de vigía — la información

**Lo que hace.** Ve. Dentro de un radio de ~7 celdas: la niebla se levanta, la defensa de cada celda
se lee sin haberla atacado, y **las máquinas enterradas se marcan**. Repetible, no apilable.

**Por qué es la más útil de las cinco.** Porque el problema que resuelve es el único que hoy no
tiene solución dentro del juego. Hay **una** máquina por chasis en todo el mapa, y encontrarla es
mirar bajo cada piedra — «ya es la gracia», y lo es la primera vez. La segunda es un peaje. La
vigía no quita la búsqueda: la convierte en una inversión. Sigues teniendo que decidir en qué
dirección mirar, sigues teniendo que conquistar hasta poder plantarla, pero el mapa deja de ser
opaco por no haber gastado nada en verlo.

**Lo que no hace.** No pelea, no ayuda en el asedio, no baja nada. Cero anillos. Es la única de las
cinco que no toca el combate, y por eso es la que menos puede desbalancear.

**Coste.** Energía por hora. Y una celda, que en su caso duele especialmente porque la quieres
**en la frontera**, mirando hacia fuera, donde el terreno acaba de costarte un asedio.

### 2.5 Silo de cargas — el empujón

**Lo que hace.** Fabrica una carga de demolición cada ~4 h y guarda hasta 3. Dentro de un asedio
puedes gastar **una por asedio**: la sueltas sobre una casilla y revienta lo que hay encima.

**Por qué encaja con la economía tal como está.** Es lo mismo que un banco: una tasa que se acumula
en un silo con tope, y se recolecta gastándola. La economía de caudal ya sabe hacer eso; es el único
patrón de «existencias» que el juego admite, y aquí está justificado.

**Por qué encaja con el motor.** Un asedio es una grabación: el servidor simula la oleada y el
cliente la reproduce. Parece incompatible con una acción a mitad de oleada, pero **ya existe**: al
meter un refuerzo en caliente, «el servidor rehace la oleada con el refuerzo apuntado en su tick y
devuelve la grabación nueva». Una carga es exactamente eso, un evento en un tick. Sin RNG, sin
motor nuevo.

**Por qué es una sola por asedio.** Porque su trabajo es ser un momento, no una rotación. Una carga
que se puede usar cada dos oleadas es una torreta más y borra la colocación; una por asedio es la
decisión de *cuándo*, que es una decisión buena y tensa.

**Cuánto pega.** Un múltiplo de `enemy_power(ring)` para que escale con el anillo (regla 2), no una
cifra fija. Punto de partida: lo que mataría a una milicia y media de su anillo, en radio 1.

---

## 3. Los tres de apoyo

No ayudan a conquistar. Hacen falta **porque hay tiempo de obra**, y sin ellos el reloj de la
sección 5 se nota como un peaje en lugar de como un ritmo.

**Grúa · una cuadrilla más.** No reduce tiempos: **construye en paralelo**. Ver 5.1, donde está el
argumento entero: la cuadrilla única es lo que hace que economía y ejército compitan, y la grúa es
la única forma de comprar más reloj. Repetible; su tope es natural, porque cada grúa es una celda que
no es un banco.

**Almacén · el silo del banco, más grande.** Sube la capacidad de los bancos cercanos. Existe porque
el tiempo de obra te *obliga* a irte, y un banco que se llena a las tres horas convierte una noche
en producción tirada. No es una comodidad: es la respuesta a un problema que crea la sección 5.

**Depuradora · consumo, no producción.** Baja el consumo por hora de los edificios adyacentes un
20 %. Es el único multiplicador que la economía de caudal puede tener, y hace que la colocación de
la ciudad importe por primera vez —hoy da igual dónde pongas una fábrica—. Además es la única forma de
crecer sin conquistar, que es un desahogo necesario cuando la frontera está cara.

---

## 4. Lo que se descarta, y por qué

- **Campamento de zapadores** (que el daño de un asedio perdido no se cure). Suena bien y está
  roto: sin azar, repetir el mismo asedio quita la misma fracción cada vez, así que la defensa
  converge a cero y la celda se vuelve gratis a base de repetir una película que ya has visto. La
  única forma de arreglarlo es ponerle un suelo — y entonces es una batería peor.
- **Campo minado / alambrada** (daño pasivo en el camino). Es una torreta gratis: quita colocación
  en vez de dar opciones. Rompe la regla 1.
- **Trinchera** (poner cualquier chasis en medio del camino). Es exactamente la identidad del
  Rodillo —«es el único que se planta en medio del camino»— y regalarla se la quita.
- **Quitar escombros del tablero.** Los escombros dibujan el camino: mover uno cambia la ruta, y hay
  tres tableros dibujados a mano *para que se aprendan*.
- **Enfermería / taller de reparación.** Los autómatas no tienen vida. Ese sistema entero se borró a
  propósito.
- **Laboratorio de investigación.** Sería una segunda escalera compitiendo con la del taller.
- **Mercado.** Ya tiene su epitafio al final de `views.py`. Los componentes son caudal; no hay
  existencias
  que vender.
- **Enfriar la cuota de conquista con un tiempo de espera tras perder.** Sin azar, reintentar *con
  otra colocación* es el juego; cobrarle una espera es cobrarle por pensar. El coste de fallar ya
  existe y es el correcto: los minutos que has estado mirando.

---

## 5. El tiempo de obra

### 5.0 La corrección de escala, y por qué hizo falta

Esta sección se escribió con el reloj en horas —un banco, una hora; una batería, seis— y **estaba
mal medida**. No por el diseño, que es el de 5.1 y sigue en pie, sino por la escala: el bucle vivo
del juego pasó a ser tomar una celda, y eso dura **entre veinte segundos y cinco minutos**. Dos
relojes de universos distintos en la misma pantalla, y el largo no compraba ninguna decisión: con
una sola cuadrilla no eliges entre dos obras, haces cola. Peor, lo que relajaba la cola —la grúa—
era de las esperas más largas del mapa, así que el sistema se protegía a sí mismo.

Y había un argumento más, del jugador: **la expansión ya se paga dos veces**. La celda cuesta
máquina-segundos de brigada y paga botín; el edificio cuesta dinero. El reloj era un tercer peaje
sobre la misma decisión.

Así que la tabla bajó a **segundos** (`0039_el_reloj_de_obra_en_segundos`) y se conservó todo lo que
el reloj hacía por el diseño: una sola cuadrilla, el andamio en el mapa, acelerar, cancelar y la
curva por nivel. Lo que se fue es la espera que pedía cerrar el juego y volver mañana.

### 5.1 Una cuadrilla, no un temporizador por celda

La decisión de fondo no es cuánto tarda cada cosa: es **cuántas cosas se pueden construir a la
vez**. Con obras en paralelo, los tiempos son un impuesto —lanzas las doce y esperas— y no cambian
ninguna decisión. Con **una sola cuadrilla**, cada temporizador es una elección, y en concreto
*esta*:

> ¿Subo el taller del Trípode, o pongo el banco que lo va a pagar?

Eso es lo que compra la cuadrilla única: que el ejército y la economía compitan por el mismo reloj.
Es la mejor tensión que este juego puede tener y hoy no existe, porque hoy todo es instantáneo y la
única pregunta es si tienes el dinero.

La **grúa** es entonces un edificio de verdad y no una comodidad: una celda, para siempre, a cambio
de que esa competencia se relaje un poco. Y como cada grúa es un banco que no tienes, el tope se
pone solo.

### 5.2 Las decisiones

1. **Un campo, `Parcel.ready_at`.** Nulo = terminado. Al pasar la hora, `level += 1` y a nulo. Sirve
   igual para construir (0 → 1), para subir un taller (n → n+1) y para mudar.
2. **Se resuelve al leer, como todo lo demás.** `Player.advance()` ya se llama en cada petición; ahí
   se cierran las obras vencidas. Sin cron, igual que la economía y que `_settle_replay`.
3. **La obra consume desde el primer minuto, y no produce.** No es sabor: es correción. Si dos obras
   comprueban el margen por separado y las dos pasan, al terminar juntas la colonia queda en déficit
   — el estado que la economía de caudal garantiza que no existe. Cobrando el consumo al empezar, la
   comprobación de `can_support()` sigue siendo honesta sin añadir un sistema de reservas.
4. **Cancelar devuelve el dinero entero.** No hay nada que ganar empezando y cancelando, así que
   cobrar por un error de clic es cobrar por nada.
5. **Terminar ya, pagando, y a mal precio a propósito.** Un sumidero de dinero para el juego tardío
   y una salida de emergencia, no una costumbre. Del orden de tres veces lo que vale el tiempo que
   te ahorra.
6. **Mudar cuesta el 25 % del tiempo de obra.** Sin eso, la ciudad se reordena gratis y la geometría
   —que es de lo que van la depuradora, la batería y la vigía— deja de ser una decisión.
7. **El taller que se encuentra es instantáneo.** Se encuentra, no se construye: es el premio. Los
   niveles siguientes sí cuestan reloj.
8. **El reloj nunca bloquea la diversión.** Construir es la capa lenta; asediar es la rápida y está
   siempre disponible. Si alguna vez el reloj impide *jugar*, el reloj está mal.
9. **Y la conquista no necesita su propio freno.** Ya lo tiene: la defensa crece un 25 % por anillo.
   No hace falta una cuota de asedios.
10. **En el mundo no hay barras de progreso, pero el progreso se ve.** El mapa dibuja **obra**: el
    solar barrido, una grúa al lado, el edificio llenándose de abajo arriba y el **anillo ámbar** con
    lo que lleva hecho — el mismo de una obra de conquista. El número («listo en 2 m 30 s») vive en
    el panel, que es la ley de que dentro del mapa no hay texto. Aquí hubo un andamio dibujado a
    mano, y se fue: la grúa ya existía y lo contaba mejor.

### 5.3 La tabla

Nivel 1, en segundos. Los tres tramos son deliberados.

| edificio | tiempo | por qué |
| --- | --- | --- |
| Placa solar | 15 s | la primera cosa que construye cualquiera; casi un clic |
| Fábrica de piezas | 45 s | lo que dura una conquista de la apertura |
| Planta de refrigerante | 60 s | |
| Fábrica de explosivos · Taller óptico | 75 s · 90 s | |
| Planta hidráulica · Forja de remaches | 105 s · 120 s | |
| Almacén | 90 s | |
| Banco | 2 m 30 s | el objetivo del arranque, y todavía dentro de la sesión |
| Grúa | 2 min | la que da la segunda cuadrilla: no puede ser la espera más larga |
| Recolector | 2 min | |
| Búnker · Depuradora | 2 m 30 s | |
| Arsenal · Cochera · Torre de vigía | 3 min | |
| Silo de cargas | 3 m 30 s | |
| Batería de sitio | 4 min | la inversión más grande del mapa, y el techo del reloj |
| **Taller, subir un nivel** | **60 s × 1,22^(nivel−1)** | ver abajo |

Los tramos: **la economía se levanta en lo que dura una conquista**, los talleres cuestan un poco
más porque son ejército, y el apoyo que cambia *lo que puedes hacer* —bombardear, ver lejos, guardar
cargas— es lo más caro sin salirse de los cuatro minutos. Nada en este juego cuesta más de cuatro
minutos de obra a nivel 1, y ése es el número que hay que defender: en cuanto uno se salga, la capa
lenta vuelve a pedir que te vayas.

### 5.4 Los talleres, y por qué su curva es más suave que su precio

`60 s × 1,22^(n−1)`: nivel 2 son 73 segundos, nivel 5 dos minutos y pico, nivel 10 seis minutos,
nivel 15 dieciséis, nivel 20 tres cuartos de hora. Del 1 al 20, unas **tres horas de obra** por
chasis — repartidas en veinte decisiones, no en una espera.

Lo interesante es la comparación con el dinero, y no ha cambiado al bajar la escala. El coste sube
1,35 por nivel y el tiempo 1,22, así que las dos curvas se reparten la partida sin pisarse:

- **Al principio manda el reloj.** El dinero para el nivel 3 lo tienes antes de que la cuadrilla se
  libere. Lo que te falta es tiempo — ahora medido en minutos, que es tiempo que se espera jugando.
- **Al final manda el dinero.** 1,35 se despega de cualquier ingreso que puedas montar, así que los
  tres cuartos de hora del nivel 20 son lo de menos: el problema es juntar la cifra.

Eso es exactamente lo que el diseño quiere —«el grindeo de dinero que el diseño quiere que duela»—
y significa que el tiempo de obra no duplica un freno que ya existía: cubre el tramo que el dinero
no frenaba.

### 5.5 La primera media hora

Con una cuadrilla, y suponiendo que el jugador entra, juega y se va. La apertura además va con prisa
—las obras de conquista se dividen por doce y construir es instantáneo mientras falte un eslabón de
la cadena, ver `docs/la-brigada.md`— así que el tutorial cabe en minuto y medio:

| momento | qué pasa |
| --- | --- |
| 0:00 | Trípode dentro del muro. Se abre la obra de una celda del anillo 1 y se toma: primer botín. |
| 0:02 | La cadena entera, al momento: placa y banco, una por celda tomada. |
| 0:03 | El taller a serie 2, también al momento. **Aquí acaba el tour y empieza el juego.** |
| 0:10 | Cuatro o cinco celdas más, ya sin prisa: cada una es una obra de minutos con la brigada dentro. Un segundo banco (2 m 30 s) o el taller a serie 3 (1 m 30 s): **la cuadrilla decide**, que es la tensión que esta sección viene a comprar. |
| 0:30 | La frontera se ha puesto cara —la defensa sube un 25 % por anillo— y lo que falta ya no es reloj: es una máquina que no tienes. A por ella. |

Lo que ha cambiado con la escala nueva: la sesión ya no termina «con algo cociéndose» porque el
jugador se tenga que ir, sino porque **el mapa le pide un chasis que no tiene**. El freno pasó de
ser el reloj a ser el contenido, que es donde tiene que estar.

### 5.6 Dos riesgos, y qué hacer si aparecen

**«Tengo veinte celdas vacías y una cuadrilla».** El atasco. Los frenos ya están puestos —los
edificios baratos tardan minutos, las grúas se pueden comprar— pero si en la medición sale que el
jugador acumula solares pendientes durante horas, la palanca correcta **no** es acelerar la
cuadrilla: es que los edificios triviales (una placa) no la ocupen. Un solar de quince segundos no está
compitiendo con nada; que la cuadrilla se reserve para lo que sí decide.

**«La expansión se convierte en una imprenta».** Si conquistar veinte celdas y llenarlas de bancos
escala mejor de lo que el diseño quiere, la palanca es que **la enésima copia de un edificio tarde
más que la primera** (`t · g^(n−1)`). Es una línea, y devuelve una curva de progresión a unos
edificios que perdieron los niveles. No lo propongo desde el principio porque un edificio que tarda
más *sin motivo visible* es difícil de explicar; y si hace falta, la explicación es que la cuadrilla
tiene que traer el material de más lejos.

### El interruptor de depuración

Probar un edificio de conquista cuesta seis horas de reloj, y comprobar que una batería ablanda lo
que debe no puede depender de esperarse una tarde. Así que el mapa lleva un interruptor en la
esquina de abajo a la izquierda: **obra instantánea**. Con él encendido, construir y subir de nivel
pasan al momento, sin obra y sin cuadrilla, y la cola de obras que hubiera se vacía en la siguiente
sincronización — si no, encenderlo dejaría la cuadrilla ocupada media hora con lo último que se
lanzó, que es justo lo que viene a quitar de en medio.

La parte que importa de su diseño es **quién decide**:

- El cliente **pide**: una cabecera `X-Marsform-Instant` en todas las peticiones. Va en cabecera y
  no en el cuerpo porque es un modo de la sesión y no un argumento de una acción, así que ninguna
  llamada tiene que acordarse de declararlo.
- El servidor **concede**, y solo si `GAME_DEBUG_TOOLS` está encendido — que lo enciende únicamente
  `settings/development.py`. En producción la cabecera no vale nada, y hay una prueba que lo fija.
- Y el mapa **solo enseña el interruptor si el servidor lo concede** (`config.debug.tools`). Un
  interruptor que no hace nada es peor que no tener interruptor, y así no hay que acordarse de
  esconderlo en ningún sitio.

Lo que no hace es guardarse en el jugador. Una columna «este puede construir gratis» es una fila
capaz de hacer trampas y una cosa más de la que acordarse de no exponer nunca; una cabecera que el
servidor ignora no es nada.

Encendido, el botón se pone en ámbar y dice «obra instantánea» en vez de ofrecerse: mientras lo
esté, todo lo que el jugador lea de tiempos y de cuadrillas es mentira, y eso hay que tenerlo
delante y no escondido en un menú.

---

## 6. Qué medir antes de tocar nada

`manage.py balance` ya sabe medir lo único que importa —cuántas celdas de cada anillo son tomables
con qué nivel— así que cada propuesta tiene una columna que la juzga:

1. **Batería.** Con la supresión al 20 %, ¿cuántas celdas nuevas se abren por anillo? La respuesta
   correcta es *casi ninguna nueva*, pero **las que estaban por encima de la media de su anillo**.
   Si abre anillos enteros, el techo está alto: bájalo.
2. **Arsenal.** Con `+90` de presupuesto, ¿en qué nivel de jugador deja de notarse? Si se nota en
   todos, es demasiado grande (el tablero se llena). Si no se nota en ninguno, es que las plazas de
   los talleres son el cuello de botella y el arsenal sobra.
3. **Búnker.** Cuántas celdas pasan de perdidas por menos del 25 % de control a ganadas. Si son
   muchas, el control está mal calibrado desde antes y esto lo está tapando.
4. **Cargas.** Si una carga abre una celda que sin ella era imposible, pega demasiado: su trabajo es
   desatascar, no promocionar.
5. **Tiempo de obra.** No lo mide `balance`, lo mide una simulación distinta: un jugador que juega
   *N* minutos al día, ¿cuándo llega al primer banco, al primer taller de nivel 5, a la primera
   máquina encontrada? Eso es un comando nuevo, y probablemente lo primero que hay que escribir de
   toda esta propuesta.

---

## 6bis. Lo que cambió al construirlo

Cuatro cosas de la propuesta no sobrevivieron al contacto con el código, y las cuatro por buenas
razones.

**La mudanza sigue siendo instantánea y gratis.** La propuesta le ponía el 25 % del tiempo de obra
para que la geometría importara. Al implementarlo apareció el problema: una mudanza a medias necesita
recordar el nivel que traía el edificio, y cancelarla no tiene una respuesta buena — devolver el
edificio al origen puede ser imposible si esa celda ya tiene otra cosa, y dejarlo en el destino es
apurar gratis. Y resultó que **el motivo por el que hacía falta ya estaba resuelto**: lo único que
de verdad no puede mudarse gratis es una batería, porque moverla mientras bombardea sería poder sin
dirección — y eso lo arregla que la supresión se cuente desde que se apuntó. Mover una batería
cuesta las cuatro horas de bombardeo, que es un precio más caro y mejor contado que un temporizador.

Y lo único que **no** se muda es un taller con su autómata **plantado en un tablero de asedio**: la
máquina está de pie en una casilla de otra pantalla y el edificio del que salió no puede desaparecer
debajo. Una máquina trabajando en una **obra** no lo impide, y durante un tiempo sí lo hacía por una
regla copiada del asedio: se comprobaba con `at_front` —cierto en cuanto hay una plaza fuera— y el
taller del Zumbador, con su única plaza en una obra, era inamovible. Y en el mapa no había ni aro
ni mensaje: la pulsación larga no levantaba nada, que es lo que se lee como un juego roto. En el
modelo de obras la regla no dice nada — una obra no es un tablero y **la brigada guarda la máquina,
no sus coordenadas** — así que el taller se muda, la obra sigue avanzando, y la máquina volverá a un
taller que está en otro sitio.

**El tope del remache dejó de ser una constante.** Con el búnker, un asedio empieza con 125 de
terreno y no 100. La Remachadora recosía «hasta `GAME_SIEGE_CONTROL`», así que con búnker había 25
puntos que se podían perder y no recuperar nunca. Ahora el asedio guarda el techo con el que empezó
(`Siege.ceiling`) y el remache mira ahí. Es la clase de cosa que un edificio nuevo rompe en silencio
en un sitio que no tiene nada que ver con él.

**El almacén obligó a pasar los vecinos por parámetro.** La capacidad de un silo dejó de depender
solo del edificio y pasa a depender de lo que tenga al lado, y `serialize_parcel` se llama una vez
por celda del mapa. Consultar la colonia ahí dentro habría sido una consulta por celda: cientos por
petición. Se pasa la lista ya cargada — el parámetro `colony` — y de paso sirve para la segunda cosa
que depende de la colonia, que es la defensa ablandada de una celda libre.

**Y una prueba llevaba tiempo siendo inestable sin que nadie lo notara.** El ayudante que busca la
frontera recorría `player.parcels.all()` sin ordenar, así que la base de datos podía devolver las
parcelas en cualquier orden: dos pasadas de la misma prueba conquistaban celdas distintas, con
botines distintos, y una prueba que mide dinero fallaba una vez de cada veinte. Ahora va por orden
de llegada — `order_by('id')` — que además es el orden en el que un jugador se encuentra la
frontera. Ordenar por coordenada también es determinista, pero empuja siempre a la misma esquina del
mapa y eso mide otra cosa.

---

## 7. En qué orden se hizo

En este orden, y por esta razón: cada paso hace que el siguiente se pueda medir. Los seis están
hechos.

1. **El tiempo de obra** (`ready_at`, la cuadrilla, el consumo desde el primer minuto, la obra
   dibujada). Es lo que cambia la forma de la partida, y todo lo demás se balancea contra él.
2. **Grúa y Almacén.** Los dos que hacen que el reloj se lleve bien. Van justo después porque sin
   ellos el paso 1 se prueba en su peor versión.
3. **Batería de sitio.** La grande, y la que de verdad contesta «quiero que se sienta una victoria»:
   la victoria son las seis horas de obra, más las cuatro de bombardeo, más el asedio que por fin
   sale. Y sobre todo, es la que arregla el caso de la máquina enterrada en la celda imposible.
4. **Arsenal y Búnker.** Dos números y dos plantillas. Riesgo bajo, y hacen que la escalera de los
   talleres se pueda gastar entera.
5. **Torre de vigía.** Necesita trabajo de niebla y de mapa, más que de reglas.
6. **Silo de cargas.** El último: es el que toca la interfaz del asedio y la re-simulación, y es el
   único que se puede quedar fuera sin que nada cojee.

---

## 8. La escalera de los productores

*Añadido después, y es el cambio de economía más grande desde que los recursos pasaron a ser
caudal. La razón de que esté en este documento y no en otro: nació de una queja sobre el dinero y se
resolvió con `max_level`, que es una propiedad de un edificio.*

### La queja, y lo que la medición encontró detrás

«A mínimo que juegas un rato, te sobra el dinero.» Era verdad, y la causa no era el botín.

El ingreso de esta economía es exponencial en el anillo: cada celda paga
`defensa · GAME_CONQUEST_LOOT`, y la defensa crece un 25 % por anillo. Contra eso, **todo** lo que
se podía comprar era:

| lo que se compra | monedas |
| --- | --- |
| uno de cada edificio | 19.750 |
| la escalera entera de un taller | 518.507 |
| y nada más — `max_level = 1` en los trece que no son taller | — |

Con lo que entra al lado, para un jugador que toma una décima parte del disco que domina:

| nivel | anillo | entra | puede gastar | de sobra |
| --- | --- | --- | --- | --- |
| 5 | 12 | 76.083 | 58.510 | ×1,3 |
| 10 | 19 | 672.801 | 77.256 | ×8,7 |
| 15 | 25 | 3.613.444 | 161.318 | ×22,4 |
| 20 | 31 | 17.606.463 | 538.257 | ×32,7 |

Y un dato que remata el diagnóstico: la **batería**, el edificio más caro del juego, cuesta 4.000
monedas. Una sola celda del anillo 13 paga 27.745. El sumidero más grande de la colonia costaba una
séptima parte de un asedio.

Nada de esto estaba en ninguna tabla, y eso es la otra mitad de la lección. `balance.wallet_time`
—la única cifra de dinero que el informe enseñaba— **cuenta solo los bancos**, así que el informe
decía «treinta y nueve horas para pagar el nivel 20» mientras en la partida lo pagaba una celda. Una
herramienta de medida a la que le falta la entrada dominante no mide de menos: mide otro juego. Se
arregló añadiendo `balance.loot_at` y la columna de al lado, para que la tabla enseñe siempre las dos
caras.

### La forma del arreglo: dos curvas, no una

Los cuatro productores suben hasta el nivel 10. Lo que lo hace un sumidero y no un cambio de moneda
es que **el precio y la salida dejan de ser la misma curva**:

| | crece | de dónde sale |
| --- | --- | --- |
| precio de la subida | ×1,8 por nivel | `level_growth` |
| producción y silo | ×1,75 por nivel | `output_growth` |
| consumo | ×1,25 por nivel | `upkeep_growth` |

Con eso, cada gota de producción nueva cuesta `1,8 / 1,75 = 1,029` veces lo que costó la anterior, y
×1,25 de punta a punta. El último nivel multiplica la producción por 154 y cuesta 111 veces el
primero.

**Estas tres cifras se recalibraron**, y la sección 13 cuenta la medición: con `1,6 / 1,4` el precio
de cada gota subía un 14,3 % por peldaño —×2,9 de punta a punta— y con eso subir un productor no era
una decisión, era una trampa que empeoraba con la altura. Ahora el precio sigue ganando a la salida,
pero por un 2,9 % en vez de por un 14,3 %.

Tres decisiones dentro de esa forma:

1. **El consumo crece más despacio que la salida, y ahí está la razón de subir.** Aquí decía lo
   contrario —consumo y salida a la misma curva, «para que subir no fuera estrictamente mejor que
   extenderse»— y el argumento estaba del revés. Ver la sección 11: medido, subir un productor era
   *estrictamente peor*, y nadie lo hacía nunca.
2. **Techo en 10.** Con 15 la escalera absorbe de sobra, pero el último nivel multiplica la
   producción por 111: una placa alimentando la colonia entera borra la razón de conquistar para
   producir. Con 8 se queda corta justo al final (×1,67 en el nivel 20).
3. **Conquistar sigue siendo el camino barato.** Subir una placa al tope cuesta 39.966 monedas;
   poner las 154 placas que producen lo mismo cuesta 18.472. El dinero no compra producción: compra
   **producción sin más terreno**. Es el doble de caro, no cinco veces — ver la sección 13.

Después:

| nivel | anillo | entra | escalera de esa colonia | de sobra |
| --- | --- | --- | --- | --- |
| 5 | 12 | 74.796 | 4.313.111 | ×0,02 |
| 10 | 19 | 660.412 | 10.507.891 | ×0,06 |
| 15 | 25 | 3.609.497 | 18.003.194 | ×0,20 |
| 20 | 31 | 17.290.505 | 27.712.807 | ×0,62 |

### Lo que no sube de nivel, y no es pereza

Los nueve de apoyo se quedan en uno. Sus números no son calibración suelta: cada uno tiene su
invariante escrito al lado en `support.py`, y una escalera rompería justo eso.

| edificio | por qué no |
| --- | --- |
| Batería | `BATTERY_CEILING = 0,20` es **un anillo exacto** (1 / 1,25 = 0,8). Dos anillos mueven la frontera, y la frontera es el juego. |
| Arsenal | Con presupuesto de sobra se llena el tablero y la colocación deja de ser una decisión. Ver `levels.siege_funds`. |
| Silo de cargas | Una carga por asedio es un momento; una cada dos oleadas es una torreta más. |
| Cochera | Medido: las seis puestas mueven la frontera del 52 al 53. Escalarlo amenaza el borde del sector. |
| Grúa | La cuadrilla única **es** el reloj de la colonia. Comprar cuadrillas es comprar el ritmo del juego. |
| Búnker, depuradora, almacén | Aflojan la reja del caudal o el margen del asedio, que es mover la frontera por otro camino. |
| Torre de vigía | Solo da información, así que escalarla sería inofensiva — pero uno que sube y ocho que no es peor de explicar que nueve que no. |

### El sumidero que queda abierto, y el que no se hizo

**Sí:** `rush_price`. Se mide contra `cost_at(level)`, así que abrir la escalera lo enciende solo:
apurar el último nivel de un banco cuesta 185.544 monedas. Y es el único sumidero que **no** está
limitado por la cuadrilla, que es lo que importa — la escalera da al dinero un destino, pero el
ritmo al que se puede gastar lo sigue marcando que la cuadrilla es una. Apurar es literalmente
comprar cuadrilla.

**No:** pagar el asedio con la cartera en lugar de con `siege_funds`. Se propuso y se descartó, con
un argumento que se sostiene: con la cartera llena plantas todo al principio de la primera oleada y
ya no hay nada que decidir. El presupuesto por asedio existe justo para que la colocación se dosifique.
Si algún día se retoma, tendría que ser con un tope **por oleada** y no por asedio — y entonces la
pregunta es qué añade eso sobre `siege_funds`, que ya es exactamente ese tope.

---

## 9. Los hallazgos y sus jefes

*El recolector, la grúa y la vigía dejaron de comprarse, y todo lo enterrado pasó a estar guardado.*

### Lo que se entierra, y por qué la grúa es la que importa

| lo que hay | anillos | cuántos |
| --- | --- | --- |
| Nevera, Oruga, Zumbador, Rodillo, Remachadora | 3-5, 6-8, 10-12, 14-16, 19-21 | uno de cada |
| Recolector | 4-6 | uno |
| Grúa | 2-6 y 13-17 | tres |
| Torre de vigía | 6-10 y 16-19 | tres |

La grúa era el edificio que se **compraba** para aflojar el reloj de la obra. Comprar cuadrillas con
dinero es comprar el ritmo del juego, y el ritmo sostiene la mitad de las decisiones de la colonia;
ahora una cuadrilla más cuesta un asedio en una celda concreta, que es la moneda con la que se paga
todo lo demás. Las tres están escalonadas para que el reloj se afloje por peldaños.

El recolector cobra todos los bancos de golpe, o sea que deshace a propósito la regla de «cobrar es
ir al banco». No es un cambio de opinión: la comodidad **se gana**. El juego enseña la regla durante
las primeras horas y luego, en el anillo cinco, te deja comprar la excepción con un asedio.

Cuáles están enterradas no se guarda en ninguna columna: sale de `GAME_CACHE_BANDS`, vía
`terrain.buried_keys()`. Añadir una banda es lo único que hace falta para que algo salga del menú.

### El bug que hubo que matar primero

Con **un** hallazgo por banda, sortear una celda bastaba. Con varios y con bandas que se solapan, dos
pueden caer en la misma celda — y entonces uno de los dos **deja de existir en esa partida**.
Silencioso, y distinto en cada semilla: el peor bug posible de un mapa determinista. `terrain.cache_map`
reparte todo de una vez y empuja un hallazgo a la celda de al lado si la suya está ocupada, así que
el problema desaparece por construcción y las bandas ya pueden solaparse — que es lo que permitió
poner el recolector *al lado* del segundo chasis en vez de en el primer hueco de anillos que quedara.

### El jefe: dos cosas, y ninguna es la defensa

La ley de `plan_waves` es que **la cifra de la celda es la única medida de dificultad y es honesta**:
las castas reparten la misma bolsa de vida de otra forma. Eso descarta el reflejo obvio —doblarle la
defensa a una celda guardada— por dos razones: no crea un jefe, crea una celda tres anillos más
lejos; y podría dejar un chasis fuera de alcance, que es el fallo que la prueba de bandas vigila.

Así que un jefe cambia la **forma** y no el tamaño:

**1 · La Guardia.** Una guarnición nueva cuya tercera oleada lleva una **reina**: `health` 12 contra
el 1 del miliciano, así que por cómo `plan_waves` reparte los pesos se lleva el **70 %** de la oleada
en un cuerpo. Y como la bolsa es una proporción, la forma se conserva a cualquier escala — en el
anillo 5 sale una reina, en el 20 salen seis. Lenta (más que el bruto) como contrapeso, y con drenaje
4: colarse una reina no es perder terreno, es perder la celda. Verificado: la vida total de cada
oleada es idéntica a la de una celda normal, al decimal.

**2 · La Bóveda.** Una cuarta arena que **no entra en el sorteo**: se asigna. Tres brechas, y la roca
forra los corredores de dos en dos, así que el hueco más cercano al camino está a **3** y no a 2 —
que es lo que de verdad decide un tablero desde que el alcance es circular, porque la cuerda que un
círculo mete sobre un pasillo cae rapidísimo con la distancia.

```
  cobertura de los quince mejores huecos, con alcance 4
  Serpiente      215      ruta 36   1 brecha
  Pinzas         116      ruta 21   2 brechas
  Bóveda         111      ruta 21   3 brechas
  Desfiladero    105      ruta 13   1 brecha
```

### El muro que el banco de pruebas cazó

La primera Bóveda no tenía alcobas: todo a distancia 3 o más, `top15` = 88. Con `manage.py balance
--guarded`, la frontera de una celda guardada se quedaba **clavada en el anillo 9 durante los niveles
5 al 9** y luego saltaba siete de golpe. Cuatro niveles que el jugador paga y no nota, delante de un
jefe.

Seis alcobas a distancia 2 lo arreglan, y por la razón buena: son **pocas**, así que un ejército
pequeño encuentra dónde agarrarse y uno grande no puede aprovecharlas más de seis veces. Es la
estructura de la galería fina de La Serpiente — la primera decisión del tablero es quién se lleva las
buenas.

Después, la frontera sube sin mesetas y el jefe cuesta dos o tres anillos:

```
 nivel   normal   guardada        nivel   normal   guardada
     3        7          5           10       19         17
     4        9          7           12       21         21
     5       12         10           15       25         25
     8       14         13           20       31         31
```

Y ningún hallazgo queda inalcanzable — lo más caro es el zumbador, que pasa de nivel 5 a nivel 8:

```
  lo que hay      anillos   nivel con jefe   sin jefe
  cryo                3-5                3          2
  recolector          4-6                4          2
  grua                2-6                4          2
  mortero             6-8                5          4
  vigia              6-10                5          5
  zumbador          10-12                8          5
  grua              13-17               10         10
  rodillo           14-16               10         10
  vigia             16-19               12         10
  remachadora       19-21               12         12
```

### De paso: las castas se ven

`drawAttacker` pintaba a **todos** los bichos como milicia, con un comentario que decía «el tipo
llegará en el frame cuando exista la plantilla de mobs». La plantilla existía desde cinco castas
antes, y el padrón de la oleada ya mandaba `caste` por bicho: el cliente no lo leía. Al encender la
reina se encendieron las seis siluetas de golpe — saltadores, tanques y escupidores incluidos.

---

## 10. La escalera de los componentes

**La economía dejó de ser una cadena y pasó a ser una escalera.** Es el cambio más grande que ha
tenido este documento, así que empieza por lo que había:

> Un pozo regaba un huerto que alimentaba un banco.

Tres eslabones cuyo único final era dinero. El orden estaba forzado por el propio consumo, así que
siempre se construían los tres y siempre en el mismo orden: **cero decisiones**. Y a partir de ahí
el agua y la comida no volvían a significar nada — dos recursos, dos edificios y dos columnas del
HUD para decir «tienes un banco».

### La regla nueva

Cada chasis tiene **su componente y su fábrica** (`GAME_COMPONENT_LADDER`), y el taller de un chasis
consume el suyo **y los de todos los anteriores**:

| chasis | componente | fábrica | se abre |
| --- | --- | --- | --- |
| Trípode | piezas | Fábrica de piezas | de salida (es el chasis de aterrizaje) |
| Nevera | refrigerante | Planta de refrigerante | al desenterrar la Nevera |
| Oruga | explosivos | Fábrica de explosivos | al desenterrar la Oruga |
| Zumbador | ópticas | Taller óptico | al desenterrar el Zumbador |
| Rodillo | hidráulica | Planta hidráulica | al desenterrar el Rodillo |
| Remachadora | remaches | Forja de remaches | al desenterrar la Remachadora |

La electricidad se queda como estaba: la consume todo. Y el **banco** solo consume electricidad, que
es lo que deja la apertura en dos celdas — placa y banco— y el tutorial en dos conquistas.

Tres consecuencias, y las tres son el juego:

1. **Subir un taller es ampliar su fábrica.** El consumo sube 1,35 por serie y la producción de una
   fábrica 1,4 por nivel, así que la respuesta a «no me llega el refrigerante» es siempre una obra,
   nunca una espera. Es la decisión que se repite toda la partida: otro banco, o la fábrica que deja
   subir el taller.
2. **Una máquina profunda pide la cadena entera en pie.** Una Remachadora consume los seis
   componentes, así que tenerla no es una compra: es un estado de la colonia. Y como cada fábrica
   ocupa una celda, **la escalera se paga en terreno**, que es la moneda con la que se paga todo lo
   demás en este juego.
3. **La fábrica llega con su máquina.** Ofrecer la planta de refrigerante antes de encontrar la
   Nevera sería vender un edificio que no hace nada, y regalar media sorpresa del hallazgo. El
   catálogo las enseña con candado —«sin descubrir»— porque una lista que solo enseña lo que ya
   puedes hacer no cuenta el juego que queda por jugar.

### El pañol del módulo

Se aterriza con un Trípode montado, y el Trípode come piezas. Así que el módulo de aterrizaje trae
**veinte piezas a la hora** (`GAME_ORIGIN_PARTS`), el mismo papel que hace `GAME_ORIGIN_POWER` con
la electricidad: dan para el Trípode de serie 1, su serie 2 y su serie 3. La serie 4 ya pide una
fábrica, y ahí está la primera decisión de verdad de la partida.

Sin eso la colonia nacería en rojo y el último paso del tutorial —subir el taller— estaría cerrado
desde el primer segundo. Lo fija
`ComponentLadderTests.test_the_landing_colony_can_hold_its_own_tripod`.

### Lo que se borró

El pozo de hielo y el huerto salieron del catálogo con sus dos recursos. Las parcelas que tuvieran
uno se quedaron **vacías** al migrar: dejar una fila apuntando a un plano borrado es peor que una
parcela libre. Su arte —una torre de perforación con celosía y un invernadero abovedado, las dos
piezas mejores del mapa— sigue en el historial de git, que es donde tiene que estar el arte de un
edificio que ya no existe.

### Y las seis fábricas son una familia

Todo el arte de este juego sigue la regla de «silueta inconfundible». Las fábricas la rompen a
propósito: son **la misma nave** —cubierta en diente de sierra, chimenea, pila de producto en la
puerta— porque lo que hay que reconocer de un vistazo no es cuál de las seis es, es que **es una
fábrica**. Son el edificio que se repite. Lo que las distingue es el color del componente, que es el
mismo de la fila de recursos y de la chapa del oficio que lo consume: mirar la ciudad y mirar el HUD
contestan la misma pregunta con el mismo color. Ver `render/factories.js`.

---

## 11. Por qué nadie subía un banco

La sospecha llegó jugando: «siento que siempre tengo terreno de sobra y que subir de nivel cuesta
más que conquistar, así que nunca lo haré». Se midió, y no era una sensación:

```
  poner otro banco          700 monedas por 720/h de renta   →   0,97 monedas por renta
  subir uno a serie 2     1.440 monedas por 288/h más        →   5,0  monedas por renta
  ... y a serie 8                                            →  12,7  monedas por renta
  renta por unidad de luz, en TODOS los niveles              →  18,0  (idéntica)
```

Subir un productor era **estrictamente peor**: entre cinco y trece veces más caro por unidad de
renta y *exactamente* igual de eficiente. Lo único que un nivel ahorraba era una parcela — y una
parcela no cuesta dinero, conquistarla **paga**. Así que la respuesta correcta era siempre
extenderse, y media escalera de los productores era decoración.

La causa estaba en una línea de este documento que llevaba tiempo escrita al revés: «el consumo
crece con la salida, no con el precio», con el razonamiento de que si creciera más despacio, subir
sería estrictamente mejor que extenderse. El razonamiento olvidaba el precio. Con el coste
creciendo 1,6 y la salida 1,4, subir ya era peor por moneda; hacer además que la eficiencia no
mejorara lo dejaba sin ninguna ventaja.

### El arreglo: el nivel compra eficiencia

El consumo pasa a tener **su propia curva**, 1,25 (`upkeep_growth`), más despacio que la salida. Con
eso:

```
  diez bancos de serie 1    7.200/h de renta   400/h de luz   ~17 celdas (10 bancos + 7 placas)
  un banco de serie 8      36.191/h de renta   190/h de luz    ~2 celdas (1 banco + 1 placa)
```

La misma renta en **dos celdas en vez de diecisiete**, y bebiendo la mitad. Y el sumidero de dinero
no se toca: el precio sigue creciendo más deprisa que la salida, así que extenderse **sigue siendo lo
barato por moneda**. Ésa es la decisión, y ahora existe en los dos sentidos:

* **rico en dinero y pobre en frontera** → subir; ahorra celdas y caudal;
* **con frontera blanda delante** → extenderse; es más barato y encima el botín lo paga.

Lo fija `test_expanding_is_cheaper_in_coins_and_dearer_in_land`, que comprueba **las dos caras a
la vez**: si un día expandirse deja de ser lo barato en monedas, el sumidero desaparece; y si
subir deja de ser lo barato en celdas, volvemos a tener una sola respuesta correcta.

### Solo los productores

Un taller es **único** —no hay «poner otro»— así que su escalera no compite con nada y su consumo
creciente es justo lo que obliga a ampliar la fábrica de su componente. Los de apoyo tampoco la
llevan: no producen nada que comparar. `upkeep_growth` nulo quiere decir «como la producción», que
es lo que hacen todos los demás.

---

## 12. La auditoría del catálogo

La sospecha, otra vez jugando: «muchas están deprecadas (depuradora? Rodillo? Búnker?)». Se auditó
buscando en el código **quién lee cada número** de `support.py`, y el resultado fue más limpio de lo
que parecía y peor en un sitio concreto:

| edificio | quién lo lee | ¿vivo en el modo obra? |
| --- | --- | --- |
| Batería de sitio | `support.softened`, en `start_operation` | **sí** — ablanda la celda de una obra |
| Torre de vigía | `WATCHTOWER_SIGHT`, la niebla del cliente | **sí** |
| Grúa | `support.crews` | **sí** — cuadrillas |
| Almacén | `support.capacity_factor` | **sí** — silo de los bancos pegados |
| Depuradora | `support.upkeep_factor`, en `total_upkeep` | **sí** — consumo de los vecinos |
| Recolector | cobra la colonia entera | **sí** |
| Cochera | `support.garage_bonus` | **sí** — plazas |
| **Búnker** | `support.siege_control` | **no** — solo lo llama `start_siege` |
| **Arsenal** | `support.siege_funds_bonus` | **no** — solo `start_siege` |
| **Silo de cargas** | `MAGAZINE_BLAST`, `charges_used` | **no** — solo la explosión de una oleada |

Los tres últimos costaban entre 2.200 y 3.000 monedas, una celda y su caudal, y **no hacían
absolutamente nada**. Eso es peor que una regla escondida: es un botón que no está conectado.

No se borran, porque el tower defence vive detrás de `GAME_CONQUEST_MODE` y recuperarlo tiene que
ser cambiar una variable de entorno y no arqueología. Lo que se hace es **no ofrecerlos**: el
catálogo los esconde y la puerta de construir los rechaza mientras el modo sea `operations`
(`support.SIEGE_ONLY`). Con el asedio encendido vuelven, y hay una prueba de cada mitad — porque
una tienda que esconde algo y lo vende por la puerta de atrás es peor que la tienda de antes.

Y de paso, **el catálogo solo enseña lo que ya se puede construir**. Las fábricas de la escalera
salían con candado y la chapa «sin descubrir», con la idea de que el menú contara el juego que
queda por jugar. El sitio para eso no era éste: el mapa ya dibuja las máquinas enterradas y el
parque lleva el manifiesto del convoy —lo que falta, a cuántas celdas y en qué dirección—. Así que
el catálogo se queda con su trabajo, que es contestar «¿qué puedo levantar ahora?», y media lista
con candado es media lista que hay que saltarse cada vez.

El Rodillo, por cierto, no estaba deprecado: es el chasis de la **consolidación**, que aparece a
partir del anillo 13. Lo que pasaba es que su fase está lejos.


## 13. Que el dinero deje de sobrar

> «No sé si está balanceado el tema dinero, tengo la sensación de que creando unos cuantos bancos te
> sobrará dinero en la partida.»

Y sobra. Pero la causa no es que los bancos renten mucho: es que **no había nada que valiera la pena
comprar con lo que rentan**. Medido, con los números de la sección 8 tal y como estaban:

```
  poner otro banco         700 monedas por    720/h de renta  →  se paga en  0,97 h
  subir uno de 1 a 2     1.440 monedas por    288/h más       →  se paga en  5,00 h   ( 5,1x peor)
  subir uno de 5 a 6     9.437 monedas por  1.106/h más       →  se paga en  8,53 h   ( 8,8x peor)
  subir uno de 9 a 10   61.848 monedas por  4.250/h más       →  se paga en 14,55 h   (15,0x peor)
```

O sea: la escalera de los productores era una trampa **que además empeoraba con cada peldaño**. Un
jugador que hace esa cuenta una vez no vuelve a subir un productor nunca, y a partir de ahí el dinero
no tiene destino: se acumula. La sección 11 había arreglado la mitad —la eficiencia por caudal, que
es real pero se nota poco— y había dejado intacta la mitad que se nota: la renta por moneda.

### La forma del arreglo

Que el precio siga ganando a la salida, pero **por poco**, y bajar el escalón de entrada:

| | antes | ahora | por qué |
| --- | --- | --- | --- |
| producción | ×1,4 | ×1,75 | «que a cambio la ganancia de recursos sea superior» |
| precio | ×1,6 | ×1,8 | «que el coste de subir sea algo más exponencial» |
| consumo | ×1,18 | ×1,25 | un nivel sigue comprando eficiencia, pero no gratis |
| primer ascenso | — | ×0,55 | es el peldaño que se compara con «pon otro» |

La clave es la distancia entre las dos primeras: 1,8 contra 1,75 en vez de 1,6 contra 1,4. Con eso el
tiempo en que un nivel se paga a sí mismo se queda **plano de arriba abajo**:

```
  poner otro banco         700 monedas por    720/h de renta  →  se paga en 0,97 h
  subir uno de 1 a 2       900 monedas por    540/h más       →  se paga en 1,67 h  (1,7x)
  subir uno de 5 a 6     9.448 monedas por  5.065/h más       →  se paga en 1,87 h  (1,9x)
  subir uno de 9 a 10   99.180 monedas por 47.500/h más       →  se paga en 2,09 h  (2,1x)
```

Y las tres cosas que se pedían salen de esa tabla:

* **Expandirse sigue siendo lo barato.** Un edificio nuevo se paga en una hora y un nivel en dos. La
  celda no cuesta monedas —cuesta obra y terreno— así que conquistar sigue siendo el primer impulso,
  que es lo que mantiene el juego en el mapa y no en el panel.
* **Subir compensa.** Dos horas a cualquier altura, nunca una trampa. Y es lo único que crece sin
  pedir terreno, que es exactamente lo que importa cuando la frontera está a diez anillos.
* **El dinero no sobra.** El precio del siguiente nivel es siempre del orden de dos horas de la renta
  que ese nivel da, así que siempre hay dónde meterlo mientras quede escalera — y hay ocho
  productores con diez niveles cada uno, más los seis talleres con veinte.

### Lo que no se toca, y por qué

**Los talleres.** Un taller es único: su escalera no compite con «pon otro», así que el problema que
esto arregla no existe ahí. Su precio (×1,6) y su curva de potencia (`power_growth`, ×1,2) son otra
conversación, y la mide `manage.py balance` contra los anillos del sector.

**El precio de construir.** Sigue siendo plano —700 monedas un banco, hoy y en el anillo cuarenta— y
eso es deliberado: con la renta creciendo exponencial, un edificio nuevo se vuelve calderilla y lo
que limita expandirse pasa a ser el terreno y las cuadrillas. Es el freno que queremos, porque es el
que está en el mapa.

Lo fijan tres pruebas, y las tres miden la *forma* y no las cifras:
`test_the_price_outruns_the_output` (el precio gana, pero por poco),
`test_expanding_is_cheaper_in_coins_and_dearer_in_land` (las dos caras, con el hueco estrecho a
propósito) y `test_conquering_is_still_the_cheap_way_to_produce_more` (el doble, no cinco veces).

## 14. La escalera, escrita

> «Cuando selecciono un edificio (que se muestra la vista parcela y para subir de nivel y eso),
> quiero que abajo se pinte una tabla con nivel, coste y producción.»

Toda la sección 13 —el precio que crece más deprisa que la renta, el punto donde subir deja de pagar—
estaba en el juego y **no estaba en la pantalla**. El panel decía dos filas: lo que el edificio hace
hoy y lo que haría en el nivel siguiente. Con eso se contesta «¿doy el paso?», que es la decisión de
un paso, y no se puede ni plantear la que de verdad da forma a una colonia: **¿hasta dónde subo
esto?** Para eso hay que ver el precio del nivel 8 desde el nivel 3.

Tres columnas —nivel, cuesta, produce— y las veinte filas de un taller entran en los 348 px del
panel. Tres marcas: los niveles pagados atenuados (son historia, pero la forma de la curva solo se ve
completa), el de ahora con un galón, y el siguiente con su precio en color, en ámbar si no llega.

### Las dos decisiones de dónde vive el dato

**Se calcula en el servidor** aunque la pantalla tiene las curvas a mano y elevarlas en JS habría
sido más corto: la tabla y el botón de subir tienen que decir el mismo precio, y la única forma de
garantizarlo es que salgan de la misma función (`cost_at`). Una tabla que promete 12.400 y un botón
que cobra 13.100 es peor que no tener tabla. Lo fija
`LevelTableTests.test_the_row_says_what_the_upgrade_charges`, que cruza la fila con lo que la cuenta
pierde al subir de verdad.

**Y llega por su propia puerta** (`blueprints/ladders/`), no con el catálogo de construir, porque el
catálogo **esconde justo los edificios con la escalera más larga**: los talleres no se compran, se
encuentran, y son los que llegan al nivel 20 — igual que la grúa, la vigía y el recolector, que están
enterrados. Leyéndola de ahí, media docena de edificios se habrían quedado sin tabla. Es dato de
referencia —no depende de la partida— así que se pide una vez al arrancar.

### La tercera columna dice el juego que se está jugando

En un taller no hay caudal, y el daño tampoco es la cifra: **en el modo obra un autómata no dispara,
cava**. La columna es lo que rinde por segundo, la misma que dice la tarjeta de encima, y sale de la
misma función (`operations.workYield`, que se extrajo del panel para eso). El daño solo aparece en el
modo asedio, donde significa algo. De paso, eso arregló que las tablas del Zumbador y de la Nevera
salieran con veinte ceros: un autómata de apoyo no tiene daño ninguno.

### Y lo que la tabla enseñó de inmediato

Un taller, escrito de arriba abajo, dice esto: de la serie 1 a la 20 el precio se multiplica por 390
y lo que rinde su autómata, por 8,6 —porque el precio es geométrico (×1,35) y el rendimiento es
**lineal** (+0,4 por serie)—. Es la conversación que la sección 13 dejó abierta a propósito para los
talleres, y ahora está a la vista del jugador antes de gastar. Queda anotada aquí, sin tocar nada:
medir la escalera del taller contra los anillos es lo que hace `manage.py balance`.

## 15. El reloj de una partida, y el tamaño del mapa

> «Un test (que sea orientativo) que permita saber cuánto le llevaría a un jugador que está conectado
> todo el rato y tomando decisiones racionales en asumir cada hito… quizás podemos mantener los
> parámetros de tiempo constantes calibrando conjuntamente grandaria del mapa con dificultad por
> celdas.»

`runway.py` juega una partida entera en **0,24 segundos**. No es una partida: es un modelo con
anillos en vez de celdas —de cada anillo se sabe cuántas celdas tiene, qué trabajo pide su celda
mediana y qué botín paga, porque las tres cosas salen de las coordenadas— y un jugador que siempre
hace la mejor compra. El jugador simulado **sigue el consejo del panel de la brigada**, que es lo que
hace esto honesto: si el panel recomendara otra cosa que la que el simulador juega, uno de los dos
estaría mal.

`manage.py runway` lo enseña anillo a anillo; `manage.py runway --grid` saca la rejilla.

### Lo que dice del sector de hoy

| hito | horas de juego continuo |
|---|---|
| Anillo 1 | 0,2 h |
| Los seis chasis en la mano | **6,6 h** |
| Anillo 20 | 12 h |
| **El mapa entero (radio 50)** | **12.205 h** |
| …de las cuales, los últimos 5 anillos | 8.637 h (**71 %**) |

Dos lecturas, y las dos importan:

1. **La caja de herramientas entera cabe en un día.** A las 6,6 h están los seis chasis, y con ellos
   las seis fases. El juego se «aprende» rapidísimo.
2. **El mapa es mucho más grande que el juego.** Doce mil horas son quinientos ocho días sin dormir,
   y el 71 % está en los cinco últimos anillos. La causa no es el tamaño solo: **la brigada tiene
   techo y la defensa no**. Seis talleres × (1 + ocho cocheras × cinco niveles) son 246 plazas, y a
   partir de cierto anillo ninguna colonia posible acaba una celda en un rato razonable.

### La rejilla: tamaño contra dificultad

Horas para completar el mapa, con la defensa creciendo a ×g por anillo:

| radio | celdas | ×1,15 | ×1,25 (hoy) | ×1,35 | ×1,45 |
|---|---|---|---|---|---|
| 15 | 961 | 5 | 6 | 9 | 14 |
| 20 | 1.681 | 7 | 12 | 26 | **74** |
| 25 | 2.601 | 10 | 27 | 116 | 527 |
| 30 | 3.721 | 16 | **86** | 606 | 4.078 |
| 50 | 10.201 | 303 | **12.205** | 418.697 | 11,7 M |

Y el hallazgo que hace posible la calibración: **la apertura no se mueve**. En el anillo 5 la
exponencial todavía no ha empezado, así que empinar la curva de ×1,15 a ×1,45 deja el arranque
exactamente igual (1,9 h contra 1,7 h) y sólo mueve el final. Lo único que se retrasa es el último
chasis (de 4,9 h a 17,7 h), que es un efecto deseable: el convoy tarda más en completarse.

### El suelo del tamaño: 20

Por debajo del radio 20 el mapa **se come sus propias mecánicas**. Las fases aparecen por anillo
—apuntalado en el 17, prospección en el 10, consolidación en el 13— y las bandas de hallazgos llegan
al 19. Un sector de radio 15 nunca pide apuntalado, así que la Remachadora que desentierras no sirve
para nada. Radio 20 es el mínimo que conserva las seis fases y el convoy entero.

### Lo que se hizo: radio 20 y defensa a ×1,45

**73,9 horas para el mapa entero**, medidas. Es la combinación que contesta a «volver a la esencia de
un mapa mucho más pequeño y celdas mucho más difíciles de conquistar»: un sector de 1.681 celdas —una
sexta parte del anterior— con celdas cuatro veces más caras al final, una partida que **se puede
terminar**, y una apertura idéntica. La sensación de terraformar sale de que cada celda cueste, no de
que haya diez mil.

El arco que queda, anillo a anillo:

| tramo | horas | qué pasa ahí |
|---|---|---|
| Anillos 1–10 | 4,7 h | la apertura y el convoy: cinco de los seis chasis |
| Anillos 11–15 | 9,2 h más | el juego medio; la brigada crece hasta 205 plazas |
| Anillos 16–20 | **60 h** | el juego tardío: de 1,8 min por celda a 8 min |

### Los tres números que se movieron con él

Un cambio de escala del mapa arrastra todo lo que está indexado por anillo, y hubo que mover tres
cosas —dos a mano y una porque una prueba se puso roja:

* **`arena.TIER_RING`: 8 → 4.** Los tramos de la arena tienen que repartirse por el mapa que hay. Con
  8 anillos por tramo y un sector de 20, sólo tres de los seis tramos eran alcanzables: la mitad de la
  escalada de la arena, inaccesible sin que nada lo dijera.
* **`support.BATTERY_CEILING`: 0,20 → 0,31.** El techo de la batería es «un anillo exacto», y un
  anillo dejó de ser el 20 % al empinar la curva: `1/1,45 = 0,69`. Lo cazó
  `test_a_battery_softens_its_target_by_exactly_one_ring`, que existe justo para eso.
* **El tope de la ventana del mapa**, que tenía un 50 escrito a mano donde debía leer el radio del
  sector.

Y tres que **no** hicieron falta, porque ya cabían: las bandas del convoy (llegan al 19), los anillos
de las seis fases (la última aparece en el 17) y las guarniciones del asedio (la última en el 14).
Que encajen no es suerte: es la señal de que el contenido del juego siempre estuvo en los primeros
veinte anillos y los otros treinta eran mapa vacío.

### Las alternativas que quedaron sobre la mesa

**Radio 25 a ×1,35** son 116 h (partida larga, celdas duras) y **radio 30 a ×1,25** son 86 h (el mapa
grande recortado, con la dificultad de antes intacta). Las dos se pueden probar sin tocar código:
`manage.py runway --radius 25 --growth 1.35`.
