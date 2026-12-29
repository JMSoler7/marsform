/**
 * Mide hasta dónde llegan el Cañonazo y el Congelar, sin pintar nada. Por la entrada llega
 * `{ dificultad, automatas, tirador }`, con un Trípode y una Nevera; por la salida, para cada uno,
 * a qué distancia cae apuntando muy lejos (`lejos`) y cerca (`cerca`), y los segundos de vuelo al
 * máximo (`vuelo`). `poste`: lo que queda el poste más lejano del centro de la celda.
 *
 * Lo usan las pruebas del servidor (`tests_muralla.py`).
 */
import { text } from 'node:stream/consumers'
import { createServer } from 'vite'

const { dificultad, automatas, tirador } = JSON.parse(await text(process.stdin))
const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const { crearPartida } = await vite.ssrLoadModule('/src/game/muralla/simulacion.js')
const { P } = await vite.ssrLoadModule('/src/game/muralla/geometria.js')

const DT = 1 / 120

/** El autómata `i` lanza desde el centro de la celda apuntando a `lejos` metros. */
function lanza(i, lejos) {
  const J = crearPartida({
    semilla: 1, alturas: [0, 0, 0, 0, 0, 0, 0], automatas, tirador,
    dificultad: { ...dificultad, horda: 0, gigantes: 0 },
  })
  const b = J.bots[i]
  Object.assign(b, { x: 0, z: 0, tx: 0, tz: 0, c: 0 })
  Object.assign(J.mando, { x: lejos, z: 0 })
  J.habilidad(b)
  const [obus] = J.shells
  let vuelo = 0
  for (; J.shells.length && vuelo < 5; vuelo += DT) J.paso(DT)
  return { distancia: Math.hypot(obus.cx, obus.cz), vuelo }
}

const salida = { poste: Math.max(...P.map(([x, z]) => Math.hypot(x, z))) }
automatas.forEach((a, i) => {
  const lejos = lanza(i, 100)
  salida[a.habilidad.key] = {
    lejos: lejos.distancia, vuelo: lejos.vuelo, cerca: lanza(i, 8).distancia,
  }
})

await vite.close()
process.stdout.write(JSON.stringify(salida))
