# Cerraduras y llaves: por qué conquistar era un paseo

> **Estado: implementado.** Los tres rasgos, las tres guarniciones que los traen, las bandas de
> hallazgo movidas y la tarjeta de la guarnición en el informe están en el juego, medidos con
> `manage.py balance` y cubiertos por `TraitTests`.
>
> Dónde vive cada cosa:
>
> | qué | dónde |
> | --- | --- |
> | los rasgos y sus números | `siege.py` — `VEIL`, `PLATE`, `BROOD` |
> | dónde se aplican | `siege._bite`, `siege._apply_spotters`, `siege._brood_of` |
> | las castas que los llevan | `siege.CASTES` — `velado`, `acorazado`, `nodriza` |
> | las guarniciones | `siege.ROSTERS` — El Velo, La Coraza, La Prole |
> | las llaves, enterradas antes | `settings.GAME_CACHE_BANDS` |
> | el aviso antes de entrar | `serializers.serialize_briefing` → `roster`, `BattlePanel.Garrison` |
> | el arte de las tres castas | `render/fighters.js` — `veil`, `brood`, y el gris del acorazado |
> | las pruebas | `TraitTests`, y el listón de `DifficultyTests` |

---

## 0. El diagnóstico, y está medido

«El juego es demasiado simple, parece un paseo desbloquear celdas.» La tabla de `manage.py balance`
dice por qué, y no es la dificultad:

```
  nivel del taller     hasta el anillo
        1                     4
        5                    12
       10                    19
       20                    31
```

Y al lado, dos hechos del contenido:

* **Las guarniciones se acababan en el anillo 9.** Horda, Enjambre, Falange, Zapa y Ariete, y la
  última entra en el 9. A partir de ahí, hasta el borde del mundo en el 50, no aparece nada nuevo.
* **Ninguna celda pedía nada que no fuera un Trípode.** Los otros cinco chasis —Nevera, Oruga,
  Zumbador, Rodillo, Remachadora— no abrían ni una celda que el Trípode no abriera, y como el daño
  de sobra no vale nada (ver el bloque largo de `balance.py`), tampoco sumaban gran cosa. Seis
  chasis, uno en uso.

Junta las dos cosas y sale el paseo: **el bucle entero era subir un taller y pulsar.** Con un solo
taller de nivel 5 —que llega en unas horas— ya se puede empujar hasta el anillo 12, y por el camino
no hay una sola pregunta que no se contesta con «más daño».

El error de diseño no era que las celdas fueran fáciles. Era que **todas eran la misma celda.**

---

## 1. La idea: cerraduras, no cuestas

Las cinco castas de siempre son tres multiplicadores cada una —vida, velocidad, drenaje— y con eso
se puede castigar una costumbre del jugador: el corredor castiga la cobertura fina, el bruto la
cobertura escasa, el zapador las fugas. Lo que no se puede hacer con un multiplicador es **pedir una
herramienta**.

Un rasgo sí. Es la mecánica que sostiene un tower defence entero —el globo de plomo pide explosivos,
el camuflado pide detección— y aquí lo llamativo es que **las llaves ya existían todas**: seis roles
implementados, con arte, escalera y pruebas, y ninguna cerradura que abrir.

Tres reglas gobiernan los rasgos, y las tres están para que no se conviertan en un muro:

1. **Ninguno hace invulnerable a nada.** Los tres son proporciones —parte del daño, parte de la
   vida— así que una celda con rasgo se puede tomar sin la llave a cambio de empujar más tarde. La
   llave lo ahorra, no lo sustituye. Lo comprueba `TraitTests.test_no_trait_is_a_wall`.
2. **Ninguno trae vida de más.** La ley de `plan_waves` sigue en pie: la defensa de la celda **es**
   la vida que viene, y un rasgo solo cambia cómo se reparte y cómo se le pega. El número del
   informe no miente.
3. **Cada uno tiene más de una respuesta.** Un rasgo con una sola llave es un peaje: con una máquina
   de cada por partida, si no la has encontrado el juego se para. Con dos o tres, es una decisión.

---

## 2. Los tres rasgos

