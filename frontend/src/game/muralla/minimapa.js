/**
 * El minimapa de «La muralla avanza»: la celda desde arriba, con sus tramos, los autómatas, los
 * bichos y la horda que espera fuera, en un canvas 2D. Lee la partida y la pinta; no decide nada.
 */
import { COLORES } from './colores'
import { P } from './geometria'

// Arriba es arriba en pantalla y a la izquierda queda la muralla de la colonia. Recoge hasta donde
// llega la masa que espera (`masa.limites`), que depende de lo ancha que sea la pantalla.
const X0 = -15
// Lo alto que es en pantalla y lo más ancho que se deja ser.
const ALTO = 200
const ANCHO = 280
const BICHO = '#d4f04a'
// Medio lado de cada punto, en píxeles (del menudo y del gordo), y el radio del gigante.
const PUNTO = [1.3, 2, 7]

const { min, PI } = Math

export function dibujaMinimapa(lienzo, J) {
  const dpr = min(window.devicePixelRatio || 1, 2)
  const { x1: X1, z0: Z0, z1: Z1 } = J.masa.limites()
  // En ventanas bajas encoge, que si no tapa al tirador.
  const tope = min(ALTO, window.innerHeight * 0.2)
  const ancho = Math.round(min(ANCHO, (tope * (X1 - X0)) / (Z1 - Z0)))
  const alto = Math.round((ancho * (Z1 - Z0)) / (X1 - X0))
  if (lienzo.style.width !== `${ancho}px`) lienzo.style.width = `${ancho}px`
  if (lienzo.style.height !== `${alto}px`) lienzo.style.height = `${alto}px`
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
  pintaBichos(c, J, px)
  pintaCargado(c, J, px)

  for (const b of J.bots) {
    c.globalAlpha = b.down ? 0.45 : 1
    // La dormida, en gris: no se sabe de qué color es hasta que despierta.
    disco(c, b.x, b.z, 5 * px, b.dormida ? '#77737c' : COLORES[b.chasis] ?? '#efe8dc',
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
 * Un punto por bicho, donde está: los que esperan y los que pelean se pintan igual, para que el que
 * sale de la masa sea el mismo punto. Los gigantes, también los que esperan, más grandes.
 */
function pintaBichos(c, J, px) {
  const grandes = J.masa.gigantes.slice()
  // Los menudos y gordos, cuadrados: con cientos, pintar redondeles cuesta el triple.
  c.fillStyle = BICHO
  const punto = (o, r) => c.fillRect(o.x - r, o.z - r, 2 * r, 2 * r)
  for (const o of J.masa.esperan) punto(o, PUNTO[0] * px)
  for (const b of J.bugs) {
    if (b.dead) continue
    if (b.k === 2) grandes.push(b)
    else if (!b.tipo) punto(b, PUNTO[b.k] * px)
  }
  // Las castas de la plaga, cada una de su color.
  for (const b of J.bugs) {
    if (b.dead || !b.tipo) continue
    c.fillStyle = { alado: '#5fe0ff', reventon: '#2ee06a', escupidor: '#c060ff' }[b.tipo]
    punto(b, PUNTO[1] * px * (b.tipo === 'escupidor' ? 1.6 : 1.1))
  }
  for (const o of grandes) disco(c, o.x, o.z, PUNTO[2] * px, BICHO, '#ff3018', 2.5 * px)
}

/** El cargado: un rombo dorado con un aro que late. */
function pintaCargado(c, J, px) {
  const o = J.cargado
  if (!o) return
  const r = 6 * px
  c.beginPath()
  for (const [x, z] of [[0, -r], [r, 0], [0, r], [-r, 0]]) c.lineTo(o.x + x, o.z + z)
  c.closePath()
  c.fillStyle = '#ffd23a'
  c.fill()
  c.beginPath()
  c.arc(o.x, o.z, (8 + 3 * Math.sin(J.S.t * 9)) * px, 0, 2 * PI)
  c.strokeStyle = '#fff'
  c.lineWidth = 1.5 * px
  c.stroke()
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
