/**
 * Comprueba que en «La muralla avanza» nadie se queda sin salir por culpa de una piedra (#753), sin
 * pintar nada. Por la entrada llega `{ caso: { dificultad, alturas, automatas, tirador }, partidas }`;
 * por la salida:
 *
 * - `gigante` y `menudo`: los segundos que tarda en salir cada uno con una piedra puesta justo donde
 *   le toca (el gigante, en el centro de la masa; el menudo, el último, sin relevo), o `null`;
 * - `extremos`: si el que se aparta al llegar a cada punta de la masa da la vuelta;
 * - de las `partidas` de la IA, con las piedras de verdad: cuántas acaban `agotadas` (por el tiempo
 *   máximo) y cuántos quedan `fuera` en las ganadas.
 *
 * Lo usan las pruebas del servidor (`tests_muralla.py`).
 */
import { text } from 'node:stream/consumers'
import { createServer } from 'vite'
import { juegaPaso } from './muralla-ia.mjs'

const { caso, partidas } = JSON.parse(await text(process.stdin))
const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
  // Las piedras de siempre, salvo que se pongan a mano en `globalThis.PIEDRAS`.
  plugins: [{
    name: 'piedras-a-mano',
    enforce: 'pre',
    transform(codigo, id) {
      if (!id.endsWith('/muralla/piedras.js')) return null
      return codigo.replace('export function piedras(semilla) {',
        '$&\n  if (globalThis.PIEDRAS) return globalThis.PIEDRAS')
    },
  }],
})
const { crearPartida } = await vite.ssrLoadModule('/src/game/muralla/simulacion.js')
const { crearMasa } = await vite.ssrLoadModule('/src/game/muralla/masa.js')

const DT = 1 / 30
const SEMILLA = 7919

function pasa(J, segundos) {
  for (let t = 0; t < segundos; t += DT) {
    J.paso(DT)
    J.sucesos.length = 0
  }
}

const partida = (cambios, rocas) => {
  globalThis.PIEDRAS = rocas
  return crearPartida({ ...caso, semilla: SEMILLA, dificultad: { ...caso.dificultad, ...cambios } })
}
const piedra = ({ x, z }) => ({ i: 0, x, z, r: 6 })

/** Los segundos hasta que `fuera(J)`, con un minuto de margen. */
function tarda(J, fuera) {
  for (let t = 0; t < 60; t += DT) {
    if (fuera(J)) return t
    pasa(J, DT)
  }
  return null
}

function gigante() {
  const cambios = { horda: 0, gigantes: 1 }
  const sitio = partida(cambios, []).masa.gigantes[0]
  const J = partida(cambios, [piedra(sitio)])
  return tarda(J, () => !J.masa.gigantes.length)
}

function menudo() {
  // Sin dejarle salir hasta que haya llegado adonde va.
  const cambios = { horda: 1, gigantes: 0, tope: 0 }
  const antes = partida(cambios, [])
  pasa(antes, 30)
  const J = partida(cambios, [piedra(antes.masa.esperan[0])])
  pasa(J, 30)
  J.dificultad.tope = caso.dificultad.tope
  return tarda(J, () => !J.masa.esperan.length)
}

function extremos() {
  const masa = crearMasa({ semilla: SEMILLA, total: 1, gigantes: 0 })
  const [o] = masa.esperan
  return [[0.99, 1], [0.01, -1]].every(([u, va]) => {
    Object.assign(o, { u, va })
    for (let i = 0; i < 30; i++) masa.aparta(o, DT)
    return o.va === -va && o.u > 0 && o.u < 1
  })
}

function celdas() {
  globalThis.PIEDRAS = null
  const m = { agotadas: 0, fuera: 0 }
  for (let semilla = 1; semilla <= partidas; semilla++) {
    const J = crearPartida({ ...caso, semilla: semilla * SEMILLA })
    while (!J.S.end) {
      juegaPaso(J)
      J.paso(DT)
      J.sucesos.length = 0
    }
    if (J.S.duracion > caso.dificultad.duracion_maxima - 10) m.agotadas++
    if (J.S.ganada) m.fuera += J.restan - J.bugs.filter((b) => !b.dead).length
  }
  return m
}

const salida = JSON.stringify(
  { gigante: gigante(), menudo: menudo(), extremos: extremos(), ...celdas() })
await vite.close()
process.stdout.write(salida)