| rasgo | qué hace | llaves |
| --- | --- | --- |
| **El velo** (`velado`) | un disparo que no venga señalado le hace el **35 %** | un **Zumbador** en el tablero lo destapa entero; el **Mortero**, el **Rodillo** y las cargas no apuntan, así que le pegan enteras |
| **La coraza** (`acorazado`) | las placas se comen el **40 %** de cada disparo directo | **Mortero**, **Rodillo** y cargas: una onda no la para una placa |
| **La prole** (`nodriza`) | al morir se abre en **dos crías** con un 30 % de su vida cada una, donde caiga | matarla **lejos** del objetivo, y cualquier cosa que pegue a varios a la vez |

Y las tres guarniciones que las traen, con su anillo de entrada: **El Velo en el 10, La Coraza en el
12, La Prole en el 14.** Antes de eso, el juego es el que era.

Cada casta se lee sin abrir nada, que es la regla de `render/fighters.js`: el acechador va
**desvaído** —quitina del color del polvo y un velo de regolito encima—, el acorazado va
**mineralizado** —gris frío, el único bicho no cálido del planeta— y la nodriza lleva **las crías a
la vista** en el abdomen. Es la primera vez que este fichero no usa el tamaño como señal principal,
y es a propósito: lo que hay que leer de éstas no es cuánto aguantan, es qué hace falta para
matarlas, y eso no es una cantidad.

---

## 3. Lo que se descartó: el velo como recorte de alcance

La primera versión del velo era la bonita: *«a un velado no se le puede apuntar de lejos — solo
desde el 45 % del alcance»*. Encaja con la ley del asedio —el alcance es todo el juego— y se
descartó a la primera medición.

Tiene un **acantilado**. Una máquina plantada a dos casillas del camino no llega a 1,35, así que no
puede tocar a un velado *nunca*; y un bicho que no se puede matar drena la cabeza de puente hasta
que acaba la oleada. El banco de pruebas lo dijo en una línea — misma celda, mismo nivel, forzando
cada guarnición:

```
 nivel/anillo   horda  enjambre  falange   zapa  ariete    velo  coraza  prole
          5/9   100.0     100.0    100.0  100.0   100.0     0.0   100.0  100.0
         5/12   100.0     100.0    100.0  100.0   100.0     0.0    88.3   97.0
        10/16   100.0     100.0    100.0  100.0   100.0     0.0   100.0  100.0
```

Cero contra cien: no es una celda más difícil, es una celda de otro juego. Y de regalo la curva se
volvía **no monótona** — el nivel 12 perdía celdas que el 11 ganaba, porque con un poco más de
alcance la colocación óptima caía medio paso más lejos del camino y dejaba de ver a nadie.

Un impuesto al daño no tiene acantilado: escala solo, se puede pagar con niveles cuando falta la
llave, y la llave sigue valiendo exactamente lo mismo.

---

## 4. El destape es de tablero, no de radio

Segunda versión descartada, y por lo mismo: medir antes de creérselo.

El Zumbador ya presta alcance **por radio** —lo que cae dentro de su círculo dispara una casilla más
lejos— así que lo natural era destapar igual: ve a los velados quien esté dentro del círculo. Medido,
**la llave empeoraba la cerradura**:

```
  El Velo, anillo 12, nivel 8:   tiradores 91.0   →   cambiando uno por el Zumbador 0.0
```

La razón es la colocación. Un plantel competente **se reparte a lo largo del camino** (ver
`balance.competent_spots`), porque apilar fuego contra una horda es el error del jugador nuevo. Así
que un explorador de radio 3 cubre a una de las tres máquinas, y a cambio se ha gastado un tercio
del fuego.

La regla que funciona es además la que se explica en una línea: **un Zumbador en el tablero destapa
la oleada entera.** Es lo que hace un explorador —decir dónde están— y eso no tiene radio. El radio
sigue siendo del alcance que presta, que es otra cosa y sigue igual.

---

## 5. Las plazas son de cada taller: la llave no cuesta un Trípode

Esto es lo que hace que el sistema funcione, y estuvo a punto de tumbarlo por un error de medición
propio: **las plazas son por taller**, así que llevar el Zumbador no le quita un hueco al Trípode.
Suma una máquina al tablero y solo cuesta presupuesto de asedio.

Con eso, la comparación honesta son tres columnas: el plantel de siempre, el plantel con **una
máquina más del mismo tipo** y el plantel con **la llave**. Es la única forma de separar «ayuda
porque es la llave» de «ayuda porque es un cuerpo más»:

