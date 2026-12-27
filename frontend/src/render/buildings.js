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
import { familyRim, familyTag } from './families'
import { P } from './palette'
import {
  bolt, contactShadow, ink, plate, poly, roundRect, tierMarks, tierPad, workBar,
} from './shapes'
import { WORK_PAINTERS } from './works'
import { FACTORY_PAINTERS } from './factories'
import { h01 } from './terrain'

/**
 * Cuánto de su celda ocupa un edificio.
 *
 * Se subió a 1,2 en su día y se pasó de largo: un huerto de nivel 4 medía 1,28 celdas de ancho y se
 * comía a sus vecinos. Bajó a 0,78, y **también era de más**: con la ciudad llena —que es como se
 * ve de verdad, y no en una celda suelta— los edificios se tocaban entre ellos y el verde del
 * recinto desaparecía. Una ciudad se lee por sus calles tanto como por sus casas.
 *
 * Con 0,64 cada edificio se queda dentro de su celda con aire alrededor, y lo único que rebasa es
 * la altura: ése es el rebase que da profundidad y el que hay que conservar.
 */
const FILL = 0.64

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
export function buildingSpot(x, y, tile, span = 1) {
  // `span` es la huella: un edificio de 2×2 se planta en **el centro de su cuadrado** y crece con
  // él. El pie baja al borde de abajo del bloque, que es lo que hace que se apoye en el suelo de la
  // fila de delante y no flote sobre la de detrás. Ver `BuildingBlueprint.footprint`.
  return {
    cx: x * tile + tile * span * 0.5,
    base: y * tile + tile * (span - 0.2),
    scale: span,
  }
}

/* ─────────────────────────────── ayudantes locales ─────────────────────────────── */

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
 * Las claves `raso`, `cryo` y `mortero` se quedan como están - viven en el bootstrap y en el
 * catálogo - aunque lo que el jugador lea sea Trípode, Nevera y Oruga.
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
 * **Cuántos niveles hace un tramo**, por familia.
 *
 * Un taller llega a la serie 20 y una fábrica al nivel 10, así que un tramo fijo dejaría a las
 * fábricas sin los tramos de arriba para siempre — y el mapa tiene que contestar «¿cuánto le queda a
 * ésta?», no «¿cuántos niveles lleva?». Con el paso por familia, el nivel máximo de cualquier
 * edificio es el tramo 5: los cinco escalones son «esto está al tope», mire lo que mire.
 *
 * Los de apoyo no suben de nivel (`max_level` 1), así que se quedan en el tramo 1 y sin zócalo.
 */
const TOP_LEVEL = 10
const TOP_LEVEL_WORKSHOP = 20

/**
 * El tramo de un edificio: de 1 a 5, **relativo a su propio techo**. Ver `shapes.tierPad`.
 *
 * El nivel 1 es el tramo 1 y el nivel máximo es el 5, y en medio se reparte a partes iguales. La
 * primera versión repartía de cuatro en cuatro y era peor de lo que parece: un taller de la serie 2,
 * 3 o 4 —o sea el juego entero de la primera hora— salía igual que uno recién puesto, justo cuando
 * el jugador está mirando si sus mejoras han hecho algo. Con el reparto relativo, **la primera
 * mejora ya se ve**, que es lo que se pedía.
 */
export function tierOf(kind, level) {
  const top = WORKSHOP_ROLE[kind] ? TOP_LEVEL_WORKSHOP : TOP_LEVEL
  if (level <= 1) return 1
  return Math.max(1, Math.min(5, 1 + Math.ceil(((level - 1) * 4) / Math.max(1, top - 1))))
}

/**
 * La chapa del recolector: el total de la colonia, que es lo que se cobra al pulsarlo.
 *
 * Una pastilla oscura con la moneda y la cifra, encendida en ámbar, encima del edificio. Un silo
 * lleno no la lleva: su cifra es siempre el tope, así que le basta la moneda (ver `fullCoin`).
 */
function coinTag(ctx, cx, cy, tile, coins) {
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

  ctx.fillStyle = 'rgba(58,40,12,.95)'
  roundRect(ctx, cx - w / 2, cy - h / 2, w, h, h * 0.3)
  ctx.fill()
  ctx.strokeStyle = P.amber
  ctx.lineWidth = Math.max(1, tile * 0.022)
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

  ctx.fillStyle = '#FFE7A8'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, coinX + icon / 2 + padding, cy + fontSize * 0.06)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.restore()
}

