# El autómata humanoide, La Fragua y la arena

> **Retirado el 23/12/2026.** El autómata humanoide, La Fragua y la arena ya no están en el juego
> (ver `diseno.md` §2.3). Las celdas que se peleaban se conquistan con obra, y lo que escondían se
> entrega al terminarla. Este documento se queda como historia.

> «Los autómatas deberán ser personajes queridos por el usuario. Hasta ahora hemos tenido máquinas de
> terreno, ahora debemos tener robots humanoides, que deben tener su propio taller (de 2×2) y dentro
> de él podremos customizar el robot.»

Esto es la primera parte del juego **que se juega**. Todo lo demás —la colonia, las obras, la
economía— se decide y se espera; aquí se mueve un personaje con WASD contra una oleada de bichos, y
lo que decide si se gana son cuatro compras y dónde te pones.

## Índice

- [1. Por qué hacía falta](#1-por-qué-hacía-falta)
- [2. El autómata: cuatro piezas y un nombre](#2-el-autómata-cuatro-piezas-y-un-nombre)
- [3. La Fragua: el primer edificio de 2×2](#3-la-fragua-el-primer-edificio-de-2x2)
- [4. Qué celdas se pelean](#4-qué-celdas-se-pelean)
- [5. La arena](#5-la-arena)
- [6. La dificultad, medida](#6-la-dificultad-medida)
- [7. Quién simula, y qué garantiza el servidor](#7-quién-simula-y-qué-garantiza-el-servidor)
- [8. Lo que está previsto y no está hecho](#8-lo-que-está-previsto-y-no-está-hecho)

---

## 1. Por qué hacía falta

El diagnóstico era del propio jugador y era exacto: **sobran celdas**, el nivel no servía para nada,
y el único verbo del juego era esperar. La economía ya tenía dos decisiones buenas —expandirse contra
subir, y qué fábrica toca ahora— pero las dos se resuelven con una pulsación y un reloj.

Y había una asimetría que dolía: las seis máquinas de terreno son *equipo*. No tienen nombre, se
mandan a una obra y vuelven; son intercambiables **a propósito**, porque lo que se decide con ellas es
a qué frente van. Nadie puede querer a una de ellas, y eso es correcto.

Así que el personaje es otra cosa: **uno solo**, humanoide, con nombre, con nivel, y con cuatro piezas
que se ven. Las máquinas cavan; el autómata pelea.

## 2. El autómata: cuatro piezas y un nombre

Cuatro ejes, uno por pieza, y son cuatro para que la decisión exista: con dos, la respuesta óptima se
calcula la primera vez y no se vuelve a pensar.

| pieza | qué da | qué se siente |
| --- | --- | --- |
| **cabeza** | salud (`60 + 22·nivel`) | aguantas más antes de tener que retirarte |
| **coraza** | defensa (`3,5 %` por nivel, tope 42 %) | los golpes pequeños dejan de contar |
| **manos** | daño (`6 + 3·nivel`) | cada bicho muere en menos golpes, o sea que llegan menos a la vez |
| **piernas** | velocidad (`2,6 + 0,22·nivel`) y **correr** desde el nivel 3 | te desengachas y reagrupas |

Diez niveles cada una, precio `base · 1,55^(nivel−1)` con una base distinta por pieza (cabeza 900,
manos 800, coraza 700, piernas 600) para que **el orden en el que se suben sea una decisión** y no una
fila. Se pagan **solo con monedas**: en este juego los componentes son caudal —se producen y se
consumen a la vez, no hay nada almacenado que gastar— así que lo único que se puede cobrar es dinero.
Y encaja con lo que hacía falta: el excedente de monedas ya tenía dónde caer en la escalera de los
productores, y ahora tiene dónde caer en algo que se juega.

**El nivel sube peleando**, no comprando: las piezas son dinero y el nivel es historia. Da un empujón
pequeño a todo (`+4 %` por nivel a salud y daño) y es donde encaja lo que venga después —mañas,
tramos de pieza bloqueados, una segunda unidad— sin inventar otra moneda.

**Y el dibujo cambia con las piezas**, que es la mitad del asunto. `render/robot.js` tiene tres tramos
visibles por pieza: la coraza pone hombreras y luego faldón, las manos ponen nudillos y luego púas, la
cabeza pone antena y luego tres ojos y cresta, las piernas abren las toberas con las que corre. Tres
tramos y no diez, porque a este tamaño diez estados de una hombrera son diez veces el mismo dibujo.
La hoja de contacto para juzgarlo es `robotcheck.html`.

## 3. La Fragua: el primer edificio de 2×2

    coste 3.200 · obra 240 s · una por colonia · 2×2 casillas · consume 60/h de luz

Pulsar el edificio **es** entrar: lo que sale en el panel es el autómata con sus piezas y su nombre, no
una ficha de edificio. En un mapa donde pulsar un banco lo cobra y pulsar una obra la abre, pulsar la
casa de tu personaje tiene que enseñártelo.

La huella de 2×2 **no se implementó con cuatro edificios**. La esquina de arriba a la izquierda lleva
el plano y las otras tres quedan *cubiertas*: sin plano, apuntando a la primera con
`Parcel.attached_to` — la misma columna que ata una cochera a su taller. Con eso salieron gratis tres
cosas que ya estaban escritas: la mudanza en bloque (mudar La Fragua mueve su cuadrado), la ocupación
del suelo (`Parcel.covered`: ahí no se puede construir aunque la celda parezca vacía) y el borrado.

Y el autómata **sale de ella**, no existe desde el aterrizaje: lo crea el servidor cuando encuentra
una Fragua en pie sin autómata (`views._raise_robot`, convergente como el aterrizaje). Un robot que
existiera en la base de datos pero no se pudiera ver ni tocar sería un dato, no un personaje.

## 4. Qué celdas se pelean

Dos clases, y las dos salen del hash del mapa como todo lo demás:

* **Los hallazgos.** Las celdas que esconden una pieza del convoy —un chasis, una grúa, una vigía— y
  que ya se dibujaban con la máquina asomando de su duna (`GAME_CACHE_BANDS`).
* **Los cofres.** Una de cada `GAME_CHEST_ODDS` celdas (14), nunca en el anillo 1 ni encima de un
  hallazgo. Son lo que hace que la arena sea **un sitio al que ir**: siempre hay una pelea a mano sin
  gastar un hallazgo. Llevan su propia caja medio enterrada con el precinto encendido
  (`render/chest.js`).

Y las dos **dejan de poder tomarse con una obra**: `start_operation` las rechaza y manda a la arena.
Es la regla que impide que lo único que hay que jugar se pueda esperar. El resto del mapa se sigue
tomando con la brigada, que es lo que mantiene el juego en dos escalas — una colonia que crece sola y
un personaje que va a por lo que vale la pena.

## 5. La arena

Un rectángulo de 26×15 casillas, cercado con las estacas de una obra, con el nido en el centro. WASD
para moverse, Mayús para correr **si las piernas dan para eso**, y las oleadas entran repartidas por
el perímetro (si entraran por el mismo sitio, la pelea sería una fila india y el movimiento no
decidiría nada).

**Golpear es automático**, y es la decisión de diseño más importante de la pantalla: con un botón de
golpear, la respuesta óptima es machacarlo siempre y el juego pasa de las manos del jugador a su dedo.
Lo que la arena pregunta es *dónde te pones* — si dejas que te rodeen, si te desengachas para que se
agrupen, si aguantas un mordisco para llegar al que está a punto de caer. Todo eso es movimiento, y de
eso van las cuatro piezas. El mandoble es **de barrido** (coge hasta tres): sin eso, un corro de seis
es matemáticamente imposible y la única jugada es huir en círculos.

Los bichos son los de siempre —las castas de `render/fighters.js`, que la arena no estrena ni uno— y
aparecen por tramo: guerrero y saltador desde el 1, blindado desde el 2, escupidor desde el 3, tanque
desde el 4.

El bucle va a **paso fijo de 1/60 con acumulador** y el dibujo aparte, así que la pelea se siente igual
a 144 Hz que a 30, y una pestaña en segundo plano no teletransporta a nadie (el salto se recorta a 100
ms). El estado vivo va en un `ref`: sesenta renders de React por segundo con un HUD es la forma más
rápida de que un juego de acción vaya a tirones.

## 6. La dificultad, medida

El tramo sale del anillo: `1 + anillo / 8`, con tope 6. Cerca de casa, fácil; lejos, no. Es la única
regla de escalada que hay hoy y apretarla es cambiar una constante (`arena.TIER_RING`).

Y se puede **medir sin jugar**: el arnés adelanta la pelea con `warm` y publica el desenlace en
`data-fight`, así que una captura sin cabeza da la tabla entera. Esto es con el autómata **quieto**, o
sea el suelo de la dificultad — un jugador que se mueva lo hace mejor:

| piezas | tramo 1 | tramo 2 | tramo 3 |
| --- | --- | --- | --- |
| **1** (de fábrica) | gana, 58 % de vida | pierde | pierde |
| **3** | gana, 97 % | gana, 38 % | pierde |
| **6** | gana, 100 % | gana, 96 % | gana, 90 % |

Se lee bien: el tramo 1 es la pelea que enseña el bucle y se gana recién salido de la caja; el 2 pide
dos o tres compras o jugar bien; el 3 pide inversión de verdad. Y las peleas duran entre 18 y 35
segundos, que es la longitud que se quería.

Reproducirlo:

```
for p in 1 3 6; do for t in 1 2 3; do
  google-chrome --headless=new --virtual-time-budget=6000 \
    --dump-dom "http://localhost:5174/mapcheck.html?pelea&piezas=$p&tramo=$t&t=120" \
    | grep -o 'data-fight="[^"]*"'
done; done
```

## 7. Quién simula, y qué garantiza el servidor

Todo el juego es autoritativo en el servidor —el reloj, las obras, la economía— y **esto no puede
serlo**: es acción en tiempo real con WASD, y validarla exigiría mandar la entrada sesenta veces por
segundo y simularla dos veces. Así que la pelea se juega en el cliente y el servidor conserva lo que
importa:

* `arena/open/` decide **qué está en juego**: las oleadas (deterministas, del hash de la celda: se
  puede perder, mejorar una pieza y volver a la misma pelea), el autómata con sus cifras, y el premio.
* `arena/settle/` decide **qué pasa después**: comprueba que la celda era una arena y estaba libre, y
  aplica el premio que ya estaba puesto. La celda pasa por `_take_cell`, que es el camino compartido
  con la obra — ganar una celda paga lo mismo se gane como se gane, hallazgo incluido — y encima paga
  el cofre (`botín × 2 × tramo` y experiencia para el autómata).

Un jugador que quiera hacerse trampas con el resultado puede: este juego es de un jugador y no hay
nadie a quien engañar salvo a sí mismo. Lo que **no** puede es cobrar un premio que la celda no tenía.

Perder no cuesta nada más que el rato, y es a propósito mientras la curva esté sin calibrar: el
castigo natural es que la celda sigue ahí sin tomar.

## 8. Lo que está previsto y no está hecho

* **Varios autómatas.** El modelo ya es una tabla propia (`Robot`), así que son dos cambios: quitar el
  `OneToOne` y que La Fragua reparta plazas — la misma forma que ya tienen los talleres y sus
  cocheras. Hoy hay uno, como se pidió.
* **La curva de verdad.** `TIER_RING`, `WAVE_HEALTH` y `WAVE_DAMAGE` son tres constantes y la tabla de
  arriba se vuelve a medir en un minuto. No hay ni una cifra de dificultad guardada en la base de
  datos.
* **Que perder cueste.** Una reparación de N minutos en La Fragua es el sitio obvio, y encaja con el
  reloj que el resto del juego ya usa.
* **Mañas por nivel.** El nivel del autómata hoy solo empuja un 4 % por nivel. Es el hueco donde
  entra un RPG de verdad: elegir una maña cada tres niveles, y que dos partidas tengan dos autómatas
  distintos no solo por lo que llevan puesto sino por lo que han aprendido.