```
 guarnición  anillo  nivel   tiradores   +1 tirador   +1 Zumbador
       velo      12      5         0.0          0.0         100.0
       velo      12      8        91.0        100.0         100.0
       velo      14      5         0.0         94.0         100.0
     coraza      12      5         0.0        100.0           0.0
     coraza      16      8        76.6        100.0         100.0
      prole      14      5         0.0         91.0           0.0
```

Las dos filas que cuentan la historia son la primera y la cuarta:

* **El Velo del anillo 12 al nivel 5** no se abre con otro tirador (0,0) y se abre entera con el
  Zumbador (100). La llave hace algo que el cuerpo no hace.
* **La Coraza del anillo 12 al nivel 5** es lo contrario: se abre con otro tirador (100) y **no** con
  el Zumbador (0). El explorador no es la llave de las placas, y el banco de pruebas lo dice sin que
  haya que confiar en nadie.

---

## 5bis. Y luego las cerraduras dejaron de ser tres

Lo de arriba se escribió cuando las llaves eran **tres rasgos** en tres guarniciones de ocho. Con el
cambio al modelo de la obra —ver `docs/la-brigada.md`— pasaron a ser **una por guarnición**: cada
nido pide un chasis para poder vaciarse, y los rasgos siguen bloqueando su fase encima de eso.

La razón del cambio es del modelo nuevo y no de este: un asedio se podía perder, así que había celdas
imposibles y eso era la frontera. Una obra solo tarda, así que sin puertas el anillo 30 es el anillo
1 con paciencia. Las llaves son la frontera ahora, y por eso hacían falta más de tres.

Lo que **no** cambió es nada de este documento: los tres rasgos siguen midiendo lo mismo, con los
mismos números y las mismas pruebas, y el asedio sigue jugándose igual detrás de su interruptor.

---

## 6. Las llaves, enterradas antes

La otra mitad del cambio no está en `siege.py`: está en `GAME_CACHE_BANDS`. Un rasgo cuya respuesta
se desentierra cinco anillos más tarde no es una decisión, es una temporada de castigo.

| chasis | antes | ahora |
| --- | --- | --- |
| Nevera (`cryo`) | 3–5 | 3–5 |
| Oruga (`mortero`) | 6–8 | **5–7** |
| Zumbador | 10–12 | **7–9** |
| Rodillo | 14–16 | **10–12** |
| Remachadora | 19–21 | **14–16** |

Cada llave queda enterrada **antes** de que aparezca la cerradura que abre, y eso no es una
intención: lo comprueba `TraitTests.test_every_locked_roster_arrives_after_its_key` contra las
bandas de verdad.

De paso las bandas de lejos se estrechan solas. El anillo 20 tiene ocho veces más celdas que el 3,
así que traer un hallazgo del 19-21 al 14-16 no es solo tenerlo antes: es tener que barrer la mitad
de campo para encontrarlo.

---

## 7. Lo que se mueve la curva

Con los tres rasgos puestos y **midiendo con Trípodes a secas** —o sea el jugador que no ha
encontrado ninguna de las tres llaves:

| nivel del taller | frontera antes | ahora |
| --- | --- | --- |
| 1 | 4 | 4 |
| 5 | 12 | **11** |
| 10 | 19 | **17** |
| 15 | 25 | **23** |
| 20 | 31 | **29** |

Dos anillos, y **ninguno en la apertura**: los rasgos entran en el 10, así que las primeras horas se
juegan igual. La forma de la curva se conserva —sigue subiendo, sin retrocesos y sin dos niveles
muertos seguidos, que es lo que `DifficultyTests` vigila— y la columna de dinero baja de un
`celda ÷ coste` de 0,9 de media a 0,75, que va en la dirección buena: sobraba.

Y hay una cifra que **tenía** que bajar y bajó: la cuenta de celdas que abren ocho niveles de
escalera pasó de 81 a 74 sobre 120. Es la parte del techo que ya no se compra con niveles porque se
compra con máquinas, y es exactamente el cambio que se buscaba. Por eso el listón de
`test_no_level_is_paid_for_nothing` bajó del doble a vez y tres cuartos, con la explicación al lado:
la proporción medía una cosa que ya no es toda la verdad.

---

## 8. Qué medir antes de tocar nada

