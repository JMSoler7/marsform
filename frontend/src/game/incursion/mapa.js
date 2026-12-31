/**
 * El cañón de una incursión: salas y pasos, y cómo se anda por él. Sale de la semilla de la zona: el
 * mismo nido tiene siempre el mismo cañón, con los túneles en el mismo sitio, que es lo que deja
 * guardar cuáles están sellados. Hay cuatro formas (`FORMAS`), y con el nivel se alargan un poco.
 */
import { azar } from '../muralla/geometria.js'

const { abs, hypot, min, max, sin, cos, atan2, floor, PI } = Math

export const FORMAS = ['pasillo', 'salas', 'horquilla', 'anillo']
// Los que duermen en un cañón entero, antes de contar el nivel y la escolta.
const DORMIDOS = 150
const EN_EMBOSCADA = 60
// El nivel a partir del cual el cañón ya no se alarga más.
const NIVEL_LARGO = 7
// Lo que hay como poco de un túnel a una emboscada y a una grieta: con lo que se desperdigan al
// salir, nada asoma a menos de 7 de un túnel.
export const LEJOS = { emboscada: 12, grieta: 10 }
// El cañón, más ancho que el plano y algo más largo: hay sitio para rodear, y ellos ocupan más.
const ANCHO = 1.32
// La muralla de la que se sale y a la que se vuelve: cierra el cañón por detrás de la salida.
// `x`, respecto a la salida; `hueco`, medio vano de la puerta.
export const PUERTA = { x: -7.6, hueco: 3.4, alto: 5.2 }
const LARGO = 1.14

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

/** Un pasillo largo en zigzag, con huecos a los lados donde esperan. */
function pasillo(R, k) {
  const P = plano(R)
  const n = 8 + Math.round(2 * k)
  const eje = [0]
  let x = 0
  let s = P.signo()
  const anchos = [2 + floor(R() * 2), 5 + floor(R() * 2)]
  for (let i = 1; i <= n; i++) {
    x += P.entre(11.5, 13.5)
    s = -s
    eje.push(P.nodo(x, s * P.entre(2, 7), anchos.includes(i) ? P.entre(7.5, 9) : P.entre(4.8, 6),
      eje[i - 1]))
  }
  P.nido = P.nodo(x + 19, P.entre(-4, 4), 14, eje[n])
  // Tres huecos, cada uno hacia fuera del zigzag; en uno, más hondo, está el recambio.
  const huecos = [2, 4, 6].map((i) => eje[i + floor(R() * 2)])
  const bueno = floor(R() * 3)
  huecos.forEach((i, h) => {
    const [hx, hz] = P.nodos[i]
    const fuera = hz < 0 ? -1 : 1
    if (h === bueno) {
      const boca = P.nodo(hx + P.entre(-2, 2), hz + fuera * 10, 4.8, i)
      P.desvio = P.nodo(hx + P.entre(-4, 4), hz + fuera * 19, 6.5, boca)
      P.duermen(P.desvio, 1.5)
    } else {
      const j = P.nodo(hx + P.entre(-3, 3), hz + fuera * P.entre(9.5, 11), 4.8, i, 0.4)
      P.duermen(j, 1.6, 0, 0, 3)
    }
  })
  for (let i = 3; i < n; i += 2) P.duermen(eje[i], 1.3)
  P.duermen(P.nido, 3, -1, 0, 9)
  // Con ocho tramos, `n - 2` es el 6: dos túneles no comparten sitio, o sellar uno no se notaría.
  for (const i of [3, n - 2, n === 8 ? 7 : 6, n, 1, 5]) P.tunel(eje[i], P.nodos[eje[i]][1] < 0 ? -PI / 2 : PI / 2)
  P.emboscadas = 6
  return P
}

