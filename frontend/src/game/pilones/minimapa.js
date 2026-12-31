/** El mapa pequeño de un nido: los pilones, los muros de luz y los bichos. Lee la partida y la pinta. */
import { COLORES } from '../muralla/colores'

const ANCHO = 230
const ALTO = 200

export function crearMinimapa(J) {
  const { canon, nido, pilones, muros, S } = J
  const x0 = Math.min(...canon.xs) - 3
  const z0 = Math.min(...canon.zs) - 3
  const largo = Math.max(...canon.xs) + 3 - x0
  const fondo = Math.max(...canon.zs) + 3 - z0
  const e = Math.min(ANCHO / largo, ALTO / fondo)
  const [ancho, alto] = [Math.round(largo * e), Math.round(fondo * e)]
  return (lienzo) => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    if (lienzo.width !== Math.round(ancho * dpr)) {
      lienzo.width = Math.round(ancho * dpr)
      lienzo.height = Math.round(alto * dpr)
      Object.assign(lienzo.style, { width: `${ancho}px`, height: `${alto}px` })
    }
    const c = lienzo.getContext('2d')
    const k = e * dpr
    c.setTransform(k, 0, 0, k, -x0 * k, -z0 * k)
    c.fillStyle = '#07101a'
    c.fillRect(x0, z0, largo, fondo)
    const punto = (x, z, r, color) => { c.fillStyle = color; c.beginPath(); c.arc(x, z, r, 0, 7); c.fill() }
    const raya = (l, w, color) => { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); l.forEach(([x, z], i) => c[i ? 'lineTo' : 'moveTo'](x, z)); c.stroke() }
    c.lineCap = 'round'
    for (const [x, z, r] of canon.claros) punto(x, z, r, '#3f6d80')
    for (const [x, z, r] of canon.penas) punto(x, z, r, '#14303e')
    raya([[J.M.muralla, -16], [J.M.muralla, 16]], 1.6, '#c9c2b4')
    const late = S.t % 0.5 < 0.25
    punto(nido.x, nido.z, nido.r, nido.cerrado ? '#22404c' : '#8a3a2a')
    for (const m of muros) raya([m.a, m.b], m.h > 0.5 ? 1.8 : 0.5, m.h > 0.5 ? '#7df0ff' : 'rgba(125,240,255,.35)')
    for (const b of J.bichos) punto(b.x, b.z, b.reina ? 4 : b.coraza ? 1.4 : 0.9, b.reina ? '#ff5a1f' : '#d4f04a')
    for (const p of pilones) punto(p.x, p.z, 2.8, p.down ? '#5b7078' : p.calma < 1 && late ? '#ff3018' : '#7df0ff')
    for (const m of J.escolta) punto(m.x, m.z, 1.9, m.down ? '#ff8064' : COLORES[m.chasis] ?? '#e2f6fc')
    punto(J.yo.x, J.yo.z, 2.5, '#ffffff')
  }
}
