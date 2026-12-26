/**
 * Los nidos que ocupan el suelo libre.
 *
 * Ley V: **la dificultad se lee en el terreno, no en un número.** Una bocamina con dos púas es
 * una celda fácil; una colmena con torres de quitina, arcos y puestas por todas partes no lo
 * es. Y **solo** en el terreno: el poste con la cifra exacta que acompañaba a cada celda se ha
 * ido, porque teniendo un número al lado nadie mira el dibujo. La silueta funciona además en
 * escala de grises, que es lo que arregla el problema de accesibilidad de la vieja rampa
 * verde↔rojo. La cifra vive ahora en el informe, al pulsar la celda.
 *
 * ### Por qué son nidos y no campamentos
 *
 * Antes eran asentamientos de colonos rivales: tiendas, cabañas, empalizadas y banderas. En
 * cuanto los atacantes pasaron a ser artrópodos, eso dejó de cuadrar - los bichos no montan
 * torres de vigía - y además era la peor opción de legibilidad posible: dos bandos de humanos
 * sobre regolito naranja, distinguidos solo por el color de la tela.
 *
 * Ahora son estructuras excavadas: montículos de tierra removida, torres de quitina, arcos y
 * puestas. Siluetas orgánicas y oscuras contra un suelo claro, que es el contraste más robusto
 * que hay, y lo contrario en todo de la ciudad — que es geométrica, clara y azul.
 */

import { bugNose } from './fighters'
import { P } from './palette'
import { blobPath, contactShadow, ink, poly } from './shapes'
import { h01 } from './terrain'

/** La paleta de la quitina. Oscura y cálida, con un solo acento encendido. */
const CHITIN = {
  shell: '#4A3226',
  ridge: '#6B4A34',
  deep: '#2A1C14',
  soil: '#8A5A3C',
  soilHi: '#A87450',
  glow: '#FF7A3C',
  bone: '#D9C9A8',
}

/**
 * Un montículo de tierra removida: lo que un bicho deja al excavar.
 *
 * Es la pieza base de todos los escalones. Mancha orgánica con reborde claro arriba-izquierda,
 * como el resto del terreno, para que se lea como parte del planeta y no como un objeto puesto encima.
 */
export function mound(ctx, cx, base, r, seed) {
  contactShadow(ctx, cx, base + r * 0.1, r * 1.15, r * 0.34)
  blobPath(ctx, cx, base - r * 0.34, r, seed, 0.22)
  ctx.fillStyle = CHITIN.soil
  ctx.fill()
  ink(ctx, Math.max(1.6, r * 0.11))
  blobPath(ctx, cx - r * 0.22, base - r * 0.5, r * 0.6, seed + 1.7, 0.26)
  ctx.fillStyle = CHITIN.soilHi
  ctx.fill()
}

/** La boca de un túnel: el agujero por el que salen. */
export function tunnelMouth(ctx, cx, base, r, seed) {
  mound(ctx, cx, base, r, seed)
  // El agujero, más oscuro que nada alrededor: un negro casi puro lee como profundidad.
  blobPath(ctx, cx + r * 0.05, base - r * 0.32, r * 0.46, seed + 3.1, 0.2)
  ctx.fillStyle = '#170F0B'
  ctx.fill()
  ink(ctx, Math.max(1.3, r * 0.08))
  // Dos púas de quitina en el labio, apuntando hacia fuera.
  ;[-1, 1].forEach((side) => {
    poly(ctx, [
      [cx + side * r * 0.42, base - r * 0.3],
      [cx + side * r * 0.62, base - r * 1.0],
      [cx + side * r * 0.68, base - r * 0.24],
    ])
    ctx.fillStyle = CHITIN.shell
    ctx.fill()
    ink(ctx, Math.max(1.2, r * 0.075))
  })
}

/**
 * Una torre de quitina: la silueta que dice «esto es grande».
 *
 * Un cono irregular con anillos y la punta curvada. Es lo que en la ciudad hace la torre de la
 * muralla: la pieza vertical que se ve desde lejos.
 */
