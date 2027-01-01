/**
 * Las mejoras del tirador en las tres batallas a pie, con sus simulaciones de verdad, para
 * `tests_pilones.py`. Por la entrada, `{ incursion, oruga, nido }` con lo que manda el servidor al
 * empezar cada una; por la salida, lo que hace tu arma en un segundo con el `tirador` que traen y
 * sin él: los disparos, el calor y, en la incursión, lo que le quita a un bicho y al gigante.
 */
import { readFileSync } from 'node:fs'
import { crearIncursion } from '../src/game/incursion/simulacion.js'
import { crearConquista as crearOruga } from '../src/game/oruga/simulacion.js'
import { crearConquista as crearNido } from '../src/game/pilones/simulacion.js'

const PASO = 1 / 60
const CREA = { incursion: crearIncursion, oruga: crearOruga, nido: crearNido }
const AUTOMATAS = [{ id: 1, chasis: 'raso', nombre: 'raso', nivel: 1, vida: 100, recarga: 8, velocidad: 8 }]

function dispara(modo, datos, casta) {
  const J = CREA[modo]({ ...datos, automatas: AUTOMATAS })
  const { x, z } = J.yo
  // Delante y tan duro que no se muere.
  const b = casta == null ? null : J.bicho(casta, x + 7, z)
  if (b) b.hp = 1e6
  Object.assign(J.mando, { fuego: true, ax: x + 7, az: z })
  let tiros = 0
  for (let t = 0; t < 1; t += PASO) {
    if (b) Object.assign(b, { x: x + 7, z })
    J.paso(PASO)
    tiros += J.sucesos.filter((s) => s.tipo === 'tiro' && s.yo).length
    J.sucesos.length = 0
  }
  return { tiros, calor: J.yo.calor, quita: b ? 1e6 - b.hp : 0 }
}

const casos = JSON.parse(readFileSync(0, 'utf8'))
const salida = {}
for (const [modo, datos] of Object.entries(casos)) {
  const { tirador, ...serie } = datos
  salida[modo] = [serie, datos].map((d) => dispara(modo, d))
  if (modo === 'incursion') {
    for (const [nombre, k] of [['bicho', 1], ['gigante', 2]]) {
      salida[nombre] = [serie, datos].map((d) => dispara(modo, d, k).quita)
    }
  }
}
console.log(JSON.stringify(salida))
