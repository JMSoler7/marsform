/**
 * Lo que de una celda sale de su semilla y de su anillo, sin dibujo: dónde van los cráteres, los
 * túneles y las chimeneas de «Cañones» (`canones.js`) y qué luz le toca (`luz.js`).
 *
 * Los cráteres y los túneles no chocan. Las chimeneas son piedras de las que ya paran
 * (`piedras.js`), con otra forma: no hay obstáculos nuevos.
 */
import { azar, cerca, clamp, dentro, lerp, P } from './geometria'
import { piedras } from './piedras'

const { hypot, max, min, PI, round } = Math

/** El anillo desde el que el campo es del todo el de los lejanos. */
const ULTIMO = 10
/** Lo que hay, como poco, del centro de un cráter al muro: cabe él con su reborde, y sobra. */
const LIBRE = 4.6
/** Lo que asoma el reborde por fuera del hoyo. */
export const REBORDE = 0.62

/**
 * La luz de una celda: `dia`, `noche` o `tormenta`, siempre la misma porque sale de su semilla. Más
 * o menos la mitad de día, y el resto a partes iguales. Las del primer anillo, de día: entre ellas
 * está siempre la primera que se juega. Es ambiente: no cambia nada de la partida.
 */
export function luzDe(semilla, anillo = 1) {
  if (anillo <= 1) return 'dia'
  const u = azar(semilla ^ 0x1f2e)()
  if (u < 0.5) return 'dia'
  return u < 0.75 ? 'noche' : 'tormenta'
}

/** De 0, junto a la colonia, a 1, en los anillos lejanos. */
export const lejania = (anillo) => clamp((anillo - 1) / (ULTIMO - 1))

// Los ocho lados: los siete tramos y la muralla de la colonia.
const LADOS = P.map((a, i) => {
  const b = P[(i + 1) % P.length]
  const len = hypot(b[0] - a[0], b[1] - a[1])
  return { a, len, dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len }
})
/** Lo que falta hasta el muro de la celda desde fuera; dentro, nada. */
const alMuro = (x, z) => (dentro(x, z) ? 0 : min(...LADOS.map((s) => cerca(s, x, z)[2])))

export function campo(semilla, anillo = 1) {
  const t = lejania(anillo)
  const R = azar(semilla ^ 0xca707)
  const grandes = piedras(semilla).filter((o) => o.r)

  const n = round(lerp(3, 13, t))
  const tuneles = max(1, round(n * lerp(0.35, 1, t)))
  const crateres = []
  for (let k = 0; crateres.length < n && k < 900; k++) {
    const x = 3 + R() * 24
    const z = -21 + R() * 33
    if (alMuro(x, z) < LIBRE || crateres.some((c) => hypot(x - c.x, z - c.z) < 3.6)
      || grandes.some((o) => hypot(x - o.x, z - o.z) < o.r + 2)) continue
    crateres.push({
      x, z, r: 1.3 + R() * 0.9, tunel: crateres.length < tuneles,
      // El azar de su dibujo.
      dibujo: (R() * 1e9) | 0,
    })
  }

  // Cada vez más piedras grandes se levantan en chimenea: por su índice en `piedras`, lo alta que es.
  const chimeneas = new Map()
  for (const o of grandes) {
    const toca = R() < t
    const alto = 2 + R() * 3
    if (toca) chimeneas.set(o.i, alto)
  }
  return { t, crateres, chimeneas }
}
