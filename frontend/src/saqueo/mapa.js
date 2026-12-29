/**
 * PROTOTIPO. Copia del generador del juego con un plano propio (`mina`).
 * El cañón de una incursión: salas y pasos, y cómo se anda por él. Sale de la semilla de la zona: el
 * mismo nido tiene siempre el mismo cañón, con los túneles en el mismo sitio, que es lo que deja
 * guardar cuáles están sellados. Hay cuatro formas (`FORMAS`), y con el nivel se alargan un poco.
 */
import { azar } from '../game/muralla/geometria.js'

const { hypot, min, max, sin, cos, atan2, floor, PI } = Math

// Los que duermen en un cañón entero, antes de contar el nivel y la escolta.
const DORMIDOS = 120
const EN_EMBOSCADA = 52

/**
 * Un plano vacío y con qué se va llenando. `nodos` son `[x, z, medio ancho]`, y el 0 es la salida,
 * mirando a +x; `aristas`, `[i, j, cuánto se estrecha el paso, ancho]`. Sin `ancho`, el paso va
 * abriéndose de un nodo a otro.
 */
function plano(R) {
  const P = {
    nodos: [[0, 0, 7]], aristas: [], grupos: [], tuneles: [], nido: 0, desvio: null,
    emboscadas: 4,
  }
  P.entre = (a, b) => a + R() * (b - a)
  P.signo = () => (R() < 0.5 ? -1 : 1)
  P.nodo = (x, z, r, desde, estrecho = P.entre(0.6, 1.4)) => {
    P.nodos.push([x, z, r])
    const i = P.nodos.length - 1
    if (desde != null) P.une(desde, i, estrecho)
    return i
  }
  P.une = (i, j, estrecho = P.entre(0.6, 1.4), ancho = null) => P.aristas.push([i, j, estrecho, ancho])
  /** Unos cuantos dormidos junto a un nodo; `peso`, qué parte de todos le toca. */
  P.duermen = (i, peso, dx = 0, dz = 0, r = max(3, P.nodos[i][2] * 0.6)) => {
    P.grupos.push({ i, dx: dx + P.entre(-1, 1), dz: dz + P.entre(-1, 1), r, peso })
  }
  /** Un túnel arrimado a la pared de un nodo, hacia el ángulo dado. */
  P.tunel = (i, a) => {
    const q = max(2, P.nodos[i][2] - 2.4)
    const g = a + P.entre(-0.35, 0.35)
    P.tuneles.push([i, cos(g) * q, sin(g) * q])
  }
  return P
}

/** La mina del saqueo: seis salas en cadena, cada una más ancha y más llena que la anterior. */
export const SALAS = 6
function mina(R, tipo) {
  const P = plano(R)
  P.salas = []
  let antes = 0
  let x = 0
  let z = 0
  let s = P.signo()
  for (let i = 0; i < SALAS; i++) {
    s = R() < 0.75 ? -s : s
    const nz = z * 0.4 + s * P.entre(6, 13)
    const paso = P.entre(13.5, 15.5) + i * 0.5
    const cuello = P.nodo(x + paso, (z + nz) / 2 + P.entre(-2, 2), P.entre(4.6, 5.2))
    const ancho = P.nodos[cuello][2]
    P.une(antes, cuello, 1.2, ancho)
    x += paso * 2
    z = nz
    antes = P.nodo(x, z, 9.5 + i * 0.7 + P.entre(-0.6, 0.6))
    P.une(cuello, antes, 1.2, ancho)
    const r = P.nodos[antes][2]
    // La veta, al fondo de la sala; la pista de la nave, al otro lado.
    const g = P.entre(-0.7, 0.7)
    const lado = P.signo()
    P.salas.push({
      i: antes, cuello, veta: [cos(g) * r * 0.55, sin(g) * r * 0.55],
      pista: [-r * 0.25, lado * r * 0.45],
    })
    const n = Math.round((10 + i * 8) * tipo.bichos)
    const gordos = Math.round((i * 2.6) * tipo.gordos)
    P.grupos.push({ i: antes, dx: 1, dz: 0, r: r * 0.65, n, gordos, sala: i })
    if (i) P.grupos.push({ i: cuello, dx: 0, dz: 0, r: 3, n: Math.round((2 + i * 1.5) * tipo.bichos), gordos: 0, sala: i })
    if (i >= tipo.tuneles) P.tunel(antes, -lado * PI / 2)
  }
  P.nido = antes
  P.emboscadas = 1
  return P
}

