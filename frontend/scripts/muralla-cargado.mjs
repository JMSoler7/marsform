/**
 * Comprueba el bicho cargado de «La muralla avanza» (#990) sin pintar nada:
 *
 *   node frontend/scripts/muralla-cargado.mjs
 *
 * - aparece a intervalos que no son fijos, y sin tirador no aparece;
 * - cruza por donde se ve, lejos de las máquinas, y las piedras y el muro no lo paran;
 * - ni los cañones ni las habilidades le quitan vida, y no cuenta en `restan`;
 * - abatirlo a tiros sube el muro el trozo previsto, y los tramos que cierre sueltan su oleada;
 * - si escapa, el muro no cambia;
 * - el último hueco sigue pidiendo un disparo, y con él cruzando se puede ganar.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { juegaPaso } from './muralla-ia.mjs'

const catalogo = JSON.parse(await readFile(
  new URL('../../backend/src/marsform/catalogo/muralla.json', import.meta.url)))
const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const { crearPartida, CARGADO } = await vite.ssrLoadModule('/src/game/muralla/simulacion.js')
const { campo, seVe } = await vite.ssrLoadModule('/src/game/muralla/geometria.js')

const DT = 1 / 30
const arma = catalogo.tirador
const automatas = catalogo.automatas.map((a, i) => ({ ...a, id: i + 1, nombre: a.key }))

function monta({ semilla = 1, alturas = [0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], horda = 0, tirador = arma,
  escuadra = automatas.slice(0, 2) } = {}) {
  return crearPartida({
    semilla, alturas, automatas: escuadra, tirador,
    dificultad: {
      anillo: 2, horda, gigantes: 0, tope: 40, vida_bichos: 1, velocidad_bichos: 1,
      duracion_maxima: 100000,
    },
  })
}

const sucesos = []
function paso(J) {
  J.paso(DT)
  sucesos.length = 0
  sucesos.push(...J.sucesos.splice(0))
}

/** Avanza hasta que asoma el siguiente. */
function espera(J) {
  for (let t = 0; t < 90 && !J.cargado; t += DT) paso(J)
  assert.ok(J.cargado, 'no aparece')
  return J.cargado
}

/** Dispara sin que se caliente el arma hasta que no quede cargado. Devuelve si ha caído. */
function abate(J) {
  let caido = false
  for (let t = 0; t < 20 && J.cargado; t += DT) {
    const [x, z] = J.aparente(J.cargado)
    Object.assign(J.mando, { tiro: { x, z }, fuego: true })
    J.tirador.calor = 0
    paso(J)
    caido ||= sucesos.some((e) => e.tipo === 'cargadocae')
  }
  J.mando.fuego = false
  return caido
}

const alturas = (J) => J.segs.map((s) => s.h)
const metros = (J) => J.segs.reduce((a, s) => a + s.h * s.len, 0)
const LARGO = monta().segs.reduce((a, s) => a + s.len, 0)

// Intervalos: no son fijos, ni en una partida ni entre partidas. Y al escapar, el muro no cambia.
const huecos = []
const primeros = new Set()
const J = monta()
const antes = alturas(J)
let seFue = 0
for (let i = 0; i < 8; i++) {
  const c = espera(J)
  if (!i) primeros.add(J.S.t.toFixed(1))
  else huecos.push(J.S.t - seFue)
  assert.equal(J.restan, 0, 'cuenta en `restan`')
  assert.ok(!J.bugs.includes(c), 'está entre los bichos de la horda')
  while (J.cargado) paso(J)
  seFue = J.S.t
}
assert.deepEqual(alturas(J), antes, 'al escapar cambia el muro')
assert.ok(huecos.every((h) => h >= CARGADO.cada[0] - DT && h <= CARGADO.cada[1] + DT), `intervalos: ${huecos}`)
assert.ok(Math.max(...huecos) - Math.min(...huecos) > 3, `intervalos fijos: ${huecos}`)
for (let semilla = 2; semilla <= 6; semilla++) {
  const K = monta({ semilla })
  espera(K)
  primeros.add(K.S.t.toFixed(1))
}
assert.ok(primeros.size > 4, 'el primero sale siempre a la vez')

// Sin tirador no aparece.
const sin = monta({ tirador: null })
for (let t = 0; t < 120; t += DT) {
  paso(sin)
  assert.equal(sin.cargado, null, 'aparece sin tirador')
}

