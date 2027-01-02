/** Un jugador simulado, para las pruebas (`scripts/pilones.mjs`). `torpe`, de 0 a 1. */
import { lanzaSolo } from '../incursion/papeles.js'
import { azar as azarDe } from '../muralla/geometria.js'

export function crearIA(J, { torpe = 0.3, semilla = 1 } = {}) {
  const azar = azarDe(semilla)
  let ex = 0; let ez = 0; let re = 0; let enfria = false; let piensa = 0; let plan = null
  const lejos = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
  const junto = (p) => J.muros.some((m) => m.de.includes(p) && m.de.some((o) => o !== p && !o.down)) ? 1 : 0
  function decide() {
    const { yo, S } = J
    if (!(S.encendiendo?.carga > 0.4)) {
      const m = J.escolta.filter((o) => o.down && lejos(o, yo) < 30).sort((a, b) => lejos(a, yo) - lejos(b, yo))[0]
      if (m && J.bichos.filter((b) => lejos(b, m) < 5).length < 9 - torpe * 4) return m
    }
    const on = J.pilones.filter((p) => !p.down)
    const off = J.pilones.filter((p) => p.down).sort((a, b) => lejos(a, yo) - lejos(b, yo) - (b.carga - a.carga) * 20 - (junto(a) - junto(b)) * 14)
    const mal = on.filter((p) => p.hp < p.max * (off.length ? 0.4 : 0.75) && p.calma < 2).sort((a, b) => a.hp - b.hp)[0]
    if (mal && !(S.encendiendo && S.encendiendo.carga > 0.6)) return mal
    return off[0] ?? on.slice().sort((a, b) => a.hp - b.hp)[0]
  }
  /** Con la reina fuera: a media distancia, fuera del ácido y de lado si embiste. */
  function contraLaReina(dt) {
    const { yo, mando, S, canon } = J
    const r = S.reina
    const d = lejos(r, yo)
    let mx = 0; let mz = 0
    const ux = (yo.x - r.x) / (d || 1); const uz = (yo.z - r.z) / (d || 1)
    if (d < 11) { mx = ux - uz * 0.6; mz = uz + ux * 0.6 } else if (d > 18) { mx = -ux; mz = -uz }
    // Con algo detrás, la embestida se estrella: se arrima a la pared o a la roca más cercana.
    const p = canon.pared(yo.x, yo.z)
    if (p.d < -5 && d >= 11) {
      const l = Math.hypot(p.px - yo.x, p.pz - yo.z) || 1
      mx += (p.px - yo.x) / l; mz += (p.pz - yo.z) / l
    }
    const charco = [...J.escupitajos.filter((e) => e.dura), ...J.charcos]
      .find((e) => Math.hypot(e.x - yo.x, e.z - yo.z) < e.r + 0.4)
    if (charco && azar() > torpe * 0.5) {
      const l = Math.hypot(yo.x - charco.x, yo.z - charco.z) || 1
      mx = (yo.x - charco.x) / l; mz = (yo.z - charco.z) / l
      if (yo.salto <= 0 && charco.t < 0.4) mando.salto = true
    }
    // Embiste: con el rumbo ya fijado, de lado y con el impulso.
    if ((S.amago && S.amago.t < 0.45) || r.carga > 0) {
      mx = -uz; mz = ux
      if (yo.salto <= 0 && d < 12 && azar() > torpe) mando.salto = true
    }
    // Acorralado, tira hacia la guarida.
    if (p.d > -1.5) { mx += (J.nido.x - yo.x) * 0.15; mz += (J.nido.z - yo.z) * 0.15 }
    const l = Math.max(1, Math.hypot(mx, mz))
    mando.x = mx / l; mando.z = mz / l
    let t = r
    for (const b of J.bichos) if (!b.dead && !b.reina && lejos(b, yo) < 6) t = b
    enfria = yo.calor > 0.85 ? true : yo.calor < 0.35 ? false : enfria
    mando.fuego = !enfria
    mando.ax = t.x + ex; mando.az = t.z + ez
    if (yo.canon <= 0 && d < 22 && (S.aturdida > 0 || azar() < torpe * 0.3) && azar() < dt * (6 - torpe * 4)) { mando.ax = r.x; mando.az = r.z; mando.canon = true }
    re -= dt
    if (re <= 0) { re = 0.15 + torpe * 0.35; const k = 0.3 + torpe * 1.6; ex = (azar() - 0.5) * k * 2; ez = (azar() - 0.5) * k * 2 }
  }
  return (dt) => {
    const { yo, mando, canon } = J
    if (J.S.reina && !J.S.reina.dead) {
      contraLaReina(dt)
      return
    }
    re -= dt
    piensa -= dt
    if (piensa <= 0 || !plan) { piensa = 0.2 + torpe * 0.9; plan = decide() }
    let cerca = null; let q = 26; let n = 0
    for (const b of J.bichos) {
      const d = lejos(b, yo)
      if (d < 7) n++
      // Primero, el que muerde lo que hay que guardar.
      const v = d - (b.va && lejos(b, b.va) < 5 ? 5 : 0)
      if (v < q && d < 24 && canon.recto(yo.x, yo.z, b.x, b.z, 0)) { q = v; cerca = b }
    }
    if (re <= 0) { re = 0.15 + torpe * 0.35; const k = 0.3 + torpe * 1.6; ex = (azar() - 0.5) * k * 2; ez = (azar() - 0.5) * k * 2 }
    const meta = plan
    const [gx, gz] = canon.rumbo(yo, meta)
    let mx = gx - yo.x; let mz = gz - yo.z; const l = Math.hypot(mx, mz) || 1
    mx /= l; mz /= l
    const d = lejos(meta, yo)
    if (d < 3) mx = mz = 0
    let pega = null
    for (const b of J.bichos) if ((!pega || lejos(b, yo) < lejos(pega, yo))) pega = b
    const pd = pega ? lejos(pega, yo) : 99
    if (pd < 3.6) {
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
      const juntos = J.bichos.reduce((a, b) => a + (lejos(b, t) < 4.5), 0)
      if ((juntos >= 3 + torpe * 2 || t.coraza) && lejos(t, yo) < 19 && azar() < dt * (6 - torpe * 4)) mando.canon = true
    }
    if (yo.salto <= 0 && n > 5 && azar() > torpe * 0.97) mando.salto = true
    // Los que te siguen: de guardia en los encendidos, primero los más tocados.
    if (azar() < dt * 0.7) {
      const on = J.pilones.filter((p) => !p.down).sort((a, b) => a.hp - b.hp)
      J.escolta.forEach((_, i) => { if (i < 2 && on[i]) { const p = on[i]; J.manda(p.x + 2.2, p.z + 1.5, i) } else if (J.ordenes[i]) J.manda(undefined, undefined, i) })
    }
    lanzaSolo(J)
  }
}