/** Salas grandes en cadena, unidas por pasos cortos y estrechos. */
function salas(R, k) {
  const P = plano(R)
  const cuantas = k > 0.6 ? 4 : 3
  const salasHechas = []
  let antes = 0
  let x = 0
  let z = 0
  let s = P.signo()
  for (let i = 0; i <= cuantas; i++) {
    const ultima = i === cuantas
    s = R() < 0.8 ? -s : s
    const nz = s * P.entre(5, 13)
    const paso = 16.5 + 2 * min(k, 0.6)
    const cuello = P.nodo(x + paso, (z + nz) / 2 + P.entre(-2, 2), P.entre(4.6, 5.2))
    const ancho = P.nodos[cuello][2]
    P.une(antes, cuello, 1.4, ancho)
    x += paso * 2 + P.entre(-1, 1)
    z = nz
    antes = P.nodo(x, z, ultima ? 14.5 : P.entre(10.5, 13))
    P.une(cuello, antes, 1.4, ancho)
    salasHechas.push(antes)
  }
  P.nido = salasHechas.pop()
  // El recambio, al fondo de un recodo que sale de una sala.
  const con = salasHechas[1 + floor(R() * (salasHechas.length - 1))]
  const [cx, cz, cr] = P.nodos[con]
  const fuera = cz < 0 ? -1 : 1
  const boca = P.nodo(cx + P.entre(-2, 2), cz + fuera * (cr + 4), 4.6, con)
  P.desvio = P.nodo(cx + P.entre(-5, 5), cz + fuera * (cr + 13), 6, boca)
  P.duermen(P.desvio, 1.5)
  for (const i of salasHechas) {
    const r = P.nodos[i][2]
    const a = P.entre(0, PI * 2)
    P.duermen(i, 1.8, cos(a) * r * 0.45, sin(a) * r * 0.45, r * 0.4)
    P.duermen(i, 1.8, -cos(a) * r * 0.45, -sin(a) * r * 0.45, r * 0.4)
  }
  P.duermen(P.nido, 3, -1, 0, 9)
  const giro = P.signo() * PI / 2
  for (const [j, g] of [[0, 1], [1, -1], [2, 1], [0, -1], [2, -1], [1, 1]]) {
    P.tunel(salasHechas[j], giro * g)
  }
  P.emboscadas = 4
  return P
}

/** El cañón se parte en dos y vuelve a juntarse: un atajo estrecho y lleno, o el rodeo. */
function horquilla(R, k) {
  const P = plano(R)
  const a = P.nodo(13, P.entre(-4, 4), 5.5, 0)
  const boca = P.nodo(27 + P.entre(-2, 2), 0, 8.5, a)
  const x = P.nodos[boca][0]
  const largo = P.entre(46, 52) + 6 * k
  const atajo1 = P.nodo(x + largo * 0.33, P.entre(-6, 0), 4.6, boca, 1.5)
  const atajo2 = P.nodo(x + largo * 0.67, P.entre(-6, 0), 4.6, atajo1, 1.5)
  const junta = P.nodo(x + largo, 0, 9, atajo2, 1.5)
  const hondo = P.entre(25, 31)
  const rodeo1 = P.nodo(x + P.entre(2, 9), hondo - P.entre(4, 8), 6, boca)
  P.desvio = P.nodo(x + largo * P.entre(0.4, 0.6), hondo, P.entre(8.5, 11), rodeo1)
  const rodeo2 = P.nodo(x + largo - P.entre(2, 9), hondo - P.entre(4, 8), 6, P.desvio)
  P.une(rodeo2, junta)
  const cola = [junta]
  let cx = x + largo
  let s = P.signo()
  for (let i = 0; i < 1 + Math.round(k); i++) {
    cx += P.entre(13, 15)
    s = -s
    cola.push(P.nodo(cx, s * P.entre(4, 9), P.entre(5, 7), cola[i]))
  }
  P.nido = P.nodo(cx + 19, P.entre(-6, 6), 14.5, cola.at(-1))
  P.duermen(atajo1, 2.5)
  P.duermen(atajo2, 2.5)
  P.duermen(P.desvio, 1.5)
  P.duermen(junta, 1.5)
  for (const i of cola.slice(1)) P.duermen(i, 1.5)
  P.duermen(P.nido, 3, -1, 0, 9)
  P.tunel(atajo1, -PI / 2)
  P.tunel(junta, -PI / 2)
  P.tunel(P.desvio, PI / 2)
  P.tunel(atajo2, -PI / 2)
  P.tunel(boca, -PI / 2)
  P.tunel(cola[1], P.nodos[cola[1]][1] < 0 ? -PI / 2 : PI / 2)
  P.emboscadas = 4
  return P
}

