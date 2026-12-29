/**
 * El jugador simulado juega incursiones sin pintar, con varias semillas, niveles y escoltas:
 *
 *   npm --prefix frontend run incursion
 *
 * Comprueba que ninguna se queda atascada (todas acaban), que se pueden ganar y que no se ganan
 * solas (sin tocar nada no se gana). No mide el equilibrio.
 */
import assert from 'node:assert/strict'
import { crearIA } from '../src/game/incursion/ia.js'
import { crearIncursion } from '../src/game/incursion/simulacion.js'

const PASO = 1 / 30
const LIMITE = 420
const automata = (chasis, id) => ({
  id, chasis, nombre: chasis, nivel: 1, vida: 100, recarga: chasis === 'raso' ? 5 : 7, velocidad: 8,
})
const ESCOLTAS = {
  solo: [], nevera: ['cryo'], clasica: ['cryo', 'remachadora'], otra: ['rodillo', 'mortero'],
  zumbona: ['zumbador', 'raso'],
}
const CASOS = [
  { primera: true, nivel: 1, tuneles: 3 },
  { nivel: 1, tuneles: 3 }, { nivel: 4, tuneles: 4 }, { nivel: 10, tuneles: 6 },
]

function juega(datos, juegaIA) {
  const J = crearIncursion(datos)
  const ia = juegaIA ? crearIA(J, { semilla: datos.semilla }) : null
  while (!J.S.fin && J.S.t < LIMITE) {
    ia?.(PASO)
    J.paso(PASO)
    J.sucesos.length = 0
  }
  return J
}

let mal = 0
for (const caso of CASOS) {
  for (const [nombre, chasis] of Object.entries(ESCOLTAS)) {
    let ganadas = 0
    let segundos = 0
    const finales = {}
    const N = 10
    for (let semilla = 1; semilla <= N; semilla++) {
      const J = juega({
        ...caso, semilla: semilla * 7919, sellados: [],
        automatas: ['raso', ...chasis].map(automata),
      }, true)
      if (!J.S.fin) mal++
      finales[J.S.fin ?? 'atascada'] = (finales[J.S.fin ?? 'atascada'] ?? 0) + 1
      if (J.S.fin === 'ganas') {
        ganadas++
        segundos += J.S.t
      }
    }
    console.log(
      `${caso.primera ? 'primera' : `nivel ${caso.nivel}`}, ${nombre}: ${ganadas}/${N} ganadas`
      + (ganadas ? `, ${Math.round(segundos / ganadas)} s` : ''), JSON.stringify(finales))
    if (caso.primera) assert.ok(ganadas >= 8, 'la primera tiene que ser fácil')
  }
}
assert.equal(mal, 0, 'hay incursiones atascadas')
const quieto = juega(
  { semilla: 3, nivel: 1, tuneles: 3, sellados: [], automatas: [automata('raso', 1)] }, false)
assert.notEqual(quieto.S.fin, 'ganas', 'no se gana sola')
console.log('Bien.')
