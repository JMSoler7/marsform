/**
 * **El autómata humanoide**: el personaje.
 *
 * ### Por qué se dibuja distinto a los otros seis
 *
 * Las seis máquinas de terreno (`render/automata.js`) son *equipo*: se leen por la silueta a
 * cuarenta píxeles, no tienen cara y son intercambiables a propósito. Éste es lo contrario — uno
 * solo, con nombre, y el jugador tiene que **querer** al suyo. Así que aquí se rompen dos costumbres
 * de esa familia, y solo dos:
 *
 * 1. **Es bípedo y mira a cámara.** La silueta vertical con cabeza, hombros y manos es la que el ojo
 *    lee como alguien; un rodillo con patas no lo es por bien dibujado que esté.
 * 2. **Cambia de forma con lo que le pones.** Las cuatro piezas —cabeza, coraza, manos, piernas— no
 *    son cuatro cifras: **se ven**. Subir las manos le pone guanteletes, subir la coraza le pone
 *    hombreras, subir las piernas le abre las toberas con las que corre. Es lo que convierte una
 *    compra en una decisión visible, y lo que hace que dos partidas tengan dos autómatas distintos.
 *
 * Todo lo demás lo hereda de la doctrina de los autómatas y no se negocia: planos y ángulos, metal
 * frío, contorno de tinta, **un solo punto emisivo y en cian** (las ópticas), sol a 315°. Es de los
 * nuestros: en la arena se distingue de los bichos por los cinco ejes de siempre —recto contra
 * curvo, frío contra cálido, vertical contra pegado al suelo— sin depender del tamaño.
 *
 * ### Los tramos, y por qué no son diez
 *
 * Cada pieza llega al nivel 10 y el dibujo cambia en **tres saltos** (`tier`), no en diez: a este
 * tamaño, diez estados de una hombrera son diez veces el mismo dibujo. Lo que el jugador tiene que
 * poder contestar mirándolo es «¿va vestido o va desnudo?», y para eso tres tramos sobran — la cifra
 * exacta está en el taller, que es donde se compra.
 */

import { P } from './palette'
import { bolt, contactShadow, ink, plate, poly, roundRect } from './shapes'

/** El cian de las ópticas: el mismo que el de las seis máquinas. Es lo que lo hace de los nuestros. */
const OPTIC = '#7FD8F7'
const OPTIC_SOFT = 'rgba(127,216,247,.35)'
const STEEL = '#7C8794'
const STEEL_HI = '#AAB6C2'
const STEEL_LO = '#4A525C'
const JOINT = '#2E343B'

/** El tramo visible de una pieza: 0, 1 o 2. Ver el bloque de arriba. */
function tier(level) {
  const value = Math.max(1, Math.min(10, Number(level) || 1))
  if (value >= 7) return 2
  if (value >= 3) return 1
  return 0
}

/**
 * El autómata, de pie en `(x, y)`, mirando a `facing`.
 *
 * `u` es la unidad de escala: la altura total sale a unas 46 unidades, así que con `u = tile / 30`
 * el muñeco mide una casilla y media — la proporción con la que se lee como una persona al lado de
 * un bicho, que mide media.
 *
 * `phase` es el reloj del paso (radianes), `swing` de 0 a 1 el golpe en curso, y `hurt` de 0 a 1 el
 * destello de haber recibido. Las tres son animación pura: el dibujo no decide nada.
 */