/** Un anillo con el nido en el centro: la puerta está detrás, por un lado corto o por uno largo. */
function anillo(R, k) {
  const P = plano(R)
  const radio = P.entre(27, 29) + 5 * k
  const a = P.nodo(14, P.entre(-4, 4), 5.5, 0)
  const cx = 28 + radio
  const ancha = 1 + floor(R() * 7)
  // El 0 es por donde se llega; la puerta, a tres pasos por un lado y a cinco por el otro.
  const corto = P.signo()
  const vuelta = []
  for (let i = 0; i < 8; i++) {
    const g = PI + corto * i * (PI / 4)
    vuelta.push(P.nodo(cx + cos(g) * radio, sin(g) * radio,
      i === ancha ? P.entre(7, 8) : P.entre(4.8, 6), i ? vuelta[i - 1] : a, i && i <= 3 ? 1.5 : 0.8))
  }
  P.une(vuelta[7], vuelta[0])
  P.nido = P.nodo(cx, 0, 11.5)
  const puerta = vuelta[3]
  const cuello = P.nodo((P.nodos[puerta][0] + cx) / 2, P.nodos[puerta][1] / 2, 4.8, puerta, 1.5)
  P.une(cuello, P.nido, 1.5)
  const g = PI + corto * 6 * (PI / 4)
  P.desvio = P.nodo(cx + cos(g) * (radio + 13), sin(g) * (radio + 13), 6.5, vuelta[6])
  const haciaFuera = (i) => atan2(P.nodos[i][1], P.nodos[i][0] - cx)
  P.duermen(vuelta[1], 2)
  P.duermen(vuelta[2], 2.5)
  P.duermen(vuelta[3], 1.5)
  P.duermen(vuelta[5], 1.2)
  P.duermen(vuelta[7], 1.2)
  P.duermen(P.desvio, 1.5)
  P.duermen(P.nido, 3, 0, 0, 7)
  for (const i of [2, 5, 1, 7, 3, 6]) P.tunel(vuelta[i], haciaFuera(vuelta[i]))
  P.emboscadas = 4
  return P
}

// El de la primera incursión.
function corto(R) {
  const P = plano(R)
  const mueve = () => P.entre(-1.5, 1.5)
  const a = P.nodo(14 + mueve(), mueve(), 5.5, 0)
  const b = P.nodo(28 + mueve(), -5 + mueve(), 9, a)
  const c = P.nodo(41 + mueve(), 1 + mueve(), 5.5, b)
  P.nido = P.nodo(57, 2, 11.5, c)
  P.grupos = [
    { i: a, dx: 6, dz: -2, r: 3, n: 6, gordos: 0 }, { i: b, dx: 1, dz: 0, r: 6, n: 12, gordos: 2 },
    { i: P.nido, dx: -2, dz: 0, r: 7, n: 10, gordos: 2 },
  ]
  P.tuneles = [[b, 0, -6.5], [c, 0, 3.5], [P.nido, -3, 8], [a, 0, -3.5], [P.nido, 4, -7], [b, 2, 6]]
  P.emboscadas = 1
  return P
}

const PLANOS = { pasillo, salas, horquilla, anillo }

/** Qué forma le toca a un nido: la dice su semilla. */
export const formaDe = (semilla) => FORMAS[floor(azar(semilla ^ 0x5a1a)() * FORMAS.length)]

