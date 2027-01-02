/**
 * Comprueba la horda de «La muralla avanza» sin pintar nada. Por la entrada llega
 * `{ casos: [{ dificultad, alturas, automatas }], semillas }`; por la salida:
 *
 * - de las partidas de la IA: lo más que se ha pasado de su número una horda (`demas`, bichos sin
 *   contar gigantes) y cuántas partidas se han mirado;
 * - cerrando los tramos de uno en uno, con los autómatas apartados: las `oleadas` (cuántos manda
 *   cada tramo), lo que ha `salido` de los que esperaban tras cada una, cuántos salen en `total`
 *   dejando pasar el tiempo, la `horda` y cuántos `quedan`;
 * - sin cerrar tramos a mano, el `paron` más largo sin que llegue nadie mientras quedan esperando, y
 *   cómo acaba: si está `ganada` y a los cuántos segundos (`acaba`).
 *
 * Lo usan las pruebas del servidor (`tests_muralla.py`).
 */
import { text } from 'node:stream/consumers'
import { createServer } from 'vite'
import { juegaPaso } from './muralla-ia.mjs'

const { casos, semillas } = JSON.parse(await text(process.stdin))
const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const { crearPartida } = await vite.ssrLoadModule('/src/game/muralla/simulacion.js')

const DT = 1 / 30
const salida = { partidas: 0, demas: -Infinity }

for (const caso of casos) {
  for (let semilla = 1; semilla <= semillas; semilla++) {
    const J = crearPartida({ semilla: semilla * 7919, ...caso })
// Aquí matan sin el arma: que cuente como haber disparado, o el último hueco no se cierra (#975).
J.S.disparado = true
    const vistos = new Set()
    while (!J.S.end) {
      juegaPaso(J)
      J.paso(DT)
      J.sucesos.length = 0
      for (const b of J.bugs) if (b.k < 2) vistos.add(b.uid)
    }
    salida.partidas++
    salida.demas = Math.max(salida.demas, vistos.size - caso.dificultad.horda)
  }
}

// A mano: sin tope de vivos que retenga a nadie y con el autómata lejos y averiado.
const [{ dificultad, automatas }] = casos
const J = crearPartida({
  semilla: 1, alturas: [0, 0, 0, 0, 0, 0, 0], automatas: automatas.slice(0, 1),
  dificultad: { ...dificultad, tope: 1000, gigantes: 0 },
})
Object.assign(J.bots[0], { down: true, x: -10, z: 0 })
const vistos = new Set()
const oleadas = []
function corre(segundos) {
  for (let t = 0; t < segundos; t += DT) {
    // Sin autómatas en pie la partida se daría por perdida.
    J.S.end = 0
    J.paso(DT)
    for (const e of J.sucesos) if (e.tipo === 'oleada') oleadas.push(e.n)
    J.sucesos.length = 0
    for (const b of J.bugs) vistos.add(b.uid)
  }
}
const salido = []
// Mientras se cierran, solo las oleadas de los cierres: las que van por tiempo esperan.
J.S.next = Infinity
for (const s of J.segs.slice(0, -1)) {
  const antes = J.horda.quedan
  // Sin nadie royéndolo en el mismo paso en que se cierra.
  J.bugs.length = 0
  s.h = 1
  corre(8)
  salido.push(antes - J.horda.quedan)
}
J.S.next = 0
corre(200)
Object.assign(salida, {
  oleadas, salido, total: vistos.size, horda: J.horda.total, quedan: J.horda.quedan,
})

// Sin cerrar ningún tramo no dejan de venir: los autómatas, apartados y sin que nadie los tumbe.
const Q = crearPartida({ semilla: 1, ...casos[0] })
Q.S.disparado = true
let ultimo = 0
salida.paron = 0
const llegados = new Set()
while (!Q.S.end && Q.S.t < 300) {
  for (const b of Q.bots) Object.assign(b, { tx: -6, tz: b.i * 4 - 2, hp: b.max })
  Q.paso(DT)
  Q.sucesos.length = 0
  for (const b of Q.bugs) {
    if (llegados.has(b.uid)) continue
    llegados.add(b.uid)
    ultimo = Q.S.t
  }
  if (Q.horda.quedan) salida.paron = Math.max(salida.paron, Q.S.t - ultimo)
}
Object.assign(salida, { ganada: Q.S.ganada, acaba: Q.S.t })

await vite.close()
process.stdout.write(JSON.stringify(salida))
