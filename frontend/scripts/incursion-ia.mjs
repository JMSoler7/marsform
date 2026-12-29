/**
 * El jugador simulado juega incursiones sin pintar, con varias semillas, niveles y escoltas:
 *
 *   npm --prefix frontend run incursion
 *
 * Comprueba que ninguna se queda atascada (todas acaban), que se pueden ganar y que no se ganan
 * solas (sin tocar nada no se gana). Y que solo se anuncian sellados de túneles, y que dos
 * cañonazos sellan uno. No mide el equilibrio.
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
  const abiertos = J.tuneles.filter((t) => !t.sellado).length
  let avisos = 0
  while (!J.S.fin && J.S.t < LIMITE) {
    ia?.(PASO)
    J.paso(PASO)
    avisos += J.sucesos.filter((e) => e.tipo === 'sellado').length
    J.sucesos.length = 0
  }
  // Sin doble disparo en la escolta: un aviso por túnel sellado, ni uno más.
  assert.equal(avisos, abiertos - J.tuneles.filter((t) => !t.sellado).length, 'avisos de sellado de más')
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
// Dos cañonazos del Trípode sin mejorar sellan un túnel entero; uno, no.
const J = crearIncursion({ semilla: 3, nivel: 1, tuneles: 3, sellados: [], automatas: [automata('raso', 1)] })
const [boca] = J.tuneles
for (const sellado of [false, true]) {
  Object.assign(J.yo, { x: boca.x, z: boca.z, hp: J.yo.max, canon: 0 })
  Object.assign(J.mando, { ax: boca.x, az: boca.z, canon: true })
  for (let i = 0; i < 30; i++) J.paso(PASO)
  assert.equal(boca.sellado, sellado, 'un túnel se sella con dos cañonazos')
}
const quieto = juega(
  { semilla: 3, nivel: 1, tuneles: 3, sellados: [], automatas: [automata('raso', 1)] }, false)
assert.notEqual(quieto.S.fin, 'ganas', 'no se gana sola')
console.log('Bien.')
