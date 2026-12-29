/** PROTOTIPO. Un jugador simulado: baja hasta la sala `hasta`, pica las vetas y llama a la nave. */
import { azar as azarDe } from '../game/muralla/geometria.js'

export function crearIA(J, { torpe = 0, semilla = 1, hasta = 3 } = {}) {
  const azar = azarDe(semilla)
  let ex = 0; let ez = 0; let re = 0; let enfria = false
  return (dt) => {
    const { yo, S, mando, canon } = J
    re -= dt
    let cerca = null; let q = 24; let n = 0
    for (const b of J.bichos) {
      const d = Math.hypot(b.x - yo.x, b.z - yo.z)
      if (!b.dormido && d < 7) n++
      if ((!b.dormido || d < 13) && d < q && canon.recto(yo.x, yo.z, b.x, b.z, 0)) { q = d; cerca = b }
    }
    if (re <= 0) { re = 0.15 + torpe * 0.35; const k = 0.3 + torpe * 1.6; ex = (azar() - 0.5) * k * 2; ez = (azar() - 0.5) * k * 2 }
    const tunel = J.tuneles.find((t) => !t.sellado && Math.hypot(t.x - yo.x, t.z - yo.z) < 20 && canon.recto(yo.x, yo.z, t.x, t.z, 0))
    const veta = J.vetas.find((v) => !v.vacia && v.i <= hasta)
    // Sin veta que picar, o muy tocado con algo en la bodega: se va.
    if ((!veta || (yo.hp < yo.max * 0.35 && S.monedas > 60)) && !S.nave && S.sala >= 0) mando.nave = true
    const meta = S.nave ?? veta ?? J.pistas[Math.max(0, S.honda)]
    const [gx, gz] = canon.rumbo(yo, meta)
    let mx = gx - yo.x; let mz = gz - yo.z; const l = Math.hypot(mx, mz) || 1
    mx /= l; mz /= l
    const lejos = Math.hypot(meta.x - yo.x, meta.z - yo.z)
    const prisa = S.nave && S.nave.falta <= 0
    if (lejos < 2 && !prisa) mx = mz = 0
    if (!prisa && cerca && q < 12) {
      const k = q < 5.5 ? -0.9 : 0
      if (!(lejos < 3 && q > 3)) { mx = ((cerca.x - yo.x) / q) * k; mz = ((cerca.z - yo.z) / q) * k }
    }
    mando.x = mx; mando.z = mz
    const t = cerca && q < 20 ? cerca : tunel
    enfria = yo.calor > 0.85 ? true : yo.calor < 0.35 ? false : enfria
    mando.fuego = !!t && !enfria
    if (t) { mando.ax = t.x + ex; mando.az = t.z + ez }
    if (tunel && yo.canon <= 0 && n < 4) { mando.ax = tunel.x; mando.az = tunel.z; mando.canon = true } else if (n >= 4 + torpe * 3) mando.canon = true
    if (yo.salto <= 0 && (prisa || n > 6) && azar() > torpe * 0.97) mando.salto = true
  }
}
