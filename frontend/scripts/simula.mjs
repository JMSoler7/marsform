/**
 * El jugador simulado juega, sin pintar, las partidas que le llegan por la entrada (una por línea,
 * de `manage.py casos_simulados`) repartidas entre todos los núcleos, y escribe por la salida una
 * línea por partida con cómo acabó. Lo lanza `make simula`.
 */
import { spawn } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { createInterface } from 'node:readline'
import { text } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { juegaPaso } from './muralla-ia.mjs'

const DT = 1 / 30
const LIMITE = 600
const REGLAS = {
  muralla: ['muralla', 'crearPartida'], nido: ['pilones', 'crearConquista'],
  oruga: ['oruga', 'crearConquista'], incursion: ['incursion', 'crearIncursion'],
  saqueo: ['saqueo', 'crearSaqueo'],
}

function juega(modulos, { meta, datos }) {
  const { crea, crearIA } = modulos[meta.modo]
  const J = crea(datos)
  const muralla = meta.modo === 'muralla'
  // En la muralla, «torpe» es cada cuántos pasos mira: de todos a uno de cada diez.
  const cada = 1 + Math.round(meta.torpe * 9)
  const ia = muralla ? null : crearIA(J, { torpe: meta.torpe, semilla: datos.semilla })
  const acabada = () => (muralla ? J.S.ganada !== null : !!J.S.fin)
  for (let paso = 0; !acabada() && J.S.t < LIMITE; paso++) {
    if (!muralla) ia(DT)
    else if (paso % cada === 0) juegaPaso(J)
    J.paso(DT)
    J.sucesos.length = 0
  }
  const final = J.resultado()
  return {
    ...meta,
    semilla: datos.semilla,
    acabada: acabada(),
    ganada: muralla ? J.S.ganada === true : J.S.fin === 'ganas',
    duracion: Math.round(J.S.t),
    caidas: (final.caidos ?? []).length,
    detalle: final.detalle ?? null,
  }
}

async function trabaja() {
  const vite = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: 'custom',
  })
  const modulos = {}
  for (const [modo, [carpeta, crea]] of Object.entries(REGLAS)) {
    modulos[modo] = {
      crea: (await vite.ssrLoadModule(`/src/game/${carpeta}/simulacion.js`))[crea],
      crearIA: modo === 'muralla' ? null
        : (await vite.ssrLoadModule(`/src/game/${carpeta}/ia.js`)).crearIA,
    }
  }
  for await (const linea of createInterface({ input: process.stdin })) {
    const caso = JSON.parse(linea)
    let fila
    try {
      fila = juega(modulos, caso)
    } catch (e) {
      // Un fallo de las reglas es un dato: con su semilla se repite.
      fila = { ...caso.meta, semilla: caso.datos.semilla, error: String(e?.stack ?? e).slice(0, 600) }
    }
    process.stdout.write(`${JSON.stringify(fila)}\n`)
  }
  await vite.close()
}

async function reparte() {
  const casos = (await text(process.stdin)).split('\n').filter((l) => l.startsWith('{'))
  if (!casos.length) throw new Error('No ha llegado ninguna partida que jugar.')
  const nucleos = Math.min(Number(process.env.NUCLEOS) || availableParallelism(), casos.length)
  const version = process.env.VERSION || ''
  const cuando = new Date().toISOString().slice(0, 16)
  process.stderr.write(`${casos.length} partidas en ${nucleos} núcleos\n`)
  const resumen = {}
  let hechas = 0
  await Promise.all(Array.from({ length: nucleos }, (_, i) => new Promise((bien, mal) => {
    const hijo = spawn(process.execPath, [fileURLToPath(import.meta.url), '--trabaja'],
      { stdio: ['pipe', 'pipe', 'inherit'] })
    hijo.stdin.end(casos.filter((__, n) => n % nucleos === i).join('\n'))
    createInterface({ input: hijo.stdout }).on('line', (linea) => {
      const fila = JSON.parse(linea)
      process.stdout.write(`${JSON.stringify({ simulada: true, cuando, version, ...fila })}\n`)
      const r = (resumen[`${fila.modo} ${fila.nivel}`] ??= { n: 0, gana: 0, s: 0, error: 0 })
      r.n++
      if (fila.error) r.error++
      else if (fila.ganada) { r.gana++; r.s += fila.duracion }
      if (++hechas % 25 === 0 || hechas === casos.length) process.stderr.write(`  ${hechas}/${casos.length}\n`)
    })
    hijo.on('close', (codigo) => (codigo ? mal(new Error(`un proceso acabó con ${codigo}`)) : bien()))
  })))
  for (const [clave, r] of Object.entries(resumen).sort()) {
    process.stderr.write(`${clave.padEnd(20)} ${String(r.n).padStart(5)} jugadas, `
      + `${String(Math.round(100 * r.gana / r.n)).padStart(3)} % ganadas`
      + (r.gana ? `, ${Math.round(r.s / r.gana)} s` : '') + (r.error ? `, ${r.error} CON ERROR` : '') + '\n')
  }
}

await (process.argv.includes('--trabaja') ? trabaja() : reparte())