export function spire(ctx, cx, base, h, seed) {
  const w = h * 0.34
  contactShadow(ctx, cx, base, w * 1.2, w * 0.36)
  const lean = (h01(seed * 7, 3, 5) - 0.5) * h * 0.18
  poly(ctx, [
    [cx - w, base],
    [cx - w * 0.34 + lean, base - h * 0.66],
    [cx + lean * 1.4, base - h],
    [cx + w * 0.42 + lean, base - h * 0.6],
    [cx + w, base],
  ])
  ctx.fillStyle = CHITIN.shell
  ctx.fill()
  ink(ctx, Math.max(1.6, h * 0.045))
  // Cara iluminada.
  poly(ctx, [
    [cx - w, base],
    [cx - w * 0.34 + lean, base - h * 0.66],
    [cx + lean * 1.4, base - h],
    [cx - w * 0.2, base],
  ])
  ctx.fillStyle = CHITIN.ridge
  ctx.fill()
  // Anillos de crecimiento.
  ctx.strokeStyle = 'rgba(28,20,16,.4)'
  ctx.lineWidth = Math.max(1, h * 0.028)
  for (let i = 1; i <= 3; i++) {
    const t = i / 4
    ctx.beginPath()
    ctx.moveTo(cx - w * (1 - t * 0.7), base - h * t)
    ctx.lineTo(cx + w * (1 - t * 0.6) + lean * t, base - h * t * 0.95)
    ctx.stroke()
  }
}

