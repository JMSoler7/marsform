/**
 * Comprueba la barrera de la Oruga sin pintar nada. Por la entrada llega `{ dificultad, alturas,
 * automatas }`, con una Oruga la primera; por la salida, lo que avanza un bicho en un paso `fuera`
 * de la barrera, `dentro` y `despues` de que caduque, cuántas hay `plantadas`, cuánto `duro` y los
 * `tramos` que tiene el muro con ella puesta.
 *
 * Lo usan las pruebas del servidor (`tests_muralla.py`).
 */
import { text } from 'node:stream/consumers'
import { createServer } from 'vite'

const caso = JSON.parse(await text(process.stdin))
const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const { crearPartida } = await vite.ssrLoadModule('/src/game/muralla/simulacion.js')

const J = crearPartida({ semilla: 1, ...caso })
const DT = 1 / 30
const oruga = J.bots[0]

/** Lo que avanza en un paso un bicho recién puesto en ese punto, lejos de todo. */
function avanza(x, z) {
  J.bugs.length = 0
  const b = J.bicho(0, x, z)
  b.sp = 1
  J.paso(DT)
  return Math.hypot(b.x - x, b.z - z)
}

const fuera = avanza(19, 0)
Object.assign(J.mando, { x: 19, z: 0 })
J.habilidad(oruga)
const plantadas = J.barreras.length
const tramos = J.segs.length
const { x, z } = J.barreras[0]
const dentro = avanza(x, z)
let duro = DT
while (J.barreras.length && duro < 60) {
  J.bugs.length = 0
  J.paso(DT)
  duro += DT
}
const despues = avanza(19, 0)

await vite.close()
process.stdout.write(JSON.stringify({ fuera, dentro, despues, plantadas, duro, tramos }))
