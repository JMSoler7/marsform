/**
 * Por dónde se puede andar en «La muralla avanza»: el choque con los tramos y las piedras, y el
 * camino para rodearlos (una rejilla con las distancias a cada destino). Sin dibujo.
 *
 * `muros` son los tramos que paran (con lo que da `geometria.tramos`); `redondos`, piedras y postes,
 * `{ x, z, r }`. Cada cuerpo dice a cuánto se queda de un muro (`muro`) y cuánto ocupa junto a un
 * redondo (`bulto`).
 */
import { cerca, dentro as celda } from './geometria'

const { abs, hypot, min, max, round } = Math

const X0 = -12
const Z0 = -26
const LADO = 0.8
const NX = 61
const NZ = 66
// Las ocho casillas vecinas: primero las rectas, que valen 5; las diagonales, 7.
const SALTOS = [1, -1, NX, -NX, NX + 1, NX - 1, 1 - NX, -1 - NX]
const LEJOS = 65535

const giro = (ax, az, bx, bz, cx, cz) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax)

/** Si el paso de (x0, z0) a (x1, z1) atraviesa el tramo. */
export function cruza(s, x0, z0, x1, z1) {
  const [ax, az] = s.a
  const [bx, bz] = s.b
  return giro(ax, az, bx, bz, x0, z0) * giro(ax, az, bx, bz, x1, z1) < 0
    && giro(x0, z0, x1, z1, ax, az) * giro(x0, z0, x1, z1, bx, bz) <= 0
}

/** La distancia de un punto al paso de (x0, z0) a (x1, z1). */
function alPaso(x, z, x0, z0, x1, z1) {
  const dx = x1 - x0
  const dz = z1 - z0
  const t = max(0, min(1, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz || 1)))
  return hypot(x - x0 - dx * t, z - z0 - dz * t)
}

/**
 * Deja `b` donde puede estar tras moverse desde (`b.ox`, `b.oz`): fuera de muros y redondos y sin
 * haber atravesado ningún muro. Devuelve hacia dónde le ha empujado el choque, `[nx, nz]`, o `null`.
 */
export function choca(b, cuerpo, muros, redondos) {
  let golpe = null
  for (let vuelta = 0; vuelta < 3; vuelta++) {
    let tocado = false
    for (const s of muros) {
      const pasa = cruza(s, b.ox, b.oz, b.x, b.z)
      const n = cerca(s, b.x, b.z)
      if (!pasa && n[2] >= cuerpo.muro - 1e-6) continue
      let nx = b.x - n[0]
      let nz = b.z - n[1]
      let l = n[2]
      if (pasa || l < 1e-6) {
        // De vuelta al lado del que venía.
        const lado = giro(s.a[0], s.a[1], s.b[0], s.b[1], b.ox, b.oz) < 0 ? -1 : 1
        nx = -s.dz * lado
        nz = s.dx * lado
        l = 1
      }
      nx /= l
      nz /= l
      b.x = n[0] + nx * cuerpo.muro
      b.z = n[1] + nz * cuerpo.muro
      golpe = [nx, nz]
      tocado = true
    }
    for (const o of redondos) {
      const lim = o.r + cuerpo.bulto
      const dx = b.x - o.x
      const dz = b.z - o.z
      if (abs(dx) >= lim || abs(dz) >= lim) continue
      const l = hypot(dx, dz)
      if (l >= lim - 1e-6) continue
      const nx = l > 1e-6 ? dx / l : 1
      const nz = l > 1e-6 ? dz / l : 0
      b.x = o.x + nx * lim
      b.z = o.z + nz * lim
      golpe = [nx, nz]
      tocado = true
    }
    if (!tocado) break
  }
  if (muros.some((s) => cruza(s, b.ox, b.oz, b.x, b.z))) {
    b.x = b.ox
    b.z = b.oz
  }
  b.ox = b.x
  b.oz = b.z
  return golpe
}

// Dónde cae quien salta un tramo: a cuánto de más del muro y de sus postes.
const CAIDA = 0.4
const POSTE = 1.5

/**
 * Adónde llega quien salta el tramo `s` desde (x, z): `[tx, tz]`, al otro lado, o `null` si allí no
 * se puede caer (una piedra, un poste u otro muro por medio).
 */
