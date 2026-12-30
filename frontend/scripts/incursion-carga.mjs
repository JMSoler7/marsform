/**
 * Los segundos que enseña la carga (#733): llegan a 0 justo al empezar la huida, también en la
 * primera incursión, y fuera de la zona no bajan. Lo pasa `tests_incursion.py`.
 */
import assert from 'node:assert/strict'
import { CARGA, crearIncursion } from '../src/game/incursion/simulacion.js'

const PASO = 1 / 60

for (const primera of [true, false]) {
  const J = crearIncursion({
    semilla: 3, nivel: 1, tuneles: 3, sellados: [], primera,
    automatas: [{ id: 1, chasis: 'raso', nombre: 'raso', nivel: 1, vida: 100, recarga: 5, velocidad: 8 }],
  })
  const [nx, nz] = J.canon.nido
  const dura = primera ? 9 : CARGA.pone
  let puestas = 0
  let dentro = 0
  /** Un paso con el Trípode a `lejos` del nido, y sin que lo maten. */
  const paso = (lejos) => {
    Object.assign(J.yo, { x: nx - lejos, z: nz, hp: J.yo.max })
    J.paso(PASO)
    puestas += J.sucesos.filter((e) => e.tipo === 'puesta').length
    J.sucesos.length = 0
  }
  assert.equal(J.faltan, dura)
  // Con la coraza entera no hay dónde poner la carga, por mucho que se esté encima.
  for (let i = 0; i < 60; i++) paso(CARGA.cerca - 0.2)
  assert.equal(J.S.alerta, true)
  assert.equal(J.S.fase, 'ida')
  assert.equal(J.S.carga, 0)
  Object.assign(J.coraza, { hp: 0, sellado: true })
  for (let i = 0; i < 60 * 3; i++) paso(CARGA.cerca - 0.2)
  assert.equal(J.S.fase, 'carga')
  assert.equal(J.S.fuera, false)
  const antes = J.faltan
  assert.equal(antes, dura - 3)
  for (let i = 0; i < 60 * 20; i++) paso(CARGA.cerca + 0.2)
  assert.equal(J.S.fuera, true)
  assert.equal(J.faltan, antes, 'fuera de la zona los segundos no bajan')
  assert.equal(J.S.fase, 'carga')
  while (J.S.fase === 'carga') {
    assert.ok(J.faltan > 0, 'a 0 antes de la huida')
    paso(0)
    assert.ok(++dentro < 60 * dura, 'la carga no acaba')
  }
  assert.equal(J.S.fase, 'huida')
  assert.equal(J.faltan, 0, 'al empezar la huida, 0')
  assert.equal(puestas, 1)
}
console.log('Bien.')
