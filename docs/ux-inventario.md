# Inventario de la interfaz (issue #229)

> **Aviso (30/12/2026, #830):** la terraformación, los bancos y la subvención se han quitado del juego. Lo
> que se inventaría aquí de ellos es historia.

Medido el 26/12/2026 sobre `nit`, jugando con Playwright con cuentas de pruebas nuevas en
escritorio (1280×800) y móvil (390×844, táctil). Es una foto, no un diseño: no se ha tocado el
juego. Las propuestas del §5 siguen `diseno.md` §17 y las decisiones #230, #232 y #204.

**Recorrido:** entrada, registro, parte de novedades, pregunta del tutorial («No»), mapa, las cinco
pestañas, las fichas, un explorador, una obra, cola de marcadas, mapa del sector, mapa de calor y
vuelta tras 10 horas. Para llegar antes se han usado las herramientas de depuración («saltar
tutorial» y «adelantar reloj»). Su bandeja se ha ocultado y no se cuenta.

**Cómo se cuenta:** *palabra* es un grupo de al menos dos letras (más «a», «o», «y»…); no cuentan
cifras, «/h» ni «°C». *Elemento* es un bloque que se lee por separado. «En pantalla» es lo que se
ve sin desplazar; «total» incluye lo que queda debajo del scroll del panel.

## 1. Las capturas

No se guardan en el repositorio; se describen aquí.

| captura | qué se ve |
| --- | --- |
| Entrada y registro | Una chapa centrada con dos campos y un botón. Limpio. |
| Vuelta (registro de la colonia) | Ventana «Mientras no estabas» sobre el mapa apagado. Si además hay parte, salen **dos ventanas seguidas**. |
| Mapa, escritorio | Arriba, cinco pozos. A la izquierda, «Situación»: una columna de texto de arriba abajo. A la derecha, la consola abierta. Abajo, «Ahora». El mapa queda en el centro, con menos de la mitad de la atención. |
| Mapa, primera partida | «Piezas» en rojo con «10 / 0 (−11)» antes de haber construido nada. |
| Mapa, móvil | Cinco pozos en dos filas, «Situación» plegada, «Ahora» y «Catálogo». Es la vista más clara. |
| Situación, móvil | La columna desplegada tapa dos tercios del mapa: cuatro botones «Lo sube: …» y tres párrafos. |
| Consola «Otros» | Trece fichas, cada una un párrafo. Los dibujos son pequeños, grises y casi negros cuando está bloqueada. En móvil caben dos fichas. |
| Consola «Parque» | Un consejo, una tabla de cinco columnas, un párrafo, el convoy perdido y el parque. |
| Consola «Ayuda» | Un manual de más de 2.200 palabras seguidas. |
| Fichas de edificio | Cifras, una nota y la tabla entera de niveles (10 filas; 20 en un taller). |
| Celda libre y obra | Guarnición, botín, plan y botones. Es la ficha más corta y se entiende. |
| Cola de marcadas y obra en marcha | La obra se ve en el mapa; «Ahora» añade «En marcha · conquista en (1, −1)». En móvil solo «En marcha · 16 s». |
| Mapa del sector | Ventana con el cuadrado del sector, cinco leyendas y «pulsa donde sea». |
| Mapa de calor | Celdas teñidas y una leyenda abajo que **pisa «Ahora» y los botones + y −**. |

## 2. Indicadores y paneles

«Decide» dice si hace falta leerlo para elegir qué hacer.

| indicador o panel | qué muestra | palabras (pantalla / total) | ¿decide? |
| --- | --- | ---: | --- |
| Nivel | número y barra de experiencia | 1 | No |
| Luz, Piezas (y un pozo por componente) | gasto / producción y sobrante | 1 cada uno | **Sí**, el sobrante. La fracción no |
| Obras | cuadrillas ocupadas / totales | 1 | **Sí** |
| Monedas | saldo | 1 | **Sí** |
| Placa de usuario | nombre y celdas «4 / 1681» | 1 | No |
| Cabecera «Situación» | título (en móvil, botón) | 1 | No |
| Marte: cuatro parámetros | nombre, valor, subida por hora | 8 (con «Marte») | A veces: cuál va más atrasado |
| Marte: «Lo sube: …» (×4) | qué edificio sube cada uno | 19 | Solo la primera vez |
| Marte: tormenta | aviso y tiempo | 11 | No: no se puede hacer nada |
| Marte: tope de etapa | hasta dónde llegan las celdas | 14 | No |
| Marte: próximo hito | nombre, qué abre, cuánto falta | 10 | A veces |
| Marte: historia | fragmentos plegados (tras un hito) | títulos | No |
| Reservas (×3) | cantidad / techo | 3 | Solo si está lleno |
| Colonia | personas, plazas, nave, lo que falta | 38 (0 en pantalla a 1280×800) | No al principio: la comida aún no puede haberla |
| «Ahora» | 3 o 4 cosas que se pueden hacer, y lo que está en marcha | 15–20 (móvil, 7) | **Sí**: es lo que mejor orienta |
| Pestañas de la consola | Recursos, Piezas, Otros, Parque, Ayuda, salir | 5 | Sí |
| Consola: Recursos / Piezas | nota y fichas | 17 / 15 | La ficha sí, la nota no |
| Consola: Otros | nota y 13 fichas con párrafo | 124 / 368 | El nombre y el precio sí; el párrafo, una vez |
| Consola: Parque | consejo, tabla, convoy, parque | 121 | Solo el consejo |
| Consola: Ayuda | manual | 239 / 2.282 | No |
| Ficha: Núcleo | descripción, subvención y botón | 46 | Solo el botón |
| Ficha: Placa solar / Banco / Fábrica | producción, consumo, subir, tabla | 38 / 41 / 39 | Sí el siguiente nivel; la tabla no |
| Ficha: Taller | lo anterior y el oficio | 45 / 80 | Sí el ascenso |
| Ficha: celda libre | guarnición, botín, plan, botones | 15 | **Sí** |
| Ficha: en la niebla / explorando | explicación y botón / tiempo | 22 / 18 | Solo el botón y el tiempo |
| Ficha: obra | fase, trabajo, ritmo, brigada | 13 (23 con yacimiento) | Sí la brigada; trabajo y ritmo no |
| Ventanas al volver | novedades y parte | 28–33 y 27 | El parte, sí |
| Botones del mapa | ▦ ♨ ⌖ + − 100 % | 0 | — |

**Pantalla principal de escritorio, sin tocar nada: 147 palabras, 62 de ellas solo en «Marte».**
En móvil son 14; con «Situación» abierta, unas 70 en pantalla.

## 3. Textos de más de tres palabras

La lista literal está en el [anexo A](#anexo-a-textos-tal-como-salen-en-pantalla) (sacada de la
página) y el [anexo B](#anexo-b-textos-de-estados-no-recorridos) (estados a los que no se ha
llegado jugando, copiados del código).

Los que se ven **sin tocar absolutamente nada** en escritorio son los de «Situación», el detalle de
«Ahora» («Placa solar y 1 más») y la nota de la pestaña abierta («Lo que da lo que se gasta:
monedas y luz.»). Los demás aparecen al abrir una pestaña o una celda, pero ya desplegados.

## 4. Las instalaciones por familia

Familias de §17 más las dos de #232 («Dinero» y «Máquinas»).

| familia | instalaciones (30 en juego) | cómo se distingue hoy | dónde hay que leer |
| --- | --- | --- | --- |
| **Energía** (1) | Placa solar (y el reactor del Núcleo) | morado en la cifra y el borde de la ficha; pestaña «Recursos», junto al Banco | la pestaña mezcla energía y dinero |
| **Terraformación** (4) | Calefactor, Extractor de gas, Condensador, Invernadero de algas | nada: fichas grises en «Otros» | catálogo (párrafo), ficha y botones «Lo sube: …» |
| **Extracción** (2) | Perforadora, Nave de acopio | nada | catálogo y ficha |
| **Población** (2) | Módulo de vivienda, Huerto al aire libre | nada | catálogo y «Lo da: …» |
| **Obra** (5) | Grúa, Batería de sitio, Torre de vigía, Depuradora, Puerto | nada | catálogo y ficha |
| **Dinero** (3) | Banco, Recolector, Almacén | el Banco, color de moneda y chapa con la cifra; los otros dos, nada | Almacén y Recolector |
| **Máquinas** (13) | 6 fábricas de componentes, 6 talleres, Cochera | fábricas: color de su componente, en «Piezas»; talleres: chapa del oficio en el mapa; Cochera: rampa hasta su taller | qué fábrica alimenta a qué taller (solo lo dice la Ayuda) |

- La Nave de acopio no figura en #232; aquí va en **Extracción** porque guarda reservas. Falta que
  se confirme.
- En el mapa cada instalación tiene su silueta, pero **ningún color ni icono de familia**.
- El catálogo de datos aún tiene Búnker, Arsenal y Silo de cargas, del asedio retirado. No se han
  visto en partida.

## 5. Qué quitar, fusionar y acortar

### Pantalla principal (escritorio)

| bloque | qué hacer | elementos antes → después | palabras antes → después |
| --- | --- | ---: | ---: |
| Pozos de arriba | **acortar**: icono y sobrante; fuera la fracción; rótulo solo en Luz y Piezas | 5 → 5 | 5 → 2 |
| Placa de usuario | **quitar**: las celdas ya salen en el mapa del sector | 1 → 0 | 1 → 0 |
| «Situación» | **quitar** el título en escritorio | 1 → 0 | 1 → 0 |
| Cuatro parámetros y «Lo sube» | **acortar**: cuatro mini barras con icono y marca de umbral (#230); lo demás al tocar | 8 → 4 | 27 → 1 |
| Tormenta | **fusionar**: icono y tiempo en la barra de temperatura | 1 → 0 | 11 → 1 |
| Tope de etapa | **quitar** (al tocar) | 1 → 0 | 14 → 0 |
| Próximo hito | **fusionar** con la marca de las barras; queda el nombre | 1 → 1 | 10 → 2 |
| Tres reservas | **fusionar** en una fila de iconos | 3 → 1 | 3 → 0 |
| Colonia | **fusionar** en una línea (gente, plazas, «Sin nave») | 7 → 1 | 38 → 2 |
| «Ahora» | **acortar**: sin título, verbo y número | 4 → 3 | 15 → 3 |
| Pestañas | **fusionar** Recursos, Piezas y Otros en «Construir»; salir, dentro de Ayuda | 6 → 3 | 5 → 3 |
| Nota y fichas abiertas | **quitar** la nota; «falta luz» pasa a icono | 3 → 2 | 17 → 3 |
| Botones del mapa | **fusionar** calor en el mapa del sector y «100 %» en ⌖ | 6 → 4 | 0 → 0 |
| **Total** | | **47 → 24** | **147 → 17** |

### Paneles que se abren

| panel | qué hacer (etiquetas que quedan) | elementos | palabras |
| --- | --- | ---: | ---: |
| Núcleo | quitar las dos explicaciones | 7 → 4 | 46 → 3 |
| Placa solar | tabla de niveles y nota, al tocar | 7 → 4 | 38 → 3 |
| Banco | igual | 10 → 6 | 41 → 3 |
| Fábrica | igual | 7 → 4 | 39 → 4 |
| Taller | igual; oficio con su chapa | 9 → 5 | 80 → 4 |
| Celda libre | «Celda libre», guarnición, «Abrir» (×2) | 6 → 4 | 15 → 5 |
| En la niebla | «En niebla», «Reconocer» | 3 → 2 | 22 → 3 |
| Explorando | icono y tiempo | 2 → 2 | 18 → 1 |
| Obra | fase, brigada, «Todo», «Abandonar» | 7 → 4 | 13 → 4 |
| Catálogo «Otros» | solo nombre, icono de familia y precio; párrafo al tocar | 14 → 13 | 368 → 26 |
| Parque | consejo en una línea; tabla y párrafo, fuera | 11 → 6 | 121 → 16 |
| Volver | **fusionar** novedades y parte en una ventana | 8 → 4 | 55 → 6 |
| Ayuda | índice de cuatro entradas; el manual, por secciones | 18 → 4 | 2.282 → 7 |
| **Total** | | **109 → 62** | **3.138 → 85** |

### Suma

| | antes | después |
| --- | ---: | ---: |
| Elementos | 156 | 86 |
| Palabras | 3.285 | 102 |

El «antes» de palabras está medido en la página. El «después» es la cuenta de las etiquetas
propuestas, y los elementos de los paneles (antes y después) están contados a mano por bloques.

Orden recomendado, por lo que más pesa en «no entiendo qué pasa»:

1. «Situación»: las cuatro mini barras y la colonia en una línea (#230).
2. Familias con color e icono, iguales en mapa, catálogo e indicadores (#230, #232).
3. Fichas del catálogo sin párrafo.
4. Una sola ventana al volver.

### Fallos vistos de paso (sin arreglar)

- **Escritorio, con la consola abierta:** los botones del mapa (▦ ♨ ⌖ + − 100 %) quedan debajo de
  la caja de la consola (`.dock`) y no reciben el clic.
- «Piezas» sale en rojo, «10 / 0 (−11)», al empezar la partida.
- La leyenda del calor pisa «Ahora» y los botones de zoom.
- La Ayuda dice que no hay botón para cobrar todos los bancos (el Recolector lo es) y habla de una
  sección «Construir» que no existe.

## Anexo A: textos tal como salen en pantalla

De la partida de escritorio. Cada texto aparece una vez, en el primer sitio donde sale. Las
tablas (niveles, oficios) no se copian: son cifras y cabeceras de una o dos palabras.

#### Columna «Situación»: Marte

- Lo sube: Extractor de gas ›
- Lo sube: Invernadero de algas (pide agua líquida) ›
- Tormenta de polvo: la temperatura sube a la mitad, quedan 2 h 55 min
- Las celdas llegan hasta: explanada (etapa 1 de 4)
- Sube a suelo húmedo con: agua líquida
- Desbloquea: Invernadero de algas
- faltan 5,4 kPa de presión

#### Columna «Situación»: Colonia

- No sale ninguna nave
- Lo da: Módulo de vivienda ›
- Falta comida: la dan las celdas verdes, y aún no puede haberlas. Antes hacen falta las primeras plantas (temperatura y agua).

#### Franja «Ahora»

- Placa solar y 1 más

#### Consola: Recursos

- Lo que da lo que se gasta: monedas y luz.

#### Consola: Piezas

- La cadena de componentes: lo que alimenta a los autómatas.

#### Consola: Otros

- No producen recursos. Cambian una regla del juego o el planeta.
- Caben 800 t más de cada reserva. Sin ninguna, la colonia guarda muy poco.
- Dobla el silo de los bancos que tenga pegados. Un banco lleno desperdicia producción, y la obra te obliga a irte.
- Los edificios de las ocho casillas de alrededor consumen un 20 % menos. Es caudal que no hay que producir: crecer sin conquistar otra celda.
- Se pone pegada a un taller y pasa a ser parte de él: cada nivel le da una plaza más —una máquina más a la vez— y se muda con él. Apilan: ocho casillas alrededor.
- Apunta a una celda libre a dos casillas y su obra pide menos trabajo: un 20 % menos tras cuatro horas apuntando. Cuesta 120 monedas por hora, así que hay que elegir qué celda lo merece.
- Devuelve calor al aire de Marte. Sube la temperatura del planeta poco a poco, mientras tenga luz.
- Libera el gas atrapado en el subsuelo. Sube la presión del planeta poco a poco, mientras tenga luz.
- Saca la humedad del aire y la junta. Sube el agua del planeta poco a poco, mientras tenga luz.
- Solo sobre un yacimiento: saca de él hielo, metales o minerales y los guarda, mientras tenga luz.
- Seis plazas para quien venga de la Tierra. Las naves solo salen si hay plazas libres y comida de celdas verdes. Consume luz.
- Tubos de algas en agua templada. Sube el oxígeno del planeta poco a poco, mientras tenga luz. Necesita agua líquida.
- Bancales sin cúpula. Lo atienden 4 hortelanos, de la gente llegada en las naves, y da 8 raciones de comida. Sin gente suficiente no produce. Necesita aire respirable.
- El primer paso para salir de Marte: de aquí sale la primera expedición a Ceniza. Solo cabe uno por planeta y pide las primeras plantas.

#### Consola: Parque

- Sube el Trípode a serie 3: −23 % de cada obra por
- en el 6 te falta un chasis
- Cada fase la trabaja su oficio y nadie más, así que la columna Obra es lo que se lleva cada uno de la celda que viene. El de arriba es el que decide cuánto tarda. Del lado del dinero no hay decisión: otro banco se paga en 58 min.
- a 3 celdas · al noreste
- a 6 celdas · al noroeste
- a 8 celdas · al sureste
- a 10 celdas · al oeste

#### Consola: Ayuda

- Volver a ver el tutorial
- Arrastra el mapa para moverte y usa la rueda del ratón para acercar y alejar, o los botones + y − del mapa. El botón de diana te devuelve al Núcleo.
- Al pulsar una parcela tuya con un edificio, se recolecta sola.
- El mapa no tiene cuadrícula a propósito: es terreno. La rejilla aparece sola cuando abres Construir, y solo en las parcelas donde cabe algo.
- Se guardan las monedas y las reservas (hielo, metales y minerales). La electricidad y los componentes no se acumulan: se producen y se consumen a la vez, así que de ellos no hay una cantidad que mirar, sino un caudal.
- Y esa es la regla del juego: si no te sobra caudal, no puedes construir. Un edificio que no podrías sostener no se levanta, así que tu colonia nunca se queda a medias ni se apaga sola. La ficha de construir te dice qué te falta antes de gastar.
- Electricidad — la raíz de todo; la dan las placas y el reactor del Núcleo
- Piezas — chapa y engranajes: los pide todo taller, y los da la fábrica de piezas
- Refrigerante — lo pide la Nevera, y lo da la planta de refrigerante
- Explosivos — los pide la Oruga (y el silo de cargas), y los da la fábrica de explosivos
- Ópticas — las pide el Zumbador, y las da el taller óptico
- Hidráulica — la pide el Rodillo, y la da la planta hidráulica
- Remaches — los pide la Remachadora, y los da la forja de remaches
- Monedas — se guardan: pagan edificios y niveles, que a veces piden además reservas
- La Perforadora, sobre un yacimiento, saca hielo, metales o minerales mientras tenga luz. Caben hasta el techo que ves junto a cada una; cada Nave de acopio lo sube 800 t. Lleno no se pierde nada más que lo que dejas de sacar.
- Cada eslabón necesita el anterior, y la placa solar no necesita nada, así que siempre se puede empezar por ahí:
- La electricidad la consume todo, y el banco es lo único que hace monedas: ésos son los dos que ninguna colonia puede no tener. Lo demás es la escalera de los componentes, y ahí ya eliges tú.
- Cada chasis se mantiene con su componente y con los de todos los anteriores: un Trípode pide piezas, una Nevera pide piezas y refrigerante, y una Remachadora pide los seis. Y como el consumo sube con la serie, subir un taller es ampliar su fábrica — ésa es la decisión que se repite toda la partida.
- La fábrica de un componente llega con su máquina: hasta que no desentierres la Nevera no hay planta de refrigerante que construir. Un productor da para dos o tres consumidores, y el eslabón se paga solo: una fábrica bebe luz y da su componente, así que al levantarla cuenta lo que trae además de lo que se lleva.
- El módulo de aterrizaje trae su reactor, y esa energía es con la que empiezas: da para el taller con el que aterrizas y para las primeras placas.
- Y el banco es lo único que llena un depósito. Cada banco lleva su contador encima: púlsalo para cobrar. No hay un botón que los cobre todos, así que tenerlos juntos y cerca del Núcleo te ahorra viajes.
- Para producir más tienes dos caminos, y cuestan cosas distintas: pon otro edificio —eso cuesta una celda, o sea una obra— o sube el que ya tienes, que cuesta monedas y tiempo de cuadrilla. Los cuatro productores llegan al nivel 10, y cada nivel da menos por moneda que el anterior: la escalera es un pozo sin fondo a propósito, para que el dinero del botín siempre tenga dónde ir.
- Los edificios de apoyo no suben de nivel: lo que deciden es cuántos pones y dónde. Y las monedas se gastan además en subir tus talleres, que es lo que hace fuertes a tus autómatas y lo que te deja tomar celdas más duras.
- Cuatro cifras, iguales para todo el planeta y lentas: temperatura (Calefactor), presión (Extractor de gas), agua (Condensador) y oxígeno (Invernadero de algas, que pide agua líquida). Al cruzar un umbral cambian las reglas; el panel «Marte» dice cuánto falta.
- Con las primeras plantas los bichos responden: cerca del Núcleo algunas guarniciones se repliegan a una más floja, y lejos algunas mutan y traen velo, coraza o prole, así que la celda puede pedir una máquina más. La ficha de la celda dice quién la defiende. Las obras ya abiertas y las celdas con hallazgo no cambian.
- Dentro de tu muralla el suelo cambia. Tomar una celda la nivela, construir la humedece, subir de nivel le saca líquenes, y rodearla de ciudad la pone verde con agua superficial. Fuera de la muralla no crece nada. Pero el planeta pone el tope: sin agua líquida ninguna celda pasa de explanada, y con ella, de suelo húmedo. Para los líquenes y el verde hacen falta las primeras plantas, que piden temperatura y agua: mira cuánto falta en el panel del planeta.
- En una celda verde el edificio rinde más: produce, extrae o terraforma un 25 % más, y consume lo mismo. Para que lo sea no basta con el planeta: pide un edificio de nivel 3 o más y al menos cinco vecinas tuyas. Las celdas verdes dan además la comida de los colonos.
- Así que el mapa es el marcador de tu partida: una mancha verde creciendo en un desierto naranja. Y retrocede — una parcela sin suministro pierde una etapa, y se ve.
- Las naves traen gente solo si hay plazas libres (Módulo de vivienda, seis plazas) y comida (celdas verdes). La tripulación con la que aterrizas no gasta ni una cosa ni la otra.
- Con el aire respirable puedes levantar huertos al aire libre: cada uno ocupa a cuatro de los llegados como hortelanos, sin que tengas que asignarlos, y da ocho raciones. Si no hay gente para todos, los que sobran no producen.
- Núcleo de la Colonia
- El módulo de aterrizaje del centro del mapa es terreno neutral que nadie puede conquistar, y queda dentro de tu muralla. De ahí sale una subvención que se acumula sola hasta 200 monedas y nunca te deja sin salida. Lleva su contador encima igual que un banco, y se cobra igual: púlsalo en el mapa.
- Y de ahí sale también lo que te mantiene en pie el primer rato: el reactor del módulo da electricidad, y su pañol unas pocas piezas a la hora — las justas para el Trípode con el que aterrizas y sus dos o tres primeras series. Cuando eso se queda corto, toca fábrica.
- El suelo libre no está vacío: está infestado. Hay bichos en todas las celdas. Los de las celdas pegadas a tu muralla se ven pegados a ella, pero no entran.
- Lo que cuesta una celda se ve en ella: cuanto más grande es el nido y más devorado está el suelo, más defiende. Y para saberlo seguro, púlsala. El informe te dice cuánto trabajo cuesta, qué máquinas te va a pedir, a qué contratiempos es propensa y lo que paga.
- Los nidos —montículos, torres de quitina, arcos y puestas— marcan las celdas de jefe, repartidas por todo el mapa. Son las colmenas de verdad, y se ven a cualquier zoom para que puedas orientarte por ellas. Hoy se conquistan como cualquier otra celda; lo que sueltan de más está por decidir.
- Un nido que dejaste tocado se queda con túneles derrumbados y vaho, y se rehace poco a poco: si vuelves pronto encontrarás menos resistencia.
- Tus autómatas no tienen vida. No los mandas a morir porque no hay nadie dentro: trabajan fuera y vuelven al taller enteras. Lo único que se pierde ahí fuera es trabajo.
- Y dentro del muro no pasa nada. La infestación no entra, no hay incursiones y no hay nada que defender en casa: la ciudad es el sitio tranquilo, y el riesgo está siempre en la obra.
- El parque de máquinas
- Nadie sale de la muralla. La colonia son once personas y ninguna es reemplazable, así que fuera van máquinas: chasis montados con lo que trajo la nave.
- Los talleres no se construyen: se encuentran. Por el mapa hay una máquina perdida de cada chasis, medio enterrada en la arena y con la óptica encendida. Conquistar esa celda levanta su taller ahí mismo. De cada uno solo hay uno.
- Y no son lo único enterrado. Ahí fuera hay también tres grúas —cada una es una cuadrilla más—, tres torres de vigía y un recolector: púlsalo en el mapa y cobra todos tus bancos de golpe, sin ir banco por banco. Ninguno de los tres se puede comprar: se toman. Cuanto más lejos, más tarde: la primera grúa está a dos o tres anillos y la última pasado el doce.
- Todo lo enterrado está guardado. Si ves un nido crecido junto a una máquina medio hundida, ahí la obra es la más larga que vas a ver a esa distancia del Núcleo.
- El nivel del taller es la serie que fabrica: subirlo sube lo que rinde su máquina y, en ciertos niveles, cuántas plazas tiene. Junto con los cuatro productores, es donde va el dinero de la colonia.
- Hay seis chasis y cada uno hace algo distinto. En el mapa, cada taller lleva su chapa encima: dice qué hace su máquina.
- Trípode — Limpieza: vacía el nido. La pide toda celda
- Nevera — Enfriado: enfría los túneles. Desde el anillo 6
- Oruga — Brecha: abre el suelo. Desde el anillo 8
- Zumbador — Prospección: lee el terreno. Desde el anillo 10
- Rodillo — Consolidación: sella y allana. Desde el anillo 13
- Remachadora — Apuntalado: sostiene la galería. Desde el anillo 17
- La muralla y la niebla
- Todo lo que conquistas queda dentro de una muralla, con o sin edificio: la colonia es una ciudad, no parcelas sueltas. Por eso solo puedes atacar celdas pegadas a lo que ya tienes — las diagonales valen. La ciudad crece por la frontera, no a saltos.
- De lo que está en la niebla no se sabe qué hay, y no se puede conquistar. Pulsa una celda en la niebla que toque una reconocida y dale a Reconocer: un explorador tarda de 1 a 4 horas, ocupa una máquina mientras tanto, y lo reconocido no se vuelve a tapar.
- El galón de la barra de arriba es tu nivel, y la barrita de al lado lo que falta para el siguiente. Se gana tomando terreno —por punto de defensa, así que la frontera dura sube más rápido— y, bastante más despacio, construyendo y mejorando.
- La obra de conquista
- Conquistar una celda es una obra en el sitio: mandas máquinas, trabajan con el reloj corriendo, y cuando el trabajo llega al final la celda es tuya. No hay que estar delante: la obra avanza igual con la pestaña cerrada.
- Cuatro fases, y cada una tiene su oficio. Prospección (ojos), brecha (artillería), limpieza (escolta) y consolidación (peso). La máquina del oficio rinde el doble en su fase, así que llevar la correcta vale más que llevar dos de cualquiera.
- Lo que escasea son las plazas. Cada taller tiene las suyas —subirlo da más— y una máquina que está en un frente no está en otro. Puedes tener 8 obras abiertas a la vez, y ahí está la decisión de verdad: a cuál le das la escolta.
- Algunas celdas piden una máquina concreta, y sin ella esa fase no avanza: el informe te lo dice antes de empezar. Y a mitad de fase pueden salir contratiempos —un derrumbe, una veta de gas, una avería— que piden otra máquina en el sitio; si no está, cuesta trabajo de más. Son siempre los mismos en la misma celda, así que volver preparado funciona.
- Levantar la obra no tira el trabajo. Lo que llevabas hecho se queda en la celda como defensa derribada, y desde ahí se rehace poco a poco: volver pronto es encontrarte media obra hecha, volver tarde es empezar de cero.
- Cada celda tiene siempre los mismos bichos, así que se aprenden.
- Y a partir del anillo 10 salen tres que no se contestan con más nivel. Éstas no piden un taller más alto: piden otra máquina. El informe te dice cuál antes de entrar.
- Acechador — desvaído, como el polvo. Donde hay acechadores no se puede prospectar sin ojos: hace falta un Zumbador en la obra o la fase no arranca.
- Acorazado — gris y con placas. Su quitina forra la boca del nido, así que hay que romper antes de entrar: sin una Oruga, la brecha no avanza.
- Nodriza — lleva 2 crías a la vista en el abdomen. Donde crían, los túneles vuelven a llenarse: la consolidación pide un Rodillo que los selle, o la celda no queda tomada.
- La defensa crece un 45% por cada anillo que te alejas del Núcleo, y dentro de un mismo anillo cada celda tiene la suya: hay puntos blandos que merece la pena buscar.
- El propio paisaje te ayuda: las dunas claras son terreno blando, el basalto oscuro es duro, y las vetas de hielo son terreno blando de la mejor clase: se rompen antes que la roca.
- Como el anillo 1 solo tiene ocho celdas, el terreno fácil se acaba. Expandirse tiene freno solo: cada frontera nueva es más dura que la anterior.
- Todo lo que ha cambiado en el juego, lo último primero. Lo marcado «Por dentro» no se nota jugando.
- Borra la colonia y vuelve a aterrizar debajo del Núcleo, con un taller y un autómata. Se pierden las celdas, los edificios, el parque, el dinero y la experiencia. Tu cuenta no se toca: la contraseña sigue siendo la misma.

#### Ficha: Núcleo

- El centro de la colonia: terreno neutral y permanente que nadie puede conquistar, dentro de tu muralla. Siempre sirve de referencia.
- Ingreso mínimo garantizado, para que la colonia nunca se quede sin salida. Rinde 360 monedas a la hora hasta 200.

#### Ficha: Placa solar

- Atenuado, lo que haría en nivel 2.
- El precio de cada nivel es lo que cuesta llegar a él: la primera fila es lo que costó levantarlo.

#### Ficha: Taller del Trípode

- El doble en su fase, y sube con la serie. Las plazas son cuántas máquinas puede tener fuera a la vez.
- Atenuado, lo que haría en serie 3.
- El precio de cada serie es lo que cuesta llegar a ella: la primera fila es lo que costó levantarlo. Lo que rinde es por segundo, y su autómata rinde el doble en su fase.

#### Ficha: celda en la niebla

- No se sabe qué hay aquí. Reconócela antes de conquistarla: el explorador ocupa una máquina hasta que vuelve.

## Anexo B: textos de estados no recorridos

Copiados del código; `…` es un dato que cambia.

### Entrada, registro y ventanas

- Inicia sesión para seguir terraformando
- ¿No tienes cuenta? Crea una
- Crea tu cuenta de colono
- ¿Ya tienes cuenta? Inicia sesión
- El explorador ha vuelto de (…)
- La celda está reconocida: ya se puede conquistar en cuanto toque la muralla. Tiene un yacimiento de hielo.
- Almacén de … lleno: ya no entra más.
- 1 cuadrilla de obra parada.
- Las personas ya pueden salir de la muralla
- Marte tiene oxígeno y presión suficientes para respirar fuera.
- Su taller ya está en pie en la parcela que acabas de tomar. Se muda como cualquier otro edificio, así que ponlo donde te haga falta y manda su máquina a una obra.
- Lo que gana si subes su taller
- Ahora cada cuenta tiene una sola partida. Elige con qué colonia sigues.
- Las otras colonias se guardan archivadas y dejan de poder jugarse.

### «Ahora», Situación y mapa

- Nada que hacer todavía
- Lo próximo, una obra en (…), acaba en …
- Lo próximo, la expedición a …, llega en …
- Nada que hacer ahora, y no hay nada en marcha.
- Si al llegar no hay sitio, no baja nadie.
- Falta comida: hacen falta más celdas verdes (edificio de nivel 3 o más y cinco vecinas tuyas).
- Ningún umbral conocido la sube más
- Con él, las personas podrán salir de la muralla
- … no cabe(n): ya tienes todas las obras abiertas
- la brigada llega para todas
- Pide …. El área se trabaja entera y a la vez; las celdas de dentro se anexionan en cuanto tocan la ciudad, y las de fuera esperan su turno.
- … no arrancarán hasta que vuelva una máquina.
- menos de un minuto · unos minutos · un cuarto de hora · te falta una máquina
- pulsa donde sea para llevar la cámara

### Fichas de celda

- El centro de la colonia: terreno neutral y permanente que nadie puede conquistar, dentro de tu muralla. Siempre sirve de referencia.
- Ingreso mínimo garantizado, para que la colonia nunca se quede sin salida. Rinde … monedas a la hora hasta ….
- No se sabe qué hay aquí. Reconócela antes de conquistarla: el explorador ocupa una máquina hasta que vuelve.
- El explorador está reconociendo esta celda. Vuelve en …; no hace falta que esperes aquí.
- Queda demasiado lejos: el explorador solo llega a las celdas que tocan una reconocida.
- Bajo esta parcela. Se extrae con una perforadora.
- Aquí hay un cofre. Se abre al terminar la obra y trae … monedas además del botín.
- Aquí hay algo enterrado, y lo guardan. El nido está crecido: esta celda es la obra más larga que vas a ver a esta distancia del Núcleo.
- La brigada está repartida. Ya tienes … obras abiertas, que son todas las que puede atender.
- Fuera de la muralla. Solo celdas pegadas a lo que ya tienes.
- Falta cuadrilla. Esta obra pide … y todas tus plazas están ocupadas en otros frentes. / … y no lo tienes: está enterrado ahí fuera.
- La obra está abierta. La … la hace un …: mándalo desde la brigada.
- … no avanza. Manda un … a esta obra.
- No tienes máquinas de las que esta celda pide. Los talleres están enterrados por el mapa: tomar su celda es lo que los levanta.
- Parcela tuya, nivelada y sin construir.
- La cuadrilla está aquí, así que no puede estar en otra obra. Una grúa añade otra.
- Al cancelar se devuelve entero lo pagado. Lo que se pierde es el rato.
- Sin objetivo. Llega a … casillas, y cambiar de objetivo empieza de cero: lo que lleva ablandado no viaja.
- Disparando a (…). Al completarse, esa celda peleará como si estuviera un anillo más cerca. Cuesta … monedas a la hora de munición, y si te quedas sin dinero calla.
- Pulsa en el mapa la celda libre a la que quieras apuntar.
- Forma parte del …: le da … plazas y se muda con él. Ampliarla da una más.
- No es de ningún taller, así que no da ninguna plaza. Múdala a una casilla pegada a uno — diagonales incluidas.
- Celda verde. Lo que produce este edificio rinde un … más, y consume lo mismo. La tabla de niveles da las cifras sin esa mejora.
- Cada huerto pide … hortelanos, de la gente llegada en las naves, y da … raciones. Tienen gente … de … de tus huertos; los que no, no producen.
- El doble en su fase, y sube con la serie. Las plazas son cuántas máquinas puede tener fuera a la vez.
- Atenuado, lo que haría en nivel/serie ….
- Te faltan: ….
- El precio de cada nivel es lo que cuesta llegar a él: la primera fila es lo que costó levantarlo.
- Desde aquí sale la primera expedición a …. Tarda … h y la carga se paga al salir.
- … alcanzada. La expedición ha llegado; todavía no se puede fundar allí una colonia.

### Parque

- El parque está vacío. Los talleres no se construyen: cada chasis está enterrado en una celda del mapa, y tomar esa celda es lo que levanta su taller.
- No hay nada que comprar para la brigada: todos los talleres y todas las cocheras están al tope. Lo que queda es terreno.
- Nada todavía. Lo que va aquí se desentierra por el mapa: busca las máquinas enterradas.

### Tutorial (solo si se acepta)

- Ahí fuera está todo infestado — Cada celda del desierto es un nido, y se toman de una en una: solo las que tocan tu muralla. Para vaciarlas hay que mandar máquinas. Empieza por la que está marcada.
- Tomarla es una obra, y ésta tiene una sola fase — Limpieza: vaciar el nido. La hace el Trípode, y es la única fase que tienen las celdas de aquí cerca. Más lejos las obras tienen más fases —romper el suelo, enfriar los túneles, prospectar— y cada una pide su propia máquina.
- Abre la obra — La brigada se planta en la celda y empieza a trabajar. Lo vas a ver ahí fuera, en el mapa: no hay otra pantalla.
- Una obra sin máquinas no avanza — Tu taller tiene dos plazas: mándalas las dos y la obra irá al doble de rápido. Una máquina que trabaja aquí no está en otro frente: ésa es la decisión de todo el juego.
- Ya está trabajando — La fase encendida es la que se está haciendo, y su barra es lo que lleva. Avanza con el reloj aunque cierres el juego: cuando llegue al final, la celda y su botín son tuyos.
- La celda ya es tuya — El nido está limpio y el suelo nivelado: ahí se puede construir. Abre el catálogo.
- Arrástralo desde el catálogo hasta la celda marcada. Se construye al momento: mientras la colonia no se sostenga, las obras no tardan nada.
- El banco no se cobra solo — Hace monedas y las guarda en su silo. Púlsalo en el mapa para pasarlas a tu cartera: es la única forma de cobrar, así que dónde pongas los bancos importa.
- Falta caja — Subir el taller cuesta … monedas más de las que tienes, y el banco es lo único que las hace. Púlsalo cada vez que su silo tenga algo.
- Sube el taller del Trípode — Una serie más es una máquina que rinde más, y es en lo que se gasta el dinero de una colonia. Súbelo.
- Y ahora, el mapa — Cuanto más lejos, más fases tiene una obra y más máquinas pide. Las celdas que piden una que no tienes llevan su chapa con un candado, y los talleres están medio enterrados en la arena con la óptica encendida: tomar esa celda es conseguirlo. De eso va el juego — cada máquina que encuentras abre un anillo más de mapa.
- Repaso desde la Ayuda: Pulsa una celda junto a tu muralla y abre la obra. / Manda máquinas: sin ellas la obra no avanza. / En tu celda: placa solar, banco y fábrica de piezas. / Pulsa el banco para pasar sus monedas a tu cartera. / Cada serie hace que su máquina rinda más. / Cada taller que desentierras abre otro anillo.
