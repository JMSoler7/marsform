/**
 * Un trabajador del medidor de equilibrio (`mide.mjs`): juega sin pintar nada las partidas que le
 * mandan, de una en una, y contesta cómo han acabado. Las simulaciones y los jugadores simulados son
 * los del juego y los de las pruebas.
 */
import { createServer } from 'vite'
import { juegaPaso } from './muralla-ia.mjs'
import { juegaTorpe } from './muralla-torpe.mjs'

const PASO = 1 / 30
// La veta más alta que pica el jugador simulado de un saqueo (de 0 a 5) antes de irse.
const HASTA = 3

const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const carga = (ruta) => vite.ssrLoadModule(`/src/game/${ruta}.js`)
const { crearPartida } = await carga('muralla/simulacion')
const MODOS = {
  pilones: [(await carga('pilones/simulacion')).crearConquista, (await carga('pilones/ia')).crearIA],
  oruga: [(await carga('oruga/simulacion')).crearConquista, (await carga('oruga/ia')).crearIA],
  nido: [(await carga('incursion/simulacion')).crearIncursion, (await carga('incursion/ia')).crearIA],
  saqueo: [(await carga('saqueo/simulacion')).crearSaqueo, (await carga('saqueo/ia')).crearIA],
}

function muralla({ datos, torpe }) {
  const J = crearPartida(datos)
  const jugador = torpe ? juegaTorpe : juegaPaso
  while (!J.S.end) {
    jugador(J)
    J.paso(PASO)
    J.sucesos.length = 0
  }
  return { ganada: J.S.ganada, segundos: J.S.t, caidos: J.resultado().caidos.length }
}

function aPie({ modo, datos, limite, torpe }) {
  const [crear, crearIA] = MODOS[modo]
  const J = crear(datos)
  const ia = crearIA(J, { torpe: torpe ? 1 : 0, semilla: datos.semilla, hasta: HASTA })
  while (!J.S.fin && J.S.t < limite) {
    ia(PASO)
    J.paso(PASO)
    J.sucesos.length = 0
  }
  const resultado = J.resultado()
  const final = {
    ganada: J.S.fin === 'ganas', segundos: J.S.t, atascada: !J.S.fin, caidos: resultado.caidos.length,
  }
  if (modo === 'saqueo') {
    // Lo que se cobra, como en `motor.saqueo.revisar`.
    const { picado, monedas } = resultado
    const factor = !final.ganada ? datos.salva : picado.every((p) => p >= 1) ? 1 + datos.pleno : 1
    final.cobra = Math.floor(monedas * factor + 1e-6)
  }
  return final
}

process.on('message', (caso) => {
  if (caso === 'fin') {
    vite.close().then(() => process.exit(0))
    return
  }
  process.send({ id: caso.id, ...(caso.modo === 'muralla' ? muralla(caso) : aPie(caso)) })
})
process.send({ listo: true })
