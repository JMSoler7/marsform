/** Un jugador simulado, para saber si la incursión se puede ganar (`scripts/incursion-ia.mjs`). */
import { lanzaSolo } from './papeles.js'
import { azar as azarDe } from '../muralla/geometria.js'

/** `torpe` (0 a 1): apunta peor, reacciona tarde y no usa bien la habilidad ni el impulso. */
export function crearIA(J, { torpe = 0, semilla = 1 } = {}) {
  const azar = azarDe(semilla)
  let ex = 0
  let ez = 0
  let re = 0
  let enfria = false
  return (dt) => {
    const { yo, S, mando, canon } = J
    re -= dt
    const vivos = J.bichos.filter((b) => !b.dormido)
    let cerca = null
    let q = 24
    let n = 0
    for (const b of J.bichos) {
      const d = Math.hypot(b.x - yo.x, b.z - yo.z)
      if (!b.dormido && d < 7) n++
      if ((!b.dormido || d < 13) && d < q) {
        q = d
        cerca = b
      }
    }
    if (re <= 0) {
      re = 0.15 + torpe * 0.35
      const k = 0.3 + torpe * 1.6
      ex = (azar() - 0.5) * k * 2
      ez = (azar() - 0.5) * k * 2
    }
    const tunel = [...J.tuneles, ...(S.alerta ? [J.coraza] : [])].find((t) => !t.sellado
      && Math.hypot(t.x - yo.x, t.z - yo.z) < 21 && canon.recto(yo.x, yo.z, t.x, t.z, 0))
    const meta = S.fase === 'huida' ? [canon.puerta[0] - 1, canon.puerta[1]] : canon.nido
    const [gx, gz] = canon.rumbo(yo, { x: meta[0], z: meta[1] })
    let mx = gx - yo.x
    let mz = gz - yo.z
    const l = Math.hypot(mx, mz) || 1
    mx /= l
    mz /= l
    const prisa = S.fase === 'huida'
    const alNido = Math.hypot(yo.x - canon.nido[0], yo.z - canon.nido[1])
    if (S.fase === 'carga' && alNido < 4) mx = mz = 0
    // Con la coraza entera se le dispara desde fuera, sin meterse en medio.
    if (S.fase === 'ida' && !J.coraza.sellado && alNido < 12 && alNido > 5
      && canon.recto(yo.x, yo.z, canon.nido[0], canon.nido[1], 0)) mx = mz = 0
    // Tras un recodo no hay a qué pararse a disparar: se sigue andando.
    if (!prisa && cerca && q < 12 && canon.recto(yo.x, yo.z, cerca.x, cerca.z, 0)) {
      // Con bichos encima recula; con ellos a tiro, se para.
      const k = q < 6 ? -0.9 : 0
      if (S.fase !== 'carga') {
        mx = ((cerca.x - yo.x) / q) * k
        mz = ((cerca.z - yo.z) / q) * k
      }
    } else if (!prisa && tunel && vivos.length < 25) {
      mx *= 0.15
      mz *= 0.15
    }
    mando.x = mx
    mando.z = mz
    // A la coraza se le tira aunque haya bichos lejos: si no, no cae nunca.
    const t = cerca && q < (tunel?.nido ? 9 : 20) ? cerca : tunel
    enfria = yo.calor > 0.85 ? true : yo.calor < 0.35 ? false : enfria
    mando.fuego = !!t && !enfria
    if (t) {
      mando.ax = t.x + ex
      mando.az = t.z + ez
    }
    if (tunel && yo.canon <= 0 && n < 4) {
      mando.ax = tunel.x
      mando.az = tunel.z
      mando.canon = true
    } else if (n >= 4 + torpe * 3) mando.canon = true
    if (yo.salto <= 0 && (prisa || n > 6) && azar() > torpe * 0.97) mando.salto = true
    lanzaSolo(J)
  }
}
