/**
 * Cuántas partidas gana la IA sin pintar nada, por anillo y por parque de autómatas.
 *
 *   npm --prefix frontend run muralla:mide
 */
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { juegaPaso } from './muralla-ia.mjs'

const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
})
const { crearPartida } = await vite.ssrLoadModule('/src/game/muralla/simulacion.js')
const catalogo = JSON.parse(await readFile(
  new URL('../../backend/src/marsform/catalogo/muralla.json', import.meta.url), 'utf8'))

const curva = (c, anillo) => Math.min(c.max, c.base + c.por_anillo * (anillo - 1))
function dificultad(anillo) {
  const d = catalogo.dificultad
  return {
    ritmo: curva(d.ritmo, anillo),
    tope: Math.floor(curva(d.tope, anillo)),
    vida_bichos: curva(d.vida_bichos, anillo),
    velocidad_bichos: curva(d.velocidad_bichos, anillo),
    gigantes: anillo >= d.gigantes.desde_anillo
      ? Math.min(d.gigantes.max, 1 + Math.floor((anillo - d.gigantes.desde_anillo) / d.gigantes.cada_anillos))
      : 0,
    duracion_maxima: catalogo.duracion.maxima,
  }
}

const PARQUES = {
  '2 trípodes (partida nueva)': ['raso', 'raso'],
  'los cuatro del prototipo': ['raso', 'cryo', 'rodillo', 'remachadora'],
}
const PARTIDAS = 40

for (const [nombre, chasis] of Object.entries(PARQUES)) {
  for (const anillo of [1, 2, 3, 6]) {
    let ganadas = 0
    let segundos = 0
    for (let semilla = 1; semilla <= PARTIDAS; semilla++) {
      const J = crearPartida({
        semilla: semilla * 7919,
        dificultad: dificultad(anillo),
        alturas: catalogo.alturas_iniciales,
        automatas: chasis.map((key, i) => ({ id: i, chasis: key, nombre: key, ...catalogo.automatas.find((a) => a.key === key) })),
      })
      while (!J.S.end) {
        juegaPaso(J)
        J.paso(1 / 30)
        J.sucesos.length = 0
      }
      if (J.S.ganada) {
        ganadas++
        segundos += J.S.t
      }
    }
    console.log(`${nombre} · anillo ${anillo}: ${ganadas}/${PARTIDAS} ganadas`
      + (ganadas ? `, ${Math.round(segundos / ganadas)} s de media` : ''))
  }
}
await vite.close()
