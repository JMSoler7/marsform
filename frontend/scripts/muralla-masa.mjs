/**
 * Comprueba la masa que espera en «La muralla avanza» sin pintar nada. Por la entrada llega
 * `{ casos: [{ dificultad, alturas, automatas, tirador }], aspectos }`. Cada caso se juega con la IA
 * de `muralla-ia.mjs` en un lienzo de cada proporción (ancho entre alto) y, por la salida, de cada
 * partida:
 *
 * - `salto`: lo más que ha cambiado de sitio de un paso al siguiente uno que seguía esperando, y
 *   `estreno`, uno que ha pasado de esperar a pelear;
 * - `quietos`: sitios que en tres segundos no se han movido;
 * - `a_la_vista`: veces que uno que espera cae dentro de lo que ve la cámara, y `en_la_colonia`,
 *   por el lado de la colonia;
 * - `descuadres`: pasos en que esperando + peleando + muertos no es el total;
 * - `salidos` de la masa, `total` (con los gigantes) y si la partida está `ganada`.
 *
 * Lo que ve la cámara se mira proyectando con la de three, no con las cuentas de `geometria.js`.
 *
 * Lo usan las pruebas del servidor (`tests_muralla.py`).
 */
import { text } from 'node:stream/consumers'
import { PerspectiveCamera, Vector3 } from 'three'
import { createServer } from 'vite'
import { juegaPaso } from './muralla-ia.mjs'

const { casos, aspectos } = JSON.parse(await text(process.stdin))
const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const { crearPartida } = await vite.ssrLoadModule('/src/game/muralla/simulacion.js')
const { angulo, CAMARA } = await vite.ssrLoadModule('/src/game/muralla/geometria.js')

const DT = 1 / 30
const distancia = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

function camara(aspecto) {
  const cam = new PerspectiveCamera(angulo(aspecto), aspecto, 1, 200)
  cam.position.set(...CAMARA.desde)
  cam.lookAt(...CAMARA.a)
  cam.updateMatrixWorld()
  const v = new Vector3()
  // Desde el suelo hasta lo que asoma un gigante.
  return (o) => [0, 2.5, 5].some((y) => {
    v.set(o.x, y, o.z).project(cam)
    return Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1
  })
}

function juega(caso, aspecto) {
  const J = crearPartida({ semilla: 7919, ...caso })
  J.encuadra(aspecto, angulo(aspecto))
  const seVe = camara(aspecto)
  const total = J.horda.total + caso.dificultad.gigantes
  const m = {
    aspecto, salto: 0, estreno: 0, quietos: 0, a_la_vista: 0, en_la_colonia: 0, descuadres: 0,
    salidos: 0, total,
  }
  const esperan = () => J.masa.esperan.concat(J.masa.gigantes)
  const vistos = new Set()
  let hace = new Map()
  let pasos = 0
  while (!J.S.end) {
    const antes = new Map(esperan().map((o) => [o, { x: o.x, z: o.z }]))
    juegaPaso(J)
    J.paso(DT)
    J.sucesos.length = 0
    const ahora = esperan()
    const quedan = new Set(ahora)
    for (const o of ahora) {
      m.salto = Math.max(m.salto, distancia(o, antes.get(o)))
      if (seVe(o)) m.a_la_vista++
      if (o.x < -12) m.en_la_colonia++
    }
    // Cada bicho nuevo es uno de los que han dejado de esperar: el que más cerca estaba.
    const fuera = [...antes].filter(([o]) => !quedan.has(o))
    for (const b of J.bugs) {
      if (vistos.has(b.uid)) continue
      vistos.add(b.uid)
      const i = fuera.reduce((k, [, p], j) => (distancia(b, p) < distancia(b, fuera[k][1]) ? j : k), 0)
      m.estreno = Math.max(m.estreno, fuera.length ? distancia(b, fuera[i][1]) : Infinity)
      fuera.splice(i, 1)
      m.salidos++
    }
    const pelean = J.bugs.filter((b) => !b.dead).length
    if (!J.S.end && ahora.length + pelean + J.S.muertos !== total) m.descuadres++
    if (++pasos % 90 === 0) {
      for (const o of ahora) if (hace.has(o) && distancia(o, hace.get(o)) < 0.05) m.quietos++
      hace = new Map(ahora.map((o) => [o, { x: o.x, z: o.z }]))
    }
  }
  return { ...m, ganada: J.S.ganada }
}

const salida = JSON.stringify(casos.flatMap((caso) => aspectos.map((a) => juega(caso, a))))
await vite.close()
process.stdout.write(salida)
