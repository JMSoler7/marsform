# Óxido y Verde — Dirección artística de MarsForm

> **Documento de trabajo · v2.**
> Cambio sustancial respecto a v1: se abandona el registro «diorama de instrumentos» por un
> **mundo ilustrado y poblado**, al modelo de *Bloons Monkey City*. Implica cambio de
> tecnología de render. No cambia ninguna regla del juego.

| | |
| --- | --- |
| **Género** | Estrategia / gestión de recursos, ciudad que crece sobre un mapa hostil |
| **Referencia principal** | *Bloons Monkey City* — mapa pintado, ciudad amurallada, celdas que se conquistan |
| **Cámara** | Cenital ortogonal, rejilla cuadrada, adyacencia Chebyshev |
| **Render** | **A migrar a PixiJS (WebGL)** — hoy Canvas 2D a mano |
| **Estado de partida** | 0 assets en producción (`frontend/public/sprites/` está vacío) |
| **Backend** | Django + Channels + Redis · **no se toca** |

---

## Índice

0. [Estado de la implementación](#0-estado-de-la-implementación)
1. [Qué cambia respecto a v1](#1-qué-cambia-respecto-a-v1)
2. [Qué significa «realista» aquí](#2-qué-significa-realista-aquí)
3. [Diagnóstico: por qué parece una aplicación web](#3-diagnóstico-por-qué-parece-una-aplicación-web)
4. [La dirección: Óxido y Verde](#4-la-dirección-óxido-y-verde)
5. [La decisión estructural: la rejilla es lógica, no dibujo](#5-la-decisión-estructural-la-rejilla-es-lógica-no-dibujo)
5bis. [El borde del mundo, y la obra](#5bis-el-borde-del-mundo-y-la-obra)
6. [La ficción: colonos](#6-la-ficción-colonos)
7. [Tecnología](#7-tecnología)
8. [Los trece sistemas](#8-los-trece-sistemas)
9. [Asset list](#9-asset-list)
10. [Plan de implementación por fases](#10-plan-de-implementación-por-fases)
10bis. [El asedio: tres circuitos y cinco guarniciones](#10bis-el-asedio-tres-circuitos-y-cinco-guarniciones)
10ter. [La economía del asedio y el nivel del jugador](#10ter-la-economía-del-asedio-y-el-nivel-del-jugador)
11. [Decisiones abiertas](#11-decisiones-abiertas)

---

## 0. Estado de la implementación

Al día de hoy **el mapa está implementado**; el tablero de asedio y la interfaz no.

| | Estado | Dónde |
| --- | --- | --- |
| Bucle rAF, DPR, cámara con inercia y zoom interpolado | ✅ | `components/MapCanvas.jsx` |
| Celda a 96 px, zoom 0,5–2,0, tres niveles de detalle | ✅ | `MapCanvas.jsx` |
| Paleta del mundo | ✅ | `render/palette.js` |
| Biomas orgánicos, cañón, cráteres, props, chunks cacheados | ✅ | `render/terrain.js` |
| Cinco etapas de terraformación, derivadas y con regresión | ✅ | `game/terraform.js` |
| Muralla, torres y portón, con el Núcleo dentro | ✅ | `render/wall.js`, `game/city.js` |
| Seis edificios como estructuras, con estados y galones | ✅ | `render/buildings.js` |
| Cinco escalones de asentamiento rival, con daño y humo | ✅ | `render/holdings.js`, `game/holdings.js` |
| Niebla como tormenta de polvo | ✅ | `render/fog.js` |
| **La rejilla solo al interactuar** (ley II) | ✅ | `render/overlay.js` |
| Tokens CSS y hoja de estilos real | ✅ | `index.css` |
| HUD como equipo de campaña, **encima del mapa** | ✅ | `ResourceBar.jsx`, `.hud-layer` |
| Consola acoplada, **encima del mapa** | ✅ | `SidePanel.jsx`, `.console` |
| Fichas, botones, indicadores y avisos con el tema | ✅ | `ParcelPanel`, `BattlePanel`, `ArmyPanel`, `BuildingCard`, `HelpPanel`, `AmountTags` |
| Set de iconos propio; fuera los emoji de la interfaz | ✅ | `Glyph.jsx` |
| El mismo arte de edificio en el mapa y en las fichas | ✅ | `BuildingArt.jsx` |
| Iconos de recurso (rayo, gota, brote, moneda) | ✅ | `Glyph.jsx`, `ResourceIcon.jsx` |
| Reubicar un edificio con pulsado largo | ✅ | `MapCanvas.jsx`, `views.relocate_building` |
| Tres circuitos de asedio dibujados a mano | ✅ | `boards.py`, `BoardDesignTests` |
| Bichos (Starship Troopers) en vez de colonos rivales | ✅ | `render/fighters.js`, `render/holdings.js` |
| Colonos blindados, con arma y galones por rol | ✅ | `render/fighters.js` |
| Seis edificios reelaborados + dos puestos nuevos | ✅ | `render/buildings.js` |
| Muralla con almenas, y torres con matacán y reflector | ✅ | `render/wall.js` |
| Bichos en todo el suelo libre visible, a cualquier zoom | ✅ | `drawProwlers`, `drawBugSpeck` |
| Asalto al muro: colisión real y postura vertical al trepar | ✅ | `drawProwlers`, `bugNose` en `fighters.js` |
| Celdas de jefe: el nido solo donde hay uno | ✅ | `terrain.is_boss` / `isBossCell`, `BossCellTests` |
| Premio de jefe | 🟡 gancho puesto, diseño pendiente | `terrain.boss_reward`, `GAME_BOSS_*` |
| Roles de unidad: tirador, criogénica, mortero | ✅ | `siege.py`, migración `0015`, `RoleTests` |
| Castas de bicho con silueta propia | ✅ | `CASTES` en `fighters.js` y en `siege.py` |
| Cinco guarniciones por celda, con los tableros fijos | ✅ | `ROSTERS` en `siege.py`, `RosterTests` |
| Nivel del jugador, con barra de experiencia en la barra superior | ✅ | `levels.py`, `ResourceBar.jsx`, `LevelTests` |
| Presupuesto por asedio, coste por unidad y recompensa por baja | ✅ | `Siege.budget`, `SiegeEconomyTests` |
| Refuerzos en caliente, a mitad de oleada | ✅ | `Siege.joins`, `HotDeployTests`, `ReinforcementEngineTests` |
| Colocación con la unidad en el cursor, alcance y validez | ✅ | `SiegeCanvas.jsx`, `paintReach` |
| Par tipográfico embebido | ❌ | sigue en `system-ui` |
| Tablero de asedio | 🟡 arena y bandeja hechas; faltan efectos | `SiegeCanvas.jsx`, `BattleScreen.jsx` |
| Login, registro y carcasa de juego | ❌ | `LoginPage`, `RegisterPage`, sin arranque ni menú |
| Sistema de efectos, sonido, minimapa | ❌ | — |

**Migración a PixiJS: aplazada a propósito.** El renderizador se ha hecho sobre el Canvas 2D
que ya había. La razón es de orden: Pixi es la fase con más incógnita del plan y no se ve
desde fuera, mientras que la dirección visual sí. Con un mapa terminado en Canvas 2D se puede
medir cuánto cuesta de verdad la migración y qué gana, en vez de estimarlo. Lo que empuja a
migrar es el número de sprites y los filtros -- animación de colonos, partículas, máscaras de
bioma -- así que el momento natural es antes de la fase de jugo, no antes de esta.

Casi todo lo escrito es geometría en funciones puras (`render/*.js`), que es la parte que
sobrevive a la migración; lo que habría que rehacer es el bucle y la caché de chunks.

**Verificación:** `frontend/mapcheck.html` + `src/mapcheck.jsx` montan el mapa con props a
mano, sin login. Se sirve solo del servidor de Vite y no entra en `vite build`. Admite un
puñado de interruptores por query — `?fresh`, `?obras`, `?apertura`, `?avance=0..1`, `?clock=N`,
`?plazas`, `?tour=…`, `?tutorial=N`— para poder capturar un estado concreto sin jugar hasta él.

Y al lado, `frontend/probe.html`: la **sonda de clic**. Carga el arnés en un iframe del mismo
origen, pulsa el selector que se le diga y escribe lo que el panel acabó pidiendo. Existe porque hay
una clase de fallo que una captura no ve —un manejador que pierde un argumento por el camino— y que
se comió el botón «máx» de la brigada dos veces:

    probe.html?on=apertura&plazas&sel=2,1&click=.brigade-max
    → pidió: {"cell":{"x":2,"y":1},"soldier":1,"options":{"all":true}}

---

## 1. Qué cambia respecto a v1

| | v1 · Óxido y Neón | v2 · Óxido y Verde |
| --- | --- | --- |
| **Registro** | Diorama técnico visto desde un satélite. Materiales, luz, oclusión. | **Mundo ilustrado y poblado.** Paisaje pintado con contorno, saturación y personajes. |
| **La rejilla** | Se dibuja: cada celda es un tile con su material. | **Es lógica, no dibujo.** El paisaje la ignora; aparece solo al interactuar. |
| **El terreno** | Tiles cuadrados de 256 px por material. | **Biomas con bordes orgánicos** compuestos por parches pintados. |
| **Suelo libre** | Terreno crudo con un número de defensa encima. | **Asentamientos de colonos rivales.** La dificultad se lee en el campamento. |
| **El HUD** | Panel de aluminio fresado, instrumentos encastrados. | **Equipo de campaña**: chapa remachada, letra estarcida, correas. |
| **La terraformación** | Una de las seis leyes, capa de suelo. | **El arco de color de todo el juego.** Fuera óxido, dentro verde. |
| **Tecnología** | Canvas 2D con bucle rAF propio. | **PixiJS (WebGL).** Escena, atlas, z-order, filtros y partículas de serie. |
| **Se conserva** | La luz única a 315°, «toda lectura actual sobrevive», el diagnóstico completo, el orden del plan. | |

El cambio no invalida el diagnóstico de v1: las nueve causas estructurales siguen siendo las
mismas y siguen habiendo que resolverse antes de producir arte. Lo que cambia es el destino.

---

## 2. Qué significa «realista» aquí

La referencia es ilustración **pintada y con volumen**, no fotorrealismo. En la imagen de
referencia no hay una sola textura fotográfica: hay hierba dibujada, agua dibujada, montañas
con contorno negro grueso y edificios de madera en tres cuartos. Lo que la hace leer como
«mundo» y no como interfaz es otra cosa:

- **Nada de lo que hay en el mapa es un icono.** Un banco es un edificio con tejado, puerta y
  cartel; no un glifo 🏦 sobre un cuadrado de color.
- **El paisaje es continuo.** El río cruza en diagonal, el bosque se derrama, la playa curva.
  Nada se alinea con la rejilla salvo lo que el jugador construye.
- **Hay vida.** Personajes de pie en la ciudad, animales, árboles de tres tamaños, matorrales.
  El mapa está habitado.
- **Contorno y saturación hacen la jerarquía.** Lo accionable tiene contorno grueso y color
  saturado; el paisaje tiene menos contraste y se aparta.

Eso es lo que perseguimos. Si lo que querías era fotorrealismo de verdad —textura satelital,
edificios renderizados en 3D— es una dirección distinta, mucho más cara y peor para la
legibilidad de un juego de celdas; está recogida como [decisión abierta nº1](#11-decisiones-abiertas).

---

## 3. Diagnóstico: por qué parece una aplicación web

Sin cambios respecto a v1. Nueve causas, siete de ellas en el **armazón** y no en los píxeles.
Mientras sigan ahí, ningún asset por bueno que sea va a arreglar la sensación.

| Síntoma | Dónde está | Por qué delata | Corrección |
| --- | --- | --- | --- |
| **Todo el estilo son objetos JS inline** <br>*causa raíz nº1* | Los 13 componentes llevan su `const styles = {}`. `frontend/src/index.css` tiene 32 líneas de reset y nada más. | Sin hoja de estilos no hay `@keyframes`, ni `transition`, ni `:hover`. La ausencia total de animación en el juego es una **consecuencia** de esto, no un olvido. | Capa de tokens CSS + stylesheet real. |
| **El canvas no repinta** | `useTicker(400)` + dependencias de `useEffect` en `MapCanvas.jsx`. | El mundo es una diapositiva a 2,5 fps. Un juego dibuja de forma continua aunque no pase nada. | Lo resuelve el ticker de Pixi (fase 00). |
| **Canvas sin `devicePixelRatio`** | `<canvas width={size.w}>`, sin escalado por DPR. | Mapa borroso pegado a texto DOM nítido. Firma visual de «página web con un widget de canvas». | Lo resuelve Pixi (`autoDensity`). |
| **Emoji como sistema de iconos** | ~22 glifos cargando información primaria: ⚡💧🌾🪙🪖⚠️🤲🎯🏗️❓🚪🧺♻️⏳🚩🏆🛰️⚔️🏳️⬆️⚖️🏛️ | Se renderizan con la fuente del SO: el juego se ve *distinto* en cada plataforma y nunca podrá casar con ningún estilo gráfico. | Set de iconos propio. |
| **Paleta Flat UI** | `#00b894` `#e17055` `#fdcb6e` `#b2bec3` sobre `#1a1a2e`/`#16213e`. | Es la paleta «dark dashboard» de plantilla. Delata web antes de que cargue un solo asset. | Paleta de la sección 4. |
| **Tooltips nativos `title=`** | ~15, y varios llevan enseñanza real («produce X, consume Y → superávit»). | Retardo de ~1 s y estilo del sistema operativo. Ningún juego usa el tooltip del navegador. | Capa de tooltip propia. |
| **Nada se solapa nunca** | `drawSprite()` mete el sprite con `inset = tileSize * 0.08` y lo recorta a su celda. | Sin solapes no hay profundidad: la escena lee como una cuadrícula de datos. | Contenedor con z-order por Y (Pixi). |
| **Rampa verde↔rojo como canal principal** | La constante `HEAT` de `MapCanvas.jsx`: `#0e3b21` → `#5b1a17`. | Peor elección posible para deuteranopia (~8 % de los hombres) y es *la* lectura del mapa. Problema de accesibilidad. | La dificultad pasa al campamento (sección 6). |
| **No hay carcasa de juego** | `App.jsx`: login → registro → `GamePage`. Y nada más. | Sin arranque, sin menú, sin carga, sin ajustes, sin pausa. El borde de la aplicación es el de una web app. | Shell diegético (fase 06). |

### El agujero grande sigue siendo el mismo

El juego se llama MarsForm y **la terraformación no existe ni mecánica ni visualmente**. Una
celda conquistada cambia de color de relleno y ya: `Parcel.capture()` pone dueño y borra la
defensa. En v2 esto deja de ser una de varias leyes y pasa a ser **el arco de color del juego
entero** (sección 4, ley III).

### Lo que ya está bien, y ahora encaja aún mejor

- **La regla del recinto único ya es la de Bloons Monkey City.** `Player.touches_colony()`
  obliga a que la ciudad sea una sola cosa conexa, y `drawWall()` ya dibuja muralla solo en los
  lados que dan a terreno ajeno. El modelo de referencia **ya está implementado**: solo hay que
  pintarlo.
- **El servidor devuelve la oleada como grabación de frames** (`siege.simulate_wave`). Toda la
  puesta en escena del combate es gratis a nivel de servidor.
- **`cellHash(x, y)` es determinista y compartido con Python.** Es la semilla con la que
  generar biomas, decoración y campamentos sin almacenar una fila más.
- **El grafo de datos ya soporta la ficción de colonos**: `serialize_parcel` ya envía
  `defence`, `max_defence` y `ring` de cada celda libre, y `siege.plan_waves` deriva la fuerza.
  El tamaño del campamento se puede calcular en cliente sin tocar el backend.

---

## 4. La dirección: Óxido y Verde

Marte es naranja. Todo lo que el jugador construye es verde. **El mapa entero es la barra de
progreso de la partida**: una isla verde creciendo dentro de un desierto de óxido, empujando la
frontera contra asentamientos de colonos rivales.

Eso es mejor póster que el verde uniforme de la referencia, y sale gratis del tema que ya
tiene el juego. El verde no es decoración: es lo que compras.

### Las siete leyes

**I · Nada de lo que hay en el mapa es un icono.**
Todo objeto del mundo es un objeto ilustrado con volumen, contorno y sombra. Ni un glifo, ni un
número suelto, ni una barra flotante sobre el terreno. Si hay que comunicar una cifra, se
comunica con un cartel, una placa, un poste o el tamaño de algo.

**II · La rejilla es lógica, no dibujo.**
El paisaje ignora las celdas. La rejilla aparece bajo el cursor solo cuando hay algo que
colocar o elegir. Es la ley que más código toca y la que más cambia la sensación. Ver
[sección 5](#5-la-decisión-estructural-la-rejilla-es-lógica-no-dibujo).

**III · Fuera óxido, dentro verde.**
El mundo es regolito, basalto y polvo. Dentro de la muralla el suelo pasa por cinco etapas de
terraformación hasta ser verde con agua superficial. Cruzar la puerta debe sentirse como entrar
en un invernadero.

**IV · Contorno y saturación hacen la jerarquía.**
Lo accionable —edificios, colonos, campamentos, la muralla, la puerta— lleva contorno oscuro
grueso y color saturado. El paisaje lleva contorno fino o ninguno y baja de saturación. Es el
sistema de legibilidad real de la referencia, y funciona a cualquier zoom.

**V · La dificultad se lee en el terreno, no en un número.**
Un campamento rival pequeño con dos tiendas es una celda fácil. Uno con muro de sacos, torre y
seis tiendas es dura. Y **solo** en el terreno: el mapa ya no dibuja ninguna cifra. Habiendo un
número al lado nadie mira el dibujo — leer una tabla siempre es más fácil que mirar — así que la
cifra se fue al informe, que sale al pulsar la celda. Ver [sección 6](#6-la-ficción-colonos).

**VI · Una sola luz, para siempre.**
Sol duro a 315° (arriba-izquierda), 35° de elevación. Toda sombra de contacto va horneada en el
sprite y apunta al mismo sitio. Es lo que hace que un set parezca un set, y es lo único de v1
que no se toca.

**VII · Toda lectura actual sobrevive.**
La niebla, la frontera atacable, la franja de peligro del asedio y la cobertura de disparo ya
funcionan como diseño de información. Se conserva *qué* comunican y se cambia el *medio*. Nada
de perder claridad a cambio de atmósfera.

### Paleta

**El mundo** — óxido, poco saturado, contorno fino.

| Hex | Nombre | Uso |
| --- | --- | --- |
| `#C97A4A` | Regolito | Llanura base del planeta. |
| `#A65C38` | Óxido profundo | Sombra de terreno, cañones, surcos de viento. |
| `#5E4038` | Basalto | Roca oscura, montañas, escarpes. |
| `#E8C08A` | Duna | Mares de polvo claro, playas de cráter. |
| `#8FB8C4` | Hielo | Vetas y campos helados. Único frío del paisaje. |

**La colonia** — verde, saturado, contorno grueso.

| Hex | Nombre | Uso |
| --- | --- | --- |
| `#4E9E52` | Verde colonia | Suelo terraformado maduro. El color del premio. |
| `#7FC96B` | Verde nuevo | Brotes, líquenes, etapas intermedias. |
| `#2E6B7A` | Agua | Balsas, canales, lámina de agua superficial. |
| `#C7B394` | Camino | Sendas de tierra compactada dentro del recinto. |
| `#8A6242` | Madera y chapa | Estructuras, muralla, HUD. |

**Facciones y avisos.**

| Hex | Nombre | Uso |
| --- | --- | --- |
| `#3F7FBF` | Azul propio | Banderas, tejados y acentos de tu colonia. |
| `#C4432E` | Rojo rival | Lo hostil y lo que va mal: bichos, avisos, terreno que se escapa. |
| `#E0A33A` | Ámbar | Aviso: escasez, silo lleno, parado. |
| `#1C1410` | Tinta | Contorno de todo lo accionable. Nunca negro puro. |

---

## 5. La decisión estructural: la rejilla es lógica, no dibujo

Es el cambio conceptual más importante de v2, y es lo que resuelve la tensión entre «quiero un
paisaje ilustrado» y «el juego es de celdas».

Hoy la celda **es** el dibujo: un `fillRect` de color con un número. En la referencia la celda
es invisible hasta que la tocas. Se consigue con tres capas independientes.

### Capa 1 · El mundo pintado

Continuo. Biomas con bordes orgánicos, compuestos por parches pintados grandes más pinceles de
transición. **No respeta los bordes de celda**: un cañón cruza siete celdas en diagonal, un
campo de hielo tiene forma de mancha.

Se genera de forma determinista a partir de `cellHash` y el anillo, con la misma semilla que ya
comparten cliente y servidor, así que dos jugadores ven el mismo planeta sin que nadie lo
almacene. Se compone en *chunks* de varias celdas cacheados como textura, no se redibuja por
frame.

### Capa 2 · La colonia

Lo construido, y solo lo construido, **sí** respeta la rejilla: es lo único que el jugador
coloca, y tiene que quedar claro dónde cabe.

- La **muralla** sigue el contorno del recinto usando la lógica de `drawWall()` tal cual.
- **El Núcleo va dentro de la muralla.** Es el centro de la colonia -- el módulo de
  aterrizaje al que todo el mundo sale pegado -- así que una muralla que pasa *entre* la
  ciudad y él lee como una ciudad que le da la espalda a su propio origen. El Núcleo sigue
  siendo neutral e inconquistable, y sigue sin poderse construir en él: lo único que cambia
  es que el recinto lo encierra. Es una línea en `MapCanvas` — si tocas el Núcleo, entra en tu
  recinto. Aquí había un desempate: `wallOwners()` decidía **de quién** es el Núcleo cuando dos
  colonias lo rodean, la que más celdas adyacentes tuviera y el nombre para deshacer el empate,
  para que las dos no dibujaran muralla sobre la misma celda. Se fue con el multijugador: hay una
  colonia y es la tuya, así que no hay nada que desempatar.
- **Puertas** donde la muralla da a la frontera atacable, una por recinto, en el lado sur
  más avanzado -- determinista, para que no baile entre fotogramas.
- **Sin portón.** Había uno en el lado sur más avanzado del recinto, y se fue porque no aportaba
  nada: un portón tiene sentido cuando algo entra y sale por él o cuando marca por dónde llegan los
  ataques, y aquí no era ninguna de las dos — los bichos asaltan cualquier tramo de muro y los
  autómatas se despliegan en un tablero aparte. Era un tramo dibujado distinto en un sitio elegido
  por una regla que el jugador no podía deducir, y eso no se lee como una entrada: se lee como una
  costura.
- **Sendas de tierra** conectando los edificios entre sí, dibujadas por el **árbol de
  conexiones** y no por celda. Implementado: cada celda construida se une a la vecina construida
  más cercana al Núcleo, con el empate resuelto por hash. Ese desempate no es un detalle — sin él
  una regla codiciosa sobre una rejilla regular produce una trama de diagonales paralelas, que es
  la cuadrícula otra vez con otro ángulo. Y van con poca opacidad: un camino aquí es prado
  desgastado de pisarlo, no una carretera pintada encima.
- Los **campamentos rivales** se plantan centrados en su celda, con su empalizada.

**Lo que ya no está: las explanadas.** Había un recuadro de estacas y cuerda en cada celda propia
vacía, para decir «aquí cabe algo». Era el objeto más cuadriculado del mapa — un rectángulo
punteado alineado con la celda, uno por casilla — y su información ya la da la rejilla de
agrimensor de la capa 3, que aparece **solo cuando estás construyendo**. Un aviso permanente de
algo que solo importa en un momento concreto es ruido, y aquí era ruido con forma de rejilla.

### Capa 3 · La superposición de interacción

La rejilla aparece **solo cuando hace falta**, y desaparece sola:

| Momento | Qué se muestra |
| --- | --- |
| Arrastrando una carta de edificio | Rejilla de agrimensor en las celdas propias, resaltada la válida bajo el cursor. |
| Pestaña de edificios abierta | Solo las celdas propias vacías, con brillo suave. |
| Hover sobre celda libre en la frontera | Marco de objetivo, del color de lo que costaría. |
| Interruptor del mapa de calor | Cada celda libre teñida con lo que costaría, y su leyenda. |
| Reposo | **Nada.** El mapa es paisaje. |

Es exactamente lo que hace la referencia, y es lo que permite que el mismo mapa sea a la vez un
cuadro y un tablero.

---

## 5bis. El borde del mundo, y la obra

Dos objetos nuevos en el mapa, y los dos existen porque el juego cambió de forma: el mundo se acabó
y los edificios empezaron a tardar.

### El borde del sector

El mapa es finito — 101 × 101 celdas — y eso hay que **verlo**, no enterarse al pulsar. Fuera no se
dibuja «terreno más difícil»: se dibuja que ahí no hay nada que hacer. Es una tormenta que no cesa, y
se eligió eso y no un acantilado por una razón práctica: el sector es un cuadrado, porque los anillos
son distancias de Chebyshev, y un cuadrado de doscientos kilómetros de lado no se explica con
geología. Una tormenta permanente sí: es donde el reconocimiento se detuvo.

Tres decisiones, y las tres salieron de mirar la primera versión:

1. **Fría, no cálida.** La primera era polvo cálido y se leía como más desierto con una línea
   pintada encima; la segunda era clara y se leía como sitio al que ir. Un gris azulado apagado no
   es ninguna de las dos cosas: **toda la paleta del juego es cálida**, así que lo frío no pertenece
   a este mundo y no invita.
2. **Con frente.** Una línea nítida justo en el límite, más clara. Es lo que la convierte en una
   pared que está *ahí* en vez de un degradado que se apaga.
3. **Por encima de la niebla.** Que el mundo se acabe es un hecho del mapa, no información que la
   niebla deba esconder. Debajo se veía lavado.

Cuesta cuatro rectángulos, cuatro degradados y cuatro líneas por fotograma, sea el mapa del tamaño
que sea: lo de fuera se pinta *por encima* de todo lo demás en vez de recortar lo de dentro. Lo
contrario habría metido una comprobación de borde en cada bucle del mapa por algo que solo se ve al
final de la partida. Ver `render/sector.js`.

### La obra

Un edificio a medio construir se dibuja **construyéndose**: se recorta el sprite por una línea
horizontal que sube con el avance, así que a la mitad de la obra se ve la mitad de abajo del
edificio.

Al lado y por detrás hay una **grúa**, y es la misma grúa que el mapa dibuja cuando la colonia tiene
una: a media escala, con su celosía y su palé colgando. Aquí había un andamio dibujado a mano para
esto y nada más, y sobraba — una grúa es el dibujo universal de «esto se está construyendo», y
reutilizar una silueta que el jugador ya conoce dice lo mismo con la mitad de trazos. La regla que
sale de aquí vale para todo el arte de este juego: **antes de dibujar algo nuevo, mirar si ya hay
algo que lo cuente**.

Y el progreso se ve en el mapa: el **anillo ámbar** en el suelo, el mismo que lleva una obra de
conquista. Es la ley de que dentro del mapa no hay interfaz — una barra flotando sobre el suelo
diría lo mismo pero sería un widget — y la cifra exacta sigue estando en el panel.

### Las ocho siluetas nuevas

Ocho edificios de golpe en un mapa que tenía seis, y a 48 píxeles el color no distingue nada. Así
que cada uno se define por su contorno y los ocho contornos son distintos a propósito: la grúa es la
única forma en L, el almacén una bóveda de cañón, la depuradora el único óvalo horizontal, el búnker
lo único bajo y ancho con una tronera, la vigía un mástil que termina en cabina, el silo un cilindro
medio enterrado, el arsenal un cobertizo con la carga a la vista, y la batería un cañón apuntando al
cielo.

De ahí salió una regla que sirve para lo que venga: **lo alto tiene que ser ancho**. La grúa y la
vigía se dibujaron primero con mástiles de once unidades — siete píxeles con la celda a tamaño normal
— y una torre de siete píxeles no es una torre, es un alambre: se perdía contra el muro. Ver
`render/works.js`.

---

## 6. La ficción: colonos

Con la licencia de que en el planeta hay otros colonos, el suelo libre deja de ser «terreno con
un número» y pasa a ser **territorio ocupado**. Esto arregla tres problemas de golpe.

### El suelo libre pasa a estar habitado

El suelo libre no es tierra de nadie: está **infestado**, y por eso hay que combatirlo. Dos
cosas lo dicen, y hacen trabajos distintos:

**Los bichos, en todas las celdas libres visibles.** Son lo que dice «esto está vivo» sin
construir nada, y **no viven en su casilla**: vagan por el mundo.

Y son **pequeños y muchos**, en ese orden. Midieron 0,78 de celda (y por eso atravesaban el muro),
luego 0,42, y 0,42 seguía siendo demasiado por un motivo que solo se ve con el mapa lleno: tres o
cuatro en una celda se solapan hasta ser una mancha marrón, y una mancha marrón no se lee como una
plaga — se lee como suelo sucio. Lo que tiene que dar miedo de la infestación es **cuántos hay**, y
para contarlos hay que poder distinguirlos. A 0,3 caben cuatro sueltos por celda, así que la cifra
por casilla subió con ellos: el planeta se lee como lo que es, mucha cosa pequeña.

La celda es de dónde *salen* —
es lo que permite repartir el presupuesto de sprites por casilla — pero no dónde están, así que
los de celdas vecinas se mezclan y no hay dos animaciones idénticas encerradas en dos cuadros.

Antes sí vivían en su casilla: los de dentro daban vueltas en una órbita de un cuarto de celda
alrededor de su centro y los de la frontera iban y venían por el eje exacto de su celda. Cada
pieza se movía y el conjunto era una **cuadrícula de tiovivos** — el mismo pecado que el suelo de
la colonia tenía dentro del muro, pero en movimiento.

Los de la frontera llevan además un **tirón hacia el muro** con su propio ciclo: casi siempre los
empuja más allá del tope, así que se quedan apretando contra la piedra mientras el vagabundeo los
desliza a lo largo de ella, y cuando afloja se retiran unos pasos. Eso se lee como una masa
amontonada y no como una fila de pistones. Y de vez en cuando uno **trepa** —y resbala.

**Nunca pasan al otro lado, y no por buena voluntad: por aritmética.** La amplitud del vagabundeo
está acotada por debajo de una casilla y media, así que un bicho solo puede estar en su celda o en
una de las ocho de al lado; y de esas ocho llega una máscara que dice cuáles están **dentro de una
muralla** — de cualquiera, incluida la del vecino, y contando el Núcleo, que no tiene dueño y sí
está dentro. Contra esas se recorta, y como no puede estar en ninguna otra, el recorte es una
garantía. El tope no es el centro del bicho sino su morro: para *contra* la piedra. Trepando avanza
como mucho hasta el eje del muro. Que **no lo consigan** es el punto entero de la animación, y por
eso los que trepan se pintan *después* de la muralla, para que la cabeza asome por el parapeto en
vez de quedar tapada justo en el momento que hay que ver.

**Los nidos, solo en las celdas de jefe.** Uno por bloque de cinco celdas de lado, con el hueco
elegido por el hash del bloque —pasado dos veces, o salen alineados en diagonales, que `cellHash`
es lineal. El escalón del nido sale de la defensa de la celda, con suelo en 3: un jefe nunca
puede verse como una bocamina.

| Escalón | Qué se ve |
| --- | --- |
| **3 · Nido** | Montículo, bocamina, una torre de quitina y puestas. |
| **4 · Colmena** | Dos torres, un arco, huesos y puestas en alto. |
| **5 · Colmena mayor** | Tres torres, dos arcos, montículos y osario. |

**Por qué el nido dejó de estar en cada celda.** Estaba en la frontera más un tercio por detrás,
y aun así empapelaba: veinte montículos repartidos por el desierto **reintroducen la rejilla que
la ley II quita**, y encima gastaban en decorado el único sitio donde el mapa podía decir «aquí
hay algo». Ahora el nido es raro y por eso significa algo. Se dibuja a cualquier zoom, al
contrario que los bichos: un hito sirve para orientarse, y algo que sirve para orientarse no
puede desaparecer justo cuando te alejas para orientarte.

**Qué gana una celda de jefe, hoy: nada.** El gancho está puesto —`terrain.boss_reward()`,
`GAME_BOSS_DEFENCE` y `GAME_BOSS_LOOT`, los dos a 1— y devuelve `None` a propósito. Poner un ×3
antes de diseñar en qué consiste la pelea sería sembrar el mapa de celdas que nadie puede tomar.
Cuando el diseño exista se sube un número y no hay que tocar código: el cliente recibe los
multiplicadores en `/config/` y calcula los jefes con el mismo hash que el servidor. Las
candidatas anotadas en el gancho: un blueprint que no se consiga de otra forma, un nivel gratis,
capacidad de almacén central —que hoy no tiene forma de crecer— o despejar niebla en un radio
grande. Lo que **no** debería ser: recursos a secas, que es lo que ya hace `Parcel.loot()`.

**La dificultad, en el informe.** Aquí se decidió lo contrario y duró: un poste de madera clavado
en cada celda de la frontera con la cifra exacta, y la placa en verde si el ejército de ahora mismo
podía aguantarla. Se ha ido, y por lo que dice la ley V: catorce placas legibles alrededor de la
ciudad **sustituían** el dibujo en vez de acompañarlo, porque comparar dos números cuesta menos que
juzgar dos siluetas. Ahora el mapa no lleva ninguna cifra y la dificultad sale al pulsar la celda,
en el informe. El diagnóstico de accesibilidad se cumple igual, porque el color nunca es el único
canal: la palabra está en el panel y el candado del oficio que falta es una forma, no un tono.

**Y una capa que se enciende: el mapa de calor.** La pregunta del mapa grande no es «¿cuánto aguanta
esta celda?», es **«¿por dónde hay hueco?»** — y ésa no se contesta celda por celda. Con el
interruptor puesto, cada celda libre visible se tiñe con lo que costaría tomarla **con la brigada de
ahora**: verde menos de un minuto, ámbar un cuarto de hora, rojo mucho, y **apagada** la que pide un
chasis que la colonia no tiene. Con su leyenda, porque una escala de color sin leyenda es un
acertijo — y la leyenda dice además en qué unidad mide, que es la mitad de la información: no es
«difícil», es «un cuarto de hora con lo que tienes».

Tres decisiones dentro de eso:

* **Apagada por defecto.** Una capa de lectura encendida siempre acaba siendo el mapa, y lo que este
  juego pinta cuando nadie pregunta es el planeta.
* **Debajo de todo lo que es un objeto** — bichos, edificios, muralla. Es una lectura *del terreno*:
  si tapara a los bichos, dejaría de ser una capa y sería una pantalla aparte.
* **Con el borde de cada celda marcado.** Sin él, dos celdas del mismo tramo son una losa y la capa
  parece un fallo de iluminación en vez de una medida por casilla. Y los tonos van oscuros: un color
  claro al 20 % no tiñe, **vela** — la primera versión blanqueaba el planeta entero.

Lo que la capa no cuenta, a propósito: la prisa de la apertura (pintaría de verde medio mapa justo
cuando el jugador está aprendiendo a leerlo), los contratiempos (trabajo que puede no ocurrir) y las
máquinas que están en otro frente (lo que se pregunta es qué se puede empezar *ahora*). La
aritmética y el porqué, en `game/heat.js`.

De paso se fue el último resto del tower defence que quedaba en el mapa: el marco de la celda
apuntada se pintaba con `difficultyBand`, que mide la defensa contra `siege.hold_per_power` — cuánto
terreno aguanta tu ejército en un tablero. Con la conquista convertida en obras eso no dice nada, y
el marco pintaba de verde celdas que la brigada no puede ni empezar. Ahora el marco usa el mismo
calor que la capa, así que barrer la frontera con el ratón y encender el mapa cuentan lo mismo.
`difficultyBand` sigue viva donde es verdad: en el panel del asedio.

### El daño se queda en el sitio

`Parcel.current_defence()` ya guarda el daño de un asedio fallido y lo cura poco a poco. Ahora
eso **se ve**: un campamento medio arrasado tiene tiendas caídas, empalizada con brechas y
humo, y se va reconstruyendo con el tiempo. Volver pronto a una celda castigada pasa de ser un
consejo del panel de ayuda a una lectura del mapa.

### La colonia rival tenía lenguaje propio, y ya no hay colonia rival

Aquí se pedía distinguir dos cosas: los colonos neutrales del suelo libre y **otro jugador**, cuya
muralla se dibujaría igual que la tuya pero en su color de facción, con su suelo terraformado y sus
edificios idénticos a los tuyos — «se lee como una ciudad, no como un campamento, porque lo es».

Se implementó, y **se ha ido con el multijugador**. Este juego es de un jugador y nunca fue otra
cosa; lo que había era la maquinaria de que lo fuera, y esa maquinaria puso una colonia ajena en el
mapa de una partida real. Con ella se fueron `factionColour`, la entrada `theirs` de la paleta, el
agrupamiento de recintos por dueño, el desempate del Núcleo, el aviso de «terreno de otra colonia» y
el websocket que difundía los cambios del mapa a todos los conectados.

La mitad de aquella idea que sí queda es la que no era sobre rivales: los colonos neutrales del
suelo libre se distinguen de tu ciudad, y de forma mucho más radical de lo que este documento
imaginaba — **no son colonos, son bichos**.

### Nota sobre el asedio

El asedio no cambia de reglas. Lo que cambia es qué se cuenta: no plantas un faro en tierra de
nadie, **desembarcas en el asentamiento**. El tablero de `siege.build_board()` es el interior
del campamento, los escombros son sus estructuras y las entradas son sus brechas. El faro es tu
cabeza de puente.

Y si es un desembarco, entrar y salir es un **descenso**, no un cambio de pantalla. Antes el mapa
desaparecía y el tablero aparecía en el mismo fotograma, que es la transición de una pestaña de
navegador. Ahora:

- **Entrando**: el tablero llega desde un poco más cerca — escala 1,09 a 1 — detrás de una cortina
  que se asienta. La cortina es **del color del regolito, no negra**: un fundido a negro dice
  «escena nueva» y esto no es una escena nueva, es el mismo planeta más de cerca.
- **Saliendo**: el tablero se aleja y la cortina sube; el mapa vuelve asentándose desde 0,975.
- **Cortas**: 340 ms entrando y 260 saliendo. Es una transición que se ve decenas de veces por
  partida, y una animación bonita repetida doscientas veces deja de ser bonita y pasa a ser una
  espera.

La única costura frágil es que el retardo con el que la página suelta el asedio (`LEAVE_MS` en
`GamePage`) tiene que valer lo que dure `siege-depart` en la hoja de estilos: la pantalla se queda
**montada** mientras corre la animación, porque desmontar y animar son cosas incompatibles.

---

## 7. Tecnología

### Recomendación: PixiJS (WebGL) para el mundo, DOM para la interfaz

Canvas 2D a mano puede dibujar esto, pero obliga a escribir a mano lo que ya es un problema
resuelto: lotes de sprites, atlas, culling, orden en Z, cámara, tweens, partículas, filtros y
máscaras. Es un motor, y no es lo que aporta valor a este proyecto.

**Lo que Pixi da de serie y hoy no existe:**

| Necesidad de v2 | Con Pixi |
| --- | --- |
| Bucle de render continuo | `Ticker`, incluido |
| Consciencia de DPR | `autoDensity` + `resolution` |
| Solapes y profundidad | `Container` con `sortableChildren` por Y |
| Cientos de sprites a 60 fps | Lotes por atlas en WebGL |
| Terreno pintado por chunks | `RenderTexture` cacheada |
| Máscaras orgánicas de bioma | `Sprite.mask`, sin recortes manuales |
| Etapas de terraformación | Tinte y `alpha` por sprite, gratis |
| Partículas y efectos | `ParticleContainer` + filtros |
| Niebla, viñeta, desatura | Filtros de shader |

**Lo que no se toca:** todo el backend Django, la API REST, el websocket, JWT, el enrutado con
React Router, `AuthContext`, y toda la lógica de `game/*.js` (`terrain`, `city`, `economy`,
`army`, `resources`). Pixi sustituye **el pincel**, no el juego.

**Lo que se reescribe:** `MapCanvas.jsx` y `SiegeCanvas.jsx` pasan a ser escenas de Pixi
montadas dentro de un componente React. Son 967 líneas entre las dos, y buena parte es lógica
de cámara y hit-testing que se conserva.

**Lo que evoluciona:** `ResourceBar`, `SidePanel` y los paneles siguen siendo DOM, y eso es lo
correcto — la referencia también tiene su HUD como capa 2D encima del mundo. Ganan la hoja de
estilos, los tokens y el arte de la fase 01.

### Alternativas descartadas

| Opción | Por qué no |
| --- | --- |
| **Seguir en Canvas 2D** | Viable, pero significa escribir a mano el motor de la tabla de arriba. Se paga el mismo coste sin la ventaja del WebGL, y se paga en código propio que hay que mantener. |
| **Phaser** | Framework completo y opinado: quiere ser dueño del bucle, de la escena y del input. Pelearía con React Router, con el auth y con los paneles DOM, que aquí son la mitad de la interfaz. |
| **Unity / Godot a WebGL** | Tira a la basura todo el frontend React, la interfaz responsiva y el flujo de auth, y añade un build pesado y un arranque lento a un juego que es fundamentalmente cliente ligero + servidor autoritativo. Sobra motor. |
| **Three.js / 3D real** | Solo tendría sentido con la decisión de fotorrealismo. Multiplica el coste de assets y empeora la legibilidad de un tablero de celdas. |

---

## 8. Los trece sistemas

### S-01 · Cámara

**Ahora.** Cenital ortogonal, tile base 44 px, zoom 0,35–2,5, arrastre para panear, rueda con
anclaje al cursor (bien resuelto). El paneo escribe estado de React en cada `mousemove` y el
zoom salta de golpe: no hay inercia ni un solo *easing*.

**Dirección.**
- **La celda sube a 96 px base**, zoom 0,5–2,0. Un edificio ilustrado necesita ese tamaño para
  leerse; con 44 px es un sello. Consecuencia buscada: caben menos celdas en pantalla y cada
  conquista pesa más.
- Cámara con inercia y amortiguación; zoom interpolado exponencialmente.
- Parallax de tres capas: cielo con polvo en suspensión a 0,2×, banco de bruma a 0,75×, mundo a 1×.
- Tres niveles de detalle con nombre, por tamaño de celda: **Órbita** (<58 px: biomas,
  terraformación, muralla y edificios), **Región** (<112 px: además los asentamientos),
  **Ciudad** (todo, con animación y detalle fino). Los edificios se dibujan en los
  tres: son la lectura de «esta es mi ciudad», y esconderlos al alejar deja al jugador
  mirando un mapa de biomas donde su colonia ha desaparecido.
- Cámara cinemática para eventos: la conquista lleva la vista a la celda con un punch-in corto.
- Viñeta suave en el borde para que el mundo no termine en un corte.

### S-02 · Mapa

**Ahora.** Rejilla infinita, radio 30 alrededor del origen. Niebla más allá de dos celdas de lo
propio (`city.js SIGHT = 2`), pintada como rectángulo opaco con ruido de hash. Rejilla de 1 px
a `rgba(255,255,255,0.06)` sobre todo.

**Dirección.**
- **Fuera la rejilla dibujada** (ley II). Aparece solo en la superposición de interacción.
- La niebla pasa a **tormenta de polvo**: filtro sobre una capa de bruma en movimiento, más
  densa hacia fuera, con siluetas de asentamientos apenas insinuadas. Sigue siendo opaca a la
  información.
- El levantamiento de niebla se anima: disolución de 400 ms y la cámara insinúa lo que hay.
- Hitos generados por hash en la niebla —una nave estrellada, un monolito, un cráter con
  hielo— para que explorar tenga premio visual.
- **Minimapa**: es la pieza que más «juego de estrategia» añade por línea de código, y con
  Pixi sale de una `RenderTexture` a baja resolución del mismo mundo.

### S-03 · Terreno

**Ahora.** **No existe.** El único aspecto de una celda es un relleno plano: rampa de calor si
es libre, `#127059` si es tuya, `#6b3428` si es de otro, `#332a5c` el origen.

**Dirección.**
- **Biomas con bordes orgánicos**, no tiles cuadrados: llanura de regolito, campo de dunas,
  escarpe de basalto, campo de hielo, lecho de cañón, cráter. Compuestos por parches pintados
  grandes más pinceles de transición y máscaras.
- Generación determinista desde `cellHash` y el anillo; composición en chunks cacheados como
  textura.
- **El bioma informa**: el hielo marca dónde rinde un pozo, el basalto marca celdas duras, la
  duna las blandas. El paisaje sustituye al mapa de calor como primera lectura del terreno.
- Capa de decoración densa por hash: rocas de tres tamaños, matojos resistentes, escarcha,
  estrías de viento, huesos de sonda. Es lo que separa «un fondo» de «un lugar».
- Cicatriz de asedio ligada a `Parcel.current_defence()`: el terreno recuerda y se cura.

### S-04 · Celdas

**Ahora.** Hueco de 1 px, insignia «Lv3» en un rectángulo negro, barra de progreso en el borde
inferior, ⚠️ si está parado, trazo blanco si está seleccionada, trazo menta si es conquistable.
Legible, y absolutamente una fila de tabla.

**Dirección.**
- El nivel deja de ser texto: **el edificio crece y gana piezas**. Nada de «Lv7» sobre el mapa.
- La barra del silo pasa a **depósito con nivel visible** dentro del sprite: un tanque, un
  granero con puertas abiertas, una pila de sacos que sube.
- Parado deja de ser un emoji sobre un velo: el edificio se apaga, se cubre de polvo, se para
  la animación y una lámpara ámbar pulsa en la fachada.
- Selección: el edificio se eleva un par de píxeles con sombra más larga y un aro de tierra
  removida a sus pies. Sin marco.
- Celda propia vacía = **explanada nivelada** con estacas y cuerda: se ve que ahí cabe algo.

### S-05 · Edificios

**Ahora.** Seis claves —`solar`, `pozo`, `huerto`, `banco`, `raso`, `core`— como SVG inline de
64×64 en `game/sprites.js`. `public/sprites/` está vacío: **no hay ni un asset de producción**.
Un huerto de nivel 1 y uno de nivel 10 son la misma imagen con otro texto.

**Dirección.**
- **Estructuras ilustradas en tres cuartos**, contorno de tinta grueso, sombra proyectada,
  384×512 de autoría. Con tejado, puerta, cartel, chatarra alrededor: cosas que alguien ha
  construido.
- **Tres escalones por línea** (niveles 1–3, 4–7, 8–10) más **añadidos acumulativos por
  nivel**: un módulo, una antena, un panel, un cobertizo. Cada ascenso cambia algo en pantalla.
- Cuatro estados: funcionando con animación en bucle, parado, en construcción con andamio,
  arrasado.
- Los sprites **rebasan la celda hacia arriba** y se ordenan por Y.
- Se mantiene el acierto de `ASSETS.md`: **el soldado es su parcela**, no hay cuartel. Es la
  decisión de diseño más fuerte del juego y el arte debe defenderla: en su celda hay una tienda
  de campaña, un puesto de tiro y **un hombre de pie**.
- Sendas y tuberías conectando lo construido: es lo que convierte parcelas sueltas en ciudad.

### S-06 · Unidades

**Ahora.** En el tablero, un soldado es `fillRect` gris + sprite del raso + trazo de 1 px +
barra de 3 px. Los atacantes son círculos rojos de radio `0.32×tile`. Los disparos son líneas de
1 px que viven un tick de 110 ms. Sin orientación, sin animación, sin muerte.

**Dirección.**
- **Colonos como personajes.** Los tuyos con reposo, disparo de 4 frames, impacto y caída;
  orientación hacia el objetivo, que la grabación ya trae en `frame.shots`.
- **Vida en la ciudad**, no solo en el asedio: colonos que caminan por las sendas entre
  edificios, se paran, trabajan. Cuesta poco y es la mitad de lo que hace que la referencia
  parezca un lugar habitado.
- **Tres castas de atacante** (miliciano / soldado / veterano rival) para que la escalada de
  oleadas se lea en la silueta y no solo en la barra de vida.
- El disparo gana tiempo de vuelo, fogonazo y chispa de impacto. Hoy es instantáneo, y por eso
  no se siente.
- Muerte: caída, polvo y un bulto que se queda en el suelo el resto de la oleada.
- El faro pasa a ser una **cabeza de puente**: estandarte, sacos y cajas, con estados según el
  control.

### S-07 · Recursos

**Implementado, con dos cambios de modelo que conviene leer juntos.**

1. **Energía, agua y comida son caudal, no existencias.** No se acumulan y no se compran: se
   producen y se consumen a la vez, y de ellas solo importa si la producción cubre el consumo. Los
   indicadores enseñan **lo que necesito contra lo que genero**, por hora y en ese orden — la
   pregunta va delante y la cifra que la contesta, detrás. Y la regla del juego: un edificio que no
   se puede sostener **no se puede construir**, así que el déficit dejó de ser un estado alcanzable
   y con él se fueron los silos, la lámpara ámbar y doscientas líneas de simulación de escasez.
2. **Solo el dinero se guarda, y se cobra en el banco.** Cada banco lleva su contador de monedas
   encima y se cobra pulsándolo. No hay botón global, y esa ausencia es el diseño: con un botón en
   la barra superior, dónde estuvieran los bancos daba exactamente igual. Ahora tenerlos juntos y
   cerca del Núcleo ahorra viajes de cámara, que es la primera decisión de urbanismo que el juego
   tiene.

**Y los edificios de recursos no suben de nivel.** Había dos formas de producir más — conquistar y
poner otro, o subir el que ya tienes — y subir era estrictamente más fácil. Cuando hay dos caminos al
mismo sitio y uno es más fácil, el otro deja de jugarse: la conquista se volvía opcional en un juego
que va de conquistar. Es la misma trampa en la que cayeron los talleres antes de hacerlos únicos,
vista en espejo. Lo único que sube de nivel en toda la colonia es un taller, y por eso es donde va el
dinero.



**Ahora.** Cuatro recursos representados *solo* por emoji y un hex:
`{ icon: '⚡', color: '#b39cff' }`. La cadena energía→agua→comida→dinero es la espina del juego
y no tiene expresión visual más allá de una flecha en el panel de ayuda.

**Dirección.**
- Cada recurso, **tres formas**: icono para el HUD, objeto físico para el mundo (una batería,
  un bidón, un saco, una caja fuerte) y materia para el nivel de los depósitos.
- Familia de siluetas distinguibles **a 16 px en escala de grises** — accesibilidad, no estilo.
- **La cadena se dibuja**: tuberías con el color del recurso que mueven, cintas y carretillas
  entre edificios, y la producción viajando visiblemente del edificio a su depósito.
- Recolectar deja de ser un número que sube: la materia sale del depósito y viaja al HUD.

### S-08 · Terraformación

**Ahora.** **No existe, ni mecánica ni visualmente.** El juego lleva el nombre de un proceso
que nunca ocurre en pantalla.

**Implementado, y con una corrección de rumbo que merece la pena leer.**

La primera versión siguió la letra de este apartado: cinco etapas, cada una con su color, pintadas
celda a celda. Y produjo exactamente lo que el propio apartado prohibía dos líneas más abajo —
**un mosaico**. El error no estaba en las etapas, estaba en el canal: un relleno de color tiene
bordes duros, así que pintar la etapa como relleno *es* dibujar la rejilla, por difuminado que sea
el degradado. Ver `paintColonyGround` en `render/terrain.js`.

Lo que hay ahora separa dos cosas que iban juntas:

- **Qué es colonia** es por celdas y no hay nada orgánico que hacer con ello: el recinto es un
  polígono de casillas y su borde es la muralla. Así que se recorta a la unión de los rectángulos
  de las celdas y el relleno base es **un solo `fillRect`**. Sin bordes interiores no hay mosaico,
  y el borde exterior lo tapa la piedra.
- **Cómo se ve** va en tres retículas **ancladas al mundo** — nubarrón, mancha y brizna — que no
  saben dónde caen las celdas. Es lo mismo que hace `paintBiomes` fuera, y por eso el interior y
  el exterior se leen como el mismo planeta. Tres escalas y no una: con una sola, el ojo promedia
  la variación y ve un plano verde.
- **Dentro del muro hay aire y agua**, así que el verde base es el mismo en toda la colonia. No
  hay razón de ficción para que una casilla sea más verde que su vecina.
- **La etapa sigue viva, en la densidad de la hierba y no en el color.** Una celda recién tomada
  tiene hierba rala; el corazón de una ciudad madura está tupido, con matojos y flores. Entre las
  dos hay un degradado sin una sola línea recta, porque lo que cambia es cuántas marcas pequeñas
  hay. Sigue derivándose de estado que ya existe — propiedad, nivel, suministro, vecinos propios —
  y sigue **retrocediendo** cuando falta el suministro.
- Las **calvas de tierra** son lo que impide que el prado se lea como un fieltro: un verde
  perfectamente uniforme no es más orgánico que una cuadrícula, solo más plano.
- A nivel Órbita, el mapa entero cuenta la partida. **Ese es el póster del juego.**

### S-09 · Conquista

**Ahora.** `Parcel.capture()` asigna dueño y limpia la defensa; la celda cambia de relleno y
aparece muralla. Sin transición, sin momento. `drawWall()` —mortero, piedra, torres de esquina,
color por facción— es lo más «juego» de todo el código: buen instinto, medio equivocado (son
cuatro rectángulos).

**Dirección.**
- **Muralla como arte real**, conservando la lógica por lados tal cual: tramos, torre de
  esquina, **portón donde da a la frontera**, variante dañada, color por facción.
- Secuencia de conquista de ~2 s: el campamento rival cae, se retira su bandera, sube la tuya,
  la muralla crece tramo a tramo, el suelo pasa a etapa 1, el botín vuela al HUD.
- La frontera atacable ya lleva trazo menta: pasa a ser **el portón mirando hacia ella** y el
  asentamiento vecino realzado al pasar por encima.

### S-10 · Combate

**Ahora.** Arquitectura excelente: el servidor resuelve la oleada y devuelve frames; el cliente
reproduce a 110 ms/tick interpolando linealmente. Presentación inexistente: círculos, líneas de
1 px, rectángulos discontinuos (`setLineDash`) para la franja de peligro y la cobertura. Diseño
de información notable, estética de plano CAD.

**Dirección.**
- La grabación se **recoreografía en el cliente sin tocar el servidor**: easing por tick,
  *hitstop* de 60 ms al matar, retardo de impacto.
- El tablero es **el interior del asentamiento**: tiendas, corrales, sacos y cercas como
  escombros; las entradas son brechas en su empalizada.
- La franja de peligro y la cobertura **se conservan literalmente** —deciden la partida— pero
  como zonas pintadas de borde vivo, no como `setLineDash`.
- El control se pinta **en el suelo** alrededor de la cabeza de puente: el terreno se pisa, se
  ensucia y se agrieta a medida que baja. Hoy solo lo dice una barra en la cabecera.
- Anticipación de oleada: cuerno, marcadores de entrada pulsando, cuenta atrás.

### S-11 · HUD

**Ahora.** `ResourceBar`: fila flex de chips con `borderRadius: 18`, cada uno con emoji, número
y etiqueta gris de 10 px, más un botón verde `#00b894`. Es la barra de herramientas de un panel
de administración. Cifras no tabulares, así que bailan al cambiar de dígito.

**Dirección — equipo de campaña, no instrumentación.**
- Chapa remachada, madera, correas de lona y **letra estarcida**. Cálido, gastado y con
  contorno grueso, para que case con el mundo en vez de flotar sobre él.
- Un solo bloque de indicadores por recurso, cada uno con su objeto físico, cifra tabular y
  flecha de tendencia. Fuera los chips sueltos.
- La escasez enciende una lámpara ámbar en el propio panel y lo sacude un instante.
- El horizonte de hambruna (`sustain_seconds`) merece su propio reloj: es la mecánica de tensión
  del juego y hoy es un chip más.
- La cosecha pendiente pasa a ser un **depósito visible** con la acción de recolectar como
  palanca.
- Esquinas del mundo libres, como en la referencia: recursos arriba-izquierda, acciones
  abajo-derecha, avatar abajo-izquierda. El centro es el mapa.

### S-12 · Menús

**Ahora.** `SidePanel` de 360 px con raíl de pestañas emoji y tarjetas redondeadas. Login y
registro son fichas centradas de 340 px con `<input>` y `<label>`: un formulario de alta
corriente. No hay menú principal, ni carga, ni ajustes, ni pausa.

**Dirección.**
- El panel lateral pasa a **tablón de la colonia**: madera y chapa, pestañas como cartelas
  colgadas, tarjetas como fichas clavadas.
- Login como **registro de tripulación**: mismo formulario, otro mundo. Es la primera pantalla
  del juego y hoy dice «web».
- Arranque diegético: la colonia poniéndose en línea, que es también donde esconder la carga de
  atlas.
- Menú principal sobre un paneo lento del planeta con el faro del origen parpadeando.
- **Aterrizaje de la primera partida**: `bootstrap_colony()` es un momento narrativo —la cápsula
  cae, se despliega el primer puesto, sale el primer colono— y ahora mismo es invisible.
- Ajustes de verdad: volumen, movimiento reducido, modo seguro para daltonismo, escala de
  interfaz.

### S-13 · Feedback visual

**Ahora.** Un solo efecto en todo el juego: el texto flotante (`+150 🪙`, sube 30 px en 1,2 s,
alfa lineal, sin easing). Nada más. Ni partículas, ni sacudida, ni destellos, ni transiciones,
ni sonido, ni cursores, ni hover más allá de un cambio de borde.

**Dirección.**
- Sistema de efectos sobre `ParticleContainer` y filtros de Pixi, con emisores, calcamonías,
  sacudida y tweens.
- **Matriz de 25 momentos** que exigen respuesta: construir, ascender, recolectar, recolectar
  todo, conquistar, iniciar asedio, empezar oleada, matar, herido, caído, fuga en la cabeza de
  puente, inicio de escasez, fin de escasez, silo lleno, subvención al tope, sin recursos,
  soltar inválido, seleccionar, hover, cambiar de pestaña, subir de nivel, asedio ganado,
  perdido, abandonado, niebla que se abre, acción de otro jugador.
- Todo movimiento **con curva**: `easeOutCubic` para entradas, `easeInBack` para salidas,
  elástico solo en celebración. Hoy todo es lineal o instantáneo.
- **Sonido, aunque no estuviera en la lista.** Veinte efectos, un lecho ambiente de viento y
  zumbido y un tema es la mayor subida de valor percibido por hora invertida de todo el
  documento. Un juego de estrategia en silencio se lee como una web.
- Todo respeta `prefers-reduced-motion` y es desactivable.

---

## 9. Asset list

Tamaños de **autoría**. Con la celda a 96 px base y zoom máximo 2,0, una celda ocupa 192 px en
pantalla, que a ×2 DPR son **384 px**. De ahí sale la huella de una celda.

### Especificación común

| | |
| --- | --- |
| **Registro** | Ilustración pintada con contorno de tinta `#1C1410`. Nunca negro puro, nunca sin contorno en lo accionable. |
| **Perspectiva del suelo** | Cenital 0°, parches orgánicos, no tiles cuadrados. |
| **Perspectiva de objetos** | Tres cuartos frontal, ~30° sobre el horizonte. Idéntica en todo el set. |
| **Luz** | Sol duro desde 315°, 35° de elevación. Sombra proyectada horneada hacia abajo-derecha. |
| **Grosor de contorno** | 6 px a 384 px de autoría para edificios y personajes; 3 px para props; 0 para terreno. |
| **Saturación** | Accionable alto, paisaje entre un 60 y un 70 % del accionable. |
| **Formato** | PNG-32 de autoría → atlas WebP por categoría vía TexturePacker o `assetpack`. |
| **Nomenclatura** | `<cat>_<clave>_<escalón>_<estado>_<variante>.png` — p. ej. `bld_huerto_t2_running_a.png`. |
| **Gancho existente** | `public/sprites/<clave>.png` se usa automáticamente con fallback al vector. La clave del blueprint es el nombre del fichero. |
| **Prohibiciones** | Sin plano de suelo en sprites de objeto, sin texto, sin marco, sin logotipos. Un objeto por fichero. |

### 9.1 Terrain assets

Ya no son tiles: son **parches y pinceles** que se componen en chunks.

| Asset | Propósito | Tamaño | Perspectiva | Estilo | Estados / variantes |
| --- | --- | --- | --- | --- | --- |
| `ter_plain` | Llanura de regolito. El suelo por defecto del planeta. | 1024² parche | Cenital 0° | Pintado, grano suave, saturación baja. | ×4 parches |
| `ter_dune` | Mar de dunas: celdas blandas, defensa baja. | 1024² parche | Cenital 0° | Ondulación clara con crestas iluminadas. | ×3 |
| `ter_basalt` | Escarpe y montaña: celdas duras, defensa alta. | 1024² parche | Cenital 0° | Roca fracturada oscura, sombra propia marcada. | ×3 |
| `ter_ice` | Campo de hielo: pista de dónde rinde un pozo. | 1024² parche | Cenital 0° | Manchas azuladas translúcidas bajo polvo. | ×3 |
| `ter_canyon` | Lecho de cañón: cruza el mapa en diagonal, rompe la retícula. | 1024×512 tramo | Cenital 0° | Surco con paredes en sombra y fondo claro. | recto · curva · bifurcación |
| `ter_crater` | Hito grande, 2×2 celdas o más. | 1536² | Cenital 0° | Borde elevado con oclusión, interior en sombra. | ×2 |
| `ter_brush` | **Pinceles de transición** entre biomas. Lo que hace los bordes orgánicos. | 512² alfa | Cenital 0° | Máscara irregular con dentado pintado. | ×12 formas |
| `ter_form_01…04` | **Etapas de terraformación.** El arco de color del juego. | 512² parche | Cenital 0° | Explanada → suelo húmedo → musgo → verde con agua. | 4 etapas × 3 variantes |
| `ter_form_edge` | Máscaras para que el verde se contagie entre celdas. | 512² alfa | Cenital 0° | Degradado irregular. | ×8 direcciones |
| `ter_scar` | Cicatriz de asedio; se cura con la defensa. | 384² alfa | Cenital 0° | Cráteres, quemado, tierra revuelta. | 3 intensidades |
| `ter_pad` | Explanada nivelada: celda propia vacía. | 384² | Cenital 0° | Tierra apisonada con estacas y cuerda. | ×2 |
| `ter_path` | Sendas de tierra dentro del recinto. | 384² tileable | Cenital 0° | Compactada con huellas y piedrecillas. | recta · curva · T · cruce · fin |

**12 familias · ~60 ficheros** · composición determinista desde `cellHash`, sin almacenamiento.

### 9.2 Building assets

| Asset | Propósito | Tamaño | Perspectiva | Estilo | Estados / escalones |
| --- | --- | --- | --- | --- | --- |
| `bld_solar` | Placa solar. Raíz de la cadena: no consume nada. | 384×512 | ¾ frontal 30° | Panel sobre bastidor de tubo, cableado colgando, caseta de control. | t1 t2 t3 · +añadido por nivel · running · stopped · building |
| `bld_pozo` | Pozo de hielo. Energía a agua. | 384×512 | ¾ frontal 30° | Torre de perforación de madera y chapa, depósito, charco helado. | t1 t2 t3 · +nivel · running · stopped · building |
| `bld_huerto` | Huerto hidropónico. Agua a comida. | 384×512 | ¾ frontal 30° | Invernadero de vidrio empañado con verde dentro; t3 racimo de naves. | t1 t2 t3 · +nivel · running · stopped · building |
| `bld_banco` | Banco. Única fuente de monedas del juego. | 384×512 | ¾ frontal 30° | Edificio de madera con cartel, cerradura, cajas fuertes fuera. | t1 t2 t3 · +nivel · running · stopped · building |
| `bld_raso` | Puesto de soldado. **Es una persona, no un edificio.** | 384×512 | ¾ frontal 30° | Tienda, puesto de tiro, sacos — y un colono de pie. t2 veterano, t3 élite. | t1 t2 t3 · idle · herido · desplegado (puesto vacío) · sin suministro |
| `bld_core` | Núcleo de la Colonia. Hito neutral permanente del origen. | 512×640 | ¾ frontal 30° | Módulo de aterrizaje grande con mástil y faro. Silueta única del mapa. | faro 8f · día · noche |
| `bld_scaffold` | Andamio de construcción, superpuesto durante el alta. | 384×512 | ¾ frontal 30° | Tubo, lonas y baliza. Genérico para los cinco. | 3 fases |
| `bld_rubble` | Parcela arrasada (`Parcel.raze()`) — hoy sin representación. | 384² | Cenital 0° | Cimientos torcidos y chatarra sobre la explanada. | ×2 |
| `bld_deco` | Relleno de ciudad sin función: cajas, antenas, tendedero, generador. | 192–256² | ¾ frontal 30° | Trastos que dan densidad al recinto. | ×10 |

**9 familias · ~110 ficheros** · el escalón y los añadidos sustituyen a la etiqueta «Lv7».

### 9.3 Colony infrastructure

Categoría nueva de v2: es lo que convierte parcelas sueltas en una ciudad.

| Asset | Propósito | Tamaño | Perspectiva | Estilo | Estados / variantes |
| --- | --- | --- | --- | --- | --- |
| `inf_wall` | Muralla del recinto. Conserva la lógica por lados de `drawWall()`. | 384×288 tramo | ¾ frontal 30° | Chapa y viga sobre base de piedra, contorno grueso. | 4 tramos · 4 esquinas · dañada · ×N facciones |
| `inf_gate` | Portón, donde la muralla da a la frontera atacable. | 384×384 | ¾ frontal 30° | Doble hoja con torreta de guardia; se abre al lanzar un asedio. | cerrado · abierto · animación 6f |
| `inf_tower` | Torre de esquina de la muralla. | 320×448 | ¾ frontal 30° | Plataforma con toldo y un colono asomado. | ×2 · ×N facciones |
| `inf_pipe` | Tubería entre edificios: lleva el color del recurso. | 384×144 | ¾ frontal 30° | Conducto sobre soportes con juntas y válvulas. | recta · codo · T · cruce · ×4 recursos |
| `inf_flag` | Bandera de facción en la muralla y en el minimapa. | 160×256 | ¾ frontal 30° | Estandarte de tela con el color del jugador. | ondeo 4f · ×N facciones |
| `inf_plaza` | Plaza central del recinto: donde se juntan las sendas. | 512² | Cenital 0° | Suelo apisonado con marcas y un poste de señales. | ×2 |

**6 familias · ~48 ficheros.**

### 9.4 Enemy holdings

Categoría nueva de v2, y el corazón de la nueva legibilidad: **la dificultad se lee aquí.**

| Asset | Propósito | Tamaño | Perspectiva | Estilo | Estados / variantes |
| --- | --- | --- | --- | --- | --- |
| `hld_outpost` | Escalón 1 · Avanzadilla. Celda fácil, anillos 1–2. | 384² | ¾ frontal 30° | Una tienda, un fuego, un colono. | intacta · dañada · ×2 |
| `hld_camp` | Escalón 2 · Campamento. Anillos 3–5. | 384² | ¾ frontal 30° | Tres tiendas, corral, empalizada baja, dos colonos. | intacta · dañada · ×2 |
| `hld_post` | Escalón 3 · Puesto. Anillos 6–9. | 384² | ¾ frontal 30° | Cabañas, muro de sacos, torre de vigía, bandera. | intacta · dañada · ×2 |
| `hld_fort` | Escalón 4 · Fuerte. Anillos 10–14. | 448² | ¾ frontal 30° | Empalizada cerrada, dos torres, portón, guarnición visible. | intacta · dañada · ×2 |
| `hld_bastion` | Escalón 5 · Bastión. Anillos 15+. | 512² | ¾ frontal 30° | Muro de piedra, tres torres, foso, estandartes. | intacta · dañada · ×2 |
| `hld_post_sign` | El poste con la cifra exacta de defensa, clavado en la celda. | 128×192 | ¾ frontal 30° | Estaca de madera con placa metálica y número estarcido. | normal · realzado · dañado |
| `hld_smoke` | Humo de un asentamiento castigado; se apaga con la regeneración. | 192×256 atlas | ¾ frontal 30° | Columna gris translúcida. | bucle 8f · 3 intensidades |

**7 familias · ~40 ficheros.**

### 9.5 Unit assets

| Asset | Propósito | Tamaño | Perspectiva | Estilo | Estados / frames |
| --- | --- | --- | --- | --- | --- |
| `unt_colono` | **Tu soldado.** En su puesto y en el tablero de asedio. | 256² atlas | ¾ frontal 30° | El mismo hombre que en `bld_raso`, tres escalones. | idle 4f · fire 4f · hit 2f · down 4f · ×3 escalones |
| `unt_civil` | Colonos civiles que caminan por las sendas de la ciudad. | 192² atlas | ¾ frontal 30° | Tres siluetas, con y sin carga. | walk 6f · work 4f · idle 4f · ×3 |
| `unt_milicia` | Atacante ligero: muchos, frágiles. Oleada 1. | 192² atlas | ¾ frontal 30° | Ropa de trabajo y palo, rojo rival, sin blindaje. | walk 4f · attack 3f · death 5f |
| `unt_soldado` | Atacante estándar de la guarnición rival. | 224² atlas | ¾ frontal 30° | Media coraza, casco, misma familia cromática. | walk 4f · attack 3f · death 5f |
| `unt_veterano` | Atacante pesado: pocos, mucha vida. Anillos exteriores. | 288² atlas | ¾ frontal 30° | Masa ancha, blindaje pesado; la escalada se lee en la silueta. | walk 4f · attack 3f · death 6f |
| `unt_beachhead` | La cabeza de puente del asedio: lo que vienen a desalojar. | 384×448 | ¾ frontal 30° | Estandarte, sacos y cajas; el color sigue el control. | firme · cediendo · perdido · pulso 6f |
| `unt_body` | Bulto que persiste en el tablero durante la oleada. | 192² alfa | Cenital 0° | Silueta oscura y mancha; se desvanece al acabar la oleada. | ×3 por casta |

**7 familias · ~80 fotogramas** · toda la animación es del cliente, el servidor no cambia.

### 9.6 Resource assets

| Asset | Propósito | Tamaño | Perspectiva | Estilo | Estados |
| --- | --- | --- | --- | --- | --- |
| `res_energy` | Energía. Sustituye a ⚡. | 96² master | Plano / ¾ | Icono para HUD + batería como objeto del mundo. | icono · objeto · pip · agotado |
| `res_water` | Agua. Sustituye a 💧. | 96² master | Plano / ¾ | Icono + bidón. | icono · objeto · pip · agotado |
| `res_food` | Comida. Sustituye a 🌾. | 96² master | Plano / ¾ | Icono + saco. | icono · objeto · pip · agotado |
| `res_money` | Monedas. Sustituye a 🪙. | 96² master | Plano / ¾ | Icono + caja fuerte. | icono · objeto · pip · agotado |
| `res_matter` | Materia dentro de los depósitos: lo que sube al llenarse un silo. | 384×96 tileable | Corte lateral | Chispa, líquido, grano, monedas. | ×4 recursos · superficie animada 4f |
| `res_glyph` | Glifos auxiliares: soldado, defensa, botín, terraformación, tiempo. | 96² master | Plano | Misma rejilla y grosor que los cuatro recursos. | ×5 · sólido + contorno |

**6 familias · ~44 ficheros.**
**Requisito duro: distinguibles a 16 px en escala de grises.**

### 9.7 Environment props

Categoría mucho más grande que en v1: es lo que separa un fondo de un lugar.

| Asset | Propósito | Tamaño | Perspectiva | Estilo | Estados / variantes |
| --- | --- | --- | --- | --- | --- |
| `prp_rock` | Sembrado por hash. La decoración base del planeta. | 96–256² | ¾ frontal 30° | Cantos angulosos con sombra corta. | S ×6 · M ×5 · L ×4 |
| `prp_scrub` | Matojo resistente: la única vida fuera del recinto. | 128–192² | ¾ frontal 30° | Arbusto seco, hojas rígidas, poca saturación. | ×5 |
| `prp_growth` | Vegetación de etapa 4: hierba alta, arbustos, árbol joven. | 192–320² | ¾ frontal 30° | Saturado y con contorno: es el premio, tiene que cantar. | ×8 · ondeo 4f |
| `prp_water` | Balsas y charcas dentro del recinto. | 384² | Cenital 0° | Lámina con reflejo y borde de lodo. | ×3 · brillo animado 6f |
| `prp_frost` | Escarcha y hielo suelto en biomas fríos. | 192² alfa | Cenital 0° | Costra clara translúcida. | ×4 |
| `prp_wreck` | Hitos que aparecen al abrirse la niebla: premio a explorar. | 384×448 | ¾ frontal 30° | Sonda estrellada, mástil, monolito, esqueleto de vehículo. | ×5 |
| `prp_dustdevil` | Vida ambiental: recorre el mapa lentamente. | 256×448 atlas | ¾ frontal 30° | Columna translúcida de polvo. | bucle 8f |
| `prp_fauna` | Bicho pequeño que cruza el mapa. Cuesta poco, aporta mucho. | 128² atlas | ¾ frontal 30° | Silueta simple, dos especies. | walk 6f · ×2 |
| `prp_siege_clutter` | Estructuras del asentamiento que en el tablero son escombros. | 256×288 | ¾ frontal 30° | Tienda caída, corral, sacos, cerca. Debe leerse como muro. | ×6 |

**9 familias · ~90 ficheros** · colocación por `cellHash`, sin filas nuevas en base de datos.

### 9.8 Effects

| Asset | Propósito · disparador | Tamaño | Técnica | Estilo | Duración |
| --- | --- | --- | --- | --- | --- |
| `fx_dust_puff` | Construir, pisar, morir, aterrizar. | 192² atlas | Spritesheet | Nube blanda con canto cálido. | 6f · 400 ms |
| `fx_muzzle` | Disparo de colono. | 128² atlas | Spritesheet | Destello de 3 puntas. | 3f · 90 ms |
| `fx_tracer` | Proyectil con tiempo de vuelo real. | procedural | Pixi Graphics | Trazo con estela decreciente. | 120 ms |
| `fx_impact` | Impacto en atacante. Va con hitstop de 60 ms. | 128² atlas | Spritesheet | Chispa radial y esquirlas. | 4f · 140 ms |
| `fx_steam` | Pozo funcionando; bucle continuo. | 192×256 atlas | Spritesheet | Penacho que se disipa hacia arriba. | bucle 8f |
| `fx_spark` | Placa solar funcionando; pulso por el cableado. | procedural | Partículas | Chispas recorriendo el tubo. | bucle 2 s |
| `fx_harvest` | Recolectar: la materia sale del depósito y viaja al HUD. | procedural | Partículas + tween | Objetos del recurso en arco, `easeOutCubic`. | 700 ms |
| `fx_levelup` | Ascender edificio o soldado. | 384² atlas | Spritesheet | Anillo de polvo y destello que se asienta. | 8f · 600 ms |
| `fx_conquest` | Celda conquistada. **La secuencia más importante del juego.** | 768² atlas | Spritesheet + tween | Campamento cayendo, banderas cambiando, muralla creciendo. | 2 s coreografiado |
| `fx_terraform` | Celda que sube de etapa: el verde se derrama. | procedural | Máscara animada | Barrido radial irregular. | 1,2 s |
| `fx_alarm` | Inicio de escasez, fuga, oleada entrante. | procedural | Filtro + CSS | Barrido ámbar y viñeta pulsante. | mientras dure |
| `fx_fog_lift` | Celda que entra en visión al avanzar la muralla. | procedural | Máscara de ruido | Disolución del polvo desde el centro. | 400 ms |
| `fx_float_text` | Ganancias, daño, avisos. Sustituye al único efecto actual. | procedural | Pixi Text | Cifra tabular con objeto, sombra, `easeOutQuad`. | 1 s |
| `fx_shake` | Muerte de veterano, conquista, fuga grave. | procedural | Offset de cámara | Decaimiento con ruido, 3 intensidades, desactivable. | 120–400 ms |
| `fx_weather` | Capa de polvo en suspensión y bruma de parallax. | 1024² tileable | Sprite + filtro | Textura de polvo en deriva lenta. | continuo |

**15 efectos · 7 spritesheets, 8 procedurales.**

### 9.9 UI elements

| Asset | Propósito | Tamaño | Técnica | Estilo | Estados |
| --- | --- | --- | --- | --- | --- |
| `ui_plate` | Marcos base: bloque de recursos, ficha, tooltip. | 9-slice 128² | PNG + CSS | Chapa remachada sobre madera, contorno grueso. | 3 pesos |
| `ui_button` | Toda acción del juego. Hoy son `<button>` con radio 6. | 9-slice 96² | PNG + CSS | Tecla de chapa con bisel y recorrido, letra estarcida. | ×3 variantes × idle · hover · active · disabled · loading |
| `ui_meter` | Indicador de recurso del HUD, con su objeto físico. | 384×128 | PNG + CSS | Ventana de cristal sobre chapa, marca de tope. | ×4 recursos · alarma |
| `ui_bar` | Silo, salud, control del asedio, subvención. | 384×48 | PNG + CSS | Canal metálico con relleno texturizado por recurso. | ×4 rellenos · lleno · crítico |
| `ui_cartela` | Pestañas del tablón lateral. Hoy son cuatro emoji en cajas. | 192×128 | PNG + CSS | Cartela de madera colgada de un gancho. | idle · hover · active |
| `ui_icons` | Set completo, ~30 glifos. Elimina los 22 emoji. | 64² en rejilla 24 | SVG → atlas | Trazo grueso, esquinas redondeadas, un acento por icono. | sólido · contorno · deshabilitado |
| `ui_cursor` | Cursores del juego. Hoy solo `grab`/`grabbing` del navegador. | 64² con hotspot | PNG cursor | Guante de trabajo, no flecha del sistema. | default · grab · place · attack · invalid |
| `ui_grid` | **La superposición de interacción** (ley II). | 384² tileable | Pixi Graphics | Rejilla de agrimensor con cuerda y estacas. | válida · inválida · resaltada |
| `ui_minimap` | Marco y blips del minimapa nuevo. | 384² | PNG + RenderTexture | Mapa de papel sobre tablilla con clip. | propio · ajeno · asedio · aviso |
| `ui_toast` | Avisos del mundo (conquista ajena, escasez). Hoy no existen. | 9-slice 96² | PNG + CSS | Nota clavada con chincheta. | info · aviso · crítico |
| `ui_modal` | Ajustes, confirmaciones, resultado de asedio. | 9-slice 192² | PNG + CSS | Escotilla con cierres; velo con polvo y desenfoque. | abrir/cerrar 300 ms |
| `ui_boot` | Arranque y carga: la colonia poniéndose en línea. | 1920×1080 | Canvas + CSS | Registro estarcido sobre chapa; ruedecilla de válvula en vez de spinner. | secuencia 2–4 s |
| `ui_type` | Par tipográfico embebido con cifras tabulares. | 2 familias | WOFF2 base64 | Display robusta con carácter + técnica condensada para datos. | **tabular obligatorio** |
| `ui_scroll` | Raíl y pulgar propios. Hoy son barras nativas del SO. | CSS | CSS | Canal hundido, pulgar de cuero. | idle · hover |

**14 familias · ~120 piezas** · la fuente y el set de iconos son los que más cambian la
percepción por hora invertida.

### Total y orden de compra

**~590 ficheros repartidos en 95 familias.** Es un 40 % más que v1, y el sobrecoste está casi
todo en dos sitios: los asentamientos rivales y la decoración del paisaje. Los dos son
exactamente lo que hace que el mapa parezca un mundo, así que es donde debe ir.

Si hay que priorizar con presupuesto corto:

1. Par tipográfico + set de iconos
2. Parches de bioma + pinceles de transición
3. Los seis edificios a un solo escalón
4. Los cinco escalones de asentamiento rival
5. Etapas de terraformación
6. Muralla, portón y sendas
7. Decoración del paisaje
8. Efectos y sonido
9. Escalones 2 y 3 + añadidos por nivel
10. Animación de unidades
11. Arte de HUD

Con los cuatro primeros puntos ya no se parece a una aplicación web.

---

## 10. Plan de implementación por fases

Ordenadas por dependencia real. Las fases 00 y 01 **no necesitan casi ningún asset** y son las
que más cambian la sensación.

### Fase 00 · Migración a PixiJS

`Sin assets` · `Desbloquea todo` · `Riesgo medio`

- Montar Pixi dentro de React: un componente que crea la `Application` y la destruye al
  desmontar. `GamePage`, el enrutado, el auth y la API no se tocan.
- Portar `MapCanvas` a una escena con contenedores por capa: terreno, colonia, rivales,
  unidades, efectos, superposición.
- Portar `SiegeCanvas` a su propia escena.
- Conservar tal cual la lógica de cámara, hit-testing, `city.js`, `terrain.js`, `economy.js` y
  `army.js`.
- Capa de tokens CSS y hoja de estilos real; los `const styles` inline salen de los componentes.
- Utilidades de tween y easing; capa de tooltip propia; barras de scroll; cifras tabulares.
- Ampliar el arnés de captura de `mapcheck.html` a comparación antes/después.

**Entregable:** los mismos gráficos, pero a 60 fps, nítidos, con solapes y con cámara que se
mueve. **Gratis por el cambio de motor:** DPR, bucle continuo, orden en Z y filtros — que en v1
eran trabajo manual de la fase 00.

**Riesgo:** es la fase con más incógnita del plan. Recomiendo hacerla como *spike* de un día
sobre `MapCanvas` antes de comprometerla, para medir el coste real.

### Fase 01 · Paleta, tipografía e iconos

`~35 assets` · `Depende de 00` · `Riesgo bajo`

- Paleta de óxido y verde en todos los componentes; fuera la paleta Flat UI.
- Par tipográfico embebido como data URI, con cifras tabulares en todo dato.
- Set de ~30 iconos; se retiran los 22 emoji.
- Fuera la rejilla dibujada; primera versión de la superposición de interacción.

**Entregable:** deja de parecer una plantilla. La fase más barata y la que más se nota en una
captura.

### Fase 02 · El mundo pintado

`~60 assets` · `Depende de 00` · `Riesgo medio-alto`

- Sistema de biomas: parches, pinceles de transición y máscaras, generado desde `cellHash`.
- Composición por chunks en `RenderTexture`, con presupuesto de dibujo y culling.
- Capa de decoración densa sembrada por hash.
- La celda sube a 96 px base; zoom recalibrado a 0,5–2,0.
- Niebla convertida en tormenta de polvo, con disolución al abrirse.
- Parallax de tres capas.

**Entregable:** el mapa deja de ser una cuadrícula y pasa a ser un planeta.

**Riesgo principal del plan:** bordes orgánicos deterministas es el problema técnico más difícil
de v2. Conviene prototiparlo con arte de relleno antes de encargar los parches definitivos.

### Fase 03 · La colonia

`~200 assets` · `Depende de 02` · `Riesgo medio`

- Cinco edificios más el núcleo, a tres escalones, cuatro estados y añadidos por nivel.
- Muralla, portón y torres como arte real, conservando la lógica por lados de `drawWall()`.
- Sendas, tuberías, plaza, explanadas y relleno de ciudad.
- Cuatro etapas de terraformación con bordes difuminados y regresión visible.
- Colonos civiles caminando por las sendas.
- El nivel deja de ser texto; el silo pasa de barra a depósito.

**Entregable:** cruzar la puerta se siente como entrar en un invernadero. El arco de color del
juego queda en pie.

### Fase 04 · Los colonos rivales y la conquista

`~90 assets` · `Depende de 02` · `Riesgo bajo`

- Cinco escalones de asentamiento, derivados de `defence` y `ring` en cliente.
- Estado dañado ligado a `Parcel.current_defence()`, con humo que se apaga al curarse.
- Secuencia de conquista de 2 s.

**Entregable:** la dificultad se lee en el mapa. Es la fase que retira el último resto de
data-viz y la que arregla el problema de accesibilidad de la rampa verde↔rojo.

### Fase 05 · Combate

`~80 assets` · `Depende de 00` · `Sin cambios de servidor`

- Reproducción recoreografiada: easing por tick, hitstop, retardo de impacto.
- Colono y tres castas de atacante animados; cabeza de puente con estados.
- El tablero pasa a ser el interior del asentamiento.
- Franja de peligro y cobertura conservadas, redibujadas como zonas vivas.
- El control se pinta en el suelo alrededor de la cabeza de puente.
- Anticipación de oleada: cuerno, marcadores, cuenta atrás.

**Entregable:** el asedio pasa de simulación legible a batalla. La arquitectura ya lo permitía;
solo faltaba la puesta en escena.

### Fase 06 · HUD y carcasa de juego

`~120 assets` · `Depende de 01` · `Riesgo medio`

- HUD como equipo de campaña; esquinas libres, centro para el mapa.
- Reloj de hambruna propio; depósito de cosecha con palanca.
- Panel lateral convertido en tablón de la colonia.
- Arranque diegético, menú principal sobre paneo del planeta, login como registro de tripulación.
- Ajustes reales: volumen, movimiento reducido, modo daltonismo, escala de interfaz.
- Aterrizaje de la primera partida como secuencia, sobre `bootstrap_colony()`.
- Minimapa.

**Entregable:** el borde de la aplicación deja de ser una web app. Se abre y se sabe que es un
juego antes de jugar.

### Fase 07 · Jugo y sonido

`~15 efectos + 20 sonidos` · `Depende de 00` · `Mayor retorno por hora`

- Matriz completa de 25 momentos con respuesta visual.
- Secuencia de conquista, barrido de terraformación, celebración de ascenso.
- Veinte efectos de sonido, lecho ambiente de viento y zumbido, y un tema.
- Sacudida, destellos y hitstop calibrados, todos desactivables.

**Entregable:** deja de parecer un juego y empieza a sentirse como uno.

### Fase 08 · Pulido, rendimiento y accesibilidad

`Sin assets nuevos` · `Transversal`

- Presupuesto de dibujo por nivel de detalle, culling y chunks; a zoom 0,5 hay mucho mapa.
- Atlas empaquetados, precarga con la pantalla de arranque, WebP con reserva.
- Modo seguro para daltonismo verificado con simulación de deuteranopia y tritanopia.
- `prefers-reduced-motion` respetado en todo el sistema de efectos.
- Capturas de regresión visual por fase en el arnés de `mapcheck.html`.

**Entregable:** se puede publicar y sostener, y se puede seguir cambiando el arte sin romper
lecturas.

---

## 10bis. El asedio: tres circuitos y cinco guarniciones

Sección nueva. El asedio era la parte más floja del juego y el diagnóstico es concreto.

### Por qué era soso

Seis causas, y solo una era el mapa:

1. **Una sola clase de atacante y una sola de soldado.** Sin roles no hay decisión: no hay
   nada a lo que responder de forma distinta.
2. **Había una jugada dominante y el juego la explicaba.** Los atacantes golpean a distancia
   1 y los soldados disparan a 2, así que plantarse a distancia exactamente 2 del camino y
   repartirse es óptimo *siempre*. Resuelto el puzle una vez, está resuelto para toda la
   partida — y el panel de ayuda lo contaba, con razón, porque esconderlo solo lo habría
   hecho tedioso.
3. **El tablero era aleatorio, no diseñado.** Escombro repartido al azar con una comprobación
   de conectividad produce manchas amorfas, y como la ruta salía de un BFS cuesta abajo,
   acabab siendo casi una recta al centro. Todos los tableros se jugaban igual.
4. **Las oleadas eran homogéneas.** La tercera era la primera con más vida.
5. **Durante una oleada no se puede hacer nada.** Consecuencia de que el servidor simule de
   una pasada, y es un precio que merece la pena — pero exige que la decisión *entre* oleadas
   sea rica, y no lo era.
6. **No se puede perder de golpe.** El control se drena y las oleadas siempre se juegan
   hasta el final. Está bien como red de seguridad, pero quita tensión.

La propuesta que resuelve 3 y 4, y prepara el terreno para 1 y 2: **pocas arenas, dibujadas a
mano, y la dificultad en los mobs.** Tres circuitos que el jugador *aprende* y una composición
de oleada que tiene que *leer*. Es cómo funciona un tower defence que aguanta cien partidas.

### Los tres circuitos — ✅ implementados

En `backend/src/marsform/boards.py`, como plantillas de texto. Cada uno enseña una lección, y
las tres son incompatibles: lo que es bueno en uno es malo en otro.

| | La Serpiente | Las Pinzas | El Desfiladero |
| --- | --- | --- | --- |
| **Tamaño** | 13×11 | 13×11 | 15×9 |
| **Entradas** | 1 | 2, enfrentadas | 1 |
| **Ruta** | 35 casillas | 21 (dos arcos) | 13 |
| **Lección** | Repartir a lo largo del recorrido | Elegir a qué frente renuncias | Disparar desde detrás del muro |
| **Huecos seguros** | Dos galerías enteras | Pocos, y pegados a la plaza | Cuatro alcobas selladas |
| **Cobertura del mejor hueco** | 10 casillas (dos pliegues) | Un tramo de cada arco | 5 casillas del pasillo |

- **La Serpiente** dobla el camino tres veces, y las filas y3 e y7 quedan a distancia 2 de los
  tramos de arriba y de abajo: un soldado ahí cubre dos pliegues y no recibe un golpe. Es el
  tablero que enseña las reglas.
- **Las Pinzas** manda un arco por arriba a la izquierda y otro por abajo a la derecha; solo se
  tocan en la plaza del objetivo. Cubrirlos de lejos exige partir el ejército. Hay huecos —
  (7,3) es el mejor — que cubren un tramo de cada arco, pero están junto a la plaza: comprarlos
  significa dejar que lleguen casi hasta el final antes de recibir fuego.
- **El Desfiladero** invierte todo: la ruta es un tercio de la de la Serpiente, y solo hay
  cuatro puestos buenos — alcobas **selladas**, a las que ningún atacante puede llegar, a
  distancia 2 del pasillo. Se apoya en que **no hay línea de visión**: `_nearest` mide
  distancia Chebyshev y nada más, así que un muro protege al soldado pero no frena su disparo.
  Es la convención del género y aquí es la lección.

**Los dos primeros anillos son siempre La Serpiente.** No es una concesión: una colonia
aterriza con *un* soldado y Las Pinzas tiene dos entradas, así que ese tablero es
matemáticamente imposible para el ejército de apertura. Lo demostró la suite al cambiar los
tableros — la apertura pasó de ganar cuatro celdas a perderlas todas. Las arenas se desbloquean
empujando la frontera.

Los tres diseños están cubiertos por `BoardDesignTests`, que comprueba lo que no se ve leyendo
la plantilla: que toda entrada llega al objetivo, que hay sitio seguro, que las tres rutas
tienen longitudes distintas, que los dos arcos de las Pinzas no se solapan, y que las alcobas
del Desfiladero están selladas *y* cubren el pasillo. Una roca de más deja una entrada sin
camino; una de menos abre un atajo que se come el circuito.

### Las castas y las guarniciones — ✅ implementadas

Aquí es donde se arreglan las causas 1 y 2, y donde va la dificultad. El tablero se aprende; la
guarnición es lo que cambia. Cinco castas, y cada una rompe una suposición distinta:

| Casta | Velocidad | Vida | Drenaje | Qué rompe |
| --- | --- | --- | --- | --- |
| **Guerrero** (`milicia`) | 2 (base) | 1× | 1× | Nada: es la referencia contra la que se leen las demás. |
| **Saltador** (`corredor`) | **1 (doble)** | 0,45× | 1× | Los huecos de cobertura: cruza el tramo antes de comer suficientes disparos. |
| **Guerrero blindado** (`soldado`) | 2 | 1,6× | 1,2× | El pico de daño: pide fuego sostenido, no una emboscada. |
| **Tanque** (`bruto`) | 3 (mitad) | **3,6×** | 1,6× | Contar cuerpos: se lleva la vida de cuatro, así que vienen menos y duran más. |
| **Escupidor** (`zapador`) | 2 | 0,7× | **3×** | **La fuga tolerable.** Un solo escupidor colado cuesta el triple de terreno. |

**Desviación consciente respecto al diseño original.** Aquí el Zapador tenía alcance 2 para
poder pegar a los soldados «seguros». Eso ya no existe: los soldados **no tienen vida** y los
atacantes **no les pegan** —ver la cabecera de `siege.py`—, así que el rol se trasladó al único
recurso que sí está en juego, el control del terreno. Rompe la misma costumbre por otro lado:
antes castigaba esconderse a distancia 2, ahora castiga dejar pasar «solo uno». Por la misma
razón cae la regla del *soldado-tapón*: plantarse en la ruta sería un muro invulnerable, así que
`placeable()` lo prohíbe y la ruta se cubre desde fuera.

**La vida total no la tocan las castas.** `plan_waves` reparte la misma bolsa de vida entre los
huecos en proporción al multiplicador de cada casta, así que un Ariete de 240 de defensa y una
Horda de 240 traen exactamente la misma vida que disparar. Es lo que mantiene honesto el número
del poste: cambia el problema, no la escala. `RosterTests.test_the_health_budget_survives_the_mix`
lo fija sobre catorce anillos.

Las oleadas dejan de ser homogéneas: cada celda tiene su **guarnición**, elegida por el hash de
la celda entre las que su anillo habilita, y cada guarnición trae **tres bolsas** escritas a
mano, una por oleada, porque la escalada dentro del asedio también es diseño:

- **Horda** (anillo 0+) — milicia, y un blindado en la tercera. La que enseña el tablero.
- **Enjambre** (3+) — saltadores. Castiga la cobertura fina y repartida.
- **Falange** (5+) — blindados a paso de marcha, con un tanque al final.
- **Zapa** (7+) — escupidores escoltados por saltadores: cada fuga cuesta el triple.
- **Ariete** (9+) — tanques. Pocos cuerpos, mucho aguante.

Los dos primeros anillos son siempre Horda por la misma razón que son siempre La Serpiente: con
un soldado y sin haber visto nunca un bicho, una guarnición mixta no es un reto, es una pared.

El tipo viaja en `k` en cada frame, que es lo que permite al cliente pintar la silueta que toca
—las cinco están en `CASTES` de `render/fighters.js`— y que el jugador **vea** lo que le viene
sin leer un tooltip. `force_summary` lleva además el desglose por casta, para el informe.

Una regla que conviene dejar por escrito porque el diseño se apoya en ella:

- **No hay línea de visión.** Es lo que hace funcionar El Desfiladero. Se conserva.

---

## 10ter. La economía del asedio y el nivel del jugador

### Por qué hacía falta

El tablero no tenía **ninguna** decisión antes de la primera colocación. El plantel era gratis, así
que llevar todo lo que tuvieras era siempre correcto: no había nada que repartir, y por tanto nada
que pensar hasta después de plantar. Todo el juego dependía de una sola pregunta —*dónde*— y eso es
la mitad de un tower defence.

Falta la otra mitad: **cuánto**. Y para que «cuánto» sea una pregunta hace falta un recurso escaso.

### El presupuesto

Cada asedio tiene su propio dinero. Empieza en función del nivel del jugador y **muere con el
asedio**.

Las tres alternativas y por qué no:

- **El dinero de la colonia.** Cada intento competiría con los edificios, y dos derrotas seguidas
  dejarían al jugador sin nada que hacer en ninguna de las dos mitades del juego. Perder tiene que
  costar tiempo, que es lo que costaba.
- **Fijo para todos.** El veterano tendría exactamente las mismas opciones tácticas que el que
  acaba de aterrizar, así que subir de nivel no abriría nada.
- **Sin presupuesto, limitado solo por el plantel.** Es lo que había.

Los costes salen de lo que la unidad **hace en el tablero**, no de lo que cuesta su puesto: tirador
40 como referencia, criogénica 55 porque multiplica a las demás, mortero 85 porque una sola pieza
puede cerrar una horda. En un tablero solo caben tantas posiciones seguras, así que llevar mortero
es no llevar tirador, y ahí está la decisión que faltaba.

### El ingreso

- **Por baja**, en cifras absolutas por casta: saltador 4, guerrero 6, blindado 9, escupidor 12,
  tanque 22. Absolutas y no derivadas de la vida a propósito — la vida de una oleada se reparte
  según la defensa de la celda, así que derivarlo haría que el mismo bicho pagara el triple en el
  anillo 12 y el presupuesto creciera con el anillo en vez de con el nivel.
- **Por oleada cerrada**, y la prima crece con el número de oleada: aguantar la tercera paga más
  que aguantar la primera, así que el dinero llega cuando el tablero se pone difícil.

Con eso el asedio tiene arco: se empieza con poco, se aguanta, y las bajas financian el resto.
Guardarse dinero para reforzar por donde se rompa la línea pasa a ser una jugada.

### Refuerzos en caliente

Se puede plantar **con la oleada corriendo**, y eso choca de frente con la arquitectura: una oleada
se resuelve de una pasada y viaja al navegador como grabación, así que no hay ningún simulador
corriendo al que avisar.

La solución aprovecha la única propiedad que el simulador siempre ha tenido: **no tiene dados**. Un
refuerzo se apunta con el tick en el que entró y la oleada se **rehace entera**. Como es una
función pura de sus argumentos, los ticks anteriores al refuerzo salen idénticos bit a bit, así que
el cliente sustituye su lista de ticks y sigue reproduciendo donde estaba, sin salto y sin rebobinar.

Tres detalles que sostienen esto:

- **El tick lo pone el servidor**, no el cliente — `Siege.playhead` lo saca de cuándo se lanzó la
  oleada. Si lo mandara el cliente, un refuerzo «en el tick 0» de una oleada ya vista reharía la
  oleada entera con una unidad más, que es repetir la tirada.
- **El desenlace se aplaza.** Cerrar un asedio captura la celda y paga el botín, y eso no se puede
  deshacer si todavía puede llegar un refuerzo. Así que queda en `Siege.pending` y se aplica cuando
  la grabación se termina de ver.
- **Nada queda colgado.** «¿Se está reproduciendo?» es una resta contra el reloj, no una bandera
  que el cliente tenga que apagar: una pestaña cerrada a mitad de oleada se liquida sola en la
  siguiente petición.

Rehacer parte siempre de dos fotos —`wave_control` y `wave_budget`— en vez de acumular sobre el
estado actual. Acumular funciona la primera vez y cobra dos veces a la segunda.

### El nivel

`Player.xp` se almacena; **el nivel se deriva**. Dos columnas que dicen lo mismo acaban discrepando,
y cuando lo hacen no hay forma de saber cuál miente. La curva es un escalón lineal sobre un total
cuadrático —`STEP * L` para pasar de `L` a `L+1`— que tiene forma cerrada en las dos direcciones y
no necesita tablas.

La experiencia sale de las dos cosas que el jugador hace, con la jerarquía explícita: **tomar
terreno** paga por punto de defensa (la fuente principal, porque es de lo que va el juego) y
levantar la colonia paga bastante menos. Un jugador que solo construye avanza, pero despacio.

Los fondos del asedio crecen **linealmente** con el nivel, no exponencialmente: lo que abre el nivel
es cuántas piezas caben en el tablero, y con un presupuesto exponencial el veterano llenaría la
arena de morteros y la colocación dejaría de ser una decisión.

### La colocación

Y con el dinero en juego, la interacción tenía que cambiar. Antes la bandeja **preseleccionaba** al
mejor soldado, lo que con un plantel gratis era inofensivo; con coste, un clic distraído sobre el
tablero gasta presupuesto que nadie quería gastar.

Ahora: nada elegido de salida, se elige una ficha y **la unidad se lleva en el cursor**. La casilla
bajo el ratón se pone verde o roja según la misma regla que aplica el servidor, y debajo se
pinta **la sombra de su alcance**, que es la pieza que faltaba: responde a «¿desde aquí cubro el camino?»
*antes* de gastar. Hasta ahora había que plantar para saberlo.

Un clic deposita. Pulsar la ficha que ya llevas la suelta — sin eso, elegir por error obliga a
plantarla en algún sitio para dejar de llevarla.

---

## 10quater. Cuatro lecturas que el mapa no daba

Cuatro cosas que el jugador tenía que adivinar mirando la ciudad, y lo que las contesta ahora. Las
cuatro salen de la misma queja —«esto no se ve»— y las cuatro se resolvieron con la misma regla: si
una cifra decide algo, tiene derecho a estar en el mundo; si no, vive en el panel.

### La barra de la obra, horizontal y con el reloj

Una obra —de edificio o de conquista— llevaba **un arco ámbar** pintado en el suelo, con el argumento
de que una barra es interfaz y un anillo es una marca de agrimensor. El argumento era bueno y el arco
no se leía: para saber si una obra va por la mitad o por tres cuartos hay que estimar un ángulo sobre
una elipse en perspectiva, con las máquinas encima. Ahora es una **barra horizontal encima de la
celda, con el tiempo que falta escrito** (`shapes.workBar`).

Lo que justifica la cifra dentro del mundo es qué pregunta contesta: de una obra no se quiere saber
la fracción, se quiere saber *si da tiempo a hacer otra cosa*. «3 m» contesta eso y un arco al 60 % no
— y la chapa es la misma que ya lleva el contador de monedas de un banco, así que el mapa no aprende
un lenguaje nuevo. Una obra parada la pinta en rojo y escribe «—»: parada no es lenta.

### La norma del nivel: zócalo y galones

> «Los upgrades de las placas solares no se ve muy bien en qué tramo están. De hecho me pasa en todos
> los edificios. Deberíamos inventar alguna norma para que se vea desde el mapa.»

Y no se veía por tres motivos a la vez: el edificio crecía un 4 % por nivel y solo hasta el 4; los
galones se dibujaban a **tamaño fijo** —cinco píxeles— mientras la celda pasaba a medir 96; y eran del
mismo hueso que todo lo demás. Tres motas de polvo debajo de la silueta.

La norma nueva vale para **todos** los edificios y usa dos canales:

* **El zócalo** dice el tramo con **masa**: una terraza de hormigón por tramo, apiladas. Un edificio
  de tramo 4 está subido a una plataforma de cuatro escalones y se ve desde el otro lado del mapa sin
  contar nada. Es diegético: quien sube una fábrica le levanta el firme.
* **Los galones** lo dicen con **cuenta y color**, ya escalados a la celda, sobre el escalón de
  abajo: hormigón, cobre, plata, oro y aleación. Es la lectura de cerca y el desempate, y cumple la
  regla de accesibilidad — el color nunca es el único canal.

El tramo es **relativo al techo de cada edificio** (`buildings.tierOf`): el nivel 1 es el tramo 1 y el
nivel máximo el 5, y en medio se reparte a partes iguales. La primera versión repartía de cuatro en
cuatro y era peor de lo que parece — un taller de serie 2, 3 o 4, o sea la primera hora entera, salía
igual que uno recién puesto. Con el reparto relativo **la primera mejora ya se ve**, que es lo que se
pedía. El nivel exacto sigue viviendo en el panel: eso es una cifra de formulario.

### Las fábricas: más grandes, y el emblema en el portón

Las seis fábricas son la misma nave a propósito (ver el bloque de `render/factories.js`), y lo que las
distinguía era **el color de una puerta de doce píxeles**. Con seis colores en el mapa eso no es
reconocer, es adivinar. Ahora la nave es un 17 % más grande, el portón es media fachada, y lleva **el
emblema del componente pintado encima**, grande, en el color del producto sobre chapa oscura — el
contraste más alto que tiene la paleta. Sigue sin ser interfaz: es pintura sobre una puerta, como el
número en la de un almacén.

### El foco: pulsar un recurso enciende quién lo produce

La fila del HUD dice «te sobran 12 de piezas» y lo siguiente que uno quiere saber es *cuáles son mis
fábricas de piezas*. Con cincuenta edificios en la ciudad, eso era pasar el ratón por todos. Ahora
**cada pozo de la fila se pulsa** y los edificios que producen ese recurso se marcan con un aro de su
color en el suelo (`overlay.spotlightRing`); volver a pulsarlo apaga.

Tres decisiones: el aro va **en el suelo y sin cifra** —lo que se pregunta es *dónde*, y el *cuánto*
está en el pozo que se acaba de pulsar—; va **debajo de todos los edificios**, porque si se pintara
con cada uno el de delante taparía medio aro al de detrás; y el Núcleo se enciende con las monedas,
porque la subvención también es dinero y se cobra pulsándolo igual que un banco.

## 10quinquies. Dos pantallas de consulta

Ninguna de las dos se juega: se abren, se miran y se cierran. Y las dos existen porque el mapa de
jugar contesta muy bien una pregunta —«¿qué hago con esta celda?»— y muy mal las otras dos.

### El sector entero, en pequeño

> «Quiero un botón que abra un mapa y que me muestre el mapa entero en pequeño, para yo ver cómo voy
> del juego.»

El mapa de jugar viaja por ventanas porque el sector son 10.201 celdas a 96 píxeles. Esto es lo
contrario: **todo, y ningún detalle**. Cinco píxeles por celda, cuatro colores —tu suelo, tus
edificios, tus talleres, tus obras— más las arenas en rojo, los anillos cada diez y el Núcleo.

Tres decisiones:

* **Las arenas salen aunque no sean tuyas.** En un mapa de «cómo voy», la mitad de la respuesta es
  «y ahora hacia dónde», y las arenas son los sitios a los que ir.
* **Nada de niveles ni de caudales.** A cinco píxeles no se puede enseñar un nivel, y añadirlo sería
  un plano que hay que aprender a leer para contestar una pregunta de un vistazo.
* **Se pulsa y la cámara va.** Un mapa de situación que no lleva a ningún sitio obliga a buscar a
  mano lo que acabas de ver.

Y se ganó el sueldo el primer día: dibujado el sector entero, **los cofres salían en diagonales
perfectas**. El hash de una celda es lineal en x y en y, así que su resto módulo catorce también lo
es — invisible celda a celda, obvio en un plano. Es el mismo fallo que ya habían tenido los nidos de
jefe y se arregla igual: rebotar el hash sobre sí mismo. Ver `terrain.has_chest`.

### El inventario de edificaciones

> «Que me muestre las que ya tengo / las totales, incluso aunque no haya construido nada (puedo tener
> un 0/1). Así también sabré cuántas grúas, torres vigías, etc. hay en el juego.»

El catálogo entero, con tres clases de denominador porque son tres cosas distintas: lo **enterrado**
tiene un total de verdad —tres grúas, tres vigías— y al lado cuántas quedan sin desenterrar en esta
partida; lo **único** es 0/1 por definición; y el resto no tiene tope, así que va la cifra sola.

Vive detrás del interruptor de depuración porque puede que no se quede («no sé si es una feature que
implementaré o no»), pero está escrita como una pantalla de jugar y no como un volcado: el día que se
decida que es del juego, lo único que hay que mover es el botón.

## 10sexies. Dos superficies, una tecla y una ficha en la mano

La consola tenía cuatro pestañas y **un** sitio para contenido, y de ahí salían tres problemas que
parecían tres y eran uno.

### La celda se va a su ventana

> «Cuando clicas a una celda ya no debería ser en el menú, sinó como un popup también a la derecha. El
> menú será básicamente para la construcción.»

Con una sola superficie, la celda y el catálogo se turnaban: abrir el catálogo tapaba la parcela que
estabas mirando y volver a la parcela cerraba el catálogo — justo las dos cosas que hay que comparar
para decidir qué construir. Ahora son dos objetos con dos trabajos: **la consola es de dónde salen
los edificios** y **el popup es qué hay en esta casilla**.

El popup se aparta de la consola con `--dock-w`, la misma variable que ya recolocaba los controles
del mapa, así que las dos ventanas nunca se pisan y no hay nada que coordinar. Y no es modal: se
puede pulsar otra celda con él abierto, que es lo normal.

Al pulsar una celda ahora se abre **una de las dos, no las dos**: un solar tuyo abre el catálogo
—porque su única pregunta es «¿qué pongo aquí?»— y cualquier otra celda abre su popup sin tocar la
consola. Antes una sola función decidía «¿abro la consola?» para las cuatro clases de celda; pulsar
suelo libre abría de par en par un menú de construcción que no tiene nada que ver con conquistar. Ver
`selection.opensCatalogue` y `opensDetail`.

### Tres secciones, deducidas del catálogo

> «1 - Recursos (marcada por defecto): placas solares y bancos. 2 - Piezas: plantas y talleres.
> 3 - Otros: cochera, almacén y todo lo demás.»

Veintitantas fichas en una rejilla ordenada por el `order` del plano convertían «quiero otra placa»
en un barrido visual. Las tres secciones son **las tres preguntas** con las que se abre este menú: lo
que da lo que se gasta, la cadena de componentes, y lo que no produce nada y compra una regla.

La sección de cada ficha **se deduce del plano** —qué clase es y qué produce— en vez de escribirse
clave por clave: una lista a mano es una segunda copia del catálogo, y el día que aparezca la fábrica
del séptimo componente saldría sin sección o no saldría. Ver `game/catalogue.js`.

De paso salió a la luz que **dos fichas no comunicaban**: «no tengo ni idea de para qué sirve la
depuradora ni la batería del sitio», dicho por el dueño del juego. Son las dos únicas edificaciones
cuyo efecto no se ve en el mapa ni en un contador, y las dos lo contaban en su jerga — la batería
todavía hablaba de bombardear «una celda enemiga», lenguaje de un tower defence que dejó de ser el
modo por defecto hace cuarenta migraciones. Lo que hace de verdad es **acortar la obra**, porque la
defensa de una celda *es* su trabajo. Ver `0053_la_depuradora_y_la_bateria_se_explican`.

### Escape, en una pila

> «La tecla escape debería funcionar en muchos contextos. Por ejemplo, si estoy en el mapa, debería
> quitarme la selección de celda y contraer el menú.»

Escape significa una sola cosa —«deshaz lo último que abrí»— y por eso no puede resolverlo cada
pantalla por su cuenta: con el mapa, el diálogo del barrido y el mapamundi escuchando la tecla cada
uno a su aire, una pulsación los cierra los tres. Lo que hace falta es un orden, y el orden ya
existe: **el último que se abrió es el primero que se cierra**. Así que quien atiende Escape se
apunta a una pila mientras está vivo y la tecla llama solo al último (`hooks/useEscape.js`). Nadie
declara prioridades — que es el número que se queda desfasado en cuanto aparece una pantalla nueva.

En el mapa, la capa de abajo va «primero los modos, luego lo que se ve»: apuntando una batería, con
una ficha en la mano o con celdas marcadas, Escape deshace **eso** primero, porque es lo último que
el jugador ha pedido. Cuando no queda ningún modo, la tecla hace las dos cosas de golpe —suelta la
celda y cierra la consola—, porque es un solo gesto: «déjame ver el mapa».

### La ficha que no se suelta

> «Si al instalar un edificio se tiene apretado Ctrl, no se desmarque el edificio para poder instalar
> más de uno.»

Un arrastre no se puede continuar —el navegador lo da por terminado al soltar— así que lo que
continúa es **el modo**: con Ctrl puesto al instalar, la ficha se queda en la mano, y a partir de ahí
cada clic en el mapa levanta otro, con el cuadrado verde o rojo bajo el cursor para decir si cabe.
Ocho placas solares pasan de ocho arrastres a un Ctrl y ocho clics.

Tres gestos y ninguna tecla nueva que aprender: **Ctrl + clic** en la ficha la coge (y planta de paso
si hay una parcela elegida), **clic** en el mapa planta otro, **Escape** o un clic en la ficha la
suelta. Y un error del servidor no echa del modo a quien está plantando en fila: lo dice en la
consola y la ficha sigue en la mano.

## 11. Decisiones abiertas

### 1 · ¿«Realista» es ilustración pintada o fotorrealismo?

Este documento asume **ilustración pintada con volumen y contorno**, que es lo que se ve en la
referencia y lo que hace legible un juego de celdas. Fotorrealismo —textura satelital,
edificios renderizados— multiplicaría el coste de assets, obligaría a Three.js o a un motor 3D,
y haría más difícil distinguir un huerto de un banco de un vistazo.

**Recomendación:** ilustración pintada. Si lo que quieres es lo otro, hay que rehacer las
secciones 4, 7 y 9 y el presupuesto se va a otro orden de magnitud.

### 2 · ¿Marte con verde de premio, o planeta verde de partida?

Este documento apuesta por **mundo naranja, colonia verde**: la referencia es verde de entrada,
pero aquí el verde es lo que compras, y eso es mejor arco y sale gratis del tema que ya tiene el
juego. El coste es que el mapa arranca menos atractivo que el de la referencia.

**Recomendación:** mantener el óxido. Si en pruebas el arranque resulta gris de más, se
compensa subiendo la riqueza del paisaje —cañones, hielo, hitos— antes que tocando el arco.

### 3 · ¿Etapa de terraformación derivada o persistida?

La primera versión se deriva de nivel, edificio y vecinos: cero cambios de esquema. Persistirla
en `Parcel` permitiría progreso independiente del edificio y regresión con histéresis, pero abre
una migración y una regla de balance nueva.

**Recomendación:** derivada en la fase 03; persistida solo si acaba siendo una mecánica y no una
capa visual.

### 4 · ¿El asentamiento rival es solo visual o tiene mecánica?

Ahora mismo sería puro decorado derivado de `defence`. Podría ser más: un tipo de guarnición que
cambie la composición de las oleadas, un botín distinto por escalón, colonos rivales que
contraatacan. Todo eso sí toca el servidor.

**Recomendación:** decorado derivado en la fase 04. Si funciona narrativamente, promoverlo a
mecánica es una segunda conversación, y buena.

### 5 · ¿Arte generado o encargado?

`frontend/ASSETS.md` ya lleva prompts consistentes y apunta a Kenney y OpenGameArt. El registro
ilustrado con contorno grueso es **más** tolerante a la generación que el diorama de v1, porque
el contorno unifica. Pero 590 ficheros con luz y grosor de línea coherentes es mucho para dejar
al azar.

**Recomendación:** generado con prefijo de prompt idéntico para todo el set, pasada manual de
contorno y luz, y **el terreno y la muralla encargados o hechos a mano** — son las dos piezas
donde una incoherencia se ve en cada pantalla.

### 6 · El Núcleo dentro de la muralla — ✅ decidido: la muralla es solo visual

El Núcleo es donde están la subvención y el mercado, y la muralla dice ahora que está *dentro
de tu ciudad*. Mecánicamente no cambia nada: `claim_stipend` y `sell_food` siguen siendo
llamadas por jugador sin condición de adyacencia, así que cualquiera cobra y vende esté donde
esté.

**Decisión: la muralla es meramente visual.** El Núcleo es un bien común que usa todo el mundo;
encerrarlo es una casualidad geométrica de quien aterrizó al lado. Nada que implementar en el
servidor.

Queda anotado que la alternativa —condicionar el acceso a rodear el Núcleo— es un candidato
fuerte de mecánica, porque convertiría el centro del mapa en el objetivo más disputado del
juego. Pero es una regla de balance, y no debe colarse como efecto secundario de una decisión
de arte.

### 7 · ¿Cuántas facciones?

Hoy hay dos colores en `drawWall()`: el tuyo y «de otro». Con colonias rivales visibles hace
falta decidir si dos jugadores distintos deben distinguirse entre sí.

**Recomendación:** dos facciones en la fase 04 (tú / cualquier otro), sistema de N colores en la
fase 08.