export function creaCanon(semilla, tipo) {
  const R = azar(semilla)
  const lado = R() < 0.5 ? -1 : 1
  const plan = mina(R, tipo)
  const nodos = plan.nodos.map(([x, z, r]) => [x, z * lado, r])
  const desde = (i, dx, dz) => [nodos[i][0] + dx, nodos[i][1] + dz * lado]
  const nido = nodos[plan.nido]
  const aristas = plan.aristas

  /** Lo que falta para la pared (negativo dentro) y el punto del eje del que cuelga. */
  function pared(x, z) {
    let d = Infinity
    let px = 0
    let pz = 0
    // Las salas son redondas, se estreche lo que se estreche el paso que sale de ellas.
    for (const [nX, nZ, r] of nodos) {
      const q = hypot(x - nX, z - nZ) - r
      if (q < d) {
        d = q
        px = nX
        pz = nZ
      }
    }
    for (const [i, j, estrecho, ancho] of aristas) {
      const [ax, az, ar] = nodos[i]
      const [bx, bz, br] = nodos[j]
      const dx = bx - ax
      const dz = bz - az
      const t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
      // El paso se estrecha entre sala y sala.
      const r = (ancho ?? ar + (br - ar) * t) - sin(t * PI) * estrecho
      const cx = ax + dx * t
      const cz = az + dz * t
      const q = hypot(x - cx, z - cz) - r
      if (q < d) {
        d = q
        px = cx
        pz = cz
      }
    }
    return { d, px, pz }
  }

  /** Devuelve a `o` dentro del cañón, a `r` de la pared. */
  function encierra(o, r) {
    for (let k = 0; k < 2; k++) {
      const p = pared(o.x, o.z)
      if (p.d <= -r) return
      const l = hypot(p.px - o.x, p.pz - o.z) || 1
      o.x += ((p.px - o.x) / l) * (p.d + r)
      o.z += ((p.pz - o.z) / l) * (p.d + r)
    }
  }

  /** Si se puede ir en línea recta sin tocar pared. */
  function recto(x0, z0, x1, z1, r = 0.5) {
    const n = Math.ceil(hypot(x1 - x0, z1 - z0) / 1.5)
    for (let i = 1; i < n; i++) {
      if (pared(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n).d > -r) return false
    }
    return true
  }

  // Lo que hay de nodo a nodo por dentro.
  const D = nodos.map((_, i) => nodos.map((__, j) => (i === j ? 0 : Infinity)))
  for (const [i, j] of aristas) {
    D[i][j] = D[j][i] = hypot(nodos[i][0] - nodos[j][0], nodos[i][1] - nodos[j][1])
  }
  nodos.forEach((_, k) => nodos.forEach((__, i) => nodos.forEach((___, j) => {
    D[i][j] = min(D[i][j], D[i][k] + D[k][j])
  })))

  /** Hacia dónde andar para llegar de `a` a `b`: a `b` mismo si se ve, o al nodo que mejor lleva. */
  function rumbo(a, b) {
    if (recto(a.x, a.z, b.x, b.z, 1.2)) return [b.x, b.z]
    let fin = 0
    let m = Infinity
    nodos.forEach(([x, z], i) => {
      const q = hypot(x - b.x, z - b.z)
      if (q < m && recto(x, z, b.x, b.z, 0.1)) {
        m = q
        fin = i
      }
    })
    // Primero, sin rozar las esquinas: con un paso pegado a la pared se quedaba uno enganchado.
    for (const margen of [1.2, 0.1]) {
      let mejor = null
      m = Infinity
      nodos.forEach(([x, z], i) => {
        const q = hypot(x - a.x, z - a.z)
        if (q < 1.5 && i !== fin) return
        const c = q + D[i][fin]
        if (c < m && recto(a.x, a.z, x, z, margen)) {
          m = c
          mejor = [x, z]
        }
      })
      if (mejor) return mejor
    }
    const p = pared(a.x, a.z)
    return [p.px, p.pz]
  }

  // El camino de vuelta, del nido a la salida, nodo a nodo.
  const camino = [plan.nido]
  while (camino.at(-1) !== 0) {
    const i = camino.at(-1)
    const [a, b] = aristas.find(([p, q]) => {
      const j = p === i ? q : q === i ? p : null
      return j != null && D[i][0] - D[j][0] > D[i][j] - 0.001
    })
    camino.push(a === i ? b : a)
  }
  const emboscadas = [...new Set(Array.from({ length: plan.emboscadas }, (_, i) => (
    camino[1 + floor(((i + 0.5) * (camino.length - 2)) / plan.emboscadas)])))]

  // Por dónde se llega al nido: la horda sale por los otros tres lados, y el gigante duerme detrás.
  const llegada = atan2(nodos[camino[1]][1] - nido[1], nodos[camino[1]][0] - nido[0])
  const alNido = (g, q) => [nido[0] + cos(llegada + g) * q, nido[1] + sin(llegada + g) * q]

  const pesos = plan.grupos.reduce((n, g) => n + (g.peso ?? 0), 0)
  return {
    salas: plan.salas.map((q) => ({ i: q.i, cuello: q.cuello, veta: desde(q.i, ...q.veta), pista: desde(q.i, ...q.pista) })),
    nodos,
    aristas,
    lado,
    salida: nodos[0],
    nido,
    desvio: plan.desvio == null ? null : nodos[plan.desvio],
    camino,
    vuelta: D[plan.nido][0],
    tuneles: plan.tuneles.map(([i, dx, dz]) => desde(i, dx, dz)),
    grupos: plan.grupos.map(({ i, dx, dz, r, peso, n, gordos, sala }) => {
      const [x, z] = desde(i, dx, dz)
      const todos = n ?? Math.round((DORMIDOS * peso) / pesos)
      return { x, z, r, sala, n: todos, gordos: gordos ?? Math.round(todos * 0.25) }
    }),
    grietas: [PI, PI / 2, -PI / 2].map((g) => alNido(g, nido[2] - 2.5)),
    guardian: alNido(PI + 0.45 * lado, nido[2] * 0.55),
    emboscadas,
    enEmboscada: Math.round(EN_EMBOSCADA / plan.emboscadas),
    pared,
    encierra,
    recto,
    rumbo,
  }
}
