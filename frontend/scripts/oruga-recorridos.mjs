/**
 * Los recorridos de la oruga con la simulación de verdad y el jugador simulado (`ia.js`), para
 * `tests_pilones.py`. Por la entrada, los casos (lo que manda `conquista/empezar/`, sin autómatas);
 * por la salida, lo visto en cada uno: cómo ha acabado y si el mapa encaja en el campo.
 */
import { readFileSync } from 'node:fs'
import { crearIA } from '../src/game/oruga/ia.js'
import { crearConquista } from '../src/game/oruga/simulacion.js'

const PASO = 1 / 30
const AUTOMATAS = ['raso', 'cryo', 'rodillo'].map((chasis, i) => ({
  id: i + 1, chasis, nombre: chasis, nivel: 1, vida: 100, recarga: 8, velocidad: 8,
}))

/** Lo que no encaja del mapa: el camino y lo que hay que alcanzar, dentro del campo y sin peñascos. */
function estorbos({ M, canon, en, total, recambios, madrigueras }) {
  const mal = []
  for (let s = 0; s <= total; s += 0.5) {
    const p = en(s)
    // Junto a la muralla manda ella.
    if (p.x > M.muralla + 8 && canon.pared(p.x, p.z).d > -2.5) mal.push(['camino', p.x, p.z])
  }
  for (const o of [...recambios, ...madrigueras]) {
    if (canon.pared(o.x, o.z).d > -2 || !canon.llega(M.salida[0], M.salida[1], o.x, o.z)) mal.push(['sitio', o.x, o.z])
  }
  if (canon.pared(...M.salida).d > -1.1) mal.push(['salida', ...M.salida])
  return mal
}

const salida = JSON.parse(readFileSync(0, 'utf8')).map((caso) => {
  const J = crearConquista({ ...caso, automatas: AUTOMATAS })
  const ia = crearIA(J, { semilla: caso.semilla })
  const encaja = estorbos(J)
  let planta = null
  while (!J.S.fin && J.S.t < caso.dificultad.duracion_maxima) {
    ia(PASO)
    J.paso(PASO)
    if (J.S.fase === 'asedio') planta ??= J.S.t
    J.sucesos.length = 0
  }
  return {
    // El lado del espejo: hacia qué z sale.
    lado: Math.sign(J.M.salida[1]),
    ruta: J.M.ruta, estorbos: encaja, largo: J.total / J.G.anda, planta,
    fin: J.S.fin, causa: J.S.causa, t: J.S.t, oruga: J.oruga.hp / J.oruga.max,
    torres: J.torres.filter((t) => t.encendida).length,
  }
})
console.log(JSON.stringify(salida))
