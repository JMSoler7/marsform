/**
 * Los edificios de la colonia.
 *
 * Ley I de la dirección: nada de lo que hay en el mapa es un icono. Cada uno de estos es una
 * cosa que alguien ha construido, con estructura, juntas, chatarra alrededor y sombra
 * proyectada en la misma dirección que todo lo demás.
 *
 * ### Cómo están hechos
 *
 * Cuatro reglas, y son las que hacen que las seis piezas parezcan del mismo set:
 *
 * 1. **Un solo sol, a 315°.** La faceta clara va siempre arriba-izquierda. Lo aplica el
 *    ayudante `plate` de `shapes.js`, así que no se decide pieza a pieza.
 * 2. **Silueta con tinta gruesa, detalle con tinta fina.** Es lo que da la jerarquía a
 *    cualquier escala: primero se lee la forma, después la textura.
 * 3. **Tres valores por material.** Sombra, base y luz. Un material plano lee como relleno de
 *    celda, que es justo de donde venimos.
 * 4. **Cada edificio tiene una silueta inconfundible.** Un mástil inclinado, una torre de
 *    celosía, una bóveda, un tejado a dos aguas, una tienda, un cono. Si hay que distinguirlos
 *    a 48 px, la diferencia tiene que estar en el contorno y no en el color.
 *
 * Todas las medidas van en `u`, que es la celda escalada, así que el set entero crece y
 * decrece junto y ningún edificio se sale de tono al cambiar el zoom.
 */

import { drawAutomaton } from './automata'
import { P } from './palette'
import { bolt, chevrons, contactShadow, ink, plate, poly, roundRect } from './shapes'
import { WORK_PAINTERS } from './works'

/**
 * Cuánto de su celda ocupa un edificio.
 *
 * Se subió a 1,2 en su día y se pasó de largo: un huerto de nivel 4 medía 1,28 celdas de ancho
 * y se comía a sus vecinos. Con 0,78 la huella cabe holgada y lo único que rebasa es la
 * altura, que es justo el rebase que da profundidad.
 */
const FILL = 0.78

/** Cuánto crece con el nivel. Suave: el nivel ya se lee en los galones y en los añadidos. */
const LEVEL_GROWTH = 0.04

/*
 * Aquí estaba `buildingSpot`, que desplazaba cada edificio un poco del centro de su celda —por hash,
 * hasta un 20 % en X y un 10 % en Y, más un 5 % de escala— para que una ciudad no se leyera como una
 * retícula de objetos igualmente espaciados.
 *
 * Se ha ido: **los edificios vuelven a estar centrados en su celda.** La retícula que rompía era
 * real, pero la ciudad se veía peor descuadrada que alineada, y la celda es la unidad de conquista —
 * lo que hay dentro de ella tiene que parecer suyo. Lo cuadriculado del mapa se ataca donde de verdad
 * estaba: el suelo continuo, los bichos sueltos y las formaciones de roca del tablero.
 */

/** Dónde se planta un edificio de la celda (x, y): en su centro, y con su tamaño. */
export function buildingSpot(x, y, tile) {
  return {
    cx: x * tile + tile * 0.5,
    base: y * tile + tile * 0.80,
    scale: 1,
  }
}

/* ─────────────────────────────── ayudantes locales ─────────────────────────────── */

/** Una celosía: dos travesaños en cruz dentro de un marco. Barato y muy «estructura». */
function lattice(ctx, x, y, w, h, colour, width) {
  ctx.strokeStyle = colour
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x, y + h)
  ctx.lineTo(x + w, y)
  ctx.moveTo(x + w, y + h)
  ctx.lineTo(x, y)
  ctx.stroke()
}

/** Una tubería con juntas, para conectar cosas y dar densidad al conjunto. */
function pipe(ctx, x1, y1, x2, y2, width, colour) {
  ctx.strokeStyle = P.ink
  ctx.lineWidth = width + 2
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
  ctx.strokeStyle = colour
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
}

/** Bidones y cajas al pie: lo que convierte un edificio en un edificio *usado*. */
function clutter(ctx, cx, base, u, seed) {
  const box = (bx, by, s, colour, light) => {
    plate(ctx, bx - s / 2, by - s, s, s, s * 0.12, colour, light, Math.max(1.2, 1.9 * u))
  }
  if (seed % 3 === 0) {
    box(cx - 26 * u, base + 1 * u, 11 * u, P.wood, P.woodHi)
  }
  box(cx + 24 * u, base + 1 * u, 12 * u, '#6B5A48', '#96826A')
  if (seed % 2 === 0) {
    // Bidón: un cilindro con dos aros.
    plate(ctx, cx + 32 * u, base - 13 * u, 9 * u, 14 * u, 3 * u, '#7A6A52', '#A5926F',
      Math.max(1.2, 1.8 * u))
    ctx.strokeStyle = 'rgba(28,20,16,.4)'
    ctx.lineWidth = Math.max(0.9, 1.2 * u)
    ctx.beginPath()
    ctx.moveTo(cx + 32 * u, base - 9 * u)
    ctx.lineTo(cx + 41 * u, base - 9 * u)
    ctx.moveTo(cx + 32 * u, base - 5 * u)
    ctx.lineTo(cx + 41 * u, base - 5 * u)
    ctx.stroke()
  }
}

/* ─────────────────────────────── la placa solar ─────────────────────────────── */

/**
 * Un seguidor solar: bastidor inclinado sobre mástil, con contrapeso y caseta de control.
 *
 * El panel se lee por el **reflejo de cielo**, que es un degradado diagonal de dos tonos más
 * un destello: un rectángulo azul plano parecía una pizarra.
 */
