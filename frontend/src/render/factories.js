/**
 * Las seis fábricas de la escalera de componentes.
 *
 * ### Por qué son una familia y no seis edificios
 *
 * Las otras reglas del arte de este juego dicen «silueta inconfundible»: cada edificio se reconoce
 * por su contorno a cuarenta y ocho píxeles, y por eso la grúa es una L y la batería apunta al
 * cielo. Aquí se hace **al revés a propósito**, y es una decisión de diseño y no un atajo:
 *
 * Las seis fábricas son **la misma nave** —cubierta en diente de sierra, chimenea, pila de producto
 * en la puerta— porque lo que el jugador tiene que reconocer de un vistazo no es «cuál de las seis
 * es», es «esto es una fábrica». Son el edificio que se repite: una colonia madura tiene las seis y
 * varias de algunas, y seis siluetas industriales distintas peleándose en la misma manzana serían
 * ruido. El diente de sierra no lo tiene nada más en el mapa, así que la familia se separa del resto
 * en un golpe de vista.
 *
 * Lo que sí distingue a cada una es **el producto**: el color del componente —el mismo de la fila de
 * recursos y de la chapa del taller que lo consume, ver `game/resources.js`— y un emblema en la pila
 * de la puerta. Así que mirar la ciudad y mirar el HUD contestan la misma pregunta con el mismo
 * color, que es lo que este juego hace en todas partes.
 *
 * Y hay una gradación: el número de dientes y de chimeneas sube con el tramo. Una forja de remaches
 * es visiblemente más máquina que una fábrica de piezas, sin dejar de ser la misma nave.
 */

import { P } from './palette'
import { bolt, contactShadow, ink, plate, poly } from './shapes'

const STEEL = '#6E6A64'
const STEEL_HI = '#9C978E'
const DARK = '#3E3C38'

/**
 * Las seis, en el orden de la escalera.
 *
 * `tint` es el color del componente y **no se elige aquí**: es el de `RESOURCES` en
 * `game/resources.js`, copiado a mano porque el módulo de dibujo no importa nada del juego. Si uno
 * de los dos cambia, cambian los dos — es el único sitio del arte donde eso pasa, y pasa porque el
 * color *es* la información.
 */
const KINDS = {
  piezas: { tint: '#c9a227', teeth: 2, stacks: 1, motif: 'gear' },
  refrigerante: { tint: '#48b0f7', teeth: 2, stacks: 1, motif: 'snow' },
  explosivos: { tint: '#e0684c', teeth: 3, stacks: 2, motif: 'burst' },
  opticas: { tint: '#00d9a3', teeth: 3, stacks: 2, motif: 'lens' },
  hidraulica: { tint: '#8fa6c9', teeth: 4, stacks: 2, motif: 'piston' },
  remaches: { tint: '#d98a4a', teeth: 4, stacks: 3, motif: 'rivet' },
}

/**
 * Una fábrica: nave con cubierta en diente de sierra, chimeneas y pila de producto.
 *
 * `g` es el factor de nivel que le pasa `buildings.js`: la nave crece con la serie, igual que todo
 * lo demás del mapa.
 */
