/**
 * El asedio de la oruga con la simulación de verdad, para `tests_pilones.py`. Por la entrada, los
 * casos (lo que manda `conquista/empezar/`, sin autómatas); por la salida, lo visto en cada uno.
 *
 * Nadie puede caer y el soldado está pegado a la oruga. Durante los primeros `QUIETOS` segundos del
 * asedio ningún bicho puede morir; después se remata a cada uno que **llega por su pie** junto a la
 * oruga: si alguno se quedase donde no puede llegar, la partida no acabaría.
 */
import { readFileSync } from 'node:fs'
import { crearConquista } from '../src/game/oruga/simulacion.js'

const PASO = 1 / 30
const QUIETOS = 20
const LIMITE = 500
const AUTOMATAS = ['raso', 'cryo', 'rodillo'].map((chasis, i) => ({
  id: i + 1, chasis, nombre: chasis, nivel: 1, vida: 100, recarga: 8, velocidad: 8,
}))

const salida = JSON.parse(readFileSync(0, 'utf8')).map((caso) => {
  const J = crearConquista({ ...caso, automatas: AUTOMATAS })
  const vidas = new Map()
  let planta = null
  let alPlantarse = null
  let muroSinMuertes = 0
  let antes = null
  let enteroConVivos = false
  while (!J.S.fin && J.S.t < LIMITE) {
    J.oruga.hp = J.oruga.max
    for (const m of [J.yo, ...J.escolta]) m.hp = m.max
    if (J.S.fase === 'asedio') {
      planta ??= J.S.t
      alPlantarse ??= { muertos: J.S.muertos, vivos: J.bichos.filter((b) => !b.dead).length }
      Object.assign(J.yo, { x: J.oruga.x + 3, z: J.oruga.z })
      const quietos = J.S.t - planta < QUIETOS
      for (const b of J.bichos) {
        if (quietos) {
          if (!vidas.has(b)) vidas.set(b, b.hp)
          b.hp = 1e9
        } else if (vidas.has(b)) {
          b.hp = vidas.get(b)
          vidas.delete(b)
        }
      }
      if (!quietos) {
        for (const b of [...J.bichos]) {
          if (Math.hypot(b.x - J.oruga.x, b.z - J.oruga.z) < 8) J.hiere(b, 1e12, 0, 0)
        }
      }
      if (quietos) muroSinMuertes = Math.max(muroSinMuertes, J.S.obra)
    }
    antes = { muertos: J.S.muertos, obra: J.S.obra }
    J.paso(PASO)
    // El muro solo sube en un paso en el que ha muerto alguien.
    if (J.S.obra > antes.obra && J.S.muertos === antes.muertos) muroSinMuertes = J.S.obra
    if (J.S.obra >= caso.dificultad.tramos && J.bichos.some((b) => !b.dead)) enteroConVivos = true
    J.sucesos.length = 0
  }
  return {
    fin: J.S.fin, obra: J.S.obra, muroSinMuertes, enteroConVivos,
    tramos: J.tramos.filter((o) => o.h >= 1).length, vivos: J.bichos.filter((b) => !b.dead).length,
    asedio: J.S.t - planta,
    // La horda: los que ya estaban, los que vienen de fuera y el gigante. Y los que han muerto.
    horda: alPlantarse.vivos + Math.round(caso.reglas.reglas.horda * caso.dificultad.ritmo) + (caso.dificultad.gigante ? 1 : 0),
    muertos: J.S.muertos - alPlantarse.muertos,
  }
})
console.log(JSON.stringify(salida))