* `manage.py balance` — la curva entera. Lo que se busca es la diagonal ancha y ni un retroceso.
* `manage.py balance --guarded` — la pelea del jefe, que los rasgos no tocan (La Guardia no lleva
  ninguno: la reina ya es su propio problema).
* **El sondeo de la llave.** No hay comando: es un guion de veinte líneas que juega la misma celda
  con `count`, `count + 1` y `count` + explorador, y las tres columnas al lado. Está reproducido en
  la sección 5 y merece la pena volver a escribirlo antes de tocar `VEIL_SHARE`, `PLATE_RESIST` o
  `BROOD_SHARE`: es la única medición que distingue una llave de un cuerpo.
* `TraitTests` — las tres cerraduras, sus llaves, la conservación de la vida y las dos reglas que
  no se pueden romper: que ninguna es una pared y que la llave llega antes que la cerradura.

Lo que **no** mide nada todavía: el Mortero y el Rodillo como llaves. El banco de pruebas simula un
chasis a la vez y lo simula siempre como tirador (`balance.fighters_for` fija el rol), así que
`--chassis mortero` mide hoy la escalera de la Oruga con el comportamiento de un Trípode. Que los
estallidos pasan de las placas está probado en `TraitTests` unidad a unidad; lo que falta es la
cifra de cuántos anillos vale llevarlo. Enseñar el rol al banco es el siguiente paso natural de
`balance.py`.

---

## Apéndice · Dos cosas del mapa que se arreglaron a la vez

### El recolector se pulsa

Cobrar toda la colonia estaba detrás de un botón dentro del panel del recolector: pulsar la celda,
esperar la consola, pulsar el botón. Tres gestos para ahorrar los de ir banco por banco, cuando el
edificio entero **es** esa comodidad. Ahora pulsar el edificio en el mapa cobra, que es la misma
regla que ya tenía cada banco: cobrar es pulsar el edificio que cobra (`harvestsOnClick`).

Y lleva señal, porque su silueta no puede decir lo que hace: un aro ámbar que respira en el suelo,
tres flechas que entran hacia el tambor y la chapa con el total de la colonia — la misma chapa que
lleva cada banco, en el mismo sitio. Solo cuando hay algo que cobrar: un aro encendido sobre un
recolector vacío anunciaría un botón que no hace nada (`harvestSignal` en `render/buildings.js`).

### Las oleadas del mapa se han ido, y ahora hay una cacería

En el mapa, cada tres cuartos de minuto un río de treinta y cuatro bichos cruzaba el campo hasta un
punto de la muralla. Tenía un fallo y un problema.

**El fallo: entraban en la ciudad.** La columna nacía apuntando «hacia fuera» del lado de muralla
que su celda destino asaltaba, y eso solo es hacia fuera si la colonia es convexa — que no lo es
nunca. En un entrante, la celda libre toca colonia por dos o tres lados, `wallSide` elige uno, y el
opuesto es *otro trozo de ciudad*: la oleada nacía dentro del muro y salía marchando de la plaza. Y
no había nada que lo impidiera: los bichos sueltos se recortan contra la máscara de vecinos, casilla
por casilla, pero la oleada no se recortaba contra nada.

**El problema: no contaba nada.** Movimiento sin consecuencia — nadie los para, no pasa nada, y al
minuto siguiente vuelve a pasar.

En su sitio hay ahora una **cacería**: un asaltante sale del polvo, llega al muro, y la máquina del
taller más cercano lo revienta desde dentro. Trazador, sangre, cadáver y mancha, y los restos se
quedan, así que el suelo de fuera acaba contando lo que ha pasado ahí aunque nadie estuviera
mirando. Y **no puede volver a meter un bicho dentro**, no por cuidado sino por construcción: el
asaltante viaja por una recta ortogonal de casillas comprobadas una por una, y si no hay dos libres
seguidas por donde venir, no hay cacería en ese ciclo (`planHunt` en `render/swarm.js`).

De paso, la sangre. El impacto del asedio salpicaba un verde lima —«los bichos no sangran rojo
humano»— y era la decisión equivocada por dos razones: un chartreuse sobre regolito naranja es el
único color de la pantalla que no pertenece al planeta, y encima no dice lo que tiene que decir. La
hemolinfa es **granate oscuro** (`GORE` en `render/fighters.js`), que contra la arena clara es el
contraste más legible que hay y sigue siendo un color de este mundo.