/** Una puesta: tres o cuatro huevos translúcidos con brillo interior. */
export function eggs(ctx, cx, base, r, seed, count = 3) {
  for (let i = 0; i < count; i++) {
    const ex = cx + (i - (count - 1) / 2) * r * 0.85
    const ey = base - r * (0.4 + h01(seed + i, 2, 9) * 0.25)
    contactShadow(ctx, ex, base, r * 0.5, r * 0.16)
    ctx.beginPath()
    ctx.ellipse(ex, ey, r * 0.42, r * 0.58, 0, 0, Math.PI * 2)
    ctx.fillStyle = '#8E7A5C'
    ctx.fill()
    ink(ctx, Math.max(1.2, r * 0.08))
    // El brillo del interior: lo único emisivo de un nido.
    ctx.globalAlpha = 0.5
    ctx.fillStyle = CHITIN.glow
    ctx.beginPath()
    ctx.ellipse(ex, ey + r * 0.12, r * 0.24, r * 0.3, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.fillStyle = 'rgba(255,240,220,.5)'
    ctx.beginPath()
    ctx.ellipse(ex - r * 0.14, ey - r * 0.2, r * 0.1, r * 0.15, -0.4, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** Un arco de quitina: dos patas y un dintel curvo. Da altura sin tapar. */
export function arch(ctx, cx, base, h, seed) {
  const w = h * 0.62
  ctx.strokeStyle = CHITIN.shell
  ctx.lineWidth = Math.max(2.4, h * 0.14)
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(cx - w, base)
  ctx.quadraticCurveTo(cx + (h01(seed, 4, 11) - 0.5) * w, base - h * 1.5, cx + w, base)
  ctx.stroke()
  ctx.strokeStyle = CHITIN.ridge
  ctx.lineWidth = Math.max(1.2, h * 0.06)
  ctx.beginPath()
  ctx.moveTo(cx - w * 0.9, base - h * 0.1)
  ctx.quadraticCurveTo(cx + (h01(seed, 4, 11) - 0.5) * w, base - h * 1.4, cx + w * 0.2, base - h * 0.5)
  ctx.stroke()
}

/** Huesos: lo que queda de lo que vivía aquí antes. */
export function boneHeap(ctx, cx, base, r, seed) {
  contactShadow(ctx, cx, base, r * 1.1, r * 0.3)
  ctx.strokeStyle = CHITIN.bone
  ctx.lineWidth = Math.max(1.4, r * 0.18)
  ctx.lineCap = 'round'
  for (let i = 0; i < 3; i++) {
    const a = h01(seed + i, 5, 13) * Math.PI
    ctx.beginPath()
    ctx.moveTo(cx - Math.cos(a) * r * 0.7, base - Math.sin(a) * r * 0.3)
    ctx.lineTo(cx + Math.cos(a) * r * 0.7, base - Math.sin(a) * r * 0.5)
    ctx.stroke()
  }
  // Una costilla curva, que es lo que hace que se lean como huesos y no como palos.
  ctx.lineWidth = Math.max(1.2, r * 0.13)
  ctx.beginPath()
  ctx.arc(cx, base - r * 0.2, r * 0.55, Math.PI * 1.1, Math.PI * 1.9)
  ctx.stroke()
}

/** Vaho del nido: se apaga a la vez que su defensa se cura. */
export function smoke(ctx, cx, cy, u) {
  for (let i = 0; i < 5; i++) {
    ctx.globalAlpha = 0.22 - i * 0.035
    ctx.fillStyle = '#8A9A6A'
    ctx.beginPath()
    ctx.arc(cx + i * 5 * u, cy - 16 * u - i * 15 * u, (10 + i * 5) * u, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

/**
 * Un nido en su celda.
 *
 * `tier` va de 1 (bocamina) a 5 (colmena) y `damage` de 0 a 1, con 1 = intacto.
 */
export function drawHolding(ctx, x, y, tile, tier, damage = 1) {
  const u = tile / 96
  const cx = x * tile + tile / 2
  const base = y * tile + tile * 0.72
  const hurt = damage < 0.7

  ctx.save()
  // Espejo por hash: sin esto, veinte nidos del mismo escalón forman un patrón regular y el
  // ojo lo lee como retícula en vez de como nidos.
  if (h01(x, y, 909) > 0.5) {
    ctx.translate(cx * 2, 0)
    ctx.scale(-1, 1)
  }
  const seed = x * 3.1 + y * 1.7

  if (tier === 1) {
    tunnelMouth(ctx, cx, base, 20 * u, seed)
  } else if (tier === 2) {
    mound(ctx, cx - 20 * u, base + 4 * u, 15 * u, seed + 2)
    tunnelMouth(ctx, cx + 8 * u, base, 19 * u, seed)
    eggs(ctx, cx - 18 * u, base - 4 * u, 11 * u, seed, 3)
  } else if (tier === 3) {
    mound(ctx, cx - 24 * u, base + 4 * u, 16 * u, seed + 2)
    tunnelMouth(ctx, cx + 4 * u, base + 2 * u, 21 * u, seed)
    spire(ctx, cx + 28 * u, base - 4 * u, 42 * u, seed + 5)
    eggs(ctx, cx - 20 * u, base - 6 * u, 11 * u, seed, 4)
  } else if (tier === 4) {
    mound(ctx, cx - 28 * u, base + 5 * u, 17 * u, seed + 2)
    arch(ctx, cx - 4 * u, base - 2 * u, 26 * u, seed + 7)
    tunnelMouth(ctx, cx + 2 * u, base + 3 * u, 22 * u, seed)
    spire(ctx, cx - 30 * u, base - 6 * u, 40 * u, seed + 5)
    spire(ctx, cx + 30 * u, base - 4 * u, 50 * u, seed + 9)
    eggs(ctx, cx + 4 * u, base - 22 * u, 10 * u, seed, 3)
    boneHeap(ctx, cx + 26 * u, base + 8 * u, 13 * u, seed + 4)
  } else {
    mound(ctx, cx - 30 * u, base + 6 * u, 19 * u, seed + 2)
    mound(ctx, cx + 26 * u, base + 7 * u, 17 * u, seed + 6)
    arch(ctx, cx - 14 * u, base - 4 * u, 30 * u, seed + 7)
    arch(ctx, cx + 18 * u, base - 2 * u, 24 * u, seed + 11)
    tunnelMouth(ctx, cx, base + 4 * u, 24 * u, seed)
    spire(ctx, cx - 26 * u, base - 8 * u, 54 * u, seed + 5)
    spire(ctx, cx + 6 * u, base - 20 * u, 64 * u, seed + 9)
    spire(ctx, cx + 32 * u, base - 6 * u, 44 * u, seed + 13)
    eggs(ctx, cx - 6 * u, base - 26 * u, 11 * u, seed, 4)
    boneHeap(ctx, cx + 30 * u, base + 10 * u, 14 * u, seed + 4)
  }

  if (hurt) {
    // Túnel derrumbado, tierra quemada y vaho. El daño de un asedio fallido se queda a la
    // vista, así que «vuelve pronto» pasa de ser un consejo del panel a una lectura del mapa.
    ctx.fillStyle = 'rgba(60,36,26,.5)'
    ctx.beginPath()
    ctx.ellipse(cx + 6 * u, base + 14 * u, 20 * u, 11 * u, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 0.85
    poly(ctx, [
      [cx - 26 * u, base + 12 * u],
      [cx - 8 * u, base - 2 * u],
      [cx - 2 * u, base + 12 * u],
    ])
    ctx.fillStyle = CHITIN.deep
    ctx.fill()
    ink(ctx, Math.max(1.6, 2.2 * u))
    ctx.globalAlpha = 1
    smoke(ctx, cx + 10 * u, base - 4 * u, u)
  }

  ctx.restore()
}

/*
 * Aquí vivía `drawPost`, la placa de madera con la cifra exacta de defensa colgada de cada celda
 * de la frontera — con su variante verde para «esto lo aguanta el ejército de ahora».
 *
 * Se ha ido entera, y con ella la última cifra que el mapa dibujaba. La ley de este fichero, la
 * quinta, es que la dificultad se lee en el terreno: si el nido crece con lo que defiende, la
 * placa que decía «4.5» al lado no añadía una lectura, la sustituía — y leer una tabla es más
 * fácil que mirar un dibujo, así que ganaba la tabla siempre. La cifra sale al pulsar la celda,
 * en el informe, que es donde se decide atacar.
 */

/**
 * **La celda está cerrada**: pide una máquina que la colonia no tiene.
 *
 * La marca que convierte «lo descubres al pulsar» en «se ve el mapa». Desde que cada guarnición pide
 * un chasis —ver las guarniciones de `catalogo/castas.json`— hay zonas que no se pueden tomar hasta encontrar cierta máquina, y
 * eso solo es una decisión si se ve **antes** de ir: si no, es una sorpresa por celda.
 *
 * Y se dibuja como lo que es: **la chapa de la máquina que falta**, la misma que el mapa le pone a
 * cada taller y la que sale en la leyenda de la ayuda — apagada, con un aro rojo y un candado. No
 * hace falta una leyenda nueva: el jugador ya ha visto esa chapa en su propio taller.
 */
export function drawLock(ctx, x, y, tile, role, painter) {
  const cx = x * tile + tile * 0.74
  const cy = y * tile + tile * 0.26
  const r = tile * 0.155

  ctx.save()
  // Apagada: la chapa va en gris de piedra en vez de en el azul de la colonia, porque esto no es
  // una máquina que tengas — es una que te falta.
  ctx.globalAlpha = 0.92
  painter(ctx, cx, cy, r, role)
  // El aro rojo por encima, que es lo único que dice «no». Grueso y corto de contraste: a doce
  // píxeles la chapa se pierde y el aro se sigue leyendo.
  ctx.globalAlpha = 1
  ctx.strokeStyle = '#E0684C'
  ctx.lineWidth = Math.max(1.4, r * 0.22)
  ctx.beginPath()
  ctx.arc(cx, cy, r * 1.05, 0, Math.PI * 2)
  ctx.stroke()
  // Y el candado, en el borde: dos trazos y un cuerpo. Es lo que hace que no se confunda con la
  // chapa de un taller propio cuando el color no basta — en escala de grises, por ejemplo.
  const lx = cx + r * 0.95
  const ly = cy + r * 0.95
  const s = r * 0.5
  ctx.fillStyle = '#1C1410'
  ctx.beginPath()
  ctx.arc(lx, ly, s * 1.1, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#F2C6B4'
  ctx.lineWidth = Math.max(1, s * 0.24)
  ctx.beginPath()
  ctx.arc(lx, ly - s * 0.22, s * 0.4, Math.PI, 0)
  ctx.stroke()
  ctx.fillStyle = '#F2C6B4'
  ctx.fillRect(lx - s * 0.5, ly - s * 0.2, s, s * 0.75)
  ctx.restore()
}

/**
 * Bichos fuera de la muralla.
 *
 * ### Qué estaba mal
 *
 * Cada bicho vivía **dentro de su casilla**. Los del interior daban vueltas en una órbita de un
 * cuarto de celda alrededor de su centro; los de la frontera iban y venían por el eje exacto de
 * su celda hacia el muro. Cada pieza se movía, y el conjunto se leía como una **cuadrícula de
 * tiovivos**: cientos de animaciones pequeñas, cada una encerrada en su cuadro, todas del mismo
 * tamaño y todas centradas en el mismo sitio relativo. El mismo pecado que el suelo de la colonia
 * tenía dentro del muro, pero en movimiento.
 *
 * ### Cómo se arregla
 *
 * El bicho deja de girar alrededor del centro de su celda y pasa a **vagar por el mundo**: dos
 * senos de frecuencias distintas, con amplitud de más de una casilla, así que cruza bordes y se
 * mezcla con los de las celdas de al lado. La celda sigue siendo de dónde *sale* — es lo que
 * permite repartir el presupuesto de sprites por casilla — pero ya no es dónde *está*.
 *
 * Y los de la frontera, además del vagabundeo, llevan un **tirón hacia el muro** con su propio
 * ciclo: la mayor parte del tiempo los empuja más allá del tope, así que se quedan apretando
 * contra la piedra mientras el vagabundeo los desliza a lo largo de ella; cuando el tirón afloja,
 * se retiran unos pasos. Eso es lo que se lee como una masa amontonada contra el muro en vez de
 * como una fila de pistones.
 *
 * ### La regla que no se puede romper: nunca entran
 *
 * Y no se garantiza con buena voluntad, se garantiza con **aritmética**. Dos piezas:
 *
 * 1. **La amplitud está acotada por debajo de una casilla y media.** Sumando desplazamiento de
 *    casa y amplitud, un bicho nunca se aleja más de `ROAM_LIMIT` celdas del centro de la suya, y
 *    `ROAM_LIMIT < 1.5`. Eso lo confina al bloque de tres por tres alrededor de su celda, sin una
 *    sola comprobación.
 * 2. **`mask` dice cuáles de esos ocho vecinos son colonia**, y contra esos ocho se recorta. Como
 *    solo puede estar en esos nueve, recortar contra los ocho es una garantía y no una heurística.
 *
 * Por eso `mask` llega desde fuera en vez de calcularse aquí: quien dibuja ya tiene el conjunto
 * de celdas propias, y preguntárselo una vez por celda es mucho más barato que una vez por bicho.
 */

/**
 * La muralla está sobre el *borde* de la celda, así que su eje queda a media celda del centro.
 */
const WALL_AXIS = 0.5
/**
 * Medio grosor de la muralla, en celdas: `geometry()` la dibuja de `tile * 0.22` centrada en el
 * borde, así que su cara exterior queda a `WALL_AXIS - WALL_HALF` del centro de la celda libre.
 *
 * Las dos líneas que importan salen de aquí, y confundirlas es de donde venía que los bichos
 * traspasaran la piedra: **caminando**, el morro para en la cara exterior; **trepando**, avanza
 * como mucho hasta el eje. Nunca más allá, porque al otro lado del eje ya es la colonia, y el
 * punto entero de la animación es que **no lo consigue**.
 */
const WALL_HALF = 0.11
/**
 * Dónde queda la cara exterior de la muralla, en fracción de celda desde el centro de la casilla
 * libre. Exportado porque la oleada de `swarm.js` también tiene que parar ahí: si apuntara al
 * centro de la celda, el tapón de bichos se formaría media casilla antes de la piedra y se leería
 * como una cola esperando en medio del desierto.
 */
export const WALL_FACE = WALL_AXIS - WALL_HALF

/**
 * A partir de qué punto de su ciclo propio, un bicho apretado contra el muro intenta trepar.
 *
 * Alto a propósito: solo el último quince por ciento del ciclo. Con el tirón del muro casi todos
 * los bichos de la frontera están apretando casi siempre, así que un umbral generoso ponía a un
 * cuarto de ellos encaramados a la vez y el muro se leía como **ya superado**. Trepar tiene que
 * ser un intento suelto que se ve venir, no el estado por defecto de la horda.
 */
const CLIMB_AT = 0.85
/**
 * Lo grande que se ve un bicho del mapa, en fracción de celda.
 *
 * Empezó en 0,78 y de ahí venía que atravesaran el muro: un bicho de tres cuartos de celda mide casi
 * media celda de morro a cola, así que en cuanto se acercaba al borde el sprite ya estaba pintado al
 * otro lado. Bajó a 0,42 y el muro dejó de ser poroso.
 *
 * Y **0,42 seguía siendo demasiado**, por un motivo que solo se ve con el mapa lleno: tres o cuatro
 * en una celda se solapan hasta ser una mancha marrón, y una mancha marrón no se lee como una plaga
 * — se lee como suelo sucio. Lo que tiene que dar miedo de la infestación es **cuántos hay**, y para
 * contarlos hay que poder distinguirlos.
 *
 * A 0,3 caben tres o cuatro sueltos en una celda, se sigue reconociendo el bicho —el atlas los
 * dibuja con silueta gruesa, así que aguantan el tamaño— y el planeta se lee como lo que es: mucha
 * cosa pequeña. De paso, cuanto menor es el morro (`bugNose`) más limpio para en la piedra.
 */
const PROWLER = 0.3

/* ── el vagabundeo, todo en celdas ── */

/** Cuánto se desplaza del centro de su celda el punto alrededor del que vaga. */
const ROAM_HOME = 0.4
/** Amplitud del vaivén, mínima y máxima. */
const ROAM_MIN = 0.5
const ROAM_MAX = 1.05
/**
 * Lo más lejos que un bicho puede llegar del centro de su celda, y **de aquí depende que no
 * entren nunca**.
 *
 * `ROAM_HOME / 2 + ROAM_MAX` = 1,25, por debajo de 1,5, que es donde empieza el segundo anillo de
 * vecinos. Así que un bicho solo puede estar en su celda o en una de las ocho de al lado, que son
 * precisamente las que `mask` describe. Subir cualquiera de las dos constantes por encima de esto
 * rompe la garantía en silencio: el bicho pasaría a poder aparecer en una celda que nadie ha
 * comprobado, y ahí sí entraría en la ciudad.
 */
const ROAM_LIMIT = ROAM_HOME / 2 + ROAM_MAX
if (ROAM_LIMIT >= 1.5) throw new Error('el vagabundeo se sale del bloque que mask cubre')

/** Cuánto tira el muro de los bichos de la frontera, en celdas. */
const PULL_MIN = 0.1
const PULL_SPAN = 0.85

/** Los ocho vecinos, en el orden de los bits de `mask`. */
const SIDES = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [-1, 1], [1, -1], [-1, -1],
]

/**
 * Qué vecinos de esta celda son colonia, como máscara de ocho bits.
 *
 * El orden es el de `SIDES`: los cuatro ortogonales primero — que son los que tienen muralla que
 * trepar — y las cuatro diagonales después, que solo hay que no pisarlas.
 */
export function colonyMask(owned, x, y, keyOf) {
  let mask = 0
  for (let i = 0; i < 8; i++) {
    if (owned.has(keyOf(x + SIDES[i][0], y + SIDES[i][1]))) mask |= 1 << i
  }
  return mask
}

/**
 * Contra qué lado de muralla se lanzan los bichos de esta celda, o `null` si no toca ninguno.
 *
 * **Solo los cuatro lados ortogonales.** Es donde `geometry()` pone tramo de muralla: dos celdas
 * que solo se tocan por la esquina no comparten borde, así que ahí no hay piedra que trepar.
 *
 * Si toca por varios lados lo decide el hash de la celda y no un orden fijo: con un orden fijo,
 * toda una fila de celdas asalta el mismo lado y se lee como una coreografía.
 */
export function wallSide(mask, x, y) {
  const open = []
  for (let i = 0; i < 4; i++) if (mask & (1 << i)) open.push(SIDES[i])
  if (open.length === 0) return null
  const [dx, dy] = open[Math.floor(h01(x, y, 733) * open.length) % open.length]
  return { x: dx, y: dy }
}

export function drawProwlers(ctx, x, y, tile, clock, mask, toward, seed, drawBug, cap = 3) {
  const cx = x * tile + tile / 2
  const cy = y * tile + tile * 0.5
  const size = tile * PROWLER
  // La densidad natural de la casilla. Sube contra la muralla, que es donde está la historia:
  // ahí se acumulan porque hay algo que intentar, y el frente tiene que verse como un frente.
  //
  // Los números son mucho más altos que cuando cada bicho era un artrópodo vectorial de cuarenta
  // trazados. Con el atlas de sprites un bicho cuesta un `drawImage`, así que lo que antes era
  // el techo del navegador ahora lo pone el reparto de `swarm.js`.
  // Y son **más** desde que son más pequeños: lo que da miedo de una plaga es cuántos hay, y a 0,42
  // el techo no lo ponía el diseño sino el solape — cuatro bichos en una celda eran una mancha. A
  // 0,3 caben, así que la cifra sube y la celda se lee como una celda infestada en vez de como una
  // celda sucia. El coste por bicho es un `drawImage` del atlas, y el reparto de `swarm.js` sigue
  // poniendo el techo de verdad.
  const natural = toward
    ? 4 + Math.floor(h01(x, y, 611) * 5)
    // Sin muralla delante no hay nada que asaltar, así que rondan y son menos.
    : 3 + Math.floor(h01(x, y, 611) * 4)
  const count = Math.max(0, Math.min(cap, natural))
  const TAU = Math.PI * 2

  // El morro y el apoyo son los mismos para las dos castas que salen aquí, así que se sacan del
  // bucle: son la geometría del tope y no cambian con el bicho.
  const pivot = 0.2 * PROWLER

  for (let i = 0; i < count; i++) {
    const kind = h01(x, y, 640 + i) > 0.8 ? 'corredor' : 'milicia'
    const nose = bugNose(kind) * PROWLER
    // Los cuatro topes, en celdas desde el centro. Contra la piedra van a la cara exterior menos
    // el morro; en las esquinas no hay piedra que topar, solo casilla que no pisar.
    const limX = WALL_FACE - nose
    const limS = WALL_FACE - nose - pivot
    const limN = WALL_FACE - nose + pivot
    const diag = WALL_AXIS - nose

    // ── el vagabundeo ──
    // Dos senos de frecuencias que no son múltiplos, así que el recorrido tarda mucho en
    // repetirse y no se lee como una órbita. Todo en celdas: convertir a píxeles al final es lo
    // que deja que los topes se escriban en las mismas unidades que la geometría del muro.
    const argX = clock * (0.05 + h01(x, y, 700 + i) * 0.055) * TAU + h01(x, y, 740 + i) * TAU
    const argY = clock * (0.042 + h01(x, y, 710 + i) * 0.05) * TAU + h01(x, y, 741 + i) * TAU
    const ampX = ROAM_MIN + h01(x, y, 720 + i) * (ROAM_MAX - ROAM_MIN)
    const ampY = ROAM_MIN + h01(x, y, 730 + i) * (ROAM_MAX - ROAM_MIN)
    let ox = (h01(x, y, 680 + i) - 0.5) * ROAM_HOME + Math.sin(argX) * ampX
    let oy = (h01(x, y, 690 + i) - 0.5) * ROAM_HOME + Math.sin(argY) * ampY
    let vx = Math.cos(argX) * ampX

    // ── el tirón del muro ──
    // Solo para los de la frontera. Su ciclo es lento y propio, así que en un mismo tramo de
    // muralla hay bichos apretando y bichos retirándose a la vez.
    if (toward) {
      const argP = clock * (0.07 + h01(x, y, 750 + i) * 0.06) * TAU + h01(x, y, 751 + i) * TAU
      const pull = PULL_MIN + PULL_SPAN * (0.5 + 0.5 * Math.sin(argP))
      ox += toward.x * pull
      oy += toward.y * pull
      vx += toward.x * Math.cos(argP) * PULL_SPAN * 0.5
    }

    // ── el recorte: aquí es donde «nunca entran» pasa de intención a hecho ──
    //
    // El tope no es el centro del bicho, es **su morro**: se resta lo que el sprite sobresale por
    // delante, y así para *contra* la piedra en vez de dentro de ella. Y el término del apoyo
    // existe porque `drawAttacker` sienta el bicho un 20 % de su alto por debajo del punto que se
    // le pasa: contra un muro al sur el morro cae ese trozo más lejos y contra uno al norte, más
    // cerca. Sin corregirlo, los del muro sur asomaban al otro lado.
    let sideX = 0
    let sideY = 0
    let worst = 0
    if ((mask & 1) && ox > limX) { worst = ox - limX; sideX = 1; ox = limX }
    if ((mask & 2) && ox < -limX) {
      const over = -limX - ox
      if (over > worst) { worst = over; sideX = -1; sideY = 0 }
      ox = -limX
    }
    if ((mask & 4) && oy > limS) {
      const over = oy - limS
      if (over > worst) { worst = over; sideX = 0; sideY = 1 }
      oy = limS
    }
    if ((mask & 8) && oy < -limN) {
      const over = -limN - oy
      if (over > worst) { worst = over; sideX = 0; sideY = -1 }
      oy = -limN
    }
    // Las diagonales: hay que salir de **un** eje, y se sale por el que menos cueste. Recortar los
    // dos dejaría al bicho clavado en la esquina, que se lee como un objeto y no como un bicho.
    for (let d = 4; d < 8; d++) {
      if (!(mask & (1 << d))) continue
      const dx = SIDES[d][0]
      const dy = SIDES[d][1]
      const outX = dx * ox - diag
      const outY = dy * oy - diag
      if (outX <= 0 || outY <= 0) continue
      if (outX < outY) ox = dx * diag
      else oy = dy * diag
    }

    // ── trepar ──
    // Solo si está apoyado en un lado **ortogonal**: en la esquina no hay muro. Cada bicho tiene
    // su propio ciclo, así que en un tramo hay unos trepando y otros esperando su turno.
    const climbCycle = (clock * (0.14 + h01(x, y, 760 + i) * 0.12) + h01(x, y, 761 + i)) % 1
    const climbing = worst > 0 && (sideX !== 0 || sideY !== 0) && climbCycle > CLIMB_AT
    let angle = 0
    if (climbing) {
      const climb = (climbCycle - CLIMB_AT) / (1 - CLIMB_AT)
      // El morro sube de la cara exterior al eje: la cabeza se mete en la piedra hasta la mitad y
      // asoma por el parapeto, que es lo que hay que ver, y ahí se queda.
      // Pataleo: temblor rápido mientras está encaramado. Es lo que vende el «no puede».
      const scrabble = Math.abs(Math.sin(clock * 15 + i * 2.3)) * 0.02
      ox += sideX * (climb * WALL_HALF - scrabble)
      oy += sideY * (climb * WALL_HALF - scrabble)
      angle = climbAngle({ x: sideX, y: sideY })
    }

    drawBug(cx + ox * tile, cy + oy * tile, {
      // Se avisa de que este está trepando, porque el orden de dibujo cambia: los que trepan
      // van *encima* de la muralla, asomando por el parapeto. Si fueran debajo como los demás,
      // el muro taparía exactamente el instante que hay que ver.
      climbing,
      // Trepando se pone **de cara al muro**: si el muro corre en horizontal, eso es ponerse en
      // vertical. Es lo que separa «un bicho subiendo» de «un bicho tumbado al lado».
      angle,
      // Apretado contra un muro vertical mira al muro; el resto del tiempo, hacia donde va.
      facing: climbing ? 1 : sideX !== 0 ? sideX : vx >= 0 ? 1 : -1,
      // Las patas se aceleran al trepar y se calman cuando está apretando sin trepar, que es un
      // bicho empujando y no uno caminando.
      phase: (clock * (climbing ? 3.4 : worst > 0 ? 0.9 : 1.5) + i * 0.37) % 1,
      kind,
      size,
    })
  }

  return count
}

/**
 * El giro que pone al bicho de cara al muro que está trepando.
 *
 * El bicho se dibuja mirando a +x, así que para un muro al este el giro es cero y basta con no
 * espejarlo. Para los muros al norte y al sur hay que girarlo un cuarto de vuelta —ahí está el
 * «ponerse en vertical»— y para el del oeste, media, que en un artrópodo visto desde arriba se
 * lee perfectamente porque no tiene arriba ni abajo.
 */
function climbAngle(toward) {
  return Math.atan2(toward.y, toward.x)
}
