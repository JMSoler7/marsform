/** El mapa pequeño del saqueo: el campo entero, con las vetas numeradas. Lee la partida y la pinta. */
import { COLORES } from '../muralla/colores'

const LADO = 200
// Lo que abarca, en unidades del campo.
const CAMPO = 116

export function crearMinimapa(J) {
  return function pinta(lienzo) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    if (lienzo.width !== Math.round(LADO * dpr)) {
      lienzo.width = Math.round(LADO * dpr)
      lienzo.height = Math.round(LADO * dpr)
      lienzo.style.width = `${LADO}px`
      lienzo.style.height = `${LADO}px`
    }
    const c = lienzo.getContext('2d')
    const k = (LADO * dpr) / CAMPO
    const { yo, S, canon } = J
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.fillStyle = '#07101a'
    c.fillRect(0, 0, lienzo.width, lienzo.height)
    c.setTransform(k, 0, 0, k, lienzo.width / 2, lienzo.height / 2)
    c.fillStyle = '#3f6d80'
    c.beginPath()
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2
      const r = canon.borde(a)
      c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r)
    }
    c.fill()
    const punto = (x, z, r, color) => {
      c.fillStyle = color
      c.beginPath()
      c.arc(x, z, r, 0, 7)
      c.fill()
    }
    for (const [x, z, r] of canon.penas) punto(x, z, r, '#14303e')
    for (const b of J.bichos) if (!b.dormido) punto(b.x, b.z, b.k === 2 ? 3 : 1.1, '#d4f04a')
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = '700 8px "Chakra Petch", sans-serif'
    for (const v of J.vetas) {
      punto(v.x, v.z, 5, v.vacia ? '#5b7078' : '#ffb03a')
      if (v.vacia) continue
      c.fillStyle = '#0b1420'
      c.fillText(v.i + 1, v.x, v.z + 0.6)
    }
    if (S.nave) punto(S.nave.x, S.nave.z, 4 + Math.sin(S.t * 6), '#7df0ff')
    for (const m of J.escolta) punto(m.x, m.z, 2, m.down ? '#ff8064' : COLORES[m.chasis] ?? '#e2f6fc')
    punto(yo.x, yo.z, 3, '#ffffff')
  }
}
