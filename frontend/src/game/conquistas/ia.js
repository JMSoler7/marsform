/**
 * PROTOTIPO. Jugadores simulados. `torpe`, de 0 a 1. Con `prisas` solo va a encender lo siguiente (o
 * se queda junto a la oruga) sin volver a defender: si gana así, es que el sitio no aprieta.
 */
import { azar as azarDe } from '../muralla/geometria.js'

export function crearIA(J, { torpe = 0.3, semilla = 1, prisas = false, sola = false } = {}) {
  const azar = azarDe(semilla)
  let ex = 0; let ez = 0; let re = 0; let enfria = false; let piensa = 0; let plan = null
  const lejos = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
  const junto = (p) => J.modo.muros.some((m) => m.de.includes(p) && m.de.some((o) => o !== p && !o.down)) ? 1 : 0
  function decide() {
    const { yo, S, modo } = J
    if (!prisas && !(S.encendiendo?.carga > 0.4)) {
      const m = J.escolta.filter((o) => o.down && lejos(o, yo) < 30).sort((a, b) => lejos(a, yo) - lejos(b, yo))[0]
      if (m && J.bichos.filter((b) => !b.dormido && lejos(b, m) < 5).length < 9 - torpe * 4) return m
    }
    if (modo.pilones) {
      const on = modo.pilones.filter((p) => !p.down)
      const off = modo.pilones.filter((p) => p.down).sort((a, b) => lejos(a, yo) - lejos(b, yo) - (b.carga - a.carga) * 20 - (junto(a) - junto(b)) * 14)
      if (!prisas) {
        const mal = on.filter((p) => p.hp < p.max * (off.length ? 0.4 : 0.75) && p.calma < 2).sort((a, b) => a.hp - b.hp)[0]
        if (mal && !(S.encendiendo && S.encendiendo.carga > 0.6)) return mal
        if (S.jefe && !S.jefe.dead) return S.jefe
      }
      return off[0] ?? on.slice().sort((a, b) => a.hp - b.hp)[0]
    }
    const o = modo.oruga
    if (!prisas && S.fase === 'viaje' && o.hp < o.max * 0.7) {
      const r = modo.recambios.filter((x) => x.hay && lejos(x, o) < 26).sort((a, b) => lejos(a, yo) - lejos(b, yo))[0]
      if (r) return r
    }
    return { x: o.x + (S.fase === 'viaje' ? -6 : 5), z: o.z + (S.fase === 'viaje' ? 0 : Math.sin(S.t * 0.5) * 4), oruga: true }
  }
  return (dt) => {
    const { yo, S, mando, canon, modo } = J
    if (modo.descarga && S.descarga <= 0 && modo.oruga.muerden > 3 + torpe * 4 && azar() < dt * (2 - torpe * 1.4)) modo.descarga()
    re -= dt
    piensa -= dt
    if (piensa <= 0 || !plan) { piensa = 0.2 + torpe * 0.9; plan = decide() }
    let cerca = null; let q = 26; let n = 0
    for (const b of J.bichos) {
      if (b.dormido) continue
      const d = lejos(b, yo)
      if (d < 7) n++
      // Primero, el que muerde lo que hay que guardar.
      const v = d - (b.va && lejos(b, b.va) < 5 && !prisas ? 5 : 0)
      if (v < q && d < 24 && canon.ve(yo.x, yo.z, b.x, b.z, 0)) { q = v; cerca = b }
    }
    if (re <= 0) { re = 0.15 + torpe * 0.35; const k = 0.3 + torpe * 1.6; ex = (azar() - 0.5) * k * 2; ez = (azar() - 0.5) * k * 2 }
    const meta = plan
    const [gx, gz] = canon.rumbo(yo, meta)
    let mx = gx - yo.x; let mz = gz - yo.z; const l = Math.hypot(mx, mz) || 1
    mx /= l; mz /= l
    const d = lejos(meta, yo)
    if (d < (meta === S.jefe ? 11 : meta.oruga ? 2 : 3)) mx = mz = 0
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
      if ((juntos >= 3 + torpe * 2 || t.coraza || t.k === 2) && lejos(t, yo) < 19 && azar() < dt * (6 - torpe * 4)) mando.canon = true
    }
    if (yo.salto <= 0 && (n > 5 || (pega?.k === 2 && pega.wind > 0 && pd < 7)) && azar() > torpe * 0.97) mando.salto = true
    // Los que te siguen: de guardia en los encendidos, primero los más tocados.
    if (!prisas && !sola && modo.pilones && azar() < dt * 0.7) {
      const on = modo.pilones.filter((p) => !p.down && !p.nido.cerrado).sort((a, b) => a.hp - b.hp)
      J.escolta.forEach((_, i) => { if (i < 2 && on[i]) { const p = on[i]; J.manda(p.x + 2.2, p.z + 1.5, i) } else if (J.ordenes[i]) J.manda(undefined, undefined, i) })
    }
  }
}