// Cruza por donde se ve en cualquier proporción de escritorio, un buen rato, y lejos de las máquinas.
for (const aspecto of [1.33, 1.6, 1.9, 2.4, 3.5]) {
  const vista = campo(aspecto)
  for (let semilla = 1; semilla <= 20; semilla++) {
    const K = monta({ semilla, escuadra: automatas.slice(0, 4) })
    K.encuadra(aspecto)
    const c = espera(K)
    assert.ok(!seVe(vista, c.x, c.z), `asoma de golpe a la vista (${aspecto})`)
    let visto = 0
    let junto = Infinity
    while (K.cargado) {
      if (seVe(vista, K.cargado.x, K.cargado.z)) {
        visto += DT
        junto = Math.min(junto, ...K.bots.map((b) => Math.hypot(b.x - K.cargado.x, b.z - K.cargado.z)))
      }
      assert.ok(K.cargado.x > -12, 'se mete en la colonia')
      paso(K)
    }
    assert.ok(visto > 3, `casi no se ve: ${visto} s (${aspecto}, semilla ${semilla})`)
    assert.ok(junto > 6, `pasa pegado a una máquina: ${junto} (semilla ${semilla})`)
  }
}

// Las máquinas no le apuntan y sus habilidades no le hacen nada, aunque las tenga encima.
const M = monta({ escuadra: automatas })
const c = espera(M)
let tiros = 0
while (M.cargado) {
  M.bots.forEach((b) => {
    if (b.dormida) return
    Object.assign(b, { x: c.x - 2, z: c.z, tx: c.x - 2, tz: c.z, c: 0, stun: 0 })
    Object.assign(M.mando, { x: c.x, z: c.z })
    M.habilidad(b)
  })
  paso(M)
  tiros += sucesos.filter((e) => e.tipo === 'disparo').length
}
assert.equal(c.hp, c.hp0, 'las máquinas le quitan vida')
assert.equal(tiros, 0, 'los cañones le disparan')

// A tiros: el muro sube el trozo previsto, y el siguiente vuelve a salir.
const A = monta()
espera(A)
const previo = metros(A)
assert.ok(abate(A), 'no hay quien lo abata')
assert.ok(Math.abs(metros(A) - previo - CARGADO.premio * LARGO) < 1e-6,
  `sube ${metros(A) - previo} en vez de ${CARGADO.premio * LARGO}`)
espera(A)

// El tramo que cierra el premio suelta su oleada.
const O = monta({ alturas: [0.99, 0.95, 0.2, 0.2, 0.2, 0.2, 0.2], horda: 200 })
O.S.next = Infinity
espera(O)
const restan = O.restan
let oleadas = 0
for (let t = 0; t < 20 && O.cargado; t += DT) {
  const [x, z] = O.aparente(O.cargado)
  Object.assign(O.mando, { tiro: { x, z }, fuego: true })
  O.tirador.calor = 0
  // Sin horda cerca que se lleve las balas.
  O.bugs.length = 0
  paso(O)
  oleadas += sucesos.filter((e) => e.tipo === 'oleada').length
}
assert.ok(O.segs[1].lock, 'el premio no cierra el tramo')
assert.equal(oleadas, 1, 'el tramo cerrado no suelta su oleada')
assert.equal(O.restan, restan, 'altera `restan`')

// Con casi todo levantado y horda por matar, el premio no cierra la celda.
const F = monta({ alturas: [1, 1, 1, 0.95, 1, 1, 1], horda: 200 })
F.S.next = Infinity
espera(F)
assert.ok(abate(F), 'no hay quien lo abata')
assert.ok(!F.S.end && F.segs[3].h > 0.95 && F.segs[3].h < 1, 'el premio acaba la partida con horda viva')

// Escapado o no, se gana igual: la IA, que no le apunta, con el tirador.
let cruces = 0
for (let semilla = 1; semilla <= 4; semilla++) {
  const G = monta({ semilla, horda: 240, escuadra: automatas.slice(0, 3) })
  for (let t = 0; t < 600 && !G.S.end; t += DT) {
    for (const b of G.bots) b.hp = b.max
    juegaPaso(G)
    paso(G)
    cruces += sucesos.filter((e) => e.tipo === 'cargado').length
  }
  assert.equal(G.S.ganada, true, `no se gana (semilla ${semilla})`)
  assert.equal(G.restan, 0, 'gana con horda viva')
}
assert.ok(cruces > 0, 'en las partidas no ha cruzado ninguno')

await vite.close()
console.log('✓ el bicho cargado')
