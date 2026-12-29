/**
 * Los cañones de la incursión, sin pintar: cientos de semillas. En cada una hay camino hasta el nido
 * y de vuelta por el que cabe el gigante, nada lo tapa ni nace dentro de la pared, y el jugador
 * simulado termina cada forma. Lo llama `tests_incursion.py`.
 */
import assert from 'node:assert/strict'
import { crearIA } from '../src/game/incursion/ia.js'
import { creaCanon, FORMAS } from '../src/game/incursion/mapa.js'
import { CASTAS, crearIncursion } from '../src/game/incursion/simulacion.js'

const SEMILLAS = 400
const NIVELES = [1, 4, 10]
const PASO = 0.75
// Lo que ocupan la boca de un túnel y un autómata.
const TUNEL = 1.9
const AUTOMATA = 1.1

/** Si se llega andando de `a` a `b` por donde `libre` deja. */
function hayCamino(C, a, b, libre) {
  const clave = (i, j) => `${i},${j}`
  const meta = [Math.round(b[0] / PASO), Math.round(b[1] / PASO)]
  const cola = [[Math.round(a[0] / PASO), Math.round(a[1] / PASO)]]
  const vistas = new Set([clave(...cola[0])])
  // La más prometedora primero: basta con saber si se llega.
  const lejos = ([i, j]) => Math.hypot(i - meta[0], j - meta[1])
  while (cola.length) {
    let m = 0
    for (let n = 1; n < cola.length; n++) if (lejos(cola[n]) < lejos(cola[m])) m = n
    const [i, j] = cola.splice(m, 1)[0]
    if (lejos([i, j]) <= 2) return true
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const v = [i + di, j + dj]
      if (vistas.has(clave(...v))) continue
      vistas.add(clave(...v))
      if (libre(v[0] * PASO, v[1] * PASO)) cola.push(v)
    }
  }
  return false
}

const gigante = CASTAS[2].r
const formas = {}
const distintos = new Set()
const largos = {}
for (let semilla = 1; semilla <= SEMILLAS; semilla++) {
  for (const nivel of NIVELES) {
    const C = creaCanon(semilla * 7919, { nivel })
    const donde = `semilla ${semilla}, nivel ${nivel}, ${C.forma}`
    const dentro = (x, z, margen, que) => assert.ok(C.pared(x, z).d <= -margen, `${que}: ${donde}`)
    assert.ok(hayCamino(C, C.salida, C.nido, (x, z) => C.pared(x, z).d <= -gigante),
      `no cabe el gigante hasta el nido: ${donde}`)
    const tuneles = C.tuneles.slice(0, 6)
    assert.equal(tuneles.length, 6, donde)
    assert.ok(hayCamino(C, C.salida, C.nido, (x, z) => C.pared(x, z).d <= -AUTOMATA
      && tuneles.every(([tx, tz]) => Math.hypot(tx - x, tz - z) >= TUNEL + AUTOMATA)),
    `un túnel tapa el paso: ${donde}`)
    for (const [x, z] of tuneles) dentro(x, z, 1.5, 'un túnel en la pared')
    for (const g of C.grupos) dentro(g.x, g.z, 1, 'un grupo en la pared')
    for (const [x, z] of C.grietas) dentro(x, z, 1.5, 'una grieta en la pared')
    dentro(...C.guardian, gigante, 'el gigante en la pared')
    assert.ok(C.desvio, donde)
    assert.ok(hayCamino(C, C.salida, C.desvio, (x, z) => C.pared(x, z).d <= -AUTOMATA), donde)
    // Los que duermen no esperan en la puerta.
    for (const g of C.grupos) assert.ok(Math.hypot(g.x, g.z) - g.r > 8, `dormidos en la salida: ${donde}`)
    formas[C.forma] = (formas[C.forma] ?? 0) + 1
    distintos.add(JSON.stringify([C.nodos, nivel]))
    largos[nivel] = (largos[nivel] ?? 0) + C.vuelta / SEMILLAS
    // El mismo nido, el mismo cañón.
    assert.deepEqual(creaCanon(semilla * 7919, { nivel }).tuneles, C.tuneles)
  }
}
assert.deepEqual(Object.keys(formas).sort(), [...FORMAS].sort())
assert.equal(distintos.size, SEMILLAS * NIVELES.length, 'dos nidos con el mismo cañón')
assert.ok(largos[1] < largos[4] && largos[4] < largos[10], 'con el nivel se alarga')

const automata = (chasis, id) => ({
  id, chasis, nombre: chasis, nivel: 1, vida: 100, recarga: chasis === 'raso' ? 5 : 7, velocidad: 8,
})
const acabadas = {}
for (const forma of FORMAS) {
  let ganada = false
  for (let semilla = 1, probadas = 0; !ganada && probadas < 8; semilla++) {
    if (creaCanon(semilla * 7919).forma !== forma) continue
    probadas++
    const J = crearIncursion({
      semilla: semilla * 7919, nivel: 1, tuneles: 3, sellados: [],
      automatas: ['raso', 'zumbador', 'raso'].map(automata),
    })
    const ia = crearIA(J, { semilla })
    while (!J.S.fin && J.S.t < 420) {
      ia(1 / 30)
      J.paso(1 / 30)
      J.sucesos.length = 0
    }
    assert.ok(J.S.fin, `atascada: ${forma}, semilla ${semilla}`)
    ganada = J.S.fin === 'ganas'
    if (ganada) acabadas[forma] = Math.round(J.S.t)
  }
  assert.ok(ganada, `el jugador simulado no termina la forma «${forma}»`)
}
console.log(JSON.stringify({ formas, largos, acabadas }))
