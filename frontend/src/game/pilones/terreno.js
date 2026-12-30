/**
 * El terreno de la conquista a pie, hecho de claros (discos) con peñascos: por dónde se anda, qué
 * para las balas y cómo se llega de un sitio a otro. Los muros de luz solo paran a los bichos; los
 * macizos (la muralla de la oruga), a todos y a las balas.
 */
const { hypot, min, max, ceil, round } = Math
const LADO = 1.5

export function creaTerreno({ claros, penas = [] }) {
  const xs = claros.flatMap(([x, , r]) => [x - r, x + r])
  const zs = claros.flatMap(([, z, r]) => [z - r, z + r])
  function de(x, z) {
    let d = Infinity
    let px = 0
    let pz = 0
    for (const [cx, cz, r] of claros) {
      const l = hypot(x - cx, z - cz) - r
      if (l < d) { d = l; px = cx; pz = cz }
    }
    return { d, px, pz }
  }
  function conPenas(x, z, o) {
    for (const [cx, cz, r] of penas) {
      const l = hypot(x - cx, z - cz) || 0.01
      if (r - l <= o.d) continue
      o.d = r - l
      o.px = cx + ((x - cx) / l) * 40
      o.pz = cz + ((z - cz) / l) * 40
    }
    return o
  }
  // Los muros macizos, `[ax, az, bx, bz, ancho]`.
  let macizo = []
  const pared = (x, z) => {
    const o = conPenas(x, z, de(x, z))
    for (const [ax, az, bx, bz, ancho] of macizo) {
      const dx = bx - ax
      const dz = bz - az
      const t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
      const px = ax + dx * t
      const pz = az + dz * t
      const l = hypot(x - px, z - pz) || 0.01
      if (ancho - l <= o.d) continue
      o.d = ancho - l
      o.px = px + ((x - px) / l) * 40
      o.pz = pz + ((z - pz) / l) * 40
    }
    return o
  }
  function encierra(o, r) {
    for (let k = 0; k < 3; k++) {
      const p = pared(o.x, o.z)
      if (p.d <= -r) return
      const l = hypot(p.px - o.x, p.pz - o.z)
      if (l < 0.05) return
      const v = min(l, p.d + r)
      o.x += ((p.px - o.x) / l) * v
      o.z += ((p.pz - o.z) / l) * v
    }
  }
  const linea = (f) => (x0, z0, x1, z1, r = 0.5) => {
    const n = ceil(hypot(x1 - x0, z1 - z0) / 0.9)
    for (let i = 1; i < n; i++) if (f(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n).d > -r) return false
    return true
  }
  const recto = linea(pared)

  // Los muros que hay en pie: solo paran a los bichos.
  let muros = []
  const giro = (ax, az, bx, bz, cx, cz) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax)
  const cruza = (x0, z0, x1, z1) => muros.find(([ax, az, bx, bz]) => (
    giro(ax, az, bx, bz, x0, z0) * giro(ax, az, bx, bz, x1, z1) < 0
    && giro(x0, z0, x1, z1, ax, az) * giro(x0, z0, x1, z1, bx, bz) < 0))

  // Los caminos: distancias a cada destino en una rejilla.
  const X0 = min(...xs) - 3
  const Z0 = min(...zs) - 3
  const NX = ceil((max(...xs) + 3 - X0) / LADO)
  const NZ = ceil((max(...zs) + 3 - Z0) / LADO)
  let campos = new Map()
  const punto = (c) => [X0 + (c % NX) * LADO, Z0 + ((c / NX) | 0) * LADO]
  const casilla = (x, z) => max(0, min(NZ - 1, round((z - Z0) / LADO))) * NX + max(0, min(NX - 1, round((x - X0) / LADO)))
  const libre = new Uint8Array(NX * NZ)
  function rehace() {
    for (let c = 0; c < NX * NZ; c++) libre[c] = pared(...punto(c)).d < -0.55 ? 1 : 0
    campos.clear()
  }
  rehace()
  function campo(x, z, bicho) {
    let c0 = casilla(x, z)
    if (!libre[c0]) {
      let q = Infinity
      for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
        const c = c0 + j * NX + i
        if (libre[c] && i * i + j * j < q) { q = i * i + j * j; x = c }
      }
      if (q < Infinity) c0 = x
    }
    const clave = c0 * 2 + (bicho ? 1 : 0)
    let d = campos.get(clave)
    if (d) return d
    if (campos.size > 160) campos = new Map()
    d = new Float32Array(NX * NZ).fill(Infinity)
    d[c0] = 0
    let cola = [c0]
    while (cola.length) {
      const otra = []
      for (const c of cola) {
        const [px, pz] = punto(c)
        const cx = c % NX
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          if ((!i && !j) || cx + i < 0 || cx + i >= NX) continue
          const o = c + j * NX + i
          const v = d[c] + (i && j ? 1.41 : 1)
          if (!libre[o] || d[o] <= v + 0.01) continue
          if (bicho && muros.length && cruza(px, pz, px + i * LADO, pz + j * LADO)) continue
          d[o] = v
          otra.push(o)
        }
      }
      cola = otra
    }
    campos.set(clave, d)
    return d
  }
  /** Hacia dónde andar para llegar de `a` a `b`. Los bichos (`a.d`) rodean además los muros. */
  function rumbo(a, b) {
    const bicho = !!a.d
    if (recto(a.x, a.z, b.x, b.z, 0.6) && !(bicho && cruza(a.x, a.z, b.x, b.z))) return [b.x, b.z]
    const d = campo(b.x, b.z, bicho)
    let c = casilla(a.x, a.z)
    let mejor = [b.x, b.z]
    for (let paso = 0; paso < 7; paso++) {
      let baja = c
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (d[c + j * NX + i] < d[baja]) baja = c + j * NX + i
      if (baja === c) break
      c = baja
      const p = punto(c)
      if (paso && (!recto(a.x, a.z, p[0], p[1], 0.5) || (bicho && cruza(a.x, a.z, p[0], p[1])))) break
      mejor = p
    }
    return mejor
  }
  return {
    claros, penas, xs, zs, pared, encierra, recto, rumbo, cruza,
    llega: (x, z, tx, tz) => campo(tx, tz, true)[casilla(x, z)] < Infinity,
    base: de,
    amuralla(lista) { muros = lista; campos.clear() },
    maciza(lista) { macizo = lista; rehace() },
  }
}
