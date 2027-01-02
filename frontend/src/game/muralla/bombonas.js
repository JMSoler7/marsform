/**
 * Las bombonas de una celda (#992), a partir de la semilla: dos o tres, fuera del muro, por donde
 * pasa la horda. No chocan con nada. Lo que hacen al estallar está en `simulacion.js`.
 */
import { azar, campo, cerca, dentro, seVe, tramos } from './geometria'
import { piedras } from './piedras'

const { floor, hypot, min } = Math

// A cuánto del muro quedan, como poco y como mucho; y entre ellas, como poco.
const DEL_MURO = [3, 7]
const ENTRE = 12
// Lo que dejan libre alrededor de cualquier piedra, también de las de adorno.
const DE_PIEDRA = 1.2
// A la vista en cualquier escritorio: la proporción que menos ve a lo ancho es 3:2 (las más
// estrechas abren el ángulo). `campo` cuenta hasta lo que asoma un gigante: por abajo, el suelo se
// acaba dos metros antes, y de ahí el margen.
const VISTA = campo(1.5)
const MARGEN = { lado: 1.5, arriba: 6, abajo: 3.8 }

export function bombonas(semilla) {
  const S0 = azar(semilla ^ 0xb0b0)
  const sr = (a, b) => a + S0() * (b - a)
  const anillo = tramos()
  const rocas = piedras(semilla)
  const cuantas = 2 + floor(S0() * 2)
  const lista = []
  for (let i = 0; i < 2000 && lista.length < cuantas; i++) {
    const x = sr(-8, 20)
    const z = sr(VISTA.zN + MARGEN.arriba, VISTA.zS - MARGEN.abajo)
    if (dentro(x, z) || !seVe(VISTA, x - MARGEN.lado, z) || !seVe(VISTA, x + MARGEN.lado, z)) continue
    const muro = min(...anillo.map((t) => cerca(t, x, z)[2]))
    if (muro < DEL_MURO[0] || muro > DEL_MURO[1]) continue
    // El radio de una piedra que no choca se calcula como en `piedras.js`.
    if (rocas.some((q) => hypot(q.x - x, q.z - z) < (q.r || q.s * (1.2 + q.sz) * 0.45) + DE_PIEDRA)) continue
    if (lista.some((o) => hypot(o.x - x, o.z - z) < ENTRE)) continue
    lista.push({ x, z })
  }
  return lista
}
