/**
 * Comprueba las bombonas de «La muralla avanza» (#992), sin pintar nada:
 *
 *   node frontend/scripts/muralla-bombonas.mjs
 *
 * - en cada celda salen dos o tres, en sitios distintos, fuera del muro y de la colonia, sin pisar
 *   piedras y a la vista en cualquier proporción de escritorio;
 * - una bala las revienta, mata a los bichos de alrededor y levanta muro;
 * - dañan a una máquina cercana y no a una lejana, y no estallan dos veces;
 * - ni las máquinas ni los bichos las revientan, y disparar a un bicho de al lado tampoco.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'

const catalogo = JSON.parse(await readFile(
  new URL('../../backend/src/marsform/catalogo/muralla.json', import.meta.url)))
const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const carga = (m) => vite.ssrLoadModule(`/src/game/muralla/${m}.js`)
const { crearPartida, enPlano, BOMBONA } = await carga('simulacion')
const { bombonas } = await carga('bombonas')
const { piedras } = await carga('piedras')
const { angulo, campo, cerca, dentro, seVe, tramos } = await carga('geometria')

// ---------- dónde salen ----------
const SEMILLAS = 3000
const cuantas = new Set()
const sitios = new Set()
for (let k = 1; k <= SEMILLAS; k++) {
  const semilla = k * 7919
  const lista = bombonas(semilla)
  assert.ok(lista.length === 2 || lista.length === 3, `semilla ${semilla}: salen ${lista.length}`)
  assert.deepEqual(bombonas(semilla), lista, 'con la misma semilla cambian de sitio')
  cuantas.add(lista.length)
  sitios.add(JSON.stringify(lista))
  const rocas = piedras(semilla)
  lista.forEach((o, i) => {
    const donde = `semilla ${semilla}, en ${o.x.toFixed(1)}, ${o.z.toFixed(1)}`
    // El suelo se acaba por abajo en z = 15,5: más allá de 14 la bombona quedaría cortada.
    assert.ok(o.z <= 14, `${donde}: pegada al borde de abajo`)
    assert.ok(o.x > -11 && !dentro(o.x, o.z), `${donde}: dentro del muro o de la colonia`)
    assert.ok(tramos().every((s) => cerca(s, o.x, o.z)[2] >= 3), `${donde}: pisa el muro`)
    assert.ok(rocas.every((r) => Math.hypot(r.x - o.x, r.z - o.z) > r.r + 1), `${donde}: pisa una piedra`)
    assert.ok(lista.slice(i + 1).every((q) => Math.hypot(q.x - o.x, q.z - o.z) >= 12), `${donde}: junto a otra`)
    for (const aspecto of [1.25, 1.33, 1.5, 1.78, 1.9, 2.4, 3.5]) {
      assert.ok(seVe(campo(aspecto, angulo(aspecto)), o.x, o.z), `${donde}: no se ve a ${aspecto}`)
    }
  })
}
assert.deepEqual([...cuantas].sort(), [2, 3], 'siempre salen las mismas')
assert.equal(sitios.size, SEMILLAS, 'dos celdas con las mismas bombonas')

// ---------- qué hacen ----------
const DT = 1 / 30
const automatas = catalogo.automatas.map((a, i) => ({ ...a, id: i + 1, nombre: a.key }))
const arma = { ...catalogo.tirador }

function monta({ tirador = arma, cuales = automatas.slice(0, 2) } = {}) {
  const J = crearPartida({
    semilla: 7919, alturas: [0, 0, 0, 0, 0, 0, 0], automatas: cuales, tirador,
    dificultad: {
      anillo: 1, horda: 0, gigantes: 0, tope: 100, vida_bichos: 1, velocidad_bichos: 1,
      duracion_maxima: 100000,
    },
  })
  return J
}

/** Apunta al cuerpo de la bombona `o`, a la altura `y`. */
function apunta(J, o, y = 1) {
  const [x, z] = enPlano(o.x, y, o.z)
  J.mando.tiro = { x, z }
}

