/**
 * Juega partidas de «La muralla avanza» sin pintar nada, con la IA de `muralla-ia.mjs`. Por la
 * entrada llega una lista de casos `{ dificultad, alturas, automatas, partidas }`, tal como los da
 * `motor/muralla`; por la salida, de cada uno, `{ victorias, media, peor }`: las partidas ganadas y
 * los segundos, de media y la más larga, de las ganadas. De las perdidas, `media_perdida` (segundos),
 * `muro_perdida` (la altura media que queda) y `caidos_perdida`.
 *
 * Lo usan `muralla-mide.mjs`, las pruebas del servidor (`tests_muralla.py`) y la calibración del
 * simulador (`manage.py calibra_muralla`).
 */
import { text } from 'node:stream/consumers'
import { createServer } from 'vite'
import { juegaPaso } from './muralla-ia.mjs'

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
function juega({ dificultad, alturas, automatas, partidas }) {
  const tiempos = []
  const perdidas = []
  for (let semilla = 1; semilla <= partidas; semilla++) {
    const J = crearPartida({ semilla: semilla * 7919, dificultad, alturas, automatas })
    while (!J.S.end) {
      juegaPaso(J)
      J.paso(1 / 30)
      J.sucesos.length = 0
    }
    if (J.S.ganada) tiempos.push(J.S.t)
    else perdidas.push({ t: J.S.t, muro: J.prog(), caidos: J.resultado().caidos.length })
  }
  const ganadas = tiempos.length
  const media = (clave) => (perdidas.length
    ? Math.round((perdidas.reduce((a, p) => a + p[clave], 0) / perdidas.length) * 100) / 100
    : 0)
  return {
    media_perdida: media('t'),
    muro_perdida: media('muro'),
    caidos_perdida: media('caidos'),
    victorias: ganadas,
    media: ganadas ? Math.round(tiempos.reduce((a, t) => a + t, 0) / ganadas) : null,
    peor: ganadas ? Math.round(Math.max(...tiempos)) : null,
  }
}

const salida = JSON.stringify(casos.map(juega))
await vite.close()
process.stdout.write(salida)