function solar(ctx, cx, base, u, g) {
  const w = 40 * u * g
  const h = 46 * u * g
  contactShadow(ctx, cx, base + 3 * u, w * 1.2, w * 0.32)

  // Caseta de control con su lámpara.
  plate(ctx, cx + w * 0.42, base - 22 * u, 22 * u, 22 * u, 3 * u, P.metal, P.metalHi,
    Math.max(1.6, 2.6 * u))
  ctx.fillStyle = '#8FD4E0'
  ctx.beginPath()
  ctx.arc(cx + w * 0.42 + 15 * u, base - 16 * u, 2.6 * u, 0, Math.PI * 2)
  ctx.fill()
  bolt(ctx, cx + w * 0.42 + 4 * u, base - 18 * u, 1.4 * u)

  // Mástil y contrapeso.
  plate(ctx, cx - 3.5 * u, base - h * 0.62, 7 * u, h * 0.62, 2 * u, '#5E5A55', '#8C867F',
    Math.max(1.5, 2.2 * u))
  plate(ctx, cx - 9 * u, base - h * 0.6, 18 * u, 7 * u, 2 * u, '#4A4642', '#736D66',
    Math.max(1.4, 2 * u))

  // Bastidor del panel, inclinado.
  const frame = [
    [cx - w, base - h * 0.55],
    [cx - w * 0.42, base - h * 1.2],
    [cx + w * 0.94, base - h * 1.2],
    [cx + w * 0.36, base - h * 0.55],
  ]
  poly(ctx, frame)
  ctx.fillStyle = '#2C3752'
  ctx.fill()

  // Celdas: dos filas de tres, con sus mullions. Es lo que dice «panel» y no «cristal».
  ctx.save()
  poly(ctx, frame)
  ctx.clip()
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const t0 = col / 3
      const t1 = (col + 1) / 3
      const top0 = lerp(frame[1], frame[2], t0)
      const top1 = lerp(frame[1], frame[2], t1)
      const bot0 = lerp(frame[0], frame[3], t0)
      const bot1 = lerp(frame[0], frame[3], t1)
      const a = lerp(top0, bot0, row / 2 + 0.04)
      const b = lerp(top1, bot1, row / 2 + 0.04)
      const c = lerp(top1, bot1, (row + 1) / 2 - 0.04)
      const d = lerp(top0, bot0, (row + 1) / 2 - 0.04)
      poly(ctx, [a, b, c, d])
      // La fila de arriba coge el cielo, la de abajo queda en sombra: eso es el reflejo.
      ctx.fillStyle = row === 0 ? '#5D75A8' : '#3B4A6E'
      ctx.fill()
    }
  }
  // Destello: una cuña clara cruzando las celdas de arriba.
  ctx.globalAlpha = 0.4
  poly(ctx, [
    lerp(frame[1], frame[2], 0.08), lerp(frame[1], frame[2], 0.34),
    lerp(lerp(frame[1], frame[2], 0.26), lerp(frame[0], frame[3], 0.26), 0.5),
    lerp(lerp(frame[1], frame[2], 0.02), lerp(frame[0], frame[3], 0.02), 0.5),
  ])
  ctx.fillStyle = '#C9DCF2'
  ctx.fill()
  ctx.globalAlpha = 1
  // Polvo acumulado en el canto bajo.
  ctx.globalAlpha = 0.35
  ctx.fillStyle = P.oxideLo
  poly(ctx, [frame[0], frame[3],
    lerp(frame[3], frame[2], 0.12), lerp(frame[0], frame[1], 0.12)])
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.restore()

  poly(ctx, frame)
  ink(ctx, Math.max(2, 3.2 * u))

  // Cable al suelo.
  pipe(ctx, cx + w * 0.3, base - h * 0.58, cx + w * 0.44, base - 20 * u, 2.4 * u, '#2E2C2A')
}

/* ─────────────────────────────── el pozo de hielo ─────────────────────────────── */

