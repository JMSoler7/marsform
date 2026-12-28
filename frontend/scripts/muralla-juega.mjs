/**
 * Juega partidas de «La muralla avanza» sin pintar nada, con la IA de `muralla-ia.mjs` o,
 * con `torpe: true`, con el jugador de `muralla-torpe.mjs`. Por la
 * entrada llega una lista de casos `{ dificultad, alturas, automatas, partidas, torpe }`, tal como los da
 * `motor/muralla`; por la salida, de cada uno, `{ victorias, media, peor, mejor }`: las partidas ganadas y
 * los segundos, de media, la más larga y la
 * más corta, de las ganadas.
 *
 * Lo usan `muralla-mide.mjs` y las pruebas del servidor (`tests_muralla.py`).
 */
import { text } from 'node:stream/consumers'
import { createServer } from 'vite'
import { juegaPaso } from './muralla-ia.mjs'
import { juegaTorpe } from './muralla-torpe.mjs'

const casos = JSON.parse(await text(process.stdin))
const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const { crearPartida } = await vite.ssrLoadModule('/src/game/muralla/simulacion.js')

/** Las mismas semillas para todos los casos. */
function juega({ dificultad, alturas, automatas, partidas, torpe }) {
  const jugador = torpe ? juegaTorpe : juegaPaso
  const tiempos = []
  for (let semilla = 1; semilla <= partidas; semilla++) {
    const J = crearPartida({ semilla: semilla * 7919, dificultad, alturas, automatas })
    while (!J.S.end) {
      jugador(J)
      J.paso(1 / 30)
      J.sucesos.length = 0
    }
    if (J.S.ganada) tiempos.push(J.S.t)
  }
  const ganadas = tiempos.length
  return {
    victorias: ganadas,
    media: ganadas ? Math.round(tiempos.reduce((a, t) => a + t, 0) / ganadas) : null,
    peor: ganadas ? Math.round(Math.max(...tiempos)) : null,
    // Sin redondear hacia arriba: es la que se compara con el mínimo que admite el servidor.
    mejor: ganadas ? Math.floor(Math.min(...tiempos)) : null,
  }
}

const salida = JSON.stringify(casos.map(juega))
await vite.close()
process.stdout.write(salida)