function factory(ctx, cx, base, u, g, spec) {
  // **Más grandes que las demás**, y a propósito. Una fábrica es el edificio que se repite —una
  // colonia madura tiene las seis— así que es el que hay que distinguir a más distancia y con más
  // cosas alrededor. Y con el portón grande, que es donde va el emblema del producto: era lo que
  // fallaba de esta familia, que para saber qué fábrica era había que fijarse en el color de una
  // puerta de doce píxeles.
  const w = 68 * u * g
  const h = 31 * u * g
  const { tint, teeth, stacks, motif } = spec
  contactShadow(ctx, cx, base + 3 * u, w * 0.6, 11 * u)

  // ── las chimeneas, detrás de la nave ──────────────────────────────────
  for (let i = 0; i < stacks; i++) {
    const sx = cx - w * 0.34 + i * 15 * u
    const sh = (30 + i * 6) * u * g
    plate(ctx, sx, base - h - sh, 8 * u, sh + 6 * u, 1.5 * u, STEEL, STEEL_HI,
      Math.max(1.4, 2 * u))
    // El aro de la boca, que es lo que dice «esto echa humo» sin dibujar humo.
    ctx.strokeStyle = DARK
    ctx.lineWidth = Math.max(1.2, 1.8 * u)
    ctx.beginPath()
    ctx.moveTo(sx - 1.5 * u, base - h - sh + 3 * u)
    ctx.lineTo(sx + 9.5 * u, base - h - sh + 3 * u)
    ctx.stroke()
    // Y una bocanada tenue del color del producto: la única luz de la pieza.
    ctx.fillStyle = tint
    ctx.globalAlpha = 0.18
    ctx.beginPath()
    ctx.ellipse(sx + 4 * u, base - h - sh - 5 * u, 7 * u, 5 * u, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
  }

  // ── el cuerpo de la nave ──────────────────────────────────────────────
  plate(ctx, cx - w / 2, base - h, w, h, 2 * u, P.metal, P.metalHi, Math.max(2, 3 * u))

  // ── la cubierta en diente de sierra ───────────────────────────────────
  //
  // Es la firma de la familia. Cada diente es un triángulo con la cara corta acristalada mirando
  // al noreste, que es de donde viene la luz en todo el mapa.
  const step = w / teeth
  for (let i = 0; i < teeth; i++) {
    const x0 = cx - w / 2 + step * i
    poly(ctx, [
      [x0, base - h],
      [x0, base - h - 11 * u * g],
      [x0 + step, base - h],
    ])
    ctx.fillStyle = STEEL
    ctx.fill()
    ink(ctx, Math.max(1.5, 2.2 * u))
    // El vidrio del diente, del color del producto y muy apagado: es un reflejo, no un cartel.
    poly(ctx, [
      [x0 + 1.5 * u, base - h - 1.5 * u],
      [x0 + 1.5 * u, base - h - 9 * u * g],
      [x0 + step * 0.42, base - h - 1.5 * u],
    ])
    ctx.fillStyle = tint
    ctx.globalAlpha = 0.3
    ctx.fill()
    ctx.globalAlpha = 1
  }

  // ── el portón, con **el emblema del producto pintado encima** ─────────
  //
  // Aquí estaba la diferencia entre las seis: un rectángulo del color del componente, de doce
  // píxeles, en una puerta pequeña. O sea que para saber si esa nave hacía piezas o refrigerante
  // había que **acertar un color**, y con seis colores en el mapa eso no es reconocer, es adivinar.
  //
  // El portón pasa a ser la mitad de la fachada y lleva el emblema pintado en él, grande y en el
  // color del componente sobre chapa oscura — que es el contraste más alto que tiene esta paleta.
  // Sigue sin ser interfaz: es pintura sobre una puerta, como el número en la puerta de un almacén.
  const dw = 30 * u * g
  const dh = h * 0.84
  plate(ctx, cx - dw / 2, base - dh, dw, dh, 1.5 * u, DARK, STEEL, Math.max(1.5, 2.1 * u))
  // El halo del producto detrás del emblema, para que la puerta no sea un agujero negro.
  ctx.fillStyle = tint
  ctx.globalAlpha = 0.16
  ctx.fillRect(cx - dw / 2 + 2 * u, base - dh + 2 * u, dw - 4 * u, dh - 4 * u)
  ctx.globalAlpha = 1
  emblem(ctx, cx, base - dh * 0.52, dh * 0.34, tint, motif)
  ;[-0.42, 0.42].forEach((k) => bolt(ctx, cx + w * k, base - h * 0.5, Math.max(1, 1.5 * u)))

  // ── la pila de producto ───────────────────────────────────────────────
  // Se queda, sin emblema: el cajón dice «de aquí sale algo» y el emblema ya está en la puerta.
  // Repetirlo dos veces en la misma silueta era gastar dos veces el único sitio donde mirar.
  const px = cx + w * 0.4
  plate(ctx, px, base - 13 * u * g, 15 * u * g, 13 * u * g, 1.5 * u, P.wood, P.woodHi,
    Math.max(1.3, 1.9 * u))
  ctx.fillStyle = tint
  ctx.globalAlpha = 0.5
  ctx.fillRect(px + 2 * u, base - 9 * u * g, 11 * u * g, 2.4 * u * g)
  ctx.globalAlpha = 1
}

/**
 * El emblema del componente, pintado en la pila.
 *
 * Seis trazos, dibujados a mano y no con una fuente: a este tamaño una letra sería una mancha, y un
 * icono del HUD metido en el mapa rompería la regla de que dentro del mapa no hay interfaz. Esto es
 * pintura sobre una caja, que es lo que una fábrica hace con lo que sale de ella.
 */
function emblem(ctx, cx, cy, r, tint, motif) {
  ctx.save()
  ctx.strokeStyle = tint
  ctx.fillStyle = tint
  ctx.lineWidth = Math.max(1, r * 0.34)
  ctx.lineCap = 'round'
  ctx.globalAlpha = 0.95
  if (motif === 'gear') {
    ctx.beginPath()
    ctx.arc(cx, cy, r * 0.55, 0, Math.PI * 2)
    ctx.stroke()
    for (let i = 0; i < 4; i++) {
      const a = (Math.PI / 2) * i + Math.PI / 4
      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(a) * r * 0.75, cy + Math.sin(a) * r * 0.75)
      ctx.lineTo(cx + Math.cos(a) * r * 1.1, cy + Math.sin(a) * r * 1.1)
      ctx.stroke()
    }
  } else if (motif === 'snow') {
    for (let i = 0; i < 3; i++) {
      const a = (Math.PI / 3) * i
      ctx.beginPath()
      ctx.moveTo(cx - Math.cos(a) * r, cy - Math.sin(a) * r)
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
      ctx.stroke()
    }
  } else if (motif === 'burst') {
    ctx.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i
      const rr = i % 2 === 0 ? r : r * 0.45
      const fn = i === 0 ? 'moveTo' : 'lineTo'
      ctx[fn](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr)
    }
    ctx.closePath()
    ctx.fill()
  } else if (motif === 'lens') {
    ctx.beginPath()
    ctx.ellipse(cx, cy, r, r * 0.62, 0, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(cx, cy, r * 0.28, 0, Math.PI * 2)
    ctx.fill()
  } else if (motif === 'piston') {
    ctx.beginPath()
    ctx.moveTo(cx, cy - r)
    ctx.lineTo(cx, cy + r * 0.2)
    ctx.stroke()
    ctx.lineWidth = Math.max(1, r * 0.5)
    ctx.beginPath()
    ctx.moveTo(cx - r * 0.7, cy + r * 0.6)
    ctx.lineTo(cx + r * 0.7, cy + r * 0.6)
    ctx.stroke()
  } else {
    // remaches: tres cabezas en fila
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath()
      ctx.arc(cx + i * r * 0.7, cy, r * 0.3, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}

/** Los pintores, por clave de plano. Se mezclan en `PAINTERS` de `buildings.js`. */
export const FACTORY_PAINTERS = Object.fromEntries(
  Object.entries(KINDS).map(([key, spec]) => [
    key, (ctx, cx, base, u, g) => factory(ctx, cx, base, u, g, spec),
  ]),
)