/** Torre de perforación con celosía, condensador con aros, y hielo al pie. */
function pozo(ctx, cx, base, u, g) {
  const h = 62 * u * g
  const w = 30 * u * g
  contactShadow(ctx, cx, base + 3 * u, w * 1.5, w * 0.36)

  // Charco helado y esquirlas: la pista de que aquí se saca agua del hielo.
  ctx.beginPath()
  ctx.ellipse(cx - w * 0.95, base + 2 * u, 17 * u, 9 * u, 0, 0, Math.PI * 2)
  ctx.fillStyle = P.ice
  ctx.fill()
  ink(ctx, Math.max(1.5, 2.1 * u))
  ctx.fillStyle = P.iceHi
  ;[-1, 0.4].forEach((k, i) => {
    poly(ctx, [
      [cx - w * (1.15 + k * 0.1), base - 1 * u],
      [cx - w * (1.0 + k * 0.1), base - (9 + i * 4) * u],
      [cx - w * (0.86 + k * 0.1), base - 1 * u],
    ])
    ctx.fill()
    ink(ctx, Math.max(1.1, 1.6 * u))
  })

  // Condensador: cilindro con aros y manómetro.
  plate(ctx, cx + w * 0.38, base - 34 * u, 24 * u, 34 * u, 5 * u, P.metal, P.metalHi,
    Math.max(1.6, 2.6 * u))
  ctx.strokeStyle = 'rgba(28,20,16,.4)'
  ctx.lineWidth = Math.max(1, 1.5 * u)
  ;[10, 20].forEach((dy) => {
    ctx.beginPath()
    ctx.moveTo(cx + w * 0.38, base - dy * u)
    ctx.lineTo(cx + w * 0.38 + 24 * u, base - dy * u)
    ctx.stroke()
  })
  ctx.fillStyle = '#D9D2C4'
  ctx.beginPath()
  ctx.arc(cx + w * 0.38 + 17 * u, base - 27 * u, 3.6 * u, 0, Math.PI * 2)
  ctx.fill()
  ink(ctx, Math.max(1, 1.5 * u))

  // Torre: dos patas convergentes con celosía dentro.
  const legL = [[cx - w * 0.66, base], [cx - w * 0.24, base - h]]
  const legR = [[cx + w * 0.66, base], [cx + w * 0.24, base - h]]
  ctx.save()
  poly(ctx, [legL[0], legL[1], legR[1], legR[0]])
  ctx.clip()
  for (let i = 0; i < 4; i++) {
    const y0 = base - (h / 4) * i
    lattice(ctx, cx - w * 0.66, y0 - h / 4, w * 1.32, h / 4, 'rgba(28,20,16,.42)',
      Math.max(1.1, 1.8 * u))
  }
  ctx.restore()
  ;[legL, legR].forEach(([a, b]) => {
    ctx.strokeStyle = P.wood
    ctx.lineWidth = 6 * u
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(a[0], a[1])
    ctx.lineTo(b[0], b[1])
    ctx.stroke()
    ctx.strokeStyle = P.ink
    ctx.lineWidth = 6 * u + 2
    ctx.globalAlpha = 0.35
    ctx.stroke()
    ctx.globalAlpha = 1
  })
  // Travesaños horizontales.
  ctx.strokeStyle = P.woodHi
  ctx.lineWidth = Math.max(1.6, 2.6 * u)
  for (let i = 1; i <= 3; i++) {
    const yy = base - (h / 4) * i
    const spread = w * 0.66 - w * 0.42 * (i / 4)
    ctx.beginPath()
    ctx.moveTo(cx - spread, yy)
    ctx.lineTo(cx + spread, yy)
    ctx.stroke()
  }

  // Cabezal y polea.
  plate(ctx, cx - w * 0.32, base - h - 12 * u, w * 0.64, 13 * u, 3 * u, P.metalHi, '#E0E1E8',
    Math.max(1.6, 2.4 * u))
  ctx.strokeStyle = P.ink
  ctx.lineWidth = Math.max(1.4, 2 * u)
  ctx.beginPath()
  ctx.arc(cx, base - h - 5 * u, 4 * u, 0, Math.PI * 2)
  ctx.stroke()
  pipe(ctx, cx + w * 0.28, base - h * 0.5, cx + w * 0.5, base - 32 * u, 3 * u, '#6E6A66')
}

/* ─────────────────────────────── el huerto ─────────────────────────────── */

/** Invernadero abovedado: costillas, vidrio empañado, bancales dentro y esclusa. */
function huerto(ctx, cx, base, u, g) {
  const w = 42 * u * g
  const h = 40 * u * g
  contactShadow(ctx, cx, base + 3 * u, w * 1.18, w * 0.3)

  const vault = () => {
    ctx.beginPath()
    ctx.moveTo(cx - w, base)
    ctx.lineTo(cx - w, base - h * 0.32)
    ctx.quadraticCurveTo(cx - w, base - h * 1.22, cx, base - h * 1.22)
    ctx.quadraticCurveTo(cx + w, base - h * 1.22, cx + w, base - h * 0.32)
    ctx.lineTo(cx + w, base)
    ctx.closePath()
  }

  // Zócalo de hormigón.
  plate(ctx, cx - w * 1.04, base - 9 * u, w * 2.08, 10 * u, 2 * u, '#8A7F70', '#B3A897',
    Math.max(1.6, 2.4 * u))

  vault()
  ctx.fillStyle = '#A8CDBE'
  ctx.fill()

  ctx.save()
  vault()
  ctx.clip()

  // Bancales: tres franjas verdes en perspectiva, la del fondo más oscura.
  ;[0, 1, 2].forEach((i) => {
    const y = base - h * (0.5 - i * 0.14)
    ctx.fillStyle = ['#2F6B3A', '#3E8546', '#4E9E52'][i]
    ctx.fillRect(cx - w, y, w * 2, h * 0.14)
    // Matas
    ctx.fillStyle = ['#468A4E', '#5AA85C', P.greenNew][i]
    for (let k = 0; k < 6; k++) {
      const gx = cx - w * 0.85 + (w * 1.7) * (k / 5)
      ctx.beginPath()
      ctx.arc(gx, y + h * 0.06, w * (0.09 + i * 0.015), 0, Math.PI * 2)
      ctx.fill()
    }
  })

  // Vidrio: reflejo de cielo en la mitad superior y condensación abajo.
  ctx.globalAlpha = 0.5
  ctx.fillStyle = '#DFF1EC'
  poly(ctx, [
    [cx - w * 0.92, base - h * 0.5], [cx - w * 0.4, base - h * 1.16],
    [cx - w * 0.05, base - h * 1.2], [cx - w * 0.62, base - h * 0.45],
  ])
  ctx.fill()
  ctx.globalAlpha = 0.22
  ctx.fillStyle = '#EAF6F2'
  ctx.fillRect(cx - w, base - h * 1.22, w * 2, h * 0.42)
  ctx.globalAlpha = 1

  // Costillas: cinco arcos verticales. Es lo que hace que la bóveda tenga estructura.
  ctx.strokeStyle = 'rgba(28,20,16,.34)'
  ctx.lineWidth = Math.max(1.3, 2 * u)
  ;[-0.66, -0.33, 0, 0.33, 0.66].forEach((f) => {
    ctx.beginPath()
    ctx.moveTo(cx + w * f, base)
    ctx.quadraticCurveTo(cx + w * f * 1.08, base - h * 1.08, cx + w * f * 0.34, base - h * 1.2)
    ctx.stroke()
  })
  ctx.restore()

  vault()
  ink(ctx, Math.max(2, 3.2 * u))

  // Esclusa: marco, puerta y luz de aviso.
  plate(ctx, cx - 12 * u, base - 24 * u, 24 * u, 24 * u, 2 * u, '#4A6B5C', '#75998A',
    Math.max(1.6, 2.4 * u))
  plate(ctx, cx - 8 * u, base - 20 * u, 16 * u, 20 * u, 1.5 * u, '#2F4A3E', '#4A6B5C',
    Math.max(1.2, 1.8 * u))
  ctx.fillStyle = P.amber
  ctx.beginPath()
  ctx.arc(cx + 15 * u, base - 21 * u, 2.4 * u, 0, Math.PI * 2)
  ctx.fill()

  // Depósito de riego al lado.
  plate(ctx, cx + w * 0.82, base - 26 * u, 15 * u, 26 * u, 4 * u, '#6E8FA0', '#9DBAC7',
    Math.max(1.5, 2.2 * u))
  pipe(ctx, cx + w * 0.82, base - 20 * u, cx + w * 0.62, base - 14 * u, 2.6 * u, '#5AA8C4')
}

