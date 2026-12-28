/**
 * La familia de una instalación en el mapa (diseño §17.4): un filo de su color en el suelo y, de
 * cerca y solo cuando se pide (ver `buildings.drawTags`), una chapa con su icono. El color y el
 * icono salen de `game/families.js`.
 */

import { glyphPath } from '../components/Glyph'
import { FAMILIES } from '../game/families'
import { P } from './palette'

/** Con el dedo el mapa parte más alejado (ver `MapCanvas.baseZoom`). */
const COARSE = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

/** Desde qué tamaño de celda se enseña el icono. Más lejos, solo el color. */
const ICON_FROM = COARSE ? 64 : 90

/** El radio mínimo de la chapa, en píxeles: con el dedo no baja de lo que se distingue. */
const MIN_RADIUS = COARSE ? 8 : 0

/**
 * El filo: un aro en el suelo, **debajo del edificio**. Asoma siempre por fuera del zócalo del
 * tramo (`shapes.tierPad`), así que no lo tapa ninguna mejora.
 */
export function familyRim(ctx, cx, base, tile, familia, tier = 1) {
  const family = FAMILIES[familia]
  if (!family) return
  const rx = tile * Math.max(0.37, 0.275 + (tier - 1) * 0.055)
  ctx.save()
  ctx.beginPath()
  ctx.ellipse(cx, base + tile * 0.05, rx, rx * 0.42, 0, 0, Math.PI * 2)
  // Tinta por debajo: sin ella, el verde y la duna se pierden en el prado y en el regolito.
  ctx.strokeStyle = 'rgba(28,20,16,.7)'
  ctx.lineWidth = Math.max(3.5, tile * 0.065)
  ctx.stroke()
  ctx.strokeStyle = family.color
  ctx.lineWidth = Math.max(2, tile * 0.04)
  ctx.stroke()
  ctx.restore()
}

/** La chapa del icono, centrada en (cx, cy). */
export function familyTag(ctx, cx, cy, tile, familia) {
  const family = FAMILIES[familia]
  const glyph = family && glyphPath(family.glyph)
  if (!glyph || tile < ICON_FROM) return
  const r = Math.max(MIN_RADIUS, tile * 0.1)
  const size = r * 1.4

  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fillStyle = family.color
  ctx.fill()
  ctx.strokeStyle = P.ink
  ctx.lineWidth = Math.max(1, tile * 0.018)
  ctx.stroke()

  // El mismo trazado que `components/Glyph`, sobre su rejilla de 24.
  ctx.translate(cx - size / 2, cy - size / 2)
  ctx.scale(size / 24, size / 24)
  const path = new Path2D(glyph.d)
  ctx.strokeStyle = P.ink
  ctx.fillStyle = P.ink
  ctx.lineWidth = glyph.solid ? 1.4 : 2.4
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (glyph.solid) ctx.fill(path, 'evenodd')
  ctx.stroke(path)
  ctx.restore()
}
