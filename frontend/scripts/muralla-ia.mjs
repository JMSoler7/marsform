/**
 * Una IA sencilla que juega «La muralla avanza», adaptada de
 * `docs/prototipos/la-muralla-avanza-ia.cjs` a la partida del juego: cualquier número de autómatas y
 * cualquier mezcla de chasis. Sirve para las pruebas y para medir el equilibrio. Con tirador,
 * además, dispara.
 *
 * Es una función suelta, sin dependencias, para poder mandarla tal cual a la página.
 */
export function juegaPaso(J) {
  const { segs, mando } = J
  // La máquina dormida no cuenta hasta que despierta.
  const bots = J.bots.filter((o) => !o.dormida)
  const bugs = J.bugs.filter((b) => !b.dead && !b.fly)
  const abiertos = segs.filter((s) => !s.lock).sort((a, c) => a.h - c.h)
  const caido = bots.find((o) => o.down)
  const distancia = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
  const ayudante = caido && bots.filter((o) => !o.down)
    .sort((a, c) => distancia(a, caido) - distancia(c, caido))[0]

  // El tirador: al bicho que más cerca tenga de un autómata, y suelta antes de que se bloquee.
  if (J.tirador) {
    const apuro = (e) => Math.min(...bots.filter((o) => !o.down).map((o) => distancia(e, o)))
    // Primero los escupidores que ya están en su puesto.
    const escupe = (e) => (e.tipo === 'escupidor' && !e.run ? 1 : 0)
    const blanco = J.bugs.filter((b) => !b.dead)
      .sort((a, c) => escupe(c) - escupe(a) || apuro(a) - apuro(c))[0]
    // Al que vuela se le apunta donde se ve.
    if (blanco) {
      const [x, z] = J.aparente(blanco)
      mando.tiro = { x, z }
    }
    mando.fuego = !!blanco && J.tirador.calor < 0.85
  }

  bots.forEach((b) => {
    if (b.down) return
    // Cada autómata se queda con un tramo, por dentro, hasta cerrarlo: primero el más avanzado.
    if (!b.encargo || b.encargo.lock) {
      const libres = abiertos.filter((o) => !bots.some((x) => x !== b && !x.down && x.encargo === o))
      b.encargo = (libres.length ? libres : abiertos)
        .slice().sort((a, c) => (c.h * 8 - distancia(b, { x: c.mx, z: c.mz }) * 0.3)
          - (a.h * 8 - distancia(b, { x: a.mx, z: a.mz }) * 0.3))[0]
    }
    const s = b.encargo
    if (s) {
      const q = Math.hypot(s.mx, s.mz) || 1
      // Si comparten tramo, se reparten a lo largo: en el mismo punto se empujan y nadie construye.
      const turno = bots.filter((x) => !x.down && x.encargo === s).indexOf(b)
      const lado = Math.max(-s.len / 2, Math.min(s.len / 2, [0, 2.2, -2.2, 4.4][turno] ?? 0))
      b.tx = s.mx - (s.mx / q) * 1.3 + s.dx * lado
      b.tz = s.mz - (s.mz / q) * 1.3 + s.dz * lado
    }
    if (b === ayudante) {
      b.tx = caido.x + 1
      b.tz = caido.z
    }
    if (b.c > 0 || b.stun > 0 || !b.habilidad) return
    let cerca = null
    let d = 1e9
    for (const e of bugs) {
      const n = distancia(e, b)
      if (n < d) {
        d = n
        cerca = e
      }
    }
    const usa = (x, z) => {
      const antes = { x: mando.x, z: mando.z, sel: mando.sel }
      Object.assign(mando, { x, z })
      J.habilidad(b)
      Object.assign(mando, antes)
    }
    if (b.habilidad === 'canonazo' && cerca && d < 15) usa(cerca.x, cerca.z)
    if (b.habilidad === 'congelar' && cerca && d < 11) usa(cerca.x, cerca.z)
    if (b.habilidad === 'embestir' && cerca && d < 7 && !caido) usa(cerca.x, cerca.z)
    // La barrera, por delante del bicho más cercano, en su camino hacia la colonia.
    if (b.habilidad === 'barrera' && cerca && d < 13) {
      const q = Math.hypot(cerca.x, cerca.z) || 1
      usa(cerca.x - (cerca.x / q) * 1.5, cerca.z - (cerca.z / q) * 1.5)
    }
    if (b.habilidad === 'atraer' && abiertos.some((o) => Math.hypot(o.mx - b.x, o.mz - b.z) < 4)) {
      usa(b.x, b.z)
    }
  })
}
