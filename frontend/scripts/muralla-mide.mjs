/**
 * Cuántas partidas gana la IA sin pintar nada, y cuánto tarda, en las celdas de las primeras horas:
 * anillos 1 a 6, celda normal, guardada y con nido, con los parques del arranque. Imprime la tabla en
 * Markdown que está en `docs/ritmo.md`.
 *
 * La IA de `muralla-ia.mjs` no es una persona: no esquiva el golpe del gigante ni deja la
 * obra para defender. Las cifras sirven para comparar celdas entre sí, no para saber cuánto gana un
 * jugador.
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
const lee = async (nombre) => JSON.parse(await readFile(
  new URL(`../../backend/src/marsform/catalogo/${nombre}`, import.meta.url), 'utf8'))
const catalogo = await lee('muralla.json')
const chasis = await lee('chasis.json')

const redondea = (valor, cifras) => Number(valor.toFixed(cifras))
const curva = (c, anillo) => Math.min(c.max, c.base + c.por_anillo * (anillo - 1))

/** Como `motor/muralla.dificultad`, con la celda intacta. */
function dificultad(anillo, { nido = false, guardia = false }) {
  const d = catalogo.dificultad
  const valores = Object.fromEntries(['ritmo', 'tope', 'vida_bichos', 'velocidad_bichos']
    .map((clave) => [clave, curva(d[clave], anillo)]))
  let gigantes = anillo >= d.gigantes.desde_anillo
    ? Math.min(d.gigantes.max, 1 + Math.floor((anillo - d.gigantes.desde_anillo) / d.gigantes.cada_anillos))
    : 0
  for (const [hay, extra] of [[nido, d.nido], [guardia, d.guardia]]) {
    if (!hay) continue
    valores.ritmo *= extra.ritmo
    valores.vida_bichos *= extra.vida_bichos
    valores.tope += extra.tope
    gigantes += extra.gigantes
  }
  return {
    ritmo: redondea(valores.ritmo, 2),
    tope: Math.floor(valores.tope),
    gigantes,
    vida_bichos: redondea(valores.vida_bichos, 2),
    velocidad_bichos: redondea(valores.velocidad_bichos, 2),
    duracion_maxima: catalogo.duracion.maxima,
  }
}

/** Como `motor/muralla.estadisticas`. */
function estadisticas(key, nivel) {
  const base = catalogo.automatas.find((a) => a.key === key)
  const pasos = Math.max(0, nivel - 1)
  const suben = catalogo.por_nivel
  const dano = Number(chasis.find((c) => c.key === key).power_growth) ** pasos
  return {
    vida: Math.round(base.vida * suben.vida ** pasos),
    dano: redondea(base.dano * dano, 1),
    disparo: redondea(base.disparo * dano, 1),
    recarga: redondea(base.recarga * Math.max(catalogo.recarga_minima, suben.recarga ** pasos), 2),
    velocidad: redondea(base.velocidad * suben.velocidad ** pasos, 2),
    construir: redondea(base.construir * suben.construir ** pasos, 4),
    habilidad: base.habilidad,
  }
}

const PARQUES = {
  '2 Trípodes': ['raso', 'raso'],
  '3 Trípodes': ['raso', 'raso', 'raso'],
  '3 Trípodes y 1 Nevera': ['raso', 'raso', 'raso', 'cryo'],
}
const NIVELES = [1, 3, 6]
const CELDAS = { normal: {}, guardada: { guardia: true }, 'con nido': { nido: true } }
const ANILLOS = [1, 2, 3, 4, 5, 6]
const PARTIDAS = 40

/** Las mismas semillas para todas las combinaciones. La duración es la media de las ganadas. */
function mide(parque, nivel, celda, anillo) {
  let ganadas = 0
  let segundos = 0
  for (let semilla = 1; semilla <= PARTIDAS; semilla++) {
    const J = crearPartida({
      semilla: semilla * 7919,
      dificultad: dificultad(anillo, celda),
      alturas: catalogo.alturas_iniciales,
      automatas: parque.map((key, i) => ({ id: i, chasis: key, nombre: key, ...estadisticas(key, nivel) })),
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
  return {
    victorias: Math.round((100 * ganadas) / PARTIDAS),
    media: ganadas ? Math.round(segundos / ganadas) : null,
  }
}

console.log(`Victorias y duración media de las ganadas, ${PARTIDAS} partidas por casilla. `
  + 'En negrita: menos del 50 % o más de 3 minutos.\n')
console.log(`| parque | nivel | celda | ${ANILLOS.map((a) => `anillo ${a}`).join(' | ')} |`)
console.log(`| --- | --- | --- | ${ANILLOS.map(() => '---').join(' | ')} |`)
for (const [nombre, parque] of Object.entries(PARQUES)) {
  for (const nivel of NIVELES) {
    for (const [tipo, celda] of Object.entries(CELDAS)) {
      const casillas = ANILLOS.map((anillo) => {
        const { victorias, media } = mide(parque, nivel, celda, anillo)
        const texto = `${victorias} %${media === null ? '' : ` · ${media} s`}`
        return victorias < 50 || media > 180 ? `**${texto}**` : texto
      })
      console.log(`| ${nombre} | ${nivel} | ${tipo} | ${casillas.join(' | ')} |`)
    }
  }
}
await vite.close()
