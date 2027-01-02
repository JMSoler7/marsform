/** Un jugador simulado, para las pruebas (`scripts/oruga.mjs`). `torpe`, de 0 a 1. */
import { lanzaSolo } from '../incursion/papeles.js'
import { azar as azarDe } from '../muralla/geometria.js'

export function crearIA(J, { torpe = 0.3, semilla = 1 } = {}) {
  const azar = azarDe(semilla)
  let ex = 0; let ez = 0; let re = 0; let enfria = false; let piensa = 0; let plan = null
  const lejos = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
  function decide() {
    const { yo, S, oruga: o } = J
    const m = J.escolta.filter((a) => a.down && lejos(a, yo) < 30).sort((a, b) => lejos(a, yo) - lejos(b, yo))[0]
    if (m && J.bichos.filter((b) => !b.dormido && lejos(b, m) < 5).length < 9 - torpe * 4) return m
    // Los recambios encienden las torres: va a por ellos aunque la oruga esté sana.
    if (S.fase === 'viaje') {
      const r = J.recambios.filter((x) => x.hay && lejos(x, o) < 40).sort((a, b) => lejos(a, yo) - lejos(b, yo))[0]
      if (r) return r
    }
    return { x: o.x + (S.fase === 'viaje' ? -6 : 5), z: o.z + (S.fase === 'viaje' ? 0 : Math.sin(S.t * 0.5) * 4), oruga: true }
  }
  return (dt) => {
    const { yo, S, mando, canon, oruga } = J
    if (S.descarga <= 0 && oruga.muerden > 3 + torpe * 4 && azar() < dt * (2 - torpe * 1.4)) J.descarga()
    re -= dt
    piensa -= dt
    if (piensa <= 0 || !plan) { piensa = 0.2 + torpe * 0.9; plan = decide() }
    let cerca = null; let q = 26; let n = 0
    for (const b of J.bichos) {
      if (b.dormido) continue
      const d = lejos(b, yo)
      if (d < 7) n++
      // Primero, el que muerde la oruga.
      const v = d - (b.va && lejos(b, b.va) < 5 ? 5 : 0)
      if (v < q && d < 24 && canon.recto(yo.x, yo.z, b.x, b.z, 0)) { q = v; cerca = b }
    }
    if (re <= 0) { re = 0.15 + torpe * 0.35; const k = 0.3 + torpe * 1.6; ex = (azar() - 0.5) * k * 2; ez = (azar() - 0.5) * k * 2 }
    const meta = plan
    const [gx, gz] = canon.rumbo(yo, meta)
    let mx = gx - yo.x; let mz = gz - yo.z; const l = Math.hypot(mx, mz) || 1
    mx /= l; mz /= l
    const d = lejos(meta, yo)
    if (d < (meta.oruga ? 2 : 3)) mx = mz = 0
    let pega = null
    for (const b of J.bichos) if (!b.dormido && (!pega || lejos(b, yo) < lejos(pega, yo))) pega = b
    const pd = pega ? lejos(pega, yo) : 99
    if (pd < (pega?.k === 2 ? 8 : 3.6)) {
      // Se aparta girando alrededor de lo que guarda.
      const ux = (yo.x - pega.x) / (pd || 1); const uz = (yo.z - pega.z) / (pd || 1)
      const tira = d > 3.5 ? 0.6 : 0.15
      mx = ux + mx * tira - uz * 0.5; mz = uz + mz * tira + ux * 0.5
    }
    mando.x = mx; mando.z = mz
    const t = cerca
    enfria = yo.calor > 0.85 ? true : yo.calor < 0.35 ? false : enfria
    mando.fuego = !!t && !enfria
    if (t) { mando.ax = t.x + ex; mando.az = t.z + ez }
    if (t && yo.canon <= 0) {
      const juntos = J.bichos.reduce((a, b) => a + (!b.dormido && lejos(b, t) < 4.5), 0)
      if ((juntos >= 3 + torpe * 2 || t.k === 2) && lejos(t, yo) < 19 && azar() < dt * (6 - torpe * 4)) mando.canon = true
    }
    if (yo.salto <= 0 && n > 5 && azar() > torpe * 0.97) mando.salto = true
    lanzaSolo(J)
  }
}
