/** El anillo de la celda: siete tramos pegados a la muralla. Lo usan las reglas y el dibujo. */
const CELDA = [[-12, -9], [-4, -10.6], [5, -10.2], [12, -5.2], [12, 5.2], [5, 10.2], [-4, 10.6], [-12, 9]]
export const P = CELDA.slice()
/** El mapa que se juega (`mapas.js`), o `null` si es la celda de siempre. */
export let mapa = null
/** Cambia la forma de la celda. Hay que llamarla antes de crear la partida y su escena. */
export function ponMapa(m) {
  mapa = m ?? null
  P.splice(0, P.length, ...(mapa?.P ?? CELDA))
}
/** Desde dónde mira la cámara de `escena.js`, adónde y con qué ángulo de arriba abajo, en grados. */
export const CAMARA = { desde: [4, 31, 28], a: [4, 0, 1.2], fov: 38 }
/** La proporción (ancho entre alto) del lienzo que se supone mientras no se sepa: 16:9 sin la barra. */
export const ASPECTO = 1.9
// Hasta qué altura asoma lo más alto: un gigante.
const ALTO = 5
/** La altura de un muro terminado. */
export const WH = 2.7
/** Hasta dónde llegan los dos proyectiles. Lo usan las reglas, la marca de puntería y la incursión. */
export const ALCANCE = { canonazo: 20, congelar: 15 }
/** Dónde está el tirador: en lo alto de la muralla de la colonia, a media altura de la celda. */
export const PUESTO = { x: -12, z: 0, y: WH + 1.7 }

const { abs, min, max, hypot, atan2, tan } = Math
export const clamp = (v, a = 0, b = 1) => max(a, min(b, v))
export const lerp = (a, b, t) => a + (b - a) * t

/** Azar repetible a partir de una semilla (mulberry32). */
export function azar(semilla) {
  let s = semilla >>> 0
  return () => {
    s = (s + 0x6D2B79F5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * El ángulo de la cámara para un lienzo de esa proporción y altura: en los estrechos se abre para que
 * quepa la celda, y con poca altura (móvil en horizontal) se mira desde un poco más lejos.
 */
export function angulo(aspecto, alto = Infinity) {
  let fov = aspecto < 1.5 ? (CAMARA.fov * 1.5) / aspecto : CAMARA.fov
  if (alto < 520) fov *= 1.12
  return min(fov, 75)
}

/**
 * El trozo de celda que ve la cámara, desde el suelo hasta lo que asoma un gigante: un trapecio
 * centrado en x = 4, de `zN` a `zS`, con media anchura `hwN` arriba y `hwS` abajo.
 */
export function campo(aspecto = ASPECTO, fov = angulo(aspecto)) {
  const [, cy, cz] = CAMARA.desde
  const [, ay, az] = CAMARA.a
  const l = hypot(ay - cy, az - cz)
  const fy = (ay - cy) / l
  const fz = (az - cz) / l
  const tv = tan((fov * Math.PI) / 360)
  // La z donde el borde de arriba (`k` = 1) o el de abajo (-1) de la pantalla corta la altura `y`.
  const corta = (y, k) => cz + ((y - cy) * (fz + k * tv * fy)) / (fy - k * tv * fz)
  const zN = min(corta(0, 1), corta(ALTO, 1))
  const zS = max(corta(0, -1), corta(ALTO, -1))
  // A lo ancho, lo más que se ve es en el suelo, y crece con lo lejos que esté.
  const media = (z) => (-cy * fy + (z - cz) * fz) * tv * aspecto
  return { zN, zS, hwN: media(zN), hwS: media(zS), aspecto }
}

/** Si un punto del suelo cae en el trapecio de `campo()`. */
export function seVe(v, x, z) {
  if (z < v.zN || z > v.zS) return false
  return abs(x - 4) <= lerp(v.hwN, v.hwS, (z - v.zN) / (v.zS - v.zN))
}

/** Si un punto está dentro de la celda. */
export function dentro(x, z) {
  let c = false
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [a, b] = P[i]
    const [d, e] = P[j]
    if ((b > z) !== (e > z) && x < ((d - a) * (z - b)) / (e - b) + a) c = !c
  }
  return c
}

/** El punto de un tramo más cercano a (x, z), y a qué distancia: `[px, pz, d]`. */
export function cerca(s, x, z) {
  const t = clamp(((x - s.a[0]) * s.dx + (z - s.a[1]) * s.dz) / s.len)
  const px = s.a[0] + s.dx * s.len * t
  const pz = s.a[1] + s.dz * s.len * t
  return [px, pz, hypot(x - px, z - pz)]
}

/** Todos los lados que no son la colonia. `lado` es su número en `P`; `i`, el de tramo. */
function lados() {
  return P.slice(0, -1).map((a, i) => {
    const b = P[i + 1]
    const len = hypot(b[0] - a[0], b[1] - a[1])
    const dx = (b[0] - a[0]) / len
    const dz = (b[1] - a[1]) / len
    return {
      i, lado: i, a, b, len, dx, dz, mx: (a[0] + b[0]) / 2, mz: (a[1] + b[1]) / 2,
      giro: -atan2(dz, dx),
    }
  })
}

/** Los tramos que se levantan, sin altura todavía. */
export const tramos = () => lados().filter((s) => !mapa?.roca.includes(s.lado)).map((s, i) => ({ ...s, i }))
/** Los lados que son pared de roca: paran siempre. */
export const paredes = () => lados().filter((s) => mapa?.roca.includes(s.lado))
  .map((s) => ({ ...s, i: -1, h: 1, lock: true, roca: true }))
