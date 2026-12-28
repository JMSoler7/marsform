/**
 * Juega partidas de «La muralla avanza» sin pintar nada, con la IA de `muralla-ia.mjs` o,
 * con `torpe: true`, con el jugador de `muralla-torpe.mjs`. Por la entrada llega una lista de casos
 * `{ dificultad, alturas, automatas, tirador, partidas, torpe }`, tal como los da `motor/muralla`;
 * por la salida, de cada uno, `{ bichos, vivos, victorias, media, peor, mejor }`: los bichos que
 * salen y el máximo de vivos (de media por partida), las partidas ganadas y los segundos, de media,
 * la más larga y la más corta, de las ganadas. De las perdidas, `media_perdida` (segundos),
 * `muro_perdida` (la altura media que queda) y `caidos_perdida`.
 *
 * Lo usan `muralla-mide.mjs`, las pruebas del servidor (`tests_muralla.py`) y la calibración del
 * simulador (`manage.py calibra_muralla`).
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
function juega({ dificultad, alturas, automatas, tirador, partidas, torpe }) {
  const jugador = torpe ? juegaTorpe : juegaPaso
  const tiempos = []
  const perdidas = []
  let salidos = 0
  let pico = 0
  for (let semilla = 1; semilla <= partidas; semilla++) {
    const J = crearPartida({ semilla: semilla * 7919, dificultad, alturas, automatas, tirador })
    let maximo = 0
    while (!J.S.end) {
      jugador(J)
      J.paso(1 / 30)
      J.sucesos.length = 0
      maximo = Math.max(maximo, J.bugs.reduce((a, b) => a + (b.dead ? 0 : 1), 0))
    }
    pico += maximo
    salidos += J.horda.total - J.horda.quedan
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
    // De media por partida: los bichos que han salido y los vivos en el momento de más.
    bichos: partidas ? Math.round(salidos / partidas) : 0,
    vivos: partidas ? Math.round(pico / partidas) : 0,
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
