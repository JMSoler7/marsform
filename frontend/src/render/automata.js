/**
 * Los autómatas: lo que la colonia manda fuera de la muralla.
 *
 * ### La ficción, en una frase
 *
 * La colonia son once personas y **ninguna sale del recinto**. Perder a una es perder un noveno
 * de la capacidad de terraformar un planeta, así que el reglamento de la contrata lo prohíbe.
 * Lo que sale a pelear se monta dentro con lo que hay: chasis de los módulos de aterrizaje,
 * actuadores de la maquinaria de obra, ópticas de los instrumentos de prospección. Ver
 * `docs/automatas.md`.
 *
 * Esto no fue un cambio de gusto. **El modelo ya describía autómatas y los llamaba soldados**:
 * no tienen puntos de vida, vuelven enteros de todos los asedios, su nivel vive en el edificio
 * que los levanta y su alcance no sube al subirlos de nivel. Ninguna de las cuatro cosas
 * describe a una persona.
 *
 * ### Por qué esto es la mejor noticia que ha tenido la legibilidad del juego
 *
 * Fuera del muro ya hay una familia entera de siluetas: artrópodos y nidos, todos **orgánicos,
 * oscuros, cálidos y mates**. Los autómatas son su contrario exacto en los cinco ejes a la vez,
 * y eso es el contraste más robusto que se puede construir:
 *
 * | | Los bichos | Los autómatas |
 * | --- | --- | --- |
 * | Forma | curva, patas articuladas | recta, con planos y ángulos |
 * | Temperatura | cálida, marrones de quitina | fría, metal y azul de facción |
 * | Superficie | mate | metal con reflejo y **un** punto encendido |
 * | Silueta | baja, ancha, pegada al suelo | vertical, o compacta y rodada |
 * | Movimiento | tijereteo continuo | servo: quieto, gira de golpe, quieto |
 *
 * Y una regla de color que no se negocia: **el punto emisivo va en frío**, cian. Los ojos del
 * bicho son naranjas encendidos; si las dos familias tuvieran acento cálido, el mapa perdería el
 * único canal que separa lo tuyo de lo suyo de un vistazo.
 *
 * ### El criterio de aceptación
 *
 * En el tablero la casilla mide entre 26 y 72 px. Así que cada chasis tiene que distinguirse de
 * los otros cinco **por la silueta y en escala de grises**. Los remaches, las juntas y los
 * rótulos se funden con el contorno al bajar de tamaño y no pasa nada: se cobran en la ficha del
 * parque, que es donde el jugador mira de cerca.
 *
 * Un chasis por rol, uno a uno, porque el rol es lo único que el cliente recibe. La serie - el
 * nivel del taller - se lee en las marcas troqueladas del casco y en un pelín de tamaño: no es
 * veteranía, es que ese taller ya fabrica con mejores tolerancias.
 *
 * **No hay animación de caída.** Un autómata al que le dan suelta chispas y sigue en pie, que es
 * lo coherente con no tener puntos de vida.
 */

import { P } from './palette'
import { bolt, contactShadow, ink, plate, poly, roundRect } from './shapes'

export const BASE_UNIT = 64

/** El cian de las ópticas. El único punto encendido de un autómata, y el mismo en los seis. */
const OPTIC = '#7FD8F7'
const OPTIC_SOFT = 'rgba(127,216,247,.32)'

/**
 * La chapa de cada chasis.
 *
 * Todos en la mitad fría de la paleta, con el valor y el tono repartidos para que además del
 * contorno haya diferencia de color. La única excepción es la franja de peligro del rodillo:
 * ocre apagado, que es **pintura y no luz**, y es lo que lo delata como maquinaria de obra.
 */
const CHASSIS = {
  shooter: { base: '#43617F', hi: '#7FA6C9', lo: '#2C4159' },
  freezer: { base: '#2F6B7A', hi: '#79BECE', lo: '#1D4653' },
  mortar: { base: '#4A5A54', hi: '#84998E', lo: '#2E3A36' },
  scout: { base: '#5B6E80', hi: '#93A8BA', lo: '#3A4854' },
  roller: { base: '#3E4A55', hi: '#6E7E8C', lo: '#262E36' },
  mender: { base: '#4C5A66', hi: '#8899A6', lo: '#2F3841' },
}

const STEEL = '#8E8F98'
const STEEL_HI = '#C3C4CC'
const DARK = '#2A3138'
const RUST = '#8A4E2C'
const HAZARD = '#B8862F'

/**
 * Las marcas de serie: el nivel del taller, troquelado en la chapa.
 *
 * Cuatro como máximo, igual que los galones de antes. Es lo único que dice el nivel además del
 * tamaño, y va en negativo - rebajado en la placa - porque una pegatina clara competiría con la
 * óptica por ser el punto que se mira.
 */
function series(ctx, x, y, s, level, across = true) {
  const marks = Math.min(level, 4)
  for (let i = 0; i < marks; i++) {
    ctx.fillStyle = 'rgba(28,20,16,.55)'
    if (across) ctx.fillRect(x + i * s * 0.09, y, Math.max(1, s * 0.05), s * 0.12)
    else ctx.fillRect(x, y + i * s * 0.09, s * 0.12, Math.max(1, s * 0.05))
  }
}

/**
 * Una mancha de óxido en una junta.
 *
 * Lo que separa estos chasis de un robot de escaparate. Determinista por rol y posición, así que
 * un mismo autómata tiene siempre el mismo desconchón: si cambiara cada fotograma, dejaría de
 * leerse como desgaste y pasaría a leerse como parpadeo.
 */
