/**
 * Cuántas partidas se ganan sin pintar nada, y cuánto se tarda, en las celdas de las primeras horas:
 * anillos 1 a 8, celda normal, guardada y con nido, con los parques del arranque. Juegan dos: la IA
 * de `muralla-ia.mjs` y el torpe de `muralla-torpe.mjs`. Imprime las tablas en Markdown que están en
 * `docs/ritmo.md`.
 *
 * Ni la IA ni el torpe son una persona: no esquivan el golpe del gigante ni dejan la obra para
 * defender. La IA mueve todos los autómatas a la vez y no duda; el torpe lleva uno cada vez. Las
 * cifras sirven para comparar celdas entre sí, no para saber cuánto gana un jugador.
 *
 * La dificultad y las estadísticas las calcula `motor/muralla`, así que necesita el Python del
 * backend. Con `--sin-compensar` mide como si toda brigada fuera la de referencia, y con `--inicio`,
 * solo con las máquinas a nivel 1.
 *
 *   npm --prefix frontend run muralla:mide
 */
import { execFile, execFileSync } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'

const PARQUES = {
  '1 Trípode': ['raso'],
  '2 Trípodes': ['raso', 'raso'],
  '3 Trípodes': ['raso', 'raso', 'raso'],
  '3 Trípodes y 1 Nevera': ['raso', 'raso', 'raso', 'cryo'],
}
// Con `--inicio`, solo a nivel 1: la tabla entera, con la horda, tarda horas.
const NIVELES = process.argv.includes('--inicio') ? [1] : [1, 3, 6]
const CELDAS = { normal: {}, guardada: { guardia: true }, 'con nido': { nido: true } }
const ANILLOS = [1, 2, 3, 4, 5, 6, 7, 8]
const JUGADORES = [false, true]
const PARTIDAS = 40

const casillas = Object.values(PARQUES).flatMap((parque) => NIVELES.flatMap(
  (nivel) => Object.values(CELDAS).flatMap(
    (celda) => ANILLOS.flatMap((anillo) => JUGADORES.map(
      (torpe) => ({ parque, nivel, celda, anillo, torpe }))))))

const MOTOR = `
import json, sys
from decimal import Decimal
from marsform.motor import muralla

def lee(nombre):
    with open('backend/src/marsform/catalogo/' + nombre, encoding='utf-8') as fichero:
        return json.load(fichero)

reglas = lee('muralla.json')
crece = {one['key']: Decimal(one['power_growth']) for one in lee('chasis.json')}
alturas = muralla.alturas_de([], reglas=reglas)
casos = []
for casilla in json.load(sys.stdin):
    automatas = [
        {'id': i, 'chasis': key, 'nombre': key,
         **muralla.estadisticas(key, casilla['nivel'], crece[key], reglas=reglas)}
        for i, key in enumerate(casilla['parque'])]
    celda = {'nido': False, 'guardia': False, **casilla['celda']}
    dificultad = muralla.dificultad(
        casilla['anillo'], **celda, alturas=alturas,
        cuadrilla=None if '--sin-compensar' in sys.argv else automatas, reglas=reglas)
    casos.append({'dificultad': dificultad, 'alturas': alturas, 'automatas': automatas,
                  'tirador': muralla.tirador(reglas=reglas),
                  'partidas': ${PARTIDAS}, 'torpe': casilla['torpe']})
json.dump(casos, sys.stdout)
`

const REPO = fileURLToPath(new URL('../..', import.meta.url))
const casos = execFileSync('python', ['-c', MOTOR, ...process.argv.slice(2)],
  { cwd: REPO, input: JSON.stringify(casillas), maxBuffer: 1e8 })
// Con la horda, en un solo proceso tarda demasiado: un `muralla-juega.mjs` por núcleo, y los casos
// repartidos de uno en uno para que a todos les toque de cerca y de lejos.
const juega = (lote) => new Promise((ok, mal) => {
  const hijo = execFile('node', [fileURLToPath(new URL('muralla-juega.mjs', import.meta.url))],
    { maxBuffer: 1e8 }, (error, salida) => (error ? mal(error) : ok(JSON.parse(salida))))
  hijo.stdin.end(JSON.stringify(lote))
})
const todos = JSON.parse(casos)
const NUCLEOS = availableParallelism()
const lotes = await Promise.all(Array.from(
  { length: NUCLEOS }, (_, n) => juega(todos.filter((_, i) => i % NUCLEOS === n))))
const medidas = todos.map((_, i) => lotes[i % NUCLEOS][Math.floor(i / NUCLEOS)])

function texto({ victorias, media }) {
  const porciento = Math.round((100 * victorias) / PARTIDAS)
  const cifra = `${porciento} %${media === null ? '' : ` · ${media} s`}`
  return porciento < 50 || media > 180 ? `**${cifra}**` : cifra
}

const filas = []
let i = 0
for (const parque of Object.keys(PARQUES)) {
  for (const nivel of NIVELES) {
    for (const celda of Object.keys(CELDAS)) {
      const anillos = ANILLOS.map(() => {
        const { bichos, vivos } = medidas[i]
        return { horda: `${bichos} · ${vivos}`, ia: texto(medidas[i++]), torpe: texto(medidas[i++]) }
      })
      filas.push({ parque, nivel, celda, anillos })
    }
  }
}

console.log(`Victorias y duración media de las ganadas, ${PARTIDAS} partidas por casilla. `
  + 'En negrita: menos del 50 % o más de 3 minutos.\n')
console.log('Colonia de inicio (Trípodes a nivel 1):\n')
console.log('| anillo | celda | parque | IA | torpe |')
console.log('| --- | --- | --- | --- | --- |')
ANILLOS.forEach((anillo, a) => {
  for (const { parque, nivel, celda, anillos } of filas) {
    if (nivel !== 1 || !['1 Trípode', '2 Trípodes'].includes(parque)) continue
    // En el anillo 1 no hay nido ni guardia.
    if (anillo === 1 && celda !== 'normal') continue
    console.log(`| ${anillo} | ${celda} | ${parque} | ${anillos[a].ia} | ${anillos[a].torpe} |`)
  }
})
console.log('\nLa horda con la colonia de inicio y la IA, celda normal (de media por partida: bichos que '
  + 'salen y máximo de vivos a la vez):\n')
console.log('| parque | ' + ANILLOS.map((a) => `anillo ${a}`).join(' | ') + ' |')
console.log(`| --- | ${ANILLOS.map(() => '---').join(' | ')} |`)
for (const { parque, nivel, celda, anillos } of filas) {
  if (celda !== 'normal' || (nivel !== 1 && nivel !== 6)) continue
  console.log(`| ${parque}, nivel ${nivel} | ${anillos.map(({ horda }) => horda).join(' | ')} |`)
}
console.log('\nTodos los parques (en cada casilla, IA / torpe):\n')
console.log(`| parque | nivel | celda | ${ANILLOS.map((a) => `anillo ${a}`).join(' | ')} |`)
console.log(`| --- | --- | --- | ${ANILLOS.map(() => '---').join(' | ')} |`)
for (const { parque, nivel, celda, anillos } of filas) {
  const casillas = anillos.map(({ ia, torpe }) => `${ia} / ${torpe}`)
  console.log(`| ${parque} | ${nivel} | ${celda} | ${casillas.join(' | ')} |`)
}