/* ─────────────────────────────── el banco ─────────────────────────────── */

/** Cámara acorazada: zócalo de piedra, pilastras, puerta con volante y cartel colgado. */
function banco(ctx, cx, base, u, g) {
  const w = 38 * u * g
  const h = 42 * u * g
  contactShadow(ctx, cx, base + 3 * u, w * 1.25, w * 0.32)

  // Cajas fuertes fuera, con su candado.
  ;[0, 1].forEach((i) => {
    plate(ctx, cx + w * (0.78 + i * 0.36), base - (16 - i * 4) * u, 15 * u, (16 - i * 4) * u,
      2 * u, '#6E6A66', '#9C978F', Math.max(1.4, 2 * u))
    ctx.fillStyle = P.amber
    ctx.beginPath()
    ctx.arc(cx + w * (0.78 + i * 0.36) + 7.5 * u, base - (9 - i * 2) * u, 2 * u, 0, Math.PI * 2)
    ctx.fill()
  })

  // Zócalo de piedra con sillares.
  plate(ctx, cx - w * 0.88, base - 12 * u, w * 1.76, 13 * u, 2 * u, '#8A7F70', '#B3A897',
    Math.max(1.6, 2.4 * u))
  ctx.strokeStyle = 'rgba(28,20,16,.3)'
  ctx.lineWidth = Math.max(0.9, 1.3 * u)
  for (let i = 1; i < 4; i++) {
    const bx = cx - w * 0.88 + (w * 1.76) * (i / 4)
    ctx.beginPath()
    ctx.moveTo(bx, base - 12 * u)
    ctx.lineTo(bx, base)
    ctx.stroke()
  }

  // Cuerpo y pilastras.
  plate(ctx, cx - w * 0.8, base - h * 0.76, w * 1.6, h * 0.66, 2 * u, P.wood, P.woodHi,
    Math.max(1.8, 2.8 * u))
  ;[-0.62, 0.62].forEach((f) => {
    plate(ctx, cx + w * f - 5 * u, base - h * 0.76, 10 * u, h * 0.66, 1.5 * u,
      '#9C7150', '#C29570', Math.max(1.3, 1.9 * u))
  })

  // Puerta acorazada con volante.
  plate(ctx, cx - 13 * u, base - 30 * u, 26 * u, 30 * u, 3 * u, '#4A3324', '#6E4F38',
    Math.max(1.6, 2.4 * u))
  ctx.strokeStyle = P.metalHi
  ctx.lineWidth = Math.max(1.5, 2.2 * u)
  ctx.beginPath()
  ctx.arc(cx, base - 16 * u, 6.5 * u, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(cx - 6.5 * u, base - 16 * u)
  ctx.lineTo(cx + 6.5 * u, base - 16 * u)
  ctx.moveTo(cx, base - 22.5 * u)
  ctx.lineTo(cx, base - 9.5 * u)
  ctx.stroke()

  // Tejado a dos aguas en azul de facción, con alero.
  poly(ctx, [
    [cx - w * 0.98, base - h * 0.72],
    [cx, base - h * 1.18],
    [cx + w * 0.98, base - h * 0.72],
  ])
  ctx.fillStyle = P.mine
  ctx.fill()
  ink(ctx, Math.max(1.9, 3 * u))
  poly(ctx, [
    [cx - w * 0.98, base - h * 0.72],
    [cx, base - h * 1.18],
    [cx - w * 0.24, base - h * 0.72],
  ])
  ctx.globalAlpha = 0.55
  ctx.fillStyle = P.mineHi
  ctx.fill()
  ctx.globalAlpha = 1
  // Tejas: tres líneas paralelas al faldón.
  ctx.strokeStyle = 'rgba(28,20,16,.3)'
  ctx.lineWidth = Math.max(1, 1.4 * u)
  for (let i = 1; i <= 3; i++) {
    const t = i / 4
    ctx.beginPath()
    ctx.moveTo(cx - w * 0.98 * (1 - t), base - h * (0.72 + 0.46 * t))
    ctx.lineTo(cx + w * 0.98 * (1 - t), base - h * (0.72 + 0.46 * t))
    ctx.stroke()
  }

  // Cartel colgado con la moneda.
  ctx.strokeStyle = P.ink
  ctx.lineWidth = Math.max(1.2, 1.8 * u)
  ctx.beginPath()
  ctx.moveTo(cx - w * 0.5, base - h * 0.74)
  ctx.lineTo(cx - w * 0.5, base - h * 0.62)
  ctx.stroke()
  plate(ctx, cx - w * 0.5 - 11 * u, base - h * 0.62, 22 * u, 14 * u, 2 * u, P.amber, '#F2CE78',
    Math.max(1.4, 2 * u))
  ctx.strokeStyle = 'rgba(28,20,16,.7)'
  ctx.lineWidth = Math.max(1.2, 1.8 * u)
  ctx.beginPath()
  ctx.arc(cx - w * 0.5, base - h * 0.62 + 7 * u, 4 * u, 0, Math.PI * 2)
  ctx.stroke()
}

/* ─────────────────────────────── el taller ─────────────────────────────── */

/**
 * El taller de un autómata. Lo que hay en la celda es **una máquina y el sitio donde se monta**.
 *
 * Es la decisión de diseño más fuerte que tiene el juego - una unidad es un edificio, y subir el
 * edificio es subir la unidad - y el arte tiene que defenderla. Antes esto era una tienda de
 * campaña con una persona dentro, y esa era la parte que no cuadraba: la colonia son once
 * personas y ninguna sale del muro. Ahora es un **taller**: pórtico, banco de trabajo, cables al
 * suelo y el chasis aparcado dentro. Ver `docs/automatas.md`.
 *
 * La máquina es la misma que se dibuja en el tablero de asedio, con la misma función: si el
 * autómata del mapa y el del combate no se reconocieran como el mismo, el taller dejaría de leer
 * como su casa. Y el nivel del taller **es** la serie que fabrica, así que subirlo se ve en la
 * propia máquina.
 */
function workshop(ctx, cx, base, u, g, level, role) {
  const w = 34 * u * g

  contactShadow(ctx, cx, base + 3 * u, w * 1.35, w * 0.32)

  // ── la losa: el taller está anclado al suelo, no acampado ──
  ctx.fillStyle = '#8A8578'
  poly(ctx, [
    [cx - w * 1.05, base - 2 * u],
    [cx + w * 0.95, base - 2 * u],
    [cx + w * 0.8, base + 8 * u],
    [cx - w * 0.9, base + 8 * u],
  ])
  ctx.fill()
  ink(ctx, Math.max(1.4, 2 * u))

  // ── el pórtico, detrás: dos columnas, una viga y el polipasto colgando ──
  //
  // Es la silueta que dice «taller» desde lejos y la única pieza vertical del conjunto. Va
  // **detrás** de la máquina a propósito: lo que el jugador tiene que reconocer de un vistazo es
  // qué chasis vive aquí, y el pórtico es el marco, no el asunto.
  ;[-1, 1].forEach((side) => {
    plate(ctx, cx + side * w * 0.86 - 4 * u, base - 46 * u, 8 * u, 46 * u, 2 * u,
      P.metal, P.metalHi, Math.max(1.5, 2.2 * u))
  })
  plate(ctx, cx - w * 0.96, base - 52 * u, w * 1.92, 8 * u, 2.5 * u,
    '#6E6A66', '#9A948C', Math.max(1.6, 2.4 * u))
  // ── el pertrecho del taller, solo con la celda grande ──
  //
  // Polipasto, banco, bidón y cable. Es lo que cuenta que aquí se **monta** algo, y lo que dice
  // que un autómata no come: consume luz y material. Pero son cuatro objetos pequeños alrededor
  // de la máquina, y a tamaño de ficha o de mapa alejado competían con ella por el mismo sitio:
  // los seis talleres acababan siendo la misma mancha de chatarra. El chasis es la información;
  // esto es el ambiente, y el ambiente es lo primero que se cae.
  if (u > 0.6) {
    ctx.strokeStyle = P.ink
    ctx.lineWidth = Math.max(1.2, 1.7 * u)
    ctx.beginPath()
    ctx.moveTo(cx + w * 0.4, base - 45 * u)
    ctx.lineTo(cx + w * 0.4, base - 32 * u)
    ctx.stroke()
    poly(ctx, [
      [cx + w * 0.4 - 3 * u, base - 32 * u],
      [cx + w * 0.4 + 3 * u, base - 32 * u],
      [cx + w * 0.4, base - 26 * u],
    ])
    ctx.fillStyle = P.metalHi
    ctx.fill()
    ink(ctx, Math.max(1, 1.4 * u))

    plate(ctx, cx - w * 1.02, base - 24 * u, 24 * u, 22 * u, 2 * u,
      '#5E5A55', '#8C867E', Math.max(1.4, 2 * u))
    ;[0, 1].forEach((i) => {
      ctx.strokeStyle = 'rgba(28,20,16,.5)'
      ctx.lineWidth = Math.max(1, 1.3 * u)
      ctx.beginPath()
      ctx.moveTo(cx - w * 0.98, base - (18 - i * 8) * u)
      ctx.lineTo(cx - w * 0.98 + 18 * u, base - (18 - i * 8) * u)
      ctx.stroke()
    })
    plate(ctx, cx + w * 0.7, base - 21 * u, 14 * u, 19 * u, 4 * u,
      '#4E5A62', '#7E8B94', Math.max(1.4, 2 * u))
    ctx.strokeStyle = 'rgba(28,20,16,.4)'
    ctx.lineWidth = Math.max(1, 1.3 * u)
    ctx.beginPath()
    ctx.moveTo(cx + w * 0.7, base - 14 * u)
    ctx.lineTo(cx + w * 0.7 + 14 * u, base - 14 * u)
    ctx.stroke()

    ctx.strokeStyle = '#3A4452'
    ctx.lineWidth = Math.max(1.4, 2 * u)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(cx - w * 0.86, base - 40 * u)
    ctx.quadraticCurveTo(cx - w * 0.6, base - 14 * u, cx - w * 0.34, base - 3 * u)
    ctx.stroke()
  }

  // ── la máquina, delante y grande ──
  //
  // Se dibuja con la misma función que el tablero de asedio, en su propio sistema de celdas: se
  // le pasa una celda virtual centrada en el taller. Duplicar aquí la geometría de seis chasis
  // sería garantizar que el del mapa y el del combate acaben pareciendo dos máquinas distintas.
  //
  // Y con **el nivel del taller**, porque el nivel del taller es la serie que fabrica: subir el
  // edificio se ve en las marcas troqueladas del chasis y no solo en los galones del suelo.
  const cell = w * 2.4
  ctx.save()
  ctx.translate(cx - cell * 0.5, base - cell * 0.78 + 3 * u)
  // El centro de la casilla, que es lo que `drawAutomaton` espera ahora: recibe un punto.
  drawAutomaton(ctx, 0.5, 0.5, cell, { role, level, facing: 1, dug: false })
  ctx.restore()
}

/* ─────────────────────────────── el Núcleo ─────────────────────────────── */

/** El módulo de aterrizaje: la única silueta única del mapa. */
function core(ctx, cx, base, u) {
  const w = 46 * u
  const h = 54 * u
  contactShadow(ctx, cx, base + 4 * u, w * 1.3, w * 0.34)

  // Patas con zapatas.
  ;[-1, 1].forEach((side) => {
    ctx.strokeStyle = P.ink
    ctx.lineWidth = 6 * u
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(cx + side * w * 0.78, base)
    ctx.lineTo(cx + side * w * 0.34, base - h * 0.42)
    ctx.stroke()
    plate(ctx, cx + side * w * 0.78 - 8 * u, base - 4 * u, 16 * u, 6 * u, 2 * u,
      P.metal, P.metalHi, Math.max(1.4, 2 * u))
  })

  // Etapa de descenso: tronco troncocónico con franjas de peligro.
  poly(ctx, [
    [cx - w * 0.72, base - h * 0.34],
    [cx - w * 0.5, base - h * 0.72],
    [cx + w * 0.5, base - h * 0.72],
    [cx + w * 0.72, base - h * 0.34],
  ])
  ctx.fillStyle = '#6E6A66'
  ctx.fill()
  ink(ctx, Math.max(2, 3.2 * u))
  ctx.save()
  poly(ctx, [
    [cx - w * 0.72, base - h * 0.34],
    [cx - w * 0.5, base - h * 0.72],
    [cx + w * 0.5, base - h * 0.72],
    [cx + w * 0.72, base - h * 0.34],
  ])
  ctx.clip()
  ctx.fillStyle = P.amber
  for (let i = -2; i < 5; i++) {
    poly(ctx, [
      [cx + i * 14 * u, base - h * 0.34],
      [cx + i * 14 * u + 7 * u, base - h * 0.34],
      [cx + i * 14 * u + 14 * u, base - h * 0.72],
      [cx + i * 14 * u + 7 * u, base - h * 0.72],
    ])
    ctx.globalAlpha = 0.5
    ctx.fill()
  }
  ctx.restore()

  // Módulo tripulado.
  poly(ctx, [
    [cx - w * 0.5, base - h * 0.7],
    [cx - w * 0.34, base - h * 1.06],
    [cx + w * 0.34, base - h * 1.06],
    [cx + w * 0.5, base - h * 0.7],
  ])
  ctx.fillStyle = P.metal
  ctx.fill()
  ink(ctx, Math.max(2, 3.2 * u))
  poly(ctx, [
    [cx - w * 0.5, base - h * 0.7],
    [cx - w * 0.34, base - h * 1.06],
    [cx - w * 0.06, base - h * 1.06],
    [cx - w * 0.2, base - h * 0.7],
  ])
  ctx.fillStyle = P.metalHi
  ctx.fill()

  // Banda de ventanas.
  plate(ctx, cx - w * 0.4, base - h * 0.94, w * 0.8, 14 * u, 3 * u, '#3D4A5C', '#5E6E82',
    Math.max(1.4, 2 * u))
  ctx.fillStyle = '#8FD4E0'
  for (let i = 0; i < 3; i++) {
    ctx.beginPath()
    ctx.arc(cx - w * 0.26 + i * w * 0.26, base - h * 0.905, 4 * u, 0, Math.PI * 2)
    ctx.fill()
  }

  // Escalerilla.
  ctx.strokeStyle = P.ink
  ctx.lineWidth = Math.max(1.2, 1.8 * u)
  ctx.beginPath()
  ctx.moveTo(cx + w * 0.44, base - h * 0.68)
  ctx.lineTo(cx + w * 0.56, base - 4 * u)
  ctx.moveTo(cx + w * 0.56, base - h * 0.68)
  ctx.lineTo(cx + w * 0.68, base - 4 * u)
  ctx.stroke()
  for (let i = 1; i <= 3; i++) {
    const t = i / 4
    ctx.beginPath()
    ctx.moveTo(cx + w * (0.44 + t * 0.12), base - h * 0.68 * (1 - t) - 4 * u * t)
    ctx.lineTo(cx + w * (0.56 + t * 0.12), base - h * 0.68 * (1 - t) - 4 * u * t)
    ctx.stroke()
  }

  // Antena parabólica.
  ctx.save()
  ctx.translate(cx - w * 0.44, base - h * 1.02)
  ctx.rotate(-0.5)
  ctx.beginPath()
  ctx.ellipse(0, 0, 11 * u, 5 * u, 0, 0, Math.PI * 2)
  ctx.fillStyle = P.metalHi
  ctx.fill()
  ink(ctx, Math.max(1.3, 1.9 * u))
  ctx.restore()

  // Mástil y faro.
  ctx.strokeStyle = P.ink
  ctx.lineWidth = 5 * u
  ctx.beginPath()
  ctx.moveTo(cx, base - h * 1.06)
  ctx.lineTo(cx, base - h * 1.4)
  ctx.stroke()
  ctx.globalAlpha = 0.3
  ctx.fillStyle = '#FFD94A'
  ctx.beginPath()
  ctx.arc(cx, base - h * 1.44, 22 * u, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.fillStyle = '#FFD94A'
  ctx.beginPath()
  ctx.arc(cx, base - h * 1.44, 7 * u, 0, Math.PI * 2)
  ctx.fill()
  ink(ctx, Math.max(1.5, 2.2 * u))
}

/**
 * Qué chasis vive en cada taller.
 *
 * **Un solo sitio lo dice**, y de aquí salen las dos cosas que dependen de ello: el painter que
 * dibuja la máquina y la chapa que anuncia su función. Cuando estaban en dos tablas, añadir un
 * chasis significaba acordarse de tocar las dos.
 *
 * Las claves `raso`, `cryo` y `mortero` se quedan como están - viven en el bootstrap y en tres
 * migraciones - aunque lo que el jugador lea sea Trípode, Nevera y Oruga.
 */
export const WORKSHOP_ROLE = {
  raso: 'shooter',
  cryo: 'freezer',
  mortero: 'mortar',
  zumbador: 'scout',
  rodillo: 'roller',
  remachadora: 'mender',
}

/**
 * La chapa de monedas por cobrar de un banco.
 *
 * Una pastilla oscura con la moneda y la cifra, encima del edificio. Cuando el silo está lleno se
 * enciende en ámbar y se le pone un aro: lleno significa que **está desperdiciando producción**, y
 * eso es lo único de aquí que el jugador tiene que atender ya. Mientras no lo está, es información
 * tranquila y va apagada.
 */
function coinTag(ctx, cx, cy, tile, coins, full) {
  const label = coins >= 1000 ? `${Math.floor(coins / 100) / 10}k` : String(Math.floor(coins))
  const fontSize = Math.max(9, tile * 0.13)
  ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`
  const textWidth = ctx.measureText(label).width
  const padding = tile * 0.055
  const icon = tile * 0.11
  const w = textWidth + icon + padding * 3
  const h = fontSize * 1.65

  ctx.save()
  // Sombra corta: la chapa flota sobre el edificio, no está pintada en el tejado.
  ctx.fillStyle = 'rgba(20,14,11,.4)'
  roundRect(ctx, cx - w / 2 + tile * 0.012, cy - h / 2 + tile * 0.016, w, h, h * 0.3)
  ctx.fill()

  ctx.fillStyle = full ? 'rgba(58,40,12,.95)' : 'rgba(24,18,14,.9)'
  roundRect(ctx, cx - w / 2, cy - h / 2, w, h, h * 0.3)
  ctx.fill()
  ctx.strokeStyle = full ? P.amber : 'rgba(224,163,58,.45)'
  ctx.lineWidth = Math.max(1, tile * (full ? 0.022 : 0.012))
  ctx.stroke()

  // La moneda, del mismo dorado que el recurso en el resto de la interfaz.
  const coinX = cx - w / 2 + padding + icon / 2
  ctx.fillStyle = P.amber
  ctx.beginPath()
  ctx.arc(coinX, cy, icon / 2, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(24,18,14,.85)'
  ctx.beginPath()
  ctx.arc(coinX, cy, icon / 5, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = full ? '#FFE7A8' : '#E8DCC4'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, coinX + icon / 2 + padding, cy + fontSize * 0.06)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.restore()
}

const PAINTERS = {
  solar,
  pozo,
  huerto,
  banco,
  core,
  // Los ocho que no producen — grúa, almacén, depuradora, arsenal, búnker, vigía, silo de cargas y
  // batería — viven en su propio módulo: son ocho siluetas nuevas y mezclarlas aquí haría de este
  // archivo una lista de mil líneas donde no se encuentra nada. Ver `works.js`.
  ...WORK_PAINTERS,
  ...Object.fromEntries(Object.entries(WORKSHOP_ROLE).map(([key, role]) => [
    key, (c, x, b, u, g, l) => workshop(c, x, b, u, g, l, role),
  ])),
}

/**
 * Una **obra**: el edificio a medio levantar, con su andamio.
 *
 * El progreso se dibuja *construyendo el edificio*, no con una barra. Se recorta el sprite por una
 * línea horizontal que sube con el avance, así que a la mitad de la obra se ve la mitad de abajo
 * del edificio y el resto es andamio. Es la ley de que dentro del mapa no hay interfaz: una barra
 * de progreso flotando sobre el suelo diría lo mismo pero sería un widget, y la cifra exacta ya
 * está en el panel.
 *
 * Se ve igual una construcción que una subida de nivel — el andamio es el andamio — y eso está
 * bien: en las dos, lo que la celda tiene que decir es «aquí están trabajando».
 */
export function drawWorks(ctx, options) {
  const { kind, x, y, tile, level = 1, done = 0 } = options
  const painter = PAINTERS[kind]

  const spot = buildingSpot(x, y, tile)
  const u = (tile / 96) * FILL * spot.scale
  const { cx, base } = spot
  // El techo del andamio. Rebasa la celda por arriba, porque los edificios también lo hacen, pero
  // solo un poco: la primera versión subía media celda más y el andamio se leía como una jaula
  // alrededor del edificio en vez de como una estructura pegada a él.
  const top = y * tile - tile * 0.15
  const height = base - top
  const share = Math.max(0, Math.min(1, done))

  contactShadow(ctx, cx, base + 3 * u, tile * 0.38, tile * 0.12)

  // Suelo de obra: tierra removida y una cinta de peligro. Es lo que dice que la celda está
  // ocupada aunque todavía no haya nada encima.
  ctx.fillStyle = 'rgba(120, 78, 44, .5)'
  ctx.beginPath()
  ctx.ellipse(cx, base, tile * 0.34, tile * 0.12, 0, 0, Math.PI * 2)
  ctx.fill()

  // El edificio, recortado por abajo: solo se ve lo que ya está hecho.
  if (painter && share > 0.02) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(x * tile - tile, base - height * share, tile * 3, height * share + tile * 0.3)
    ctx.clip()
    painter(ctx, cx, base, u, 1 + Math.min(level, 4) * LEVEL_GROWTH, level)
    ctx.restore()
  }

  // El andamio, por delante: cuatro pies y tres tablones. Con la madera de la colonia, para que
  // se lea como algo que han puesto los colonos y no como estructura del edificio.
  const half = tile * 0.34
  ctx.strokeStyle = P.wood
  ctx.lineWidth = Math.max(1.4, 2.4 * u)
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (const dx of [-half, -half * 0.34, half * 0.34, half]) {
    ctx.moveTo(cx + dx, base)
    ctx.lineTo(cx + dx * 0.72, top + tile * 0.1)
  }
  ctx.stroke()
  ctx.strokeStyle = P.woodHi
  ctx.lineWidth = Math.max(1.2, 2 * u)
  ctx.beginPath()
  for (let i = 1; i <= 3; i++) {
    const t = i / 4
    const y0 = base - height * t * 0.86
    const spread = half * (1 - t * 0.28)
    ctx.moveTo(cx - spread, y0)
    ctx.lineTo(cx + spread, y0)
  }
  ctx.stroke()

  // Cinta de obra al pie: dos tramos de ocre y negro. El único ocre del mapa que no es luz.
  ctx.lineWidth = Math.max(1.6, 2.6 * u)
  ctx.strokeStyle = '#B8862F'
  ctx.beginPath()
  ctx.moveTo(cx - half, base + tile * 0.04)
  ctx.lineTo(cx + half, base + tile * 0.04)
  ctx.stroke()
  ctx.setLineDash([tile * 0.06, tile * 0.06])
  ctx.strokeStyle = P.ink
  ctx.beginPath()
  ctx.moveTo(cx - half, base + tile * 0.04)
  ctx.lineTo(cx + half, base + tile * 0.04)
  ctx.stroke()
  ctx.setLineDash([])
}

/**
 * Un edificio en su celda, con todo lo que la celda tiene que decir.
 *
 * El nivel sale como galones y el silo como depósito: en el mapa no queda ni una etiqueta de
 * texto, que era el resto de interfaz que se colaba dentro del mundo.
 */
export function drawBuilding(ctx, options) {
  const {
    kind, x, y, tile, level = 1, stopped = false,
    // Monedas sin cobrar y si el silo está a tope. Solo las tiene un banco: es lo único que se
    // acumula, y lleno significa que está desperdiciando producción.
    coins = null, full = false,
  } = options
  const painter = PAINTERS[kind]
  if (!painter) return

  // El Núcleo no se desplaza: es el punto de referencia del mapa entero y todo el mundo lo usa
  // para orientarse, así que tiene que estar donde se espera.
  const spot = kind === 'core'
    ? { cx: x * tile + tile / 2, base: y * tile + tile * 0.80, scale: 1 }
    : buildingSpot(x, y, tile)
  const u = (tile / 96) * FILL * spot.scale
  const { cx, base } = spot
  const growth = 1 + Math.min(level, 4) * LEVEL_GROWTH

  ctx.save()
  if (stopped) ctx.globalAlpha = 0.9
  painter(ctx, cx, base, u, growth, level)
  ctx.restore()

  // Chatarra al pie: solo a partir del nivel 2 y con la celda grande, para que una colonia
  // recién puesta se vea nueva y una veterana se vea usada.
  if (level >= 2 && tile >= 64 && kind !== 'core') {
    clutter(ctx, cx, base, u, x * 3 + y)
  }

  if (level > 1 && tile >= 52) chevrons(ctx, cx, y * tile + tile * 0.92, level)

  // Aquí iba la chapa de función, flotando encima del taller. Se ha ido: con un solo taller de
  // cada chasis en toda la colonia, un icono permanente que recuerda cuál es cada uno no informa
  // de nada — no hay dos que confundir — y en cambio metía en el mundo un elemento de interfaz
  // que flotaba sobre el suelo. La chapa sigue viva donde sí decide algo: en la ficha del parque
  // y en la leyenda de la ayuda. Ver `components/RoleBadge.jsx`.

  // Aquí iba un depósito vertical con el nivel del silo. Se ha ido: solo lo llevaba un banco — es
  // lo único que acumula — y encima del banco ya está el contador, que dice cuánto hay *y* si está
  // lleno. Dos indicadores para una cosa obligan a mirar los dos para saber cuál manda.

  // El contador de monedas, encima del banco.
  //
  // **Es el único sitio desde el que se cobra**, y de ahí sale una decisión de ciudad: recolectar
  // es pulsar el banco, así que un banco en la esquina del mapa es un viaje de cámara cada vez que
  // se llena. Colocarlos juntos y cerca del Núcleo pasa a valer algo, y eso convierte la
  // distribución de la colonia — que hasta ahora no tenía ningún efecto — en una decisión.
  //
  // Solo aparece cuando hay algo que cobrar: un contador a cero es una etiqueta permanente sobre un
  // edificio, y de esas ya quitamos una.
  if (coins != null && coins >= 1 && tile >= 44) {
    coinTag(ctx, cx, y * tile + tile * 0.16, tile, coins, full)
  }

  if (stopped) {
    // Polvo encima y una lámpara ámbar: un edificio parado se apaga y avisa, no se cubre de un
    // velo negro con un emoji dentro.
    ctx.globalAlpha = 0.28
    ctx.fillStyle = P.oxideLo
    ctx.beginPath()
    ctx.ellipse(cx, base - tile * 0.22, tile * 0.4, tile * 0.26, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1

    const lx = cx + tile * 0.34
    const ly = base - tile * 0.62
    ctx.globalAlpha = 0.32
    ctx.fillStyle = P.amber
    ctx.beginPath()
    ctx.arc(lx, ly, tile * 0.15, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.fillStyle = P.amber
    ctx.beginPath()
    ctx.arc(lx, ly, tile * 0.055, 0, Math.PI * 2)
    ctx.fill()
    ink(ctx, Math.max(1.4, tile * 0.022))
  }
}

/*
 * Aquí había `drawScaffold`, un andamio genérico que no importaba nadie: quedó suelto cuando la
 * obra pasó a dibujarse de verdad, recortando el edificio a medio construir dentro de su propio
 * andamio. Ver `drawWorks`. Dos funciones que dibujan andamios y una sin usar es una trampa para
 * el siguiente que venga.
 */