/** `tuneles`, cuántos de los del plano se abren en esta partida. */
export function creaCanon(semilla, { primera = false, nivel = 1, tuneles = 6 } = {}) {
  const R = azar(semilla)
  const lado = R() < 0.5 ? -1 : 1
  const forma = primera ? 'corta' : formaDe(semilla)
  const k = min(1, max(0, nivel - 1) / (NIVEL_LARGO - 1))
  const plan = primera ? corto(R) : PLANOS[forma](R, k)
  const nodos = plan.nodos.map(([x, z, r]) => [x * LARGO, z * lado * LARGO, r * ANCHO])
  const desde = (i, dx, dz) => [nodos[i][0] + dx * ANCHO, nodos[i][1] + dz * lado * ANCHO]
  const nido = nodos[plan.nido]
  const aristas = plan.aristas.map(([i, j, estrecho, ancho]) => [i, j, estrecho, ancho && ancho * ANCHO])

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
  const bocas = plan.tuneles.map(([i, dx, dz]) => desde(i, dx, dz))
  const libre = (x, z, q) => bocas.slice(0, tuneles).every(([tx, tz]) => hypot(tx - x, tz - z) >= q)

  // Las emboscadas, repartidas por el camino de vuelta y lejos de los túneles, para que no parezca
  // que salen de ellos. La que no cabe en su sitio se corre por el camino; si no cabe en ninguno,
  // se quita.
  const hasta = [0]
  for (let i = 1; i < camino.length; i++) hasta.push(hasta[i - 1] + D[camino[i - 1]][camino[i]])
  const largo = hasta.at(-1)
  /** El punto que está a `s` del nido, andando. */
  function enCamino(s) {
    const i = max(1, hasta.findIndex((q) => q >= s))
    const [ax, az] = nodos[camino[i - 1]]
    const [bx, bz] = nodos[camino[i]]
    const t = (s - hasta[i - 1]) / (hasta[i] - hasta[i - 1])
    return [ax + (bx - ax) * t, az + (bz - az) * t]
  }
  const puestas = []
  const quiere = [...new Set(Array.from({ length: plan.emboscadas }, (_, i) => (
    hasta[1 + floor(((i + 0.5) * (camino.length - 2)) / plan.emboscadas)])))]
  for (const s of quiere) {
    for (let q = 0; q < largo; q++) {
      const cabe = [s + q, s - q].find((o) => o >= nido[2] && o <= largo - 9
        && puestas.every((p) => abs(p - o) >= 10) && libre(...enCamino(o), LEJOS.emboscada))
      if (cabe === undefined) continue
      puestas.push(cabe)
      break
    }
  }
  const emboscadas = puestas.map(enCamino)

  // Por dónde se llega al nido: la horda sale por los otros tres lados, y el gigante duerme detrás.
  const llegada = atan2(nodos[camino[1]][1] - nido[1], nodos[camino[1]][0] - nido[0])
  const alNido = (g, q) => [nido[0] + cos(llegada + g) * q, nido[1] + sin(llegada + g) * q]

  // Las grietas, lo mismo: cada una en su lado y, si ahí hay un túnel, girada o más adentro.
  const grietas = []
  for (const lado0 of [PI, PI / 2, -PI / 2]) {
    buscar: for (let giro = 0; giro <= PI; giro += PI / 16) {
      for (const g of [lado0 + giro, lado0 - giro]) {
        for (const q of [nido[2] - 2.5, nido[2] - 5]) {
          const [x, z] = alNido(g, q)
          if (!libre(x, z, LEJOS.grieta) || grietas.some(([a, b]) => hypot(a - x, b - z) < 6)) continue
          grietas.push([x, z])
          break buscar
        }
      }
    }
  }
  // Con el nido rodeado de túneles, del nido mismo.
  if (!grietas.length) grietas.push([nido[0], nido[1]])

  const pesos = plan.grupos.reduce((n, g) => n + (g.peso ?? 0), 0)
  return {
    forma,
    nodos,
    aristas,
    lado,
    salida: nodos[0],
    // La boca de la puerta, por fuera: adonde hay que volver.
    puerta: [nodos[0][0] + PUERTA.x + 3, nodos[0][1]],
    nido,
    desvio: plan.desvio == null ? null : nodos[plan.desvio],
    camino,
    vuelta: D[plan.nido][0],
    tuneles: bocas,
    grupos: plan.grupos.map(({ i, dx, dz, r, peso, n, gordos }) => {
      const [x, z] = desde(i, dx, dz)
      const todos = n ?? Math.round((DORMIDOS * peso) / pesos)
      return { x, z, r: r * ANCHO, n: todos, gordos: gordos ?? Math.round(todos * 0.25) }
    }),
    grietas,
    guardian: alNido(PI + 0.45 * lado, nido[2] * 0.55),
    emboscadas,
    enEmboscada: Math.round(EN_EMBOSCADA / plan.emboscadas),
    pared,
    encierra,
    recto,
    rumbo,
  }
}