export function drawRobot(ctx, {
  x, y, u, parts = {}, facing = 1, phase = 0, swing = 0, hurt = 0, moving = false,
}) {
  const head = tier(parts.head)
  const armour = tier(parts.armour)
  const hands = tier(parts.hands)
  const legs = tier(parts.legs)

  // El paso: las piernas se cruzan y el cuerpo sube y baja un poco. Quieto, plantado y firme —
  // servo: quieto, gira de golpe, quieto (doctrina de `automata.js`).
  const stride = moving ? Math.sin(phase) : 0
  const bob = moving ? Math.abs(Math.cos(phase)) * u * 0.6 : 0

  ctx.save()
  ctx.translate(x, y)
  contactShadow(ctx, 0, 0, u * 9, u * 3.4)
  ctx.scale(facing >= 0 ? 1 : -1, 1)
  ctx.translate(0, -bob)

  const hip = -u * 17
  const shoulder = -u * 33
  const crown = -u * 40

  // ── las piernas ───────────────────────────────────────────────────────────
  //
  // Dos, una adelantada. Con el tramo aparecen las **toberas**: es el tell de que este autómata
  // corre, y tiene que verse desde fuera porque correr es lo que cambia cómo se juega.
  const legW = u * (4.4 + legs * 0.7)
  ;[-1, 1].forEach((side) => {
    const swingX = side * stride * u * 2.6
    const foot = -Math.abs(side * stride) * u * 1.2
    ctx.save()
    ctx.translate(side * u * 3.4 + swingX, 0)
    // El muslo y la espinilla, en dos planos: la rodilla es una junta oscura, que es lo que
    // separa una pierna de un palo.
    plate(ctx, -legW / 2, hip + foot, legW, u * 9, u * 1.2, STEEL_LO, STEEL, Math.max(1.4, u * 0.9))
    ctx.fillStyle = JOINT
    roundRect(ctx, -legW / 2, hip + u * 8 + foot, legW, u * 2, u * 0.8)
    ctx.fill()
    plate(ctx, -legW / 2, hip + u * 10 + foot, legW, u * 7, u * 1.2,
          STEEL, STEEL_HI, Math.max(1.4, u * 0.9))
    // El pie: una zapata ancha, que es lo que le da peso.
    plate(ctx, -legW / 2 - u * 0.8, -u * 2.6, legW + u * 1.6, u * 2.6, u * 0.8,
          STEEL_LO, STEEL, Math.max(1.4, u * 0.9))
    if (legs >= 1) {
      // Tobera trasera: dos rejillas en la pantorrilla, y encendidas si va corriendo.
      ctx.fillStyle = moving ? OPTIC_SOFT : 'rgba(20,14,11,.5)'
      for (let i = 0; i < 2; i++) {
        roundRect(ctx, -legW / 2 - u * 1.6, hip + u * (11 + i * 2.2), u * 1.6, u * 1.4, u * 0.5)
        ctx.fill()
      }
    }
    if (legs >= 2) {
      // Pistón exterior: la pieza que dice «esto ya no es una pata, es una máquina de andar».
      ctx.strokeStyle = STEEL_HI
      ctx.lineWidth = Math.max(1.2, u * 1.1)
      ctx.beginPath()
      ctx.moveTo(legW / 2 + u * 0.6, hip + u * 1.5)
      ctx.lineTo(legW / 2 + u * 0.6, hip + u * 12)
      ctx.stroke()
    }
    ctx.restore()
  })

  // ── el torso y la coraza ──────────────────────────────────────────────────
  const chestW = u * (13 + armour * 2.4)
  const chestH = u * 16
  plate(ctx, -chestW / 2, shoulder, chestW, chestH, u * 2, STEEL, STEEL_HI, Math.max(1.8, u * 1.1))
  // La quilla del pecho: un plano central más claro, que es lo que le da volumen sin sombras.
  poly(ctx, [
    [0, shoulder + u * 1.5],
    [chestW * 0.32, shoulder + u * 5],
    [0, shoulder + chestH - u * 2],
    [-chestW * 0.32, shoulder + u * 5],
  ])
  ctx.fillStyle = STEEL_HI
  ctx.globalAlpha = 0.5
  ctx.fill()
  ctx.globalAlpha = 1
  // La bandera de la casa, en el pecho: la misma que ondea en la muralla. Es lo que dice de quién
  // es sin escribir un nombre.
  ctx.fillStyle = P.mine
  roundRect(ctx, -chestW * 0.5 + u * 1.4, shoulder + u * 2.2, u * 2.4, u * 3.6, u * 0.6)
  ctx.fill()
  ink(ctx, Math.max(1, u * 0.6))
  if (armour >= 1) {
    // Hombreras. El primer tramo de la coraza y el que más se nota: ensancha la silueta.
    ;[-1, 1].forEach((side) => {
      plate(ctx, side * (chestW / 2) - (side > 0 ? 0 : u * 5.5), shoulder - u * 1.2,
            u * 5.5, u * 5.5, u * 1.4, STEEL_LO, STEEL, Math.max(1.4, u * 0.9))
    })
  }
  if (armour >= 2) {
    // Faldón: tres placas colgando de la cintura. Es lo que hace que el tramo alto se lea como
    // blindaje y no como un torso más gordo.
    for (let i = -1; i <= 1; i++) {
      plate(ctx, i * u * 4 - u * 1.8, shoulder + chestH - u * 1, u * 3.6, u * 4.4, u * 0.8,
            STEEL_LO, STEEL, Math.max(1.2, u * 0.8))
    }
  }
  ;[-1, 1].forEach((side) => bolt(ctx, side * chestW * 0.3, shoulder + chestH - u * 3,
                                 Math.max(1, u * 0.8)))

  // ── los brazos y las manos ────────────────────────────────────────────────
  //
  // El derecho es el que golpea: `swing` lo lanza hacia delante. El izquierdo acompaña el paso, que
  // es lo que evita que el muñeco parezca un maniquí cuando camina.
  const fist = u * (3.2 + hands * 1.5)
  const reachOut = Math.sin(Math.min(1, swing) * Math.PI)
  ;[-1, 1].forEach((side) => {
    const front = side > 0
    // El hombro, y a dónde llega la mano. El brazo se dibuja **apuntando a la mano** en vez de recto
    // hacia abajo: sin esto, al golpear el puño se despegaba y el brazo se quedaba colgando — una
    // mano suelta flotando al lado del cuerpo, que fue justo lo que enseñó la hoja de contacto.
    const sx = side * (chestW / 2 + u * 1.2)
    const sy = shoulder + u * 3
    const hx = sx + (front ? reachOut * u * 11 : -stride * u * 2.2)
    const hy = sy + u * 11 - (front ? reachOut * u * 5 : 0)
    const angle = Math.atan2(hy - sy, hx - sx) - Math.PI / 2
    const arm = Math.hypot(hx - sx, hy - sy)

    ctx.save()
    ctx.translate(sx, sy)
    ctx.rotate(angle)
    plate(ctx, -u * 1.9, 0, u * 3.8, arm, u * 1, STEEL_LO, STEEL, Math.max(1.4, u * 0.9))
    ctx.restore()

    ctx.save()
    ctx.translate(hx, hy)
    // La mano: un puño que crece con la pieza. En el tramo alto lleva púa, y una punta se lee como
    // daño a cualquier tamaño.
    plate(ctx, -fist / 2, -fist * 0.45, fist, fist * 0.95, u * 1,
          STEEL, STEEL_HI, Math.max(1.5, u * 1))
    if (hands >= 1) {
      ctx.fillStyle = STEEL_HI
      for (let i = 0; i < 3; i++) {
        roundRect(ctx, -fist / 2 + u * 0.6 + i * (fist / 3.4), -fist * 0.45 - u * 1.1,
                  fist / 4.6, u * 1.4, u * 0.4)
        ctx.fill()
        ink(ctx, Math.max(1, u * 0.5))
      }
    }
    if (hands >= 2) {
      poly(ctx, [
        [side * fist * 0.5, -fist * 0.25],
        [side * (fist * 0.5 + u * 3.4), 0],
        [side * fist * 0.5, fist * 0.25],
      ])
      ctx.fillStyle = STEEL_HI
      ctx.fill()
      ink(ctx, Math.max(1, u * 0.6))
    }
    ctx.restore()
  })

  // ── la cabeza ─────────────────────────────────────────────────────────────
  //
  // Lo último y lo más importante: es donde el ojo va primero y es lo que hace que esto sea alguien.
  // El visor es el **único** punto encendido de la pieza.
  const headW = u * (8.5 + head * 1.6)
  const headH = u * (7 + head * 0.9)
  // El cuello, para que la cabeza no salga del pecho.
  ctx.fillStyle = JOINT
  roundRect(ctx, -u * 2.6, shoulder - u * 2.4, u * 5.2, u * 3, u * 1)
  ctx.fill()
  plate(ctx, -headW / 2, crown, headW, headH, u * 2, STEEL, STEEL_HI, Math.max(1.8, u * 1.1))
  // El visor: una franja cian con su halo. Uno solo en el tramo bajo, tres ojos en el alto — más
  // óptica es más cabeza, y es la lectura que el jugador ya conoce de las máquinas.
  const visorY = crown + headH * 0.42
  ctx.fillStyle = OPTIC_SOFT
  roundRect(ctx, -headW * 0.42, visorY - u * 1.6, headW * 0.84, u * 3.4, u * 1.2)
  ctx.fill()
  ctx.fillStyle = OPTIC
  if (head >= 2) {
    for (let i = -1; i <= 1; i++) {
      roundRect(ctx, i * headW * 0.24 - u * 1.1, visorY - u * 0.9, u * 2.2, u * 1.8, u * 0.7)
      ctx.fill()
    }
  } else {
    roundRect(ctx, -headW * 0.3, visorY - u * 0.8, headW * 0.6, u * 1.7, u * 0.7)
    ctx.fill()
  }
  if (head >= 1) {
    // Antena: la silueta gana una vertical fina, que a tamaño de arena es lo que separa una cabeza
    // de tramo 1 de una de tramo 0 sin tener que contar ojos.
    ctx.strokeStyle = STEEL_HI
    ctx.lineWidth = Math.max(1.2, u * 0.9)
    ctx.beginPath()
    ctx.moveTo(headW * 0.28, crown + u * 0.5)
    ctx.lineTo(headW * 0.34, crown - u * 6)
    ctx.stroke()
    ctx.fillStyle = OPTIC
    ctx.beginPath()
    ctx.arc(headW * 0.34, crown - u * 6, Math.max(1.2, u * 1), 0, Math.PI * 2)
    ctx.fill()
  }
  if (head >= 2) {
    // Cresta: dos planos sobre la coronilla. Es el remate del tramo alto.
    poly(ctx, [
      [-headW * 0.3, crown + u * 0.4],
      [0, crown - u * 3.2],
      [headW * 0.18, crown + u * 0.4],
    ])
    ctx.fillStyle = STEEL_LO
    ctx.fill()
    ink(ctx, Math.max(1.2, u * 0.8))
  }

  // ── el destello de haber recibido ─────────────────────────────────────────
  // Un velo cálido encima de todo, y muy corto. Cálido a propósito: es el único momento en el que
  // este autómata lleva el color de los bichos, porque es el momento en el que le están dando.
  if (hurt > 0.01) {
    // Pegado al torso y a la cabeza, no un rectángulo sobre la figura entera: lo que tiene que
    // parpadear es **él**, y un bloque rojo del alto del muñeco tapaba el dibujo que acabas de
    // comprar. Es un fogonazo de tres décimas.
    ctx.globalAlpha = Math.min(0.5, hurt * 0.5)
    ctx.fillStyle = '#E0684C'
    roundRect(ctx, -chestW / 2, shoulder, chestW, chestH, u * 2)
    ctx.fill()
    roundRect(ctx, -headW / 2, crown, headW, headH, u * 2)
    ctx.fill()
    ctx.globalAlpha = 1
  }

  ctx.restore()
}

/**
 * El retrato del autómata, para el taller y la ficha.
 *
 * El mismo dibujo, plantado en el centro del lienzo y quieto: lo que el taller enseña es **lo que
 * has comprado**, y una figura que camina en una tarjeta es una figura que no se puede comparar con
 * la de antes.
 */
export function drawRobotPortrait(ctx, { size, parts, facing = 1 }) {
  const u = size / 54
  drawRobot(ctx, {
    x: size / 2,
    y: size * 0.94,
    u,
    parts,
    facing,
    phase: 0,
    moving: false,
  })
}
