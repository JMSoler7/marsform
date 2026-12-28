/**
 * Cuántas partidas gana la IA sin pintar nada, y cuánto tarda, en las celdas de las primeras horas:
 * anillos 1 a 6, celda normal, guardada y con nido, con los parques del arranque. Imprime la tabla en
 * Markdown que está en `docs/ritmo.md`.
 *
 * La IA de `muralla-ia.mjs` no es una persona: no esquiva el golpe del gigante ni deja la
 * obra para defender. Las cifras sirven para comparar celdas entre sí, no para saber cuánto gana un
 * jugador.
 *
 * La dificultad y las estadísticas las calcula `motor/muralla`, así que necesita el Python del
 * backend. Con `--sin-compensar` mide como si toda brigada fuera la de referencia.
 *
 *   npm --prefix frontend run muralla:mide
 */
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const PARQUES = {
  '1 Trípode': ['raso'],
  '2 Trípodes': ['raso', 'raso'],
  '3 Trípodes': ['raso', 'raso', 'raso'],
  '3 Trípodes y 1 Nevera': ['raso', 'raso', 'raso', 'cryo'],
}
const NIVELES = [1, 3, 6]
const CELDAS = { normal: {}, guardada: { guardia: true }, 'con nido': { nido: true } }
const ANILLOS = [1, 2, 3, 4, 5, 6]
const PARTIDAS = 40

const casillas = Object.values(PARQUES).flatMap((parque) => NIVELES.flatMap(
  (nivel) => Object.values(CELDAS).flatMap(
    (celda) => ANILLOS.map((anillo) => ({ parque, nivel, celda, anillo })))))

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
                  'partidas': ${PARTIDAS}})
json.dump(casos, sys.stdout)
`

const REPO = fileURLToPath(new URL('../..', import.meta.url))
const casos = execFileSync('python', ['-c', MOTOR, ...process.argv.slice(2)],
  { cwd: REPO, input: JSON.stringify(casillas), maxBuffer: 1e8 })
const medidas = JSON.parse(execFileSync(
  'node', [fileURLToPath(new URL('muralla-juega.mjs', import.meta.url))],
  { input: casos, maxBuffer: 1e8 }))

console.log(`Victorias y duración media de las ganadas, ${PARTIDAS} partidas por casilla. `
  + 'En negrita: menos del 50 % o más de 3 minutos.\n')
console.log(`| parque | nivel | celda | ${ANILLOS.map((a) => `anillo ${a}`).join(' | ')} |`)
console.log(`| --- | --- | --- | ${ANILLOS.map(() => '---').join(' | ')} |`)
let i = 0
for (const nombre of Object.keys(PARQUES)) {
  for (const nivel of NIVELES) {
    for (const tipo of Object.keys(CELDAS)) {
      const fila = ANILLOS.map(() => {
        const { victorias, media } = medidas[i++]
        const porciento = Math.round((100 * victorias) / PARTIDAS)
        const texto = `${porciento} %${media === null ? '' : ` · ${media} s`}`
        return porciento < 50 || media > 180 ? `**${texto}**` : texto
      })
      console.log(`| ${nombre} | ${nivel} | ${tipo} | ${fila.join(' | ')} |`)
    }
  }
}