/**
 * La moneda de un silo lleno —**está desperdiciando producción**—, sin caja ni cifra: la cifra es
 * siempre el tope y está en la ficha. Redonda y con su marca en el centro, arriba de la celda.
 */
function fullCoin(ctx, cx, cy, tile) {
  const r = tile * 0.11

  ctx.save()
  // La misma sombra corta que la chapa: flota sobre el edificio.
  ctx.fillStyle = 'rgba(20,14,11,.4)'
  ctx.beginPath()
  ctx.arc(cx + tile * 0.012, cy + tile * 0.016, r, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = P.amber
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = P.ink
  ctx.lineWidth = Math.max(1, tile * 0.022)
  ctx.stroke()

  ctx.fillStyle = 'rgba(24,18,14,.85)'
  ctx.beginPath()
  ctx.arc(cx, cy, r * 0.4, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** Con estos silos llenos o más, ninguno lleva moneda. Ver `drawTags`. */
const TOO_MANY_COINS = 4

/**
 * La señal del recolector: **esto se pulsa**.
 *
 * El recolector es el único edificio del mapa cuya acción no está en su celda sino en toda la
 * colonia, así que su silueta —un embudo sobre un tambor— no puede decir por sí sola lo que hace.
 * Y hacía falta que lo dijera, porque desde que cobrar la colonia es pulsarlo, el edificio *es* el
 * botón. Ver `harvestsOnClick`.
 *
 * Tres piezas, y ninguna es un icono de interfaz:
 *
 * 1. **El aro que respira** en el suelo, del ámbar de las monedas. Es lo que se ve desde lejos y
 *    lo que distingue a este edificio de los otros diez que tampoco producen nada.
 * 2. **Tres flechas que entran**, deslizándose hacia el tambor y apagándose al llegar. Son los
 *    conductos de su propio dibujo puestos en movimiento: dicen «aquí llega lo de los demás», que
 *    es exactamente lo que hace.
 * 3. **La chapa con el total de la colonia**, en el sitio donde un banco lleno lleva su moneda:
 *    la cifra que se cobraría al pulsar.
 *
 * Y solo cuando hay algo que cobrar. Un aro encendido sobre un recolector vacío sería una etiqueta
 * permanente sobre un edificio —de esas ya se quitaron dos— y encima anunciaría un botón que al
 * pulsarlo no hace nada.
 */
function harvestSignal(ctx, cx, base, tile, clock) {
  const breathe = 0.5 + 0.5 * Math.sin(clock * 1.9)
  const r = tile * (0.36 + breathe * 0.05)

  ctx.save()
  // El aro, en perspectiva de suelo como las sombras de contacto: es una marca en el regolito.
  ctx.globalAlpha = 0.3 + breathe * 0.35
  ctx.strokeStyle = P.amber
  ctx.lineWidth = Math.max(1.4, tile * 0.022)
  ctx.beginPath()
  ctx.ellipse(cx, base + tile * 0.04, r, r * 0.42, 0, 0, Math.PI * 2)
  ctx.stroke()

  // Las tres flechas. Su fase va desfasada un tercio para que entren en fila y no a la vez, que
  // es lo que se lee como caudal en vez de como parpadeo.
  for (let i = 0; i < 3; i++) {
    const angle = -Math.PI / 2 + (i - 1) * 1.15
    const march = ((clock * 0.55 + i / 3) % 1)
    const away = tile * (0.72 - march * 0.36)
    const px = cx + Math.cos(angle) * away
    const py = base + tile * 0.04 + Math.sin(angle) * away * 0.45
    const size = tile * 0.09
    ctx.globalAlpha = Math.min(1, march * 3) * (1 - march) * 1.4
    ctx.fillStyle = P.amber
    // Punta hacia el tambor: el vector al centro, normalizado a mano para no traer geometría.
    const dx = -Math.cos(angle)
    const dy = -Math.sin(angle) * 0.45
    const len = Math.hypot(dx, dy) || 1
    const ux = dx / len
    const uy = dy / len
    poly(ctx, [
      [px + ux * size, py + uy * size],
      [px - uy * size * 0.55, py + ux * size * 0.55],
      [px + uy * size * 0.55, py - ux * size * 0.55],
    ])
    ctx.fill()
  }
  ctx.restore()
}

const PAINTERS = {
  solar,
  banco,
  core,
  // Las seis fábricas de la escalera de componentes, que son **una familia**: la misma nave con
  // distinto producto. Aquí estaban el pozo de hielo y el huerto, que se fueron con el agua y la
  // comida. Su arte sigue en el historial de git, que
  // es donde tiene que estar el arte de un edificio que ya no existe.
  ...FACTORY_PAINTERS,
  // Los doce que no producen — recolector, grúa, almacén, depuradora, arsenal, búnker, vigía, silo
  // de cargas, batería, cochera, calefactor y extractor — viven en su propio módulo: son doce siluetas y mezclarlas aquí
  // haría de este archivo una lista de mil líneas donde no se encuentra nada. Ver `works.js`.
  ...WORK_PAINTERS,
  ...Object.fromEntries(Object.entries(WORKSHOP_ROLE).map(([key, role]) => [
    key, (c, x, b, u, g, l) => workshop(c, x, b, u, g, l, role),
  ])),
}

/**
 * Una **obra**: el solar barrido, el edificio a medio levantar, la grúa y el anillo de progreso.
 *
 * El edificio se dibuja *construyéndose*: se recorta el sprite por una línea horizontal que sube
 * con el avance, así que a la mitad de la obra se ve la mitad de abajo. Ésa es la parte buena y se
 * queda.
 *
 * Lo que había delante era un **andamio** dibujado a mano —cuatro pies de madera y tres tablones— y
 * era feo y redundante: este juego ya tiene una grúa dibujada, con celosía, contrapeso y un palé
 * colgando, y una grúa **es** el dibujo universal de «esto se está construyendo». Así que la obra
 * usa la grúa que ya existe, a media escala, detrás y a un lado — el lado lo decide el hash de la
 * celda, porque dos obras seguidas con la grúa en el mismo sitio se leen como un patrón.
 *
 * Y el progreso se ve **en el mapa**, no solo en el panel: el mismo anillo ámbar que lleva una obra
 * de conquista. No es una barra flotante —eso sería un widget dentro del mundo— es una marca de
 * agrimensor en el suelo, y en el color con el que este juego habla del reloj.
 *
 * Se ve igual una construcción que una subida de nivel, y eso está bien: en las dos, lo que la celda
 * tiene que decir es «aquí están trabajando».
 */
export function drawWorks(ctx, options) {
  const { kind, x, y, tile, level = 1, done = 0, clock = 0, span = 1, familia } = options
  const painter = PAINTERS[kind]

  // La obra de un edificio grande ocupa su cuadrado desde el primer segundo: el solar, la grúa y el
  // edificio a medias van centrados en el bloque. Ver `buildingSpot`.
  const spot = buildingSpot(x, y, tile, span)
  const u = (tile / 96) * FILL * spot.scale
  const { cx, base } = spot
  const top = y * tile - tile * 0.15
  const height = base - top
  const share = Math.max(0, Math.min(1, done))

  contactShadow(ctx, cx, base + 3 * u, tile * 0.36, tile * 0.11)

  // ── el solar ──
  // Tierra removida y arena barrida, lo mismo que el claro de una obra de conquista: las dos cosas
  // son una obra, y una obra se reconoce por el suelo antes que por lo que hay encima.
  ctx.fillStyle = 'rgba(206, 170, 126, .75)'
  ctx.beginPath()
  ctx.ellipse(cx, base + tile * 0.02, tile * 0.4, tile * 0.19, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(120, 78, 44, .35)'
  ctx.beginPath()
  ctx.ellipse(cx, base + tile * 0.03, tile * 0.3, tile * 0.13, 0, 0, Math.PI * 2)
  ctx.fill()
  familyRim(ctx, cx, base, tile * span, familia)

  // ── la grúa ──
  //
  // Aquí había un **andamio**: cuatro pies de madera y tres tablones dibujados a mano por delante
  // del edificio. Era feo y era redundante — el juego ya tiene una grúa dibujada, con su celosía, su
  // contrapeso y su palé colgando, y una grúa **es** el dibujo universal de «esto se está
  // construyendo». Así que la obra usa la grúa que ya existe, a media escala y a un lado.
  //
  // El lado sale del hash de la celda: dos obras seguidas con la grúa en el mismo sitio se leen como
  // un patrón, y este mapa se pelea con los patrones en todas partes.
  const crane = PAINTERS.grua
  if (crane) {
    const side = h01(x, y, 733) > 0.5 ? 1 : -1
    ctx.save()
    // **Detrás** del edificio, y a un lado: así el mástil queda medio tapado por lo que ya está
    // levantado y el brazo asoma por arriba. Eso ata las dos siluetas en una escena, en vez de
    // dejarlas como dos objetos que comparten celda — que es lo que pasaba dibujándola delante.
    crane(ctx, cx + side * tile * 0.26, base - tile * 0.02, u * 0.62, 1)
    ctx.restore()
  }

  // ── el edificio, recortado por abajo ──
  // Solo se ve lo que ya está hecho, y crece de verdad: es la mejor parte de esta pieza y se queda.
  if (painter && share > 0.02) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(x * tile - tile, base - height * share, tile * 3, height * share + tile * 0.3)
    ctx.clip()
    painter(ctx, cx, base, u, 1 + Math.min(level, 4) * LEVEL_GROWTH, level)
    ctx.restore()
  }

}

/**
 * Un edificio en su celda, con todo lo que la celda tiene que decir.
 *
 * El nivel sale como galones y el silo como depósito: en el mapa no queda ni una etiqueta de
 * texto, que era el resto de interfaz que se colaba dentro del mundo.
 */
/**
 * **Las chapas de una celda**: la moneda de un silo lleno, el total del recolector y la barra de
 * la obra.
 *
 * Van en una pasada aparte, **después de todos los edificios**, y eso es un arreglo de un fallo que
 * se vio en una captura: la chapa de un banco tapaba la barra de la obra de la celda de detrás, así
 * que la obra decía «m» en vez de decir cuánto le quedaba. Los edificios se ordenan por Y para que el
 * de delante tape al de detrás —de ahí sale toda la profundidad— y con las chapas dibujadas dentro de
 * cada edificio, esa misma regla se aplicaba a **la información**, que es justo donde no vale: una
 * cifra medio tapada no es un dato, es un adorno.
 *
 * Con la pasada aparte, las siluetas se siguen tapando entre ellas —el mundo tiene profundidad— y
 * ninguna cifra se tapa nunca.
 */
export function drawTags(ctx, options) {
  const {
    x, y, tile, coins = null, full = false, harvest = null,
    works = false, done = 0, seconds = null, blocked = false,
    kind, familia, span = 1, fullSilos = 0,
  } = options
  const cx = (x + 0.5) * tile
  if (works) {
    workBar(ctx, cx, y * tile + tile * 0.12, tile,
            { share: Math.max(0, Math.min(1, done)), seconds, blocked })
    return
  }
  // El icono de la familia, abajo a la izquierda. No se apila: ni en un taller, que ya se reconoce
  // por su oficio, ni en lo que lleva contador (bancos, recolector y Núcleo). Ahí basta el filo.
  if (coins == null && harvest == null && !WORKSHOP_ROLE[kind]) {
    familyTag(ctx, x * tile + tile * 0.16, y * tile + tile * (span - 0.17), tile, familia)
  }
  if (tile < 44) return
  const cy = y * tile + tile * 0.16
  // El recolector enseña siempre **el total de la colonia**, que es lo que se cobra al pulsarlo.
  // Un banco o el Núcleo, solo una moneda y solo con el silo lleno: las cifras tapaban el mapa.
  // Y con muchos silos llenos, ni la moneda: docenas de ellas no dicen de quién son, y «Cobrar»
  // ya lo dice una vez. `fullSilos` cuenta los de toda la colonia, no solo los que se ven.
  if (harvest != null && harvest >= 1) coinTag(ctx, cx, cy, tile, harvest)
  else if (full && coins >= 1 && fullSilos < TOO_MANY_COINS) fullCoin(ctx, cx, cy, tile)
}

/**
 * El pincel de un edificio, para dibujarlo **fuera de su celda**.
 *
 * Existe para lo enterrado: una grúa medio hundida en la arena del suelo libre se dibuja con el
 * mismo tratamiento que una máquina perdida —duna, recorte, polvo y óptica— y ese tratamiento vive
 * en `render/automata.js`, que no puede importar de aquí sin cerrar un ciclo. Así que se le pasa el
 * pincel. Ver `drawCache`.
 *
 * `size` es la altura de referencia que usa el dibujo de enterrado, y los pinceles de aquí piden
 * la unidad de celda: la conversión es la misma que hace `drawBuilding`, con el nivel 1 puesto,
 * porque lo que hay ahí fuera está sin estrenar.
 */
export function buildingPainter(kind) {
  const painter = PAINTERS[kind]
  if (!painter) return null
  return (ctx, cx, base, size) => {
    const u = (size / 28.8) * FILL
    painter(ctx, cx, base, u, 1 + LEVEL_GROWTH, 1)
  }
}

export function drawBuilding(ctx, options) {
  const {
    kind, x, y, tile, level = 1, stopped = false, span = 1,
    // Monedas sin cobrar y si el silo está a tope. Solo las tiene un banco: es lo único que se
    // acumula, y lleno significa que está desperdiciando producción.
    coins = null, full = false,
    // Lo que hay esperando en **toda la colonia**, y solo lo trae el recolector: es la cifra que
    // se cobraría al pulsarlo. Con el reloj, que su señal respira. Ver `harvestSignal`.
    harvest = null, clock = 0, familia,
  } = options
  const painter = PAINTERS[kind]
  if (!painter) return

  // El Núcleo no se desplaza: es el punto de referencia del mapa entero y todo el mundo lo usa
  // para orientarse, así que tiene que estar donde se espera.
  const spot = kind === 'core'
    ? { cx: x * tile + tile / 2, base: y * tile + tile * 0.80, scale: 1 }
    : buildingSpot(x, y, tile, span)
  const u = (tile / 96) * FILL * spot.scale
  const { cx, base } = spot
  const growth = 1 + Math.min(level, 4) * LEVEL_GROWTH

  // El zócalo del tramo, **debajo del edificio**: es firme, no un adorno flotante. Ver la norma en
  // `shapes.tierPad`.
  //
  // Y solo con la celda grande, igual que los galones: por debajo de 52 píxeles el zócalo es una
  // mancha gris debajo de la silueta, y a tamaño de ficha —`BuildingArt` dibuja a 46— sería un
  // trozo de suelo dentro de un retrato. La tarjeta enseña el edificio; el tramo lo dice el mapa,
  // y en la tarjeta ya está el nivel escrito.
  const tier = kind === 'core' ? 0 : tierOf(kind, level)
  familyRim(ctx, cx, base, tile * span, familia, tier)
  if (tier > 1 && tile >= 52) tierPad(ctx, cx, base, tile * span, tier)

  ctx.save()
  if (stopped) ctx.globalAlpha = 0.9
  painter(ctx, cx, base, u, growth, level)
  ctx.restore()

  // Chatarra al pie: solo a partir del nivel 2 y con la celda grande, para que una colonia
  // recién puesta se vea nueva y una veterana se vea usada.
  if (level >= 2 && tile >= 64 && kind !== 'core') {
    clutter(ctx, cx, base, u, x * 3 + y)
  }

  // Los galones del tramo, en el escalón de abajo. Solo a partir del tramo 2: el tramo 1 es «recién
  // puesto», y una marca que llevan todos no marca nada.
  if (tier > 1 && tile >= 52) {
    tierMarks(ctx, cx, y * tile + tile * (span - 0.115), tier, tile)
  }

  // Aquí iba la chapa de función, flotando encima del taller. Se ha ido: con un solo taller de
  // cada chasis en toda la colonia, un icono permanente que recuerda cuál es cada uno no informa
  // de nada — no hay dos que confundir — y en cambio metía en el mundo un elemento de interfaz
  // que flotaba sobre el suelo. La chapa sigue viva donde sí decide algo: en la ficha del parque
  // y en la leyenda de la ayuda. Ver `components/RoleBadge.jsx`.

  // Aquí iba un depósito vertical con el nivel del silo. Se ha ido: solo lo llevaba un banco — es
  // lo único que acumula — y encima del banco ya sale la moneda cuando está lleno. Dos indicadores para una cosa obligan a mirar los dos para saber cuál manda.

  // Las chapas —monedas, total del recolector y barra de obra— **no se pintan aquí**: van en una
  // pasada aparte, después de todos los edificios. Ver `drawTags`.

  // Aquí estaba el contador de monedas, encima del banco.
  //
  // **Es el único sitio desde el que se cobra**, y de ahí sale una decisión de ciudad: recolectar
  // es pulsar el banco, así que un banco en la esquina del mapa es un viaje de cámara cada vez que
  // se llena. Colocarlos juntos y cerca del Núcleo pasa a valer algo, y eso convierte la
  // distribución de la colonia — que hasta ahora no tenía ningún efecto — en una decisión.
  //
  // Solo aparece con el silo lleno (ver `drawTags`): un contador permanente sobre cada edificio
  // es ruido.

  // La señal del recolector. Su chapa con el total de la colonia va en `drawTags`.
  if (harvest != null && harvest >= 1) harvestSignal(ctx, cx, base, tile, clock)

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
