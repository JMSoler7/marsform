/**
 * Un jugador torpe para medir «La muralla avanza» (#580), junto a la IA de `muralla-ia.mjs`: lleva
 * un solo autómata cada vez (los demás se quedan quietos donde estaban), tarda alrededor de
 * 1 s en decidir y deja pasar la mitad de las habilidades.
 *
 * Se llama en cada paso, como `juegaPaso`. Cada decisión es una sola cosa: usar una habilidad o
 * mandar un autómata. No usa azar, para que la misma semilla dé la misma partida.
 */

// Lo que tarda en decidir, en segundos de partida: de media, 1.
const PAUSAS = [0.8, 1.2, 1]

const distancia = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

/** Hacia dónde apuntaría la habilidad de `b`, o `null` si ahora no viene a cuento. */
function blanco(J, b) {
  const caido = J.bots.some((o) => o.down)
  let cerca = null
  let d = 1e9
  for (const e of J.bugs) {
    if (e.dead || e.fly) continue
    const n = distancia(e, b)
    if (n < d) {
      d = n
      cerca = e
    }
  }
  if (b.habilidad === 'atraer') {
    return J.segs.some((o) => !o.lock && Math.hypot(o.mx - b.x, o.mz - b.z) < 4) ? b : null
  }
  if (!cerca) return null
  if (b.habilidad === 'canonazo') return d < 15 ? cerca : null
  if (b.habilidad === 'congelar') return d < 11 ? cerca : null
  if (b.habilidad === 'embestir') return d < 7 && !caido ? cerca : null
  if (b.habilidad === 'barrera' && d < 13) {
    const q = Math.hypot(cerca.x, cerca.z) || 1
    return { x: cerca.x - (cerca.x / q) * 1.5, z: cerca.z - (cerca.z / q) * 1.5 }
  }
  return b.habilidad === 'senuelo' && d < 6 ? cerca : null
}

/** Usa la primera habilidad que venga a cuento, una sí y otra no. `true` si la ha usado. */
function habilidad(J, estado) {
  for (const b of J.bots) {
    if (b.down || b.stun > 0 || b.c > 0 || !b.habilidad || J.S.t < (estado.dejada[b.i] ?? 0)) continue
    const donde = blanco(J, b)
    if (!donde) continue
    estado.ocasiones++
    // La que deja pasar no vuelve a verla hasta que habría recargado.
    if (estado.ocasiones % 2 === 0) {
      estado.dejada[b.i] = J.S.t + b.cd
      continue
    }
    const antes = { x: J.mando.x, z: J.mando.z }
    Object.assign(J.mando, { x: donde.x, z: donde.z })
    J.habilidad(b)
    Object.assign(J.mando, antes)
    return true
  }
  return false
}

/** Manda un autómata: a reparar al caído o, si le falta faena, al tramo más avanzado. */
function manda(J, estado) {
  const vivos = J.bots.filter((b) => !b.down && !b.dormida)
  const caido = J.bots.find((b) => b.down)
  if (caido && vivos.length) {
    const ayudante = vivos.slice().sort((a, c) => distancia(a, caido) - distancia(c, caido))[0]
    if (Math.hypot(ayudante.tx - caido.x, ayudante.tz - caido.z) > 2) {
      ayudante.encargo = null
      ayudante.tx = caido.x + 1
      ayudante.tz = caido.z
      return
    }
  }
  // Sin faena: su tramo está cerrado, o un golpe o su propia embestida lo han sacado de allí, o se
  // ha quedado quieto sin llegar a construir.
  const parado = (o) => !o.encargo || o.encargo.lock
    || (!o.wk && !o.stun && Math.hypot(o.tx - o.x, o.tz - o.z) < 0.3)
    || Math.hypot(o.tx - o.encargo.mx, o.tz - o.encargo.mz) > o.encargo.len / 2 + 2
  const b = vivos.find(parado)
  if (!b) return
  const abiertos = J.segs.filter((s) => !s.lock)
  const libres = abiertos.filter((s) => !vivos.some((o) => o !== b && o.encargo === s))
  const nota = (s) => s.h * 8 - Math.hypot(b.x - s.mx, b.z - s.mz) * 0.3
  const s = (libres.length ? libres : abiertos).slice().sort((a, c) => nota(c) - nota(a))[0]
  if (!s) return
  b.encargo = s
  // Por dentro del tramo; si ya hay otro, a un lado.
  const q = Math.hypot(s.mx, s.mz) || 1
  const turno = vivos.filter((o) => o !== b && o.encargo === s).length
  const lado = Math.max(-s.len / 2, Math.min(s.len / 2, [0, 2.2, -2.2, 4.4][turno] ?? 0))
  b.tx = s.mx - (s.mx / q) * 1.3 + s.dx * lado
  b.tz = s.mz - (s.mz / q) * 1.3 + s.dz * lado
}

export function juegaTorpe(J) {
  J.torpe ??= { siguiente: PAUSAS[0], decisiones: 0, ocasiones: 0, dejada: {} }
  const estado = J.torpe
  if (J.S.t < estado.siguiente) return
  estado.decisiones++
  estado.siguiente = J.S.t + PAUSAS[estado.decisiones % PAUSAS.length]
  if (!habilidad(J, estado)) manda(J, estado)
}
