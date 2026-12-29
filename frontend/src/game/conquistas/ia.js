/** PROTOTIPO. Un jugador simulado para las tres conquistas a pie. `torpe`, de 0 a 1. */
import { azar as azarDe } from '../muralla/geometria.js'

export function crearIA(J, { torpe = 0.3, semilla = 1 } = {}) {
  const azar = azarDe(semilla)
  let ex = 0; let ez = 0; let re = 0; let enfria = false
  const lejos = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
  return (dt) => {
    const { yo, S, mando, canon, modo } = J
    re -= dt
    let cerca = null; let q = 24; let n = 0
    for (const b of J.bichos) {
      const d = lejos(b, yo)
      if (d < 7) n++
      if (d < q && canon.ve(yo.x, yo.z, b.x, b.z, 0)) { q = d; cerca = b }
    }
    if (re <= 0) { re = 0.15 + torpe * 0.35; const k = 0.3 + torpe * 1.6; ex = (azar() - 0.5) * k * 2; ez = (azar() - 0.5) * k * 2 }
    let meta = yo; let quieto = 2; let blanco = null
    if (modo.pilones) {
      const herido = modo.pilones.find((p) => !p.down && p.hp < p.max * 0.45)
      const libre = modo.pilones.filter((p) => p.down).sort((a, b) => lejos(a, yo) - lejos(b, yo))[0]
      meta = S.encendiendo ?? herido ?? libre ?? modo.pilones.slice().sort((a, b) => a.hp - b.hp)[0]
      // Uno se queda en cada pilón encendido.
      modo.pilones.filter((p) => !p.down).slice(0, 3).forEach((p, i) => { if (J.escolta[i] && !J.ordenes[i]) J.manda(p.x + 2.5, p.z, i) })
    } else if (modo.oruga) {
      const rota = modo.derrumbes.find((o) => o.cerca && !o.roto)
      const p = modo.en(modo.oruga.s + 1)
      meta = { x: p.x - Math.sin(p.a) * 4, z: p.z + Math.cos(p.a) * 4 }
      canon.encierra(meta, 1.5)
      if (rota) blanco = rota
    } else {
      const j = modo.jefe
      blanco = S.expuesto || modo.patas.every((p) => p.rota) ? j : modo.patas.filter((p) => !p.rota).sort((a, b) => lejos(a, yo) - lejos(b, yo))[0]
      if (S.expuesto) meta = { x: j.x + (yo.x - j.x) * 9 / (lejos(j, yo) || 1), z: j.z + (yo.z - j.z) * 9 / (lejos(j, yo) || 1) }
      else {
        // Con una roca entre medias, para que se la coma.
        const [x, z, r] = canon.penas.slice().sort((a, b) => Math.hypot(a[0] - yo.x, a[1] - yo.z) - Math.hypot(b[0] - yo.x, b[1] - yo.z))[0] ?? [0, 0, 1]
        const l = Math.hypot(x - j.x, z - j.z) || 1
        meta = { x: x + ((x - j.x) / l) * (r + 5), z: z + ((z - j.z) / l) * (r + 5) }
        canon.encierra(meta, 1.5)
      }
    }
    const [gx, gz] = canon.rumbo(yo, meta)
    let mx = gx - yo.x; let mz = gz - yo.z; const l = Math.hypot(mx, mz) || 1
    mx /= l; mz /= l
    const d = lejos(meta, yo)
    if (d < quieto) mx = mz = 0
    if (cerca && q < 4.5 && !(d < 4 && q > 2.5)) { mx = -(cerca.x - yo.x) / q; mz = -(cerca.z - yo.z) / q }
    mando.x = mx; mando.z = mz
    const t = blanco && (q > 7 || !cerca) && lejos(blanco, yo) < 24 ? blanco : cerca && q < 20 ? cerca : null
    enfria = yo.calor > 0.85 ? true : yo.calor < 0.35 ? false : enfria
    mando.fuego = !!t && !enfria
    if (t) { mando.ax = t.x + ex; mando.az = t.z + ez }
    if (n >= 4 + torpe * 3 || (t && t === blanco && lejos(t, yo) < 20)) mando.canon = true
    const j = modo.jefe
    if (yo.salto <= 0 && (n > 6 || (j && (j.estado === 'embiste' || (j.estado === 'pisa' && lejos(j, yo) < 8)))) && azar() > torpe * 0.97) {
      if (j && j.estado === 'embiste') { mando.x = -Math.sin(j.dir); mando.z = Math.cos(j.dir) } else if (j) { mando.x = (yo.x - j.x) / (lejos(j, yo) || 1); mando.z = (yo.z - j.z) / (lejos(j, yo) || 1) }
      mando.salto = true
    }
  }
}
