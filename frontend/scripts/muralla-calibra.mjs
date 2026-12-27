/**
 * Calibra la conquista del simulador con la IA: para cada anillo, reto, número de autómatas y nivel,
 * cuántas partidas gana, cuánto duran y cuánto muro dejan las perdidas. Lo escribe en
 * `backend/src/marsform/catalogo/calibracion.json`, que lee `simulador.py`. Se vuelve a pasar cuando
 * cambien las reglas de la partida o `muralla.json`.
 *
 *   node frontend/scripts/muralla-calibra.mjs
 */
import { readFile, writeFile } from 'node:fs/promises'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { availableParallelism } from 'node:os'
import { createServer } from 'vite'
import { juegaPaso } from './muralla-ia.mjs'

const ANILLOS = [1, 2, 3, 4, 6, 8, 11, 15, 20]
const RETOS = ['', 'nido', 'guardia']
const MAQUINAS = [1, 2, 3, 4, 6, 8]
const NIVELES = [1, 3, 6, 10, 15, 20]
const PARTIDAS = 12

// El parque de N máquinas, en el orden en el que se suelen juntar.
const PARQUE = ['raso', 'raso', 'raso', 'cryo', 'rodillo', 'remachadora', 'mortero', 'raso']

const lee = async (nombre) => JSON.parse(await readFile(
  new URL(`../../backend/src/marsform/catalogo/${nombre}`, import.meta.url), 'utf8'))

async function trabaja({ casos }) {
  const vite = await createServer({
    root: new URL('..', import.meta.url).pathname,
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  })
  const { crearPartida } = await vite.ssrLoadModule('/src/game/muralla/simulacion.js')
  const muralla = await lee('muralla.json')
  const chasis = await lee('chasis.json')
  const d = muralla.dificultad
  const curva = (c, anillo) => Math.min(c.max, c.base + c.por_anillo * (anillo - 1))

  // La misma cuenta que `motor.muralla.dificultad` y `motor.muralla.estadisticas`.
  function dificultad(anillo, reto) {
    const r = d[reto]
    const gigantes = anillo >= d.gigantes.desde_anillo
      ? Math.min(d.gigantes.max, 1 + Math.floor((anillo - d.gigantes.desde_anillo) / d.gigantes.cada_anillos))
      : 0
    return {
      ritmo: curva(d.ritmo, anillo) * (r?.ritmo ?? 1),
      tope: Math.floor(curva(d.tope, anillo)) + (r?.tope ?? 0),
      vida_bichos: curva(d.vida_bichos, anillo) * (r?.vida_bichos ?? 1),
      velocidad_bichos: curva(d.velocidad_bichos, anillo),
      gigantes: gigantes + (r?.gigantes ?? 0),
      duracion_maxima: muralla.duracion.maxima,
    }
  }
  function automata(key, nivel, id) {
    const base = muralla.automatas.find((a) => a.key === key)
    const suben = muralla.por_nivel
    const pasos = nivel - 1
    const dano = Number(chasis.find((c) => c.key === key).power_growth) ** pasos
    return {
      id, chasis: key, nombre: key, habilidad: base.habilidad,
      vida: Math.round(base.vida * suben.vida ** pasos),
      dano: base.dano * dano,
      disparo: base.disparo * dano,
      recarga: base.recarga * Math.max(muralla.recarga_minima, suben.recarga ** pasos),
      velocidad: base.velocidad * suben.velocidad ** pasos,
      construir: base.construir * suben.construir ** pasos,
    }
  }

  for (const { clave, anillo, reto, maquinas, nivel } of casos) {
    let ganadas = 0
    let segundos = 0
    let perdidos = 0
    let muro = 0
    let caidos = 0
    for (let semilla = 1; semilla <= PARTIDAS; semilla++) {
      const J = crearPartida({
        semilla: semilla * 7919 + anillo,
        dificultad: dificultad(anillo, reto),
        alturas: muralla.alturas_iniciales,
        automatas: PARQUE.slice(0, maquinas).map((key, i) => automata(key, nivel, i)),
      })
      while (!J.S.end) {
        juegaPaso(J)
        J.paso(1 / 30)
        J.sucesos.length = 0
      }
      const fin = J.resultado()
      if (fin.ganada) {
        ganadas++
        segundos += fin.duracion
      } else {
        perdidos += fin.duracion
        muro += J.prog()
        caidos += fin.caidos.length
      }
    }
    const derrotas = PARTIDAS - ganadas
    const media = (suma, n, sin) => (n ? Math.round((suma / n) * 100) / 100 : sin)
    parentPort.postMessage({
      clave,
      fila: [
        media(ganadas, PARTIDAS, 0), media(segundos, ganadas, 0), media(perdidos, derrotas, 0),
        media(muro, derrotas, 0), media(caidos, derrotas, 0),
      ],
    })
  }
  await vite.close()
}

if (isMainThread) {
  const casos = []
  for (const reto of RETOS) {
    for (const anillo of ANILLOS) {
      for (const maquinas of MAQUINAS) {
        for (const nivel of NIVELES) {
          casos.push({ clave: `${reto}|${anillo}|${maquinas}|${nivel}`, anillo, reto, maquinas, nivel })
        }
      }
    }
  }
  const hilos = availableParallelism()
  const filas = {}
  let hechos = 0
  await Promise.all(Array.from({ length: hilos }, (_, i) => new Promise((ok, mal) => {
    const w = new Worker(new URL(import.meta.url), {
      workerData: { casos: casos.filter((_c, k) => k % hilos === i) },
    })
    w.on('message', ({ clave, fila }) => {
      filas[clave] = fila
      if (++hechos % 100 === 0) console.log(`${hechos}/${casos.length}`)
    })
    w.on('error', mal)
    w.on('exit', ok)
  })))
  const cuerpo = casos.map((c) => `    ${JSON.stringify(c.clave)}: ${JSON.stringify(filas[c.clave])}`)
  await writeFile(
    new URL('../../backend/src/marsform/catalogo/calibracion.json', import.meta.url),
    `{\n  "partidas": ${PARTIDAS},\n  "anillos": ${JSON.stringify(ANILLOS)},\n`
    + `  "maquinas": ${JSON.stringify(MAQUINAS)},\n  "niveles": ${JSON.stringify(NIVELES)},\n`
    + `  "columnas": ["gana", "segundos_ganada", "segundos_perdida", "muro_perdida", "caidos_perdida"],\n`
    + `  "filas": {\n${cuerpo.join(',\n')}\n  }\n}\n`)
  console.log('calibracion.json escrito')
} else {
  await trabaja(workerData)
}
