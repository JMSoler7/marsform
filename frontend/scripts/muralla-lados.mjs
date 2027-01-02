/**
 * Comprueba que la horda de «La muralla avanza» carga por un lado (#991), sin pintar nada:
 *
 *   node frontend/scripts/muralla-lados.mjs
 *
 * - en cada rato, la mayoría sale por un mismo lado, sin dejar de salir algunos por los demás;
 * - el lado cambia a lo largo de la partida y los ratos no duran lo mismo;
 * - la masa que espera tiene más bichos en el lado cargado, sin saltos;
 * - salen todos los de la horda, ni uno más;
 * - el lado sale de la semilla, y no queda en uno sin huecos.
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
const { crearPartida, CARGA, LADOS } = await vite.ssrLoadModule('/src/game/muralla/simulacion.js')

const DT = 1 / 30
const HORDA = 900
const automatas = catalogo.automatas.map((a, i) => ({ ...a, id: i + 1, nombre: a.key }))
const NOMBRES = Object.keys(LADOS)

// Por qué lado espera un punto de fuera: por encima de lo que se ve, por debajo o a la derecha.
const ladoDe = (J, o) => {
  if (o.z < J.masa.vista.zN) return 'norte'
  return o.z > J.masa.vista.zS ? 'sur' : 'este'
}

function monta(semilla, alturas = [0, 0, 0, 0, 0, 0, 0]) {
  const J = crearPartida({
    semilla, alturas, automatas: automatas.slice(0, 1),
    dificultad: {
      anillo: 20, horda: HORDA, gigantes: 0, tope: 10000, vida_bichos: 1, velocidad_bichos: 1,
      duracion_maxima: 100000,
    },
  })
  Object.assign(J.bots[0], { down: true, x: -10, z: 0 })
  return J
}

/** Un paso sin autómatas ni muertes: devuelve los que han salido, que se quitan del campo. */
function paso(J) {
  // Sin autómatas en pie la partida se daría por perdida.
  J.S.end = 0
  J.paso(DT)
  J.sucesos.length = 0
  return J.bugs.splice(0)
}

const historias = []
for (let semilla = 1; semilla <= 8; semilla++) {
  const J = monta(semilla)
  const ratos = []
  // Lo más que se ha movido de un paso al siguiente uno que seguía esperando.
  let salto = 0
  let total = 0
  let antes = new Map()
  while (J.S.t < 200 && (J.horda.quedan || J.S.t < 1)) {
    const salen = paso(J)
    total += salen.length
    if (ratos.at(-1)?.lado !== J.carga) {
      ratos.push({ lado: J.carga, desde: J.S.t, norte: 0, este: 0, sur: 0, masa: null, quedaban: J.horda.quedan })
    }
    const rato = ratos.at(-1)
    // Donde estaban esperando: el primer paso ya se han movido un poco.
    for (const b of salen) rato[ladoDe(J, { z: b.oz })]++
    rato.hasta = J.S.t
    for (const o of J.masa.esperan) {
      const p = antes.get(o)
      if (p) salto = Math.max(salto, Math.hypot(o.x - p.x, o.z - p.z))
    }
    antes = new Map(J.masa.esperan.map((o) => [o, { x: o.x, z: o.z }]))
    // La masa al final del rato, con el bulto ya formado y antes de que se vacíe.
    if (J.S.t - rato.desde > 11 && J.horda.quedan > HORDA * 0.25) {
      const cuenta = { norte: 0, este: 0, sur: 0 }
      for (const o of J.masa.esperan) if (o.orden === null) cuenta[ladoDe(J, o)] += 1 / J.horda.quedan
      rato.masa = cuenta
    }
  }
  assert.equal(total, HORDA, `no salen los de la horda (semilla ${semilla})`)
  assert.equal(J.horda.total, HORDA)
  assert.ok(salto < 1.2, `la masa salta: ${salto} (semilla ${semilla})`)
  historias.push(ratos)
}

// La masa sin cargar, para comparar: la parte de cada lado antes de que se forme ningún bulto.
const Q = monta(1)
const llana = { norte: 0, este: 0, sur: 0 }
for (const o of Q.masa.esperan) llana[ladoDe(Q, o)] += 1 / HORDA

let masas = 0
for (const [i, ratos] of historias.entries()) {
  const semilla = i + 1
  assert.ok(ratos.length >= 3, `el lado casi no cambia: ${ratos.length} ratos (semilla ${semilla})`)
  // El último queda cortado cuando se vacía la masa.
  const enteros = ratos.slice(0, -1)
  const duran = enteros.map((r) => r.hasta - r.desde)
  const [a, b] = CARGA.dura
  assert.ok(duran.every((d) => d > a - 0.2 && d < b + 0.2), `ratos: ${duran}`)
  assert.ok(Math.max(...duran) - Math.min(...duran) > 2, `los ratos duran lo mismo: ${duran}`)
  for (const r of enteros) {
    // Con la masa casi vacía, los últimos salen de donde estén.
    if (r.quedaban < HORDA * 0.2) continue
    const salidos = r.norte + r.este + r.sur
    const parte = r[r.lado] / salidos
    assert.ok(parte > 0.5, `${r.lado} no es la mayoría: ${JSON.stringify(r)} (semilla ${semilla})`)
    assert.ok(parte < 0.9, `por los demás lados no viene nadie: ${JSON.stringify(r)} (semilla ${semilla})`)
    if (!r.masa) continue
    masas++
    assert.ok(r.masa[r.lado] > llana[r.lado] + 0.05,
      `la masa no abulta al ${r.lado}: ${JSON.stringify(r.masa)} frente a ${JSON.stringify(llana)}`)
  }
}
assert.ok(masas > 8, `pocas masas miradas: ${masas}`)
// De media, cada lado tiene mucha más masa cuando carga que cuando carga otro.
const miradas = historias.flat().filter((r) => r.masa)
for (const lado of NOMBRES) {
  const media = (carga) => {
    const parte = miradas.filter((r) => (r.lado === lado) === carga).map((r) => r.masa[lado])
    return parte.reduce((a, v) => a + v, 0) / parte.length
  }
  assert.ok(media(true) > media(false) + 0.2, `${lado}: cargado ${media(true)}, sin cargar ${media(false)}`)
}
const vistos = new Set(historias.flatMap((ratos) => ratos.map((r) => r.lado)))
assert.deepEqual([...vistos].sort(), [...NOMBRES].sort(), 'hay un lado por el que nunca carga')

// Sale de la semilla: la misma da los mismos lados, y no todas empiezan igual.
const lados = (semilla) => {
  const J = monta(semilla)
  const salida = []
  while (J.S.t < 60) {
    paso(J)
    salida.push(J.carga)
  }
  return salida.join()
}
assert.equal(lados(3), lados(3), 'la misma semilla da otros lados')
assert.ok(new Set(historias.map((r) => r[0].lado)).size > 1, 'todas empiezan por el mismo lado')

// Un lado cerrado no carga; y si se cierra el cargado, pasa a otro al momento.
for (const cerrado of NOMBRES) {
  const C = monta(5, [0, 1, 2, 3, 4, 5, 6].map((i) => (LADOS[cerrado].includes(i) ? 1 : 0)))
  while (C.S.t < 80) {
    paso(C)
    assert.notEqual(C.carga, cerrado, 'carga por un lado sin huecos')
  }
}
const D = monta(2)
paso(D)
const primero = D.carga
for (const i of LADOS[primero]) D.segs[i].h = 1
paso(D)
paso(D)
assert.notEqual(D.carga, primero, 'sigue cargando por un lado cerrado')

await vite.close()
console.log('✓ la horda carga por un lado')
