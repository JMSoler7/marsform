/** El mapa pequeño del cañón: solo se ve lo que ya se ha pisado. Lee la partida y la pinta. */
import { COLORES } from '../muralla/colores'

// Lo más que ocupa: un cañón en anillo es casi tan alto como ancho.
const ANCHO = 260
const ALTO = 180

export function crearMinimapa(J) {
  const { nodos, aristas, nido, salida, desvio } = J.canon
  const xs = nodos.map((n) => n[0])
  const zs = nodos.map((n) => n[1])
  const x0 = Math.min(...xs) - 12
  const z0 = Math.min(...zs) - 14
  const largo = Math.max(...xs) + 14 - x0
  const fondo = Math.max(...zs) + 14 - z0
  const escala = Math.min(ANCHO / largo, ALTO / fondo)
  const ancho = Math.round(largo * escala)
  const alto = Math.round(fondo * escala)
  const pisados = new Set([0])
  const vistos = new Set()

  return function pinta(lienzo) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    if (lienzo.width !== Math.round(ancho * dpr)) {
      lienzo.width = Math.round(ancho * dpr)
      lienzo.height = Math.round(alto * dpr)
      lienzo.style.width = `${ancho}px`
      lienzo.style.height = `${alto}px`
    }
    const c = lienzo.getContext('2d')
    const k = escala * dpr
    const { yo, S } = J
    c.setTransform(k, 0, 0, k, -x0 * k, -z0 * k)
    c.fillStyle = '#07101a'
    c.fillRect(x0, z0, largo, fondo)
    nodos.forEach(([x, z, r], i) => { if (Math.hypot(x - yo.x, z - yo.z) < r + 9) pisados.add(i) })
    c.lineCap = 'round'
    c.lineWidth = 8
    for (const [i, j] of aristas) {
      if (!pisados.has(i) && !pisados.has(j)) continue
      c.strokeStyle = pisados.has(i) && pisados.has(j) ? '#3f6d80' : '#20394a'
      c.beginPath()
      c.moveTo(nodos[i][0], nodos[i][1])
      c.lineTo(nodos[j][0], nodos[j][1])
      c.stroke()
    }
    const punto = (x, z, r, color) => {
      c.fillStyle = color
      c.beginPath()
      c.arc(x, z, r, 0, 7)
      c.fill()
    }
    for (const i of pisados) punto(nodos[i][0], nodos[i][1], nodos[i][2] * 0.85, '#3f6d80')
    for (const t of J.tuneles) {
      // Los sellados de otro intento se saben desde que entras.
      if (t.sellado || Math.hypot(t.x - yo.x, t.z - yo.z) < 30) vistos.add(t.i)
      if (vistos.has(t.i)) punto(t.x, t.z, 2.6, t.sellado ? '#7a8a92' : '#ff8064')
    }
    for (const b of J.bichos) {
      if (!b.dormido && Math.hypot(b.x - yo.x, b.z - yo.z) < 30) {
        punto(b.x, b.z, b.k === 2 ? 3 : 1, '#d4f04a')
      }
    }
    if (desvio && S.recambio && aristas.some(([i, j]) => (
      (nodos[i] === desvio && pisados.has(j)) || (nodos[j] === desvio && pisados.has(i))))) punto(desvio[0], desvio[1], 2.6, '#6ff0b4')
    // Adónde hay que ir: al nido y, puesta la carga, a la salida.
    const meta = S.fase === 'huida' ? salida : nido
    punto(meta[0], meta[1], 3.4, '#ffb03a')
    for (const m of J.escolta) punto(m.x, m.z, 2, m.down ? '#ff8064' : COLORES[m.chasis] ?? '#e2f6fc')
    punto(yo.x, yo.z, 2.8, '#ffffff')
  }
}