function wear(ctx, x, y, r) {
  ctx.globalAlpha = 0.5
  ctx.fillStyle = RUST
  ctx.beginPath()
  ctx.ellipse(x, y, r, r * 0.6, 0.4, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
}

/** La óptica: aro oscuro, halo y el punto encendido dentro. */
function optic(ctx, x, y, r, lit = true) {
  ctx.fillStyle = DARK
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ink(ctx, Math.max(1, r * 0.4))
  if (!lit) return
  ctx.fillStyle = OPTIC_SOFT
  ctx.beginPath()
  ctx.arc(x, y, r * 1.9, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = OPTIC
  ctx.beginPath()
  ctx.arc(x, y, r * 0.52, 0, Math.PI * 2)
  ctx.fill()
}

/**
 * La plataforma de asiento: chapa anclada al suelo con dos calzos.
 *
 * Es lo que en la versión de soldados eran los sacos de arena. Un autómata no se atrinchera:
 * se **ancla**, porque lo que le puede pasar no es que le disparen, es que el retroceso lo
 * mueva. Misma función - decir «esto está instalado y no de paso» - con el vocabulario correcto.
 */
function pad(ctx, cx, base, s, facing) {
  ;[-1, 1].forEach((side) => {
    plate(ctx, cx + side * s * 0.62 - s * 0.16, base - s * 0.1, s * 0.32, s * 0.14, s * 0.04,
      STEEL, STEEL_HI, Math.max(1.1, s * 0.035))
  })
  ctx.fillStyle = 'rgba(28,20,16,.22)'
  ctx.beginPath()
  ctx.ellipse(cx, base, s * 0.9, s * 0.2, 0, 0, Math.PI * 2)
  ctx.fill()
  if (s > 16) bolt(ctx, cx + s * 0.5 * facing, base - s * 0.04, Math.max(1, s * 0.055))
}

/* ══════════════════════════════ los seis chasis ══════════════════════════════ */

/**
 * **Trípode** — el tirador, y la medida contra la que se leen los demás.
 *
 * Tres patas altas y una torreta arriba con una sola óptica. Es la silueta más **vertical** del
 * juego a propósito: es la unidad que el jugador ve primero y con la que compara todo lo demás,
 * así que tiene que ser la que se distingue desde más lejos.
 */
function tripode(ctx, cx, base, s, kit, { level, firing }) {
  // Tres patas: dos abiertas y una atrás, más oscura, que es la que da la profundidad.
  ctx.strokeStyle = kit.lo
  ctx.lineWidth = s * 0.11
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(cx - s * 0.06, base - s * 0.9)
  ctx.lineTo(cx - s * 0.5, base - s * 0.02)
  ctx.stroke()
  ctx.strokeStyle = kit.base
  ctx.lineWidth = s * 0.13
  ctx.beginPath()
  ctx.moveTo(cx + s * 0.04, base - s * 0.9)
  ctx.lineTo(cx + s * 0.46, base - s * 0.02)
  ctx.moveTo(cx, base - s * 0.9)
  ctx.lineTo(cx + s * 0.1, base - s * 0.02)
  ctx.stroke()
  // Zapatas.
  ;[-0.5, 0.1, 0.46].forEach((dx) => {
    plate(ctx, cx + s * dx - s * 0.1, base - s * 0.08, s * 0.2, s * 0.09, s * 0.03,
      STEEL, STEEL_HI, Math.max(1, s * 0.03))
  })

  // Cuello y torreta.
  plate(ctx, cx - s * 0.14, base - s * 1.1, s * 0.28, s * 0.26, s * 0.05,
    kit.lo, kit.base, Math.max(1.3, s * 0.045))
  plate(ctx, cx - s * 0.38, base - s * 1.6, s * 0.76, s * 0.54, s * 0.12,
    kit.base, kit.hi, Math.max(1.7, s * 0.06))
  wear(ctx, cx - s * 0.3, base - s * 1.2, s * 0.11)
  series(ctx, cx - s * 0.28, base - s * 1.28, s, level)

  // El cañón, largo y horizontal: dice «alcance» sin un número.
  plate(ctx, cx + s * 0.3, base - s * 1.42, s * 0.92, s * 0.17, s * 0.04,
    DARK, '#5E6A74', Math.max(1.2, s * 0.04))
  optic(ctx, cx + s * 0.16, base - s * 1.34, s * 0.13)

  if (firing) {
    ctx.globalAlpha = 0.45
    ctx.fillStyle = '#FFE7A8'
    ctx.beginPath()
    ctx.arc(cx + s * 1.3, base - s * 1.34, s * 0.3, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
    poly(ctx, [
      [cx + s * 1.2, base - s * 1.4], [cx + s * 1.8, base - s * 1.52],
      [cx + s * 1.5, base - s * 1.34],
      [cx + s * 1.78, base - s * 1.16], [cx + s * 1.2, base - s * 1.28],
    ])
    ctx.fillStyle = '#FFF3CE'
    ctx.fill()
  }
}

/**
 * **Nevera** — la criogénica.
 *
 * Una cuba cilíndrica escarchada sobre orugas cortas, con una boquilla ancha. Baja y redonda,
 * que es lo contrario del trípode: si las dos fueran verticales habría que leer el color para
 * distinguirlas, y a 26 px el color de una unidad es un píxel y medio.
 *
 * La escarcha en la boca se pinta **siempre**, encendida o no. Es lo que dice qué hace incluso
 * cuando está quieta, y una unidad que no hace daño necesita decir para qué sirve.
 */
function nevera(ctx, cx, base, s, kit, { level, firing }) {
  // Orugas cortas: dos bloques con rodillos.
  ;[-1, 1].forEach((side) => {
    plate(ctx, cx + side * s * 0.42 - s * 0.26, base - s * 0.34, s * 0.52, s * 0.3, s * 0.08,
      DARK, '#59646E', Math.max(1.3, s * 0.045))
  })
  ctx.strokeStyle = 'rgba(28,20,16,.5)'
  ctx.lineWidth = Math.max(1, s * 0.03)
  for (let i = 0; i < 4; i++) {
    const x = cx - s * 0.62 + i * s * 0.42
    ctx.beginPath()
    ctx.moveTo(x, base - s * 0.3)
    ctx.lineTo(x, base - s * 0.08)
    ctx.stroke()
  }

  // La cuba, tumbada, con dos aros.
  plate(ctx, cx - s * 0.6, base - s * 1.02, s * 1.2, s * 0.7, s * 0.28,
    kit.base, kit.hi, Math.max(1.7, s * 0.06))
  ctx.strokeStyle = 'rgba(28,20,16,.35)'
  ctx.lineWidth = Math.max(1, s * 0.045)
  ;[-0.2, 0.2].forEach((dx) => {
    ctx.beginPath()
    ctx.moveTo(cx + s * dx, base - s * 1.0)
    ctx.lineTo(cx + s * dx, base - s * 0.34)
    ctx.stroke()
  })
  wear(ctx, cx - s * 0.44, base - s * 0.44, s * 0.1)
  series(ctx, cx - s * 0.52, base - s * 0.92, s, level)

  // Escarcha encima de la cuba: la marca de agua del chasis.
  ctx.globalAlpha = 0.55
  ctx.fillStyle = '#DFF4FA'
  ;[[-0.34, 0.98], [0.02, 1.04], [0.36, 0.96]].forEach(([dx, dy]) => {
    ctx.beginPath()
    ctx.ellipse(cx + s * dx, base - s * dy, s * 0.14, s * 0.06, 0, 0, Math.PI * 2)
    ctx.fill()
  })
  ctx.globalAlpha = 1

  // La boquilla acampanada, y el vaho que suelta.
  poly(ctx, [
    [cx + s * 0.5, base - s * 0.84], [cx + s * 1.24, base - s * 1.0],
    [cx + s * 1.24, base - s * 0.42], [cx + s * 0.5, base - s * 0.56],
  ])
  ctx.fillStyle = '#8FD4E0'
  ctx.fill()
  ink(ctx, Math.max(1.3, s * 0.045))
  optic(ctx, cx + s * 0.3, base - s * 0.8, s * 0.1)

  ctx.globalAlpha = firing ? 0.85 : 0.4
  ctx.fillStyle = '#DFF4FA'
  for (let i = 0; i < 4; i++) {
    ctx.beginPath()
    ctx.arc(cx + s * (1.4 + i * 0.16), base - s * (0.72 - Math.sin(i) * 0.14),
      s * (0.12 - i * 0.018), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

/**
 * **Oruga** — el mortero.
 *
 * Un tren de rodaje largo con un tubo corto y grueso encima. La silueta más **horizontal** de
 * las seis: entre el trípode vertical y la nevera redonda, esta es la alargada, y con eso los
 * tres primeros chasis ya se separan sin mirar ni un color.
 */
function oruga(ctx, cx, base, s, kit, { level, firing }) {
  // El tren de rodaje: un bloque largo con seis rodillos.
  plate(ctx, cx - s * 0.86, base - s * 0.42, s * 1.72, s * 0.38, s * 0.1,
    DARK, '#5A6660', Math.max(1.5, s * 0.05))
  ctx.fillStyle = kit.lo
  for (let i = 0; i < 6; i++) {
    ctx.beginPath()
    ctx.arc(cx - s * 0.68 + i * s * 0.27, base - s * 0.16, s * 0.075, 0, Math.PI * 2)
    ctx.fill()
  }

  // La bancada y el tubo, inclinado. La cuña del tubo es lo que la delata desde lejos.
  plate(ctx, cx - s * 0.5, base - s * 0.86, s * 1.0, s * 0.46, s * 0.08,
    kit.base, kit.hi, Math.max(1.6, s * 0.055))
  wear(ctx, cx + s * 0.34, base - s * 0.5, s * 0.1)
  series(ctx, cx - s * 0.42, base - s * 0.78, s, level)

  ctx.save()
  ctx.translate(cx + s * 0.1, base - s * 0.84)
  ctx.rotate(-1.02)
  plate(ctx, -s * 0.16, -s * 0.92, s * 0.34, s * 1.0, s * 0.07,
    '#4A4642', '#7C766E', Math.max(1.5, s * 0.05))
  plate(ctx, -s * 0.22, -s * 1.02, s * 0.46, s * 0.16, s * 0.05,
    DARK, '#5E5A55', Math.max(1.3, s * 0.045))
  ctx.restore()

  optic(ctx, cx - s * 0.34, base - s * 0.66, s * 0.11)
  // Dos proyectiles en la bandeja de al lado: dice «cadencia lenta» sin un número.
  ;[0, 1].forEach((i) => {
    plate(ctx, cx - s * 0.86 + i * s * 0.18, base - s * 1.04, s * 0.12, s * 0.22, s * 0.05,
      STEEL, STEEL_HI, Math.max(1, s * 0.035))
  })

  if (firing) {
    // En la boca del tubo, que con la inclinación de 1,02 rad cae por aquí. Estaba media unidad
    // más arriba y el fogonazo se leía como una nube suelta flotando sobre la máquina.
    ctx.globalAlpha = 0.55
    ctx.fillStyle = '#FFE7A8'
    ctx.beginPath()
    ctx.arc(cx + s * 0.96, base - s * 1.42, s * 0.4, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.fillStyle = '#FFF3CE'
    ctx.beginPath()
    ctx.arc(cx + s * 0.96, base - s * 1.42, s * 0.15, 0, Math.PI * 2)
    ctx.fill()
  }
}

/**
 * **Zumbador** — el explorador.
 *
 * Un dron pequeño con dos rotores y las ópticas mirando al suelo. Es el único de los seis que
 * **no toca el suelo**: flota sobre su sombra, y esa es toda la distinción de silueta que hace
 * falta. Es también el más pequeño, que es honesto — no lleva blindaje ni cañón.
 *
 * Los dos anillos concéntricos flojos son su radio de observación. No es decoración: es la
 * única unidad cuyo efecto depende de a quién tiene *alrededor*, así que el alcance tiene que
 * estar dibujado en la propia máquina.
 */
function zumbador(ctx, cx, base, s, kit, { level }) {
  const hover = base - s * 0.62

  // Los anillos del radio, por debajo de todo. Dos con la celda grande y uno con la pequeña:
  // a 26 px los dos se tocaban y el conjunto se leía como un charco, no como un alcance.
  ctx.strokeStyle = OPTIC_SOFT
  ctx.lineWidth = Math.max(1, s * 0.035)
  ;(s > 14 ? [0.95, 1.35] : [1.15]).forEach((r) => {
    ctx.beginPath()
    ctx.ellipse(cx, base - s * 0.06, s * r, s * r * 0.34, 0, 0, Math.PI * 2)
    ctx.stroke()
  })

  // Brazos y rotores.
  ctx.strokeStyle = kit.lo
  ctx.lineWidth = s * 0.07
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(cx - s * 0.52, hover - s * 0.16)
  ctx.lineTo(cx + s * 0.52, hover - s * 0.16)
  ctx.stroke()
  ;[-1, 1].forEach((side) => {
    ctx.strokeStyle = 'rgba(28,20,16,.45)'
    ctx.lineWidth = Math.max(1, s * 0.05)
    ctx.beginPath()
    ctx.ellipse(cx + side * s * 0.52, hover - s * 0.22, s * 0.3, s * 0.07, 0, 0, Math.PI * 2)
    ctx.stroke()
    plate(ctx, cx + side * s * 0.52 - s * 0.05, hover - s * 0.24, s * 0.1, s * 0.12, s * 0.03,
      STEEL, STEEL_HI, Math.max(1, s * 0.03))
  })

  // El cuerpo: una cápsula pequeña con la óptica debajo.
  plate(ctx, cx - s * 0.26, hover - s * 0.2, s * 0.52, s * 0.36, s * 0.1,
    kit.base, kit.hi, Math.max(1.4, s * 0.05))
  wear(ctx, cx + s * 0.14, hover - s * 0.02, s * 0.07)
  series(ctx, cx - s * 0.2, hover - s * 0.14, s, level)
  optic(ctx, cx, hover + s * 0.2, s * 0.12)

  // El haz al suelo: lo que está mirando.
  ctx.globalAlpha = 0.22
  ctx.fillStyle = OPTIC
  poly(ctx, [
    [cx - s * 0.1, hover + s * 0.24], [cx + s * 0.1, hover + s * 0.24],
    [cx + s * 0.3, base - s * 0.04], [cx - s * 0.3, base - s * 0.04],
  ])
  ctx.fill()
  ctx.globalAlpha = 1
}

/**
 * **Rodillo** — el cuerpo a cuerpo, y el único que se planta en el camino.
 *
 * Una compactadora: cilindro macizo delante, chasis achaparrado detrás. Es el más bajo y el más
 * ancho, y el único que lleva **pintura de peligro** — ocre apagado, que es pintura y no luz, y
 * es lo que lo delata como maquinaria de obra reconvertida en arma.
 *
 * Su silueta tiene que decir «esto se pone en medio». Por eso el rodillo va por delante y ocupa
 * casi la mitad del ancho: lo que se lee primero es la plancha, no la máquina.
 */
function rodillo(ctx, cx, base, s, kit, { level, firing }) {
  // Chasis trasero.
  plate(ctx, cx - s * 0.86, base - s * 0.92, s * 0.96, s * 0.66, s * 0.09,
    kit.base, kit.hi, Math.max(1.7, s * 0.06))
  // Cabina baja con la óptica.
  plate(ctx, cx - s * 0.7, base - s * 1.26, s * 0.5, s * 0.38, s * 0.07,
    kit.lo, kit.base, Math.max(1.4, s * 0.05))
  optic(ctx, cx - s * 0.44, base - s * 1.08, s * 0.12)
  series(ctx, cx - s * 0.8, base - s * 0.82, s, level)
  wear(ctx, cx - s * 0.24, base - s * 0.44, s * 0.12)

  // Franja de peligro en el flanco: dos galones ocre.
  ctx.save()
  roundRect(ctx, cx - s * 0.86, base - s * 0.5, s * 0.96, s * 0.2, s * 0.04)
  ctx.clip()
  ctx.fillStyle = HAZARD
  for (let i = -1; i < 5; i++) {
    poly(ctx, [
      [cx - s * 0.86 + i * s * 0.2, base - s * 0.5],
      [cx - s * 0.76 + i * s * 0.2, base - s * 0.5],
      [cx - s * 0.86 + i * s * 0.2, base - s * 0.3],
      [cx - s * 0.96 + i * s * 0.2, base - s * 0.3],
    ])
    ctx.fill()
  }
  ctx.restore()

  // El rodillo: cilindro macizo, con eje y raspador.
  ctx.fillStyle = STEEL
  roundRect(ctx, cx + s * 0.06, base - s * 0.86, s * 0.6, s * 0.84, s * 0.28)
  ctx.fill()
  ink(ctx, Math.max(1.8, s * 0.065))
  ctx.fillStyle = STEEL_HI
  roundRect(ctx, cx + s * 0.12, base - s * 0.8, s * 0.2, s * 0.7, s * 0.1)
  ctx.fill()
  ctx.strokeStyle = 'rgba(28,20,16,.45)'
  ctx.lineWidth = Math.max(1, s * 0.04)
  ctx.beginPath()
  ctx.moveTo(cx + s * 0.06, base - s * 0.44)
  ctx.lineTo(cx + s * 0.66, base - s * 0.44)
  ctx.stroke()
  // Brazo del eje, uniendo chasis y rodillo.
  plate(ctx, cx - s * 0.1, base - s * 0.62, s * 0.26, s * 0.16, s * 0.04,
    kit.lo, kit.base, Math.max(1.2, s * 0.04))

  if (firing) {
    // Polvo y chatarra saltando por delante. No hay fogonazo: esto no dispara, machaca.
    ctx.globalAlpha = 0.5
    ctx.fillStyle = '#D8C4A0'
    for (let i = 0; i < 5; i++) {
      ctx.beginPath()
      ctx.arc(cx + s * (0.78 + i * 0.14), base - s * (0.12 + (i % 3) * 0.24),
        s * (0.14 - i * 0.018), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }
}

/**
 * **Remachadora** — la que recose la cabeza de puente.
 *
 * Base fija con un brazo articulado en tres tramos. Es la única silueta **asimétrica y en L** de
 * las seis, y es también la única que no apunta a ningún sitio: el brazo mira al suelo, porque
 * lo que arregla está ahí.
 *
 * El arco de soldadura es su animación de trabajo, y va en blanco azulado. Es la excepción que
 * confirma la regla del punto frío: lo más brillante que produce un autómata sigue sin ser cálido.
 */
function remachadora(ctx, cx, base, s, kit, { level, firing }) {
  // Base con contrapeso.
  plate(ctx, cx - s * 0.74, base - s * 0.5, s * 0.86, s * 0.44, s * 0.08,
    kit.base, kit.hi, Math.max(1.6, s * 0.055))
  plate(ctx, cx - s * 0.82, base - s * 0.86, s * 0.4, s * 0.38, s * 0.06,
    kit.lo, kit.base, Math.max(1.4, s * 0.05))
  series(ctx, cx - s * 0.68, base - s * 0.42, s, level)
  wear(ctx, cx - s * 0.2, base - s * 0.36, s * 0.1)
  optic(ctx, cx - s * 0.62, base - s * 0.68, s * 0.11)
  // Carrete de hilo de soldadura, que es su firma en reposo.
  ctx.fillStyle = STEEL
  ctx.beginPath()
  ctx.arc(cx - s * 0.24, base - s * 0.72, s * 0.16, 0, Math.PI * 2)
  ctx.fill()
  ink(ctx, Math.max(1.2, s * 0.04))
  ctx.strokeStyle = 'rgba(28,20,16,.5)'
  ctx.lineWidth = Math.max(1, s * 0.03)
  ctx.beginPath()
  ctx.arc(cx - s * 0.24, base - s * 0.72, s * 0.07, 0, Math.PI * 2)
  ctx.stroke()

  // El brazo: tres tramos, del hombro al suelo. La L que la identifica.
  const joints = [
    [cx - s * 0.06, base - s * 0.66],
    [cx + s * 0.24, base - s * 1.34],
    [cx + s * 0.84, base - s * 1.04],
    [cx + s * 0.96, base - s * 0.3],
  ]
  ctx.strokeStyle = kit.base
  ctx.lineWidth = s * 0.16
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(joints[0][0], joints[0][1])
  joints.slice(1).forEach(([x, y]) => ctx.lineTo(x, y))
  ctx.stroke()
  ctx.strokeStyle = kit.hi
  ctx.lineWidth = s * 0.07
  ctx.beginPath()
  ctx.moveTo(joints[0][0] - s * 0.03, joints[0][1] - s * 0.04)
  joints.slice(1).forEach(([x, y]) => ctx.lineTo(x - s * 0.03, y - s * 0.04))
  ctx.stroke()
  joints.slice(0, 3).forEach(([x, y]) => {
    ctx.fillStyle = DARK
    ctx.beginPath()
    ctx.arc(x, y, s * 0.09, 0, Math.PI * 2)
    ctx.fill()
  })

  // La punta: pistola de remaches.
  plate(ctx, cx + s * 0.86, base - s * 0.34, s * 0.2, s * 0.24, s * 0.04,
    STEEL, STEEL_HI, Math.max(1.1, s * 0.035))

  if (firing) {
    // El arco: destello blanco azulado y chispas cortas cayendo.
    ctx.globalAlpha = 0.55
    ctx.fillStyle = '#BFE4F2'
    ctx.beginPath()
    ctx.arc(cx + s * 0.96, base - s * 0.08, s * 0.36, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.fillStyle = '#EAF8FF'
    ctx.beginPath()
    ctx.arc(cx + s * 0.96, base - s * 0.08, s * 0.12, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#DCF2FF'
    ctx.lineWidth = Math.max(1, s * 0.04)
    ctx.lineCap = 'round'
    for (let i = 0; i < 4; i++) {
      const a = -0.3 - i * 0.6
      ctx.beginPath()
      ctx.moveTo(cx + s * 0.96, base - s * 0.08)
      ctx.lineTo(cx + s * (0.96 + Math.cos(a) * 0.42), base - s * (0.08 + Math.sin(a) * 0.42))
      ctx.stroke()
    }
  }
}

const CHASSIS_ART = {
  shooter: tripode,
  freezer: nevera,
  mortar: oruga,
  scout: zumbador,
  roller: rodillo,
  mender: remachadora,
}

/**
 * Un autómata en su casilla.
 *
 * Mismo contrato que tenía `drawSoldier`: `(ctx, x, y, tile, opciones)` con `x` e `y` en celdas
 * y el mismo punto de apoyo, para que el tablero y las fichas del parque no tengan que saber que
 * lo de dentro ha cambiado.
 *
 * Sin barra de vida, porque no la tiene. La única barra del tablero es la de los bichos y el
 * único marcador es el control del terreno.
 */
export function drawAutomaton(ctx, x, y, tile, options = {}) {
  const {
    facing = 1, firing = false, level = 1, dug = true, role = 'shooter',
    // Cuánto se encoge el chasis sin moverle los pies. Existe para la obra: una máquina a tamaño de
    // mapa **es** la celda, y en una obra hay que ver además el cerco, el nido y los restos. Ver
    // `render/worksite.js`.
    scale = 1,
  } = options
  // `x` e `y` son **un punto**, no una casilla: desde la colocación libre un autómata no ocupa una
  // casilla, y aquí se le sumaba media para centrarlo en la que se le pasaba. Con posiciones
  // continuas esa media se convirtió en un desplazamiento de media casilla abajo y a la derecha —
  // la máquina aparecía donde no la habías puesto. Quien piense en casillas manda su centro.
  const cx = x * tile
  const base = y * tile + tile * 0.28
  // La serie crece un poco el chasis. Poco a propósito: el nivel se lee en las marcas, y una
  // unidad que doblara de tamaño rompería la escala del tablero.
  const s = tile * 0.34 * scale * (1 + Math.min(level, 4) * 0.025)
  const kit = CHASSIS[role] ?? CHASSIS.shooter
  const art = CHASSIS_ART[role] ?? tripode

  ctx.save()
  contactShadow(ctx, cx, base + tile * 0.03, s * 0.9, s * 0.3)
  if (dug) pad(ctx, cx, base, s, facing)

  ctx.save()
  ctx.translate(cx, base)
  ctx.scale(facing, 1)
  ctx.translate(-cx, -base)
  art(ctx, cx, base, s, kit, { level, firing })
  ctx.restore()

  ctx.restore()
}

/* ══════════════════════════════ la chapa de función ══════════════════════════════ */

/**
 * El oficio de cada chasis en la obra (las fases de `operations.py`), en una frase. La leyenda del panel de ayuda lee de aquí.
 *
 * Se guarda junto al dibujo a propósito: el pictograma y la frase tienen que decir lo mismo, y
 * la única forma de garantizarlo es que cambiarlos sea cambiar dos líneas contiguas.
 */
export const ROLE_HINT = {
  shooter: 'Limpieza: vacía el nido. La pide toda celda',
  freezer: 'Enfriado: enfría los túneles. Desde el anillo 6',
  mortar: 'Brecha: abre el suelo. Desde el anillo 8',
  scout: 'Prospección: lee el terreno. Desde el anillo 10',
  roller: 'Consolidación: sella y allana. Desde el anillo 13',
  mender: 'Apuntalado: sostiene la galería. Desde el anillo 17',
}

/**
 * El pictograma de cada rol, dibujado en una caja de −1..1 alrededor del origen.
 *
 * **Sin letras ni números.** La ley del mundo pintado es que dentro del mapa no hay texto, y una
 * inicial dentro de un círculo es texto con disfraz. Así que cada rol es un gesto:
 *
 * | rol | el gesto |
 * | --- | --- |
 * | tirador | una diana — «uno, y de uno en uno» |
 * | criogénica | un copo — frío |
 * | mortero | un arco que cae en un estallido — de arriba, y en área |
 * | explorador | ondas concéntricas abriéndose — alcance, no daño |
 * | rodillo | dos flechas apretando hacia dentro — solo lo que tiene pegado |
 * | remachadora | una flecha subiendo sobre una barra — el marcador, hacia arriba |
 *
 * Los seis tienen que distinguirse a **quince píxeles**, que es lo que mide el interior de la
 * chapa con la celda a tamaño normal, y ese límite mandó dos veces:
 *
 * - El tirador empezó siendo una flecha recta hacia una diana pequeña. Tres elementos en quince
 *   píxeles se funden en un borrón con forma de llave. La diana sola dice lo mismo — «apunta a
 *   una cosa» — con un tercio de los trazos.
 * - La criogénica llevaba el copo dentro de un anillo a trazos, para decir «área». El anillo se
 *   comía el copo. Que el frío sea un aura ya lo cuenta la ficción; aquí solo hace falta que se
 *   lea *frío*.
 *
 * El mortero conserva el arco, y ese sí se paga con gusto: sin él, el estallido del mortero y las
 * flechas del rodillo eran la misma mancha, y son las dos cosas que más importa no confundir —
 * una alcanza al fondo del tablero y la otra solo a lo que tiene pegado.
 */
const PICTOGRAM = {
  shooter(ctx, r) {
    // Diana: anillo, cuatro muescas y el punto del centro.
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2)
    ctx.stroke()
    ;[[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
      ctx.beginPath()
      ctx.moveTo(dx * r * 0.66, dy * r * 0.66)
      ctx.lineTo(dx * r, dy * r)
      ctx.stroke()
    })
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.13, 0, Math.PI * 2)
    ctx.fillStyle = ctx.strokeStyle
    ctx.fill()
  },
  freezer(ctx, r) {
    // Copo: tres aspas con la punta bifurcada, que es lo que lo separa de un simple asterisco.
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI / 3
      const [cxx, cyy] = [Math.cos(a), Math.sin(a)]
      ctx.beginPath()
      ctx.moveTo(-cxx * r * 0.9, -cyy * r * 0.9)
      ctx.lineTo(cxx * r * 0.9, cyy * r * 0.9)
      ctx.stroke()
      ;[-1, 1].forEach((end) => {
        const tipX = cxx * r * 0.9 * end
        const tipY = cyy * r * 0.9 * end
        ;[-0.7, 0.7].forEach((turn) => {
          ctx.beginPath()
          ctx.moveTo(tipX, tipY)
          ctx.lineTo(
            tipX - end * (cxx * Math.cos(turn) - cyy * Math.sin(turn)) * r * 0.34,
            tipY - end * (cxx * Math.sin(turn) + cyy * Math.cos(turn)) * r * 0.34,
          )
          ctx.stroke()
        })
      })
    }
  },
  mortar(ctx, r) {
    ctx.beginPath()
    ctx.moveTo(-r * 0.85, r * 0.6)
    ctx.quadraticCurveTo(-r * 0.1, -r * 1.15, r * 0.6, r * 0.1)
    ctx.stroke()
    // El estallido donde cae.
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 4 + 0.4
      ctx.beginPath()
      ctx.moveTo(r * 0.6 - Math.cos(a) * r * 0.42, r * 0.35 - Math.sin(a) * r * 0.42)
      ctx.lineTo(r * 0.6 + Math.cos(a) * r * 0.42, r * 0.35 + Math.sin(a) * r * 0.42)
      ctx.stroke()
    }
  },
  scout(ctx, r) {
    ctx.beginPath()
    ctx.arc(-r * 0.55, 0, r * 0.14, 0, Math.PI * 2)
    ctx.stroke()
    ;[0.45, 0.8, 1.15].forEach((k) => {
      ctx.beginPath()
      ctx.arc(-r * 0.55, 0, r * k, -0.85, 0.85)
      ctx.stroke()
    })
  },
  roller(ctx, r) {
    // La barra central: lo que está aplastando.
    ctx.beginPath()
    ctx.moveTo(0, -r * 0.65)
    ctx.lineTo(0, r * 0.65)
    ctx.stroke()
    ;[-1, 1].forEach((side) => {
      ctx.beginPath()
      ctx.moveTo(side * r * 0.95, 0)
      ctx.lineTo(side * r * 0.28, 0)
      ctx.moveTo(side * r * 0.28, 0)
      ctx.lineTo(side * r * 0.62, -r * 0.32)
      ctx.moveTo(side * r * 0.28, 0)
      ctx.lineTo(side * r * 0.62, r * 0.32)
      ctx.stroke()
    })
  },
  mender(ctx, r) {
    // La barra del marcador, abajo.
    ctx.beginPath()
    ctx.moveTo(-r * 0.8, r * 0.72)
    ctx.lineTo(r * 0.8, r * 0.72)
    ctx.stroke()
    // Y la flecha que la empuja hacia arriba.
    ctx.beginPath()
    ctx.moveTo(0, r * 0.45)
    ctx.lineTo(0, -r * 0.8)
    ctx.moveTo(0, -r * 0.8)
    ctx.lineTo(-r * 0.45, -r * 0.3)
    ctx.moveTo(0, -r * 0.8)
    ctx.lineTo(r * 0.45, -r * 0.3)
    ctx.stroke()
  },
}

/**
 * La chapa que dice qué hace la máquina de este taller.
 *
 * Va **encima del edificio**, en el mapa. El motivo es que el número que el panel enseña — daño
 * por ronda — no contesta la pregunta que el jugador se hace mirando su ciudad, que es *cuál de
 * estos congela*. Una cifra de daño no distingue a una Nevera de un Zumbador: los dos pegan cero
 * y hacen cosas opuestas.
 *
 * Misma chapa para los seis y solo cambia el gesto de dentro: el marco constante es lo que hace
 * que el ojo aprenda a mirar ahí, y a partir de ahí solo tiene que leer el interior.
 *
 * El pictograma va en cian, que es el color de lo humano y emisivo. No compite con el ámbar de
 * los avisos ni con el naranja de los bichos, y así una ciudad llena de chapas no se lee como una
 * ciudad llena de alarmas.
 */
export function drawRoleBadge(ctx, cx, cy, radius, role) {
  const draw = PICTOGRAM[role]
  if (!draw) return

  ctx.save()
  // Sombra corta, para que la chapa flote sobre el edificio y no parezca pintada en el tejado.
  ctx.fillStyle = 'rgba(20,14,11,.35)'
  ctx.beginPath()
  ctx.arc(cx + radius * 0.12, cy + radius * 0.16, radius, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = 'rgba(24,32,40,.94)'
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(127,216,247,.55)'
  ctx.lineWidth = Math.max(1, radius * 0.11)
  ctx.stroke()

  ctx.translate(cx, cy)
  ctx.strokeStyle = OPTIC
  ctx.lineWidth = Math.max(1.2, radius * 0.15)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  draw(ctx, radius * 0.6)
  ctx.restore()
}

/* ══════════════════════════════ el depósito ══════════════════════════════ */

/**
 * Una máquina medio enterrada en el suelo libre: el depósito de un chasis.
 *
 * ### Qué tiene que conseguir
 *
 * Que el jugador **intuya** que ahí hay algo sin que se le diga. Ni un cartel, ni un icono, ni un
 * texto: una silueta que asoma de la arena a media pantalla de distancia y que hace que quiera ir
 * a ver. Es el único objeto del mapa cuyo trabajo es *dar curiosidad*, y por eso está resuelto al
 * revés que todo lo demás — todo lo demás se dibuja para leerse claro y esto se dibuja para
 * leerse a medias.
 *
 * ### Cómo
 *
 * Tres cosas, y las tres importan:
 *
 * 1. **Recortada por una línea de arena.** La máquina se dibuja entera y se tapa la mitad de
 *    abajo con una duna, así que lo que sobresale es un fragmento reconocible y no una silueta
 *    completa medio transparente — que se leería como un fantasma de interfaz y no como un objeto
 *    enterrado.
 * 2. **Sin su color de facción.** Va desaturada y con el polvo del planeta encima: lleva años
 *    ahí. Una máquina en azul de colonia se leería como *tuya*, y no lo es todavía.
 * 3. **Con la óptica encendida.** Un único punto cian que respira. Es lo que separa «hay chatarra
 *    aquí» de «hay algo que todavía funciona», y es la mitad de la razón para acercarse.
 *
 * ### Por qué recibe el pincel en vez de elegirlo
 *
 * Porque lo enterrado dejó de ser solo máquinas: hay tres grúas, tres vigías y un recolector
 * repartidos por el mapa, y son edificios. El tratamiento —la duna, el recorte, el polvo, la
 * óptica— es lo que dice «esto está enterrado» y no puede duplicarse por cada familia de dibujos;
 * pero `render/buildings.js` ya importa de aquí, así que no se puede importar de allí sin cerrar un
 * ciclo. La salida es que quien llama traiga el pincel: `chassisPainter` o `buildingPainter`.
 */
/**
 * El pincel de un chasis, con la paleta de enterrado ya puesta.
 *
 * La paleta va aquí y no en quien llama porque es parte de lo que significa estar enterrado: gris
 * de años, sin el azul de tu colonia. Ver `drawCache`.
 */
export function chassisPainter(role) {
  const art = CHASSIS_ART[role]
  if (!art) return null
  const buried = { base: '#6E6A62', hi: '#928C81', lo: '#4A473F' }
  return (ctx, cx, base, size) => art(ctx, cx, base, size, buried, { level: 1, firing: false })
}

export function drawCache(ctx, x, y, tile, painter, clock = 0) {
  const cx = x * tile + tile / 2
  const base = y * tile + tile * 0.66
  const s = tile * 0.3
  if (!painter) return

  // El montículo de arena removida donde está clavada, primero: es lo que la asienta en el suelo.
  ctx.save()
  contactShadow(ctx, cx, base + tile * 0.04, s * 1.5, s * 0.42)
  ctx.fillStyle = '#B08B60'
  ctx.beginPath()
  ctx.ellipse(cx, base + tile * 0.02, s * 1.45, s * 0.42, 0, 0, Math.PI * 2)
  ctx.fill()

  // La máquina, recortada por la línea de arena. El recorte va desde el cielo hasta un poco por
  // encima de la duna, así que lo que sobresale es un fragmento y no el chasis entero.
  const line = base - tile * 0.07
  ctx.save()
  ctx.beginPath()
  ctx.rect(cx - tile, line - tile * 1.2, tile * 2, tile * 1.2)
  ctx.clip()
  painter(ctx, cx, base, s)

  // **El polvo, por encima y dentro del recorte.** Cambiar la paleta del chasis no bastaba: los
  // detalles que un chasis pinta con color fijo — la boquilla de la nevera, la escarcha, la franja
  // del rodillo — se quedaban recién salidos de fábrica y la máquina se leía como aparcada ahí,
  // no como enterrada desde hace años. Un lavado de arena sobre todo lo dibujado lo arregla de
  // una vez y sin tocar los seis dibujos.
  ctx.globalAlpha = 0.5
  ctx.fillStyle = '#C08A5C'
  ctx.fillRect(cx - tile, line - tile * 1.2, tile * 2, tile * 1.2)
  ctx.globalAlpha = 1
  ctx.restore()

  // El labio de la duna, por encima del recorte: sin él, el corte se ve como un corte.
  ctx.fillStyle = '#C69A6C'
  ctx.beginPath()
  ctx.ellipse(cx, line + tile * 0.02, s * 1.5, s * 0.4, 0, Math.PI, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 0.45
  ctx.fillStyle = '#E7C296'
  ctx.beginPath()
  ctx.ellipse(cx - s * 0.2, line, s * 0.95, s * 0.17, 0, Math.PI, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1

  // Y la óptica, **después del polvo**: es el único punto que no se lava, porque es lo único que
  // hay que ver. Late despacio — una luz fija se lee como un adorno y una que respira, como algo
  // encendido — y es la mitad de la razón para acercarse a mirar.
  const pulse = 0.55 + 0.45 * Math.sin(clock * 1.7 + x * 1.3 + y * 0.7)
  ctx.globalAlpha = 0.25 + pulse * 0.4
  ctx.fillStyle = OPTIC
  ctx.beginPath()
  ctx.arc(cx, base - s * 0.75, s * 0.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.fillStyle = OPTIC
  ctx.beginPath()
  ctx.arc(cx, base - s * 0.75, s * 0.13, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}
