/** PROTOTIPO. Un jugador simulado, para saber si la incursión se puede ganar y cuánto dura. */
import { DESVIO, NIDO, rumbo, SALIDA } from './mapa'

/** `torpe` (0 a 1): apunta peor, reacciona tarde y no usa bien la habilidad ni el impulso. */
export function crearIA(J, { torpe = 0, desvio = false, azar = Math.random } = {}) {
  let ex = 0; let ez = 0; let re = 0; let enfria = false
  return (dt) => {
    const { yo, S, mando } = J
    re -= dt
    const vivos = J.bichos.filter((b) => !b.dead && !b.dormido)
    let cerca = null; let q = 24; let n = 0
    for (const b of J.bichos) { if (b.dead) continue; const d = Math.hypot(b.x - yo.x, b.z - yo.z); if (!b.dormido && d < 7) n++; if ((!b.dormido || d < 13) && d < q) { q = d; cerca = b } }
    if (re <= 0) { re = 0.15 + torpe * 0.35; const k = 0.3 + torpe * 1.6; ex = (azar() - 0.5) * k * 2; ez = (azar() - 0.5) * k * 2 }
    const tunel = J.tuneles.find((t) => !t.sellado && Math.hypot(t.x - yo.x, t.z - yo.z) < 16)
    const meta = S.fase === 'huida' ? SALIDA : desvio && S.recambio && yo.x > 30 ? DESVIO : NIDO
    const [gx, gz] = rumbo(yo, { x: meta[0], z: meta[1] })
    let mx = gx - yo.x; let mz = gz - yo.z; const l = Math.hypot(mx, mz) || 1
    mx /= l; mz /= l
    const prisa = S.fase === 'huida'
    if (S.fase === 'carga' && Math.hypot(yo.x - NIDO[0], yo.z - NIDO[1]) < 4) { mx = mz = 0 }
    if (!prisa && cerca && q < 12) {
      // Con bichos encima recula; con ellos a tiro, se para.
      const k = q < 6 ? -0.9 : 0
      mx = S.fase === 'carga' ? mx : ((cerca.x - yo.x) / q) * k; mz = S.fase === 'carga' ? mz : ((cerca.z - yo.z) / q) * k
    } else if (!prisa && tunel && vivos.length < 25) { mx *= 0.15; mz *= 0.15 }
    mando.x = mx; mando.z = mz
    const t = cerca && q < 20 ? cerca : tunel
    enfria = yo.calor > 0.85 ? true : yo.calor < 0.35 ? false : enfria
    mando.fuego = !!t && !enfria
    if (t) { mando.ax = t.x + ex; mando.az = t.z + ez }
    if (tunel && yo.canon <= 0 && n < 4) { mando.ax = tunel.x; mando.az = tunel.z; mando.canon = true } else if (n >= 4 + torpe * 3) mando.canon = true
    if (yo.salto <= 0 && (prisa || n > 6) && azar() > torpe * 0.97) mando.salto = true
  }
}