/** Avanza un paso con los bichos y las máquinas quietos; devuelve los estallidos. */
function paso(J) {
  J.S.end = 0
  for (const b of J.bugs) b.stun = 1
  for (const b of J.bots) b.stun = 1
  J.paso(DT)
  const estallan = J.sucesos.filter((e) => e.tipo === 'bombona')
  J.sucesos.length = 0
  return estallan.length
}

// Una bala la revienta, apuntando a cualquier altura de su cuerpo.
for (const y of [0.2, 1, BOMBONA.alto]) {
  const J = monta()
  apunta(J, J.bombonas[0], y)
  J.mando.pulso = true
  assert.equal(paso(J), 1, `una bala a la altura ${y} no la revienta`)
  assert.deepEqual(J.bombonas.map((o) => o.estallada), J.bombonas.map((_, i) => i === 0),
    'estalla la que no es')
}

{
  const J = monta()
  const [o] = J.bombonas
  const [cercana, lejana] = J.bots
  Object.assign(cercana, { x: o.x - 3, z: o.z, tx: o.x - 3, tz: o.z })
  Object.assign(lejana, { x: o.x - 11, z: o.z, tx: o.x - 11, tz: o.z })
  const alrededor = [[1.5, 0], [-1.5, 1], [0, 3], [0, -4], [4, 2]].map(
    ([dx, dz], i) => J.bicho(i % 2, o.x + dx, o.z + dz))
  const fuera = J.bicho(0, o.x + BOMBONA.radio + 3, o.z)
  apunta(J, o)
  J.mando.pulso = true
  assert.equal(paso(J), 1)
  assert.ok(alrededor.every((b) => b.dead), 'quedan bichos vivos alrededor')
  assert.ok(!fuera.dead && fuera.hp === fuera.hp0, 'llega demasiado lejos')
  assert.ok(J.prog() > 0, 'lo que mata no levanta muro')
  assert.ok(cercana.hp < cercana.max, 'no daña a la máquina cercana')
  assert.equal(lejana.hp, lejana.max, 'daña a la máquina lejana')

  // Otra ráfaga al mismo sitio no hace nada.
  const vida = cercana.hp
  J.mando.fuego = true
  let otra = 0
  for (let t = 0; t < 1; t += DT) otra += paso(J)
  assert.equal(otra, 0, 'estalla dos veces')
  assert.ok(cercana.hp >= vida, 'vuelve a dañar')
}

// Disparando a un bicho de al lado, no estalla.
for (const [dx, dz] of [[1.8, 0], [-1.8, 0], [0, 2.5], [0, -2.5]]) {
  const J = monta()
  const [o] = J.bombonas
  const b = J.bicho(1, o.x + dx, o.z + dz)
  b.hp = b.hp0 = 1e6
  const [x, z] = enPlano(b.x, b.d.s * 1.1, b.z)
  Object.assign(J.mando, { tiro: { x, z }, fuego: true })
  let estallan = 0
  for (let t = 0; t < 4; t += DT) estallan += paso(J)
  assert.equal(estallan, 0, `disparar a un bicho a ${dx}, ${dz} la revienta`)
  assert.ok(b.hp < b.hp0, 'la bala no llega al bicho')
}

// Sin disparar del tirador no estallan: ni las máquinas, ni sus habilidades, ni los bichos.
for (const tirador of [arma, null]) {
  const J = monta({ tirador, cuales: automatas })
  const [o] = J.bombonas
  J.bots.forEach((b, i) => Object.assign(b, { x: o.x - 4, z: o.z + i - 2, tx: o.x - 4, tz: o.z + i - 2 }))
  apunta(J, o)
  let estallan = 0
  for (let t = 0; t < 10; t += DT) {
    if (!J.bugs.length) for (let i = 0; i < 6; i++) J.bicho(0, o.x + (i - 3) * 0.3, o.z)
    J.bots.forEach((b) => {
      J.mando.x = o.x
      J.mando.z = o.z
      J.habilidad(b)
    })
    J.S.end = 0
    J.paso(DT)
    estallan += J.sucesos.filter((e) => e.tipo === 'bombona').length
    J.sucesos.length = 0
  }
  assert.equal(estallan, 0, 'estalla sin que dispare el tirador')
}

await vite.close()
console.log(`✓ bombonas: ${SEMILLAS} celdas y sus estallidos`)
