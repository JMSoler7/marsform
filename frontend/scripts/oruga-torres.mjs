/**
 * Las torres de la oruga con la simulación de verdad, para `tests_pilones.py`. Por la entrada, lo
 * que manda `conquista/empezar/` (sin autómatas); por la salida, qué torres han disparado en el
 * asedio (su `z`) habiendo recogido antes de cero a tres recambios.
 *
 * Nadie cae y cada torre tiene siempre un bicho delante, que no muere.
 */
import { readFileSync } from 'node:fs'
import { crearConquista } from '../src/game/oruga/simulacion.js'

const PASO = 1 / 30
const caso = JSON.parse(readFileSync(0, 'utf8'))

const salida = [0, 1, 2, 3].map((cuantos) => {
  const J = crearConquista({ ...caso, automatas: [{ id: 1, chasis: 'raso', nombre: 'raso', nivel: 1, vida: 100, recarga: 8, velocidad: 8 }] })
  const sano = () => {
    J.oruga.hp = J.oruga.max
    for (const m of [J.yo, ...J.escolta]) m.hp = m.max
  }
  for (const r of J.recambios.slice(0, cuantos)) {
    sano()
    Object.assign(J.yo, { x: r.x, z: r.z })
    J.paso(PASO)
  }
  J.oruga.s = J.total
  const disparan = new Set()
  for (let i = 0; i < 300; i++) {
    sano()
    if (J.S.fase === 'asedio') {
      const vivos = J.bichos.filter((b) => !b.dead)
      J.torres.forEach((t, k) => Object.assign(vivos[k], { x: t.x + 8, z: t.z, hp: 1e9 }))
    }
    J.paso(PASO)
    for (const e of J.sucesos) {
      if (e.tipo === 'descarga' && e.de[0] === J.M.muralla) disparan.add(e.de[2])
    }
    J.sucesos.length = 0
  }
  return [...disparan].sort((a, b) => a - b)
})
console.log(JSON.stringify(salida))