export function salto(x, z, cuerpo, s, muros, redondos) {
  const lado = giro(s.a[0], s.a[1], s.b[0], s.b[1], x, z) < 0 ? -1 : 1
  const u = max(POSTE, min(s.len - POSTE, (x - s.a[0]) * s.dx + (z - s.a[1]) * s.dz))
  const l = (cuerpo.muro + CAIDA) * lado
  const tx = s.a[0] + s.dx * u + s.dz * l
  const tz = s.a[1] + s.dz * u - s.dx * l
  const vale = cruza(s, x, z, tx, tz)
    && muros.every((m) => m === s || (!cruza(m, x, z, tx, tz) && cerca(m, tx, tz)[2] >= cuerpo.muro))
    && redondos.every((o) => alPaso(o.x, o.z, x, z, tx, tz) >= o.r + cuerpo.bulto - 0.05)
  return vale ? [tx, tz] : null
}

const columna = (x) => max(0, min(NX - 1, round((x - X0) / LADO)))
const fila = (z) => max(0, min(NZ - 1, round((z - Z0) / LADO)))
const punto = (c) => [X0 + (c % NX) * LADO, Z0 + Math.floor(c / NX) * LADO]

export function crearCaminos() {
  let muros = []
  let redondos = []
  let ocupadas
  let campos
  // Lo ya calculado para cada combinación de tramos en pie: un muro a medio roer va y viene.
  const sabidos = new Map()
  const cubos = Array.from({ length: 8 }, () => new Int32Array(NX * NZ * 2))
  const hay = new Int32Array(8)

  /**
   * Lo que hay ahora; hay que llamarla cada vez que cambia qué tramos paran. `clave` dice cuáles:
   * con la misma, lo mismo.
   */
  function pon(clave, nuevosMuros, nuevosRedondos) {
    muros = nuevosMuros
    redondos = nuevosRedondos
    let v = sabidos.get(clave)
    if (!v) sabidos.set(clave, v = [new Map(), new Map()])
    ;[ocupadas, campos] = v
  }

  /** Si se puede ir en línea recta. Lo que ya se esté rozando al salir no cuenta. */
  function libre(cuerpo, x0, z0, x1, z1) {
    for (const s of muros) {
      if (cruza(s, x0, z0, x1, z1)) return false
      const lim = min(cuerpo.muro, cerca(s, x0, z0)[2]) - 0.1
      if (cerca(s, x1, z1)[2] < lim || alPaso(s.a[0], s.a[1], x0, z0, x1, z1) < lim
        || alPaso(s.b[0], s.b[1], x0, z0, x1, z1) < lim) return false
    }
    return redondos.every(
      (o) => alPaso(o.x, o.z, x0, z0, x1, z1) >= min(o.r + cuerpo.bulto, hypot(x0 - o.x, z0 - o.z)) - 0.1)
  }

  /** Marca las casillas de un rectángulo que cumplan `dentro(x, z)`. */
  function pinta(m, x0, z0, x1, z1, dentro) {
    for (let j = fila(z0); j <= fila(z1); j++) {
      for (let i = columna(x0); i <= columna(x1); i++) {
        if (dentro(X0 + i * LADO, Z0 + j * LADO)) m[j * NX + i] = 1
      }
    }
  }

  function ocupada(cuerpo) {
    let m = ocupadas.get(cuerpo)
    if (m) return m
    m = new Uint8Array(NX * NZ)
    const lim = cuerpo.muro - 0.05
    for (const s of muros) {
      pinta(m, min(s.a[0], s.b[0]) - lim, min(s.a[1], s.b[1]) - lim,
        max(s.a[0], s.b[0]) + lim, max(s.a[1], s.b[1]) + lim, (x, z) => cerca(s, x, z)[2] < lim)
    }
    for (const o of redondos) {
      const r = o.r + cuerpo.bulto
      pinta(m, o.x - r, o.z - r, o.x + r, o.z + r, (x, z) => hypot(x - o.x, z - o.z) < r)
    }
    // El borde no se pisa: así no hay que mirar si un vecino se sale.
    m.fill(1, 0, NX).fill(1, NX * (NZ - 1))
    for (let j = 0; j < NZ; j++) m[j * NX] = m[j * NX + NX - 1] = 1
    ocupadas.set(cuerpo, m)
    return m
  }

  /** Lo que se anda desde cada casilla hasta (x, z), en quintos de casilla. */
  function campo(cuerpo, x, z) {
    // Los destinos muy juntos comparten campo, salvo que un muro los separe.
    const clave = `${cuerpo.muro}:${round(x / 2.5)}:${round(z / 2.5)}:${celda(x, z)}`
    let d = campos.get(clave)
    if (d) return d
    const m = ocupada(cuerpo)
    d = new Uint16Array(NX * NZ).fill(LEJOS)
    // Cola por cubos: los pasos valen 5 o 7, así que bastan ocho dando la vuelta.
    hay.fill(0)
    let quedan = 0
    const mete = (c, v) => {
      d[c] = v
      cubos[v & 7][hay[v & 7]++] = c
      quedan++
    }
    // Se sale de las casillas libres más cercanas al destino, por su lado del muro.
    for (let r = 0; r <= 6 && !quedan; r++) {
      for (let j = fila(z) - r; j <= fila(z) + r; j++) {
        for (let i = columna(x) - r; i <= columna(x) + r; i++) {
          if (i < 0 || j < 0 || i >= NX || j >= NZ) continue
          const c = j * NX + i
          if (m[c] || d[c] !== LEJOS) continue
          const [px, pz] = punto(c)
          if (!muros.some((s) => cruza(s, x, z, px, pz))) mete(c, 0)
        }
      }
    }
    for (let v = 0; quedan; v++) {
      const cubo = cubos[v & 7]
      const n = hay[v & 7]
      hay[v & 7] = 0
      quedan -= n
      for (let k = 0; k < n; k++) {
        const c = cubo[k]
        if (d[c] !== v) continue
        for (let q = 0; q < 8; q++) {
          const o = c + SALTOS[q]
          const w = v + (q < 4 ? 5 : 7)
          if (!m[o] && d[o] > w) mete(o, w)
        }
      }
    }
    campos.set(clave, d)
    return d
  }

  /** La casilla por la que entrar en el campo desde (x, z): la suya o una de al lado. */
  function entrada(d, x, z) {
    let mejor = -1
    let coste = Infinity
    for (let r = 1; r <= 4 && mejor < 0; r++) {
      for (let j = fila(z) - r; j <= fila(z) + r; j++) {
        for (let i = columna(x) - r; i <= columna(x) + r; i++) {
          if (i < 0 || j < 0 || i >= NX || j >= NZ) continue
          const c = j * NX + i
          if (d[c] === LEJOS) continue
          const [px, pz] = punto(c)
          const v = d[c] * LADO / 5 + hypot(px - x, pz - z)
          if (v < coste && !muros.some((s) => cruza(s, x, z, px, pz))) {
            coste = v
            mejor = c
          }
        }
      }
    }
    return [mejor, coste]
  }

  /** Lo que se anda de (x, z) a (tx, tz) rodeando; `Infinity` si no se llega. */
  function distancia(cuerpo, x, z, tx, tz) {
    if (libre(cuerpo, x, z, tx, tz)) return hypot(tx - x, tz - z)
    return entrada(campo(cuerpo, tx, tz), x, z)[1]
  }

  /** El siguiente punto al que ir en línea recta camino de (tx, tz), o `null` si no se llega. */
  function siguiente(cuerpo, x, z, tx, tz) {
    const d = campo(cuerpo, tx, tz)
    let [c] = entrada(d, x, z)
    if (c < 0) return null
    let destino = punto(c)
    for (let paso = 0; paso < 14; paso++) {
      let baja = c
      for (const salto of SALTOS) {
        if (d[c + salto] < d[baja]) baja = c + salto
      }
      if (baja === c) break
      c = baja
      const p = punto(c)
      if (!libre(cuerpo, x, z, p[0], p[1])) break
      destino = p
    }
    // Si ya está encima, al siguiente aunque no se vea.
    return hypot(destino[0] - x, destino[1] - z) < 0.3 ? punto(c) : destino
  }

  return { pon, libre, distancia, siguiente }
}
