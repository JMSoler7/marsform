/**
 * Las piedras de una celda, a partir de la semilla. Las usan las reglas (`simulacion.js`) y el
 * dibujo (`escena.js`): la que se ve es la que choca. `r` es el radio con el que choca; las
 * piedrecitas, con `r` a cero, son solo adorno.
 */
import { azar, cerca, mapa, tramos } from './geometria'

const { hypot, min } = Math

/** Desde este radio una piedra para a bichos y autómatas. */
const GRANDE = 0.8
/**
 * Lo que dejan libre las que chocan, alrededor del muro y entre ellas: por ahí cabe hasta el
 * gigante, y no hay rincones en los que atascarse.
 */
const PASO = 5
const ENTRE = 4.2
// La `x` de la muralla de la colonia.
const COLONIA = -12

export function piedras(semilla) {
  const S0 = azar(semilla ^ 0x5eed)
  const sr = (a, b) => a + S0() * (b - a)
  const anillo = tramos()
  // Los peñascos del mapa, con `alto`.
  const lista = (mapa?.rocas ?? []).map((o, k) => ({ i: 1000 + k, s: o.r, o: k, sy: 1, sz: 1, giro: [0, 0, 0], ...o }))
  const propias = lista.slice()
  for (let i = 0; i < 95; i++) {
    const x = sr(-10, 50)
    const z = sr(-34, 20)
    if (hypot((x - 1) / 17, z / 14) < 1) continue
    if (propias.some((q) => hypot(q.x - x, q.z - z) < q.r + 1)) continue
    const s = sr(0.25, 1.5) * (S0() < 0.12 ? 2 : 1)
    const o = S0() * 99
    const sy = sr(0.6, 1)
    const sz = sr(0.8, 1.4)
    const giro = [S0(), S0() * 6, S0()]
    // El ancho de la malla, de media entre los dos ejes del suelo.
    const radio = s * (1.2 + sz) * 0.45
    const r = radio >= GRANDE ? radio : 0
    // Ni junto a la línea de la colonia: la horda viene de todo alrededor y se quedaría encajada.
    if (r && (x - r < COLONIA + PASO
      || min(...anillo.map((t) => cerca(t, x, z)[2])) < r + PASO
      || lista.some((q) => q.r && hypot(q.x - x, q.z - z) < q.r + r + ENTRE))) continue
    lista.push({ i, x, z, s, o, sy, sz, giro, r })
  }
  return lista
}
