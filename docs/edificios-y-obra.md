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

**Regla 4 · Toda ayuda consume caudal.** Energía, agua o comida por hora. Es lo que la convierte en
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
la ciudad importe por primera vez —hoy da igual dónde pongas un pozo—. Además es la única forma de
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
- **Mercado.** Ya tiene su epitafio al final de `views.py`. La comida es caudal; no hay existencias
  que vender.
- **Enfriar la cuota de conquista con un tiempo de espera tras perder.** Sin azar, reintentar *con
  otra colocación* es el juego; cobrarle una espera es cobrarle por pensar. El coste de fallar ya
  existe y es el correcto: los minutos que has estado mirando.

---

## 5. El tiempo de obra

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
10. **En el mundo no hay barras de progreso.** El mapa dibuja **obra** —andamio, y el edificio como
    una silueta pálida que se va llenando—; el número («listo en 1 h 12 m») vive en el panel. Es la
    ley de que dentro del mapa no hay texto.

### 5.3 La tabla

Tiempos planos por edificio, porque los edificios de recursos no suben de nivel.

| edificio | tiempo | por qué |
| --- | --- | --- |
| Placa solar | 1 min | la primera cosa que construye cualquiera; tiene que ser inmediata |
| Pozo | 5 min | dentro de la primera sesión, sin pensar |
| Huerto | 15 min | el primer «voy a hacer otra cosa mientras» |
| Almacén | 45 min | |
| Banco | 60 min | el objetivo del arranque: se pone y se vuelve |
| Grúa | 2 h | |
| Arsenal | 3 h | |
| Búnker | 3 h | |
| Depuradora | 3 h | |
| Torre de vigía | 4 h | |
| Silo de cargas | 5 h | |
| Batería de sitio | 6 h | la inversión más grande del mapa |
| **Taller, subir un nivel** | **8 min × 1,22^(nivel−1)** | ver abajo |

### 5.4 Los talleres, y por qué su curva es más suave que su precio

`8 min × 1,22^(n−1)`: nivel 2 unos 10 minutos, nivel 5 unos 18, nivel 10 unos 48, nivel 15 unas 2 h,
nivel 20 unas 6 h. Del 1 al 20, unas **32 horas de obra** por chasis.

Lo interesante es la comparación con el dinero. El coste sube 1,35 por nivel y el tiempo 1,22, así
que las dos curvas se reparten la partida sin pisarse:

- **Al principio manda el reloj.** El dinero para el nivel 3 lo tienes antes de que la cuadrilla se
  libere. Lo que te falta es tiempo.
- **Al final manda el dinero.** 1,35 se despega de cualquier ingreso que puedas montar, así que las
  seis horas del nivel 20 son lo de menos: el problema es juntar la cifra.

Eso es exactamente lo que el diseño quiere —«el grindeo de dinero que el diseño quiere que duela»—
y significa que el tiempo de obra no duplica un freno que ya existía: cubre el tramo que el dinero
no frenaba.

### 5.5 Las primeras tres horas

Con una cuadrilla, y suponiendo que el jugador entra, juega y se va:

| momento | qué pasa |
| --- | --- |
| 0:00 | Trípode dentro del muro, subvención corriendo. Se asedia una celda del anillo 1 y se gana: primer botín. |
| 0:01 | Placa solar (1 min). Mientras cura, se asedia otra celda. |
| 0:06 | Pozo listo. Ya hay margen para un huerto. |
| 0:21 | Huerto listo. Con eso hay caudal para sostener el primer banco. |
| 0:21 | **Se lanza el banco (60 min).** La cuadrilla queda ocupada una hora: es la primera vez que el juego dice «vete a hacer algo». Y lo que hay que hacer es asediar. |
| 1:21 | Banco en marcha. Se recolecta a mano, en su celda. Con lo del banco y los botines, primer nivel de taller. |
| 1:30 | **Subir el Trípode a 2 (10 min).** Segunda vez que la cuadrilla decide: taller o segundo banco. |
| 3:00 | Dos bancos o un taller de nivel 3, cuatro o cinco celdas conquistadas, y la sensación correcta: la frontera se ha puesto cara y hay que volver mañana. |

La primera sesión termina **con algo cociéndose**, que es el único requisito real de un juego con
reloj.

### 5.6 Dos riesgos, y qué hacer si aparecen

**«Tengo veinte celdas vacías y una cuadrilla».** El atasco. Los frenos ya están puestos —los
edificios baratos tardan minutos, las grúas se pueden comprar— pero si en la medición sale que el
jugador acumula solares pendientes durante horas, la palanca correcta **no** es acelerar la
cuadrilla: es que los edificios triviales (solar, pozo) no la ocupen. Un solar de un minuto no está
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
