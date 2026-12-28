/**
 * El minimapa de «La muralla avanza»: la celda desde arriba, con sus tramos, los autómatas, los
 * bichos y la horda que espera fuera, en un canvas 2D. Lee la partida y la pinta; no decide nada.
 */
import { COLORES } from './colores'
import { ESPERAN, P } from './geometria'

// El terreno que recoge, en unidades de la celda: más que la cámara, hasta donde espera la horda.
// Arriba es arriba en pantalla y a la izquierda queda la muralla de la colonia.
const X0 = -15
const X1 = 39
const Z0 = -34
const Z1 = 24
// Cuánto se separan los puntos de un grupo que espera: cuantos más son, más grande la mancha.
const APRETADOS = 0.5
const AUREO = Math.PI * (3 - Math.sqrt(5))
const BICHO = '#d4f04a'

const { min, max, sqrt, cos, sin, PI } = Math

export function dibujaMinimapa(lienzo, J) {
  const dpr = min(window.devicePixelRatio || 1, 2)
  const ancho = lienzo.clientWidth
  const alto = lienzo.clientHeight
  if (!ancho) return
  if (lienzo.width !== Math.round(ancho * dpr)) lienzo.width = Math.round(ancho * dpr)
  if (lienzo.height !== Math.round(alto * dpr)) lienzo.height = Math.round(alto * dpr)
  const c = lienzo.getContext('2d')
  const k = ancho / (X1 - X0)
  c.setTransform(dpr * k, 0, 0, dpr * k, -X0 * dpr * k, -Z0 * dpr * k)
  // Un píxel de pantalla, en unidades de la celda.
  const px = 1 / k

  c.clearRect(X0, Z0, X1 - X0, Z1 - Z0)
  c.fillStyle = '#1b0d14d8'
  c.fillRect(X0, Z0, X1 - X0, Z1 - Z0)
  // La colonia, al otro lado de su muralla.
  c.fillStyle = '#2f5a3a'
  c.fillRect(X0, Z0, -12 - X0, Z1 - Z0)
  c.fillStyle = '#6fe8da'
  c.fillRect(-12 - px, Z0, 2 * px, Z1 - Z0)

  c.beginPath()
  for (const [x, z] of P) c.lineTo(x, z)
  c.closePath()
  c.fillStyle = J.S.ganada ? '#3f7a3c' : '#8e3f2499'
  c.fill()

  pintaTramos(c, J, px)
  pintaHorda(c, J, px)

  for (const b of J.bugs) {
    if (b.dead) continue
    if (b.k === 2) disco(c, b.x, b.z, 8 * px, BICHO, '#ff3018', 2.5 * px)
    else disco(c, b.x, b.z, (b.k ? 2.8 : 2) * px, BICHO)
  }

  for (const b of J.bots) {
    c.globalAlpha = b.down ? 0.45 : 1
    disco(c, b.x, b.z, 5 * px, COLORES[b.chasis] ?? '#efe8dc',
      b.i === J.mando.sel ? '#fff' : '#1b0d14', (b.i === J.mando.sel ? 2 : 1.2) * px)
  }
  c.globalAlpha = 1
}

/** Cerrado, entero; a medias, la parte levantada; vacío, solo la línea de puntos. */
function pintaTramos(c, J, px) {
  const linea = (s, parte, color, grosor) => {
    c.beginPath()
    c.moveTo(s.a[0], s.a[1])
    c.lineTo(s.a[0] + s.dx * s.len * parte, s.a[1] + s.dz * s.len * parte)
    c.strokeStyle = color
    c.lineWidth = grosor * px
    c.stroke()
  }
  for (const s of J.segs) {
    if (s.lock) {
      linea(s, 1, '#7ff0e0', 4.5)
      continue
    }
    c.setLineDash([3 * px, 3 * px])
    linea(s, 1, '#fff3e6a0', 1.5)
    c.setLineDash([])
    if (s.h > 0.02) linea(s, s.h, '#ffae42', 4.5)
  }
}

/**
 * La horda que espera, delante de los tramos por los que vendrá: los que ya tienen la orden, en el
 * suyo; el resto, repartido entre los huecos.
 */
function pintaHorda(c, J, px) {
  const { quedan, grupos, vienen } = J.horda
  if (!quedan) return
  const abiertos = J.segs.filter((s) => !s.lock).map((s) => s.i)
  const sinOrden = quedan - vienen.reduce((a, n) => a + n, 0)
  const cuantos = ESPERAN.map((_, i) => (abiertos.length
    ? vienen[i] + (abiertos.includes(i) ? Math.round(sinOrden / abiertos.length) : 0)
    : grupos[i].n))
  c.fillStyle = `${BICHO}99`
  const lado = 2.4 * px
  cuantos.forEach((n, i) => {
    if (!n) return
    // Que la mancha no se salga del mapa.
    const r = APRETADOS * sqrt(n) + lado
    const x = max(-12 + r, min(X1 - r, ESPERAN[i][0]))
    const z = max(Z0 + r, min(Z1 - r, ESPERAN[i][1]))
    for (let j = 0; j < n; j++) {
      const d = APRETADOS * sqrt(j)
      c.fillRect(x + cos(j * AUREO) * d - lado / 2, z + sin(j * AUREO) * d - lado / 2, lado, lado)
    }
  })
}

function disco(c, x, z, r, color, borde, grosor) {
  c.beginPath()
  c.arc(x, z, r, 0, 2 * PI)
  c.fillStyle = color
  c.fill()
  if (!borde) return
  c.strokeStyle = borde
  c.lineWidth = grosor
  c.stroke()
}
