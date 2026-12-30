/**
 * El medidor de equilibrio: cuánto gana el **jugador tipo** de cada anillo en los cinco modos, sin
 * pintar nada, y para cuántas mejoras del tirador le da. Imprime las tablas en Markdown de
 * `docs/equilibrio.md`. Mide; no ajusta nada.
 *
 *   npm --prefix frontend run mide                      la pasada corta, de alrededor de un minuto
 *   npm --prefix frontend run mide -- --larga           con diez veces más partidas
 *   npm --prefix frontend run mide -- --modo=oruga      un solo modo (o varios: oruga,nido)
 *   npm --prefix frontend run mide -- --anillo=6        un solo anillo (o varios: 1,6)
 *   npm --prefix frontend run mide -- --partidas=20     las partidas por casilla y jugador
 *
 * El jugador tipo y la dificultad salen del motor de Python (`marsform.jugador_tipo` y
 * `marsform.medida`), así que necesita el Python del backend. Juegan dos, los de las pruebas: en la
 * muralla, la IA de `muralla-ia.mjs` y el torpe de `muralla-torpe.mjs` (que **no usa el tirador**);
 * a pie, el `ia.js` de cada modo con `torpe` 0 y 1. Ninguno es una persona. Las mismas semillas dan
 * las mismas tablas.
 */
import { execFileSync, fork } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { delimiter } from 'node:path'
import { fileURLToPath } from 'node:url'

const MODOS = ['muralla', 'pilones', 'oruga', 'nido', 'saqueo']
const ANILLOS = [1, 2, 3, 5, 6, 8, 10, 15, 20]
const SEMILLAS = [1, 2, 3, 4]
// Partidas por casilla y jugador en la pasada corta; la larga, `LARGA` veces más.
const CORTA = { muralla: 2, pilones: 2, oruga: 2, nido: 1, saqueo: 3 }
const LARGA = 10
const NOMBRES = {
  muralla: 'Muralla', pilones: 'Pilones', oruga: 'Oruga', nido: 'Nido (incursión)', saqueo: 'Saqueo',
}
const CHASIS = {
  raso: 'Trípode', cryo: 'Nevera', mortero: 'Oruga', zumbador: 'Zumbador', rodillo: 'Rodillo',
  remachadora: 'Remachadora',
}
/** Ganar a la primera, por anillo (#844). */
const objetivo = (anillo) => (anillo <= 2 ? 90 : anillo <= 5 ? 70 : 50)

function opciones() {
  const pedidas = Object.fromEntries(process.argv.slice(2).map((a) => {
    const [clave, valor = true] = a.replace(/^--/, '').split('=')
    return [clave, valor]
  }))
  const mal = Object.keys(pedidas).filter((c) => !['larga', 'modo', 'anillo', 'partidas'].includes(c))
  const lista = (valor, todo) => (valor === undefined ? todo : String(valor).split(','))
  const modos = lista(pedidas.modo, MODOS)
  const anillos = lista(pedidas.anillo, ANILLOS).map(Number)
  const n = pedidas.partidas === undefined ? null : Number(pedidas.partidas)
  if (mal.length || modos.some((m) => !MODOS.includes(m))
    || anillos.some((a) => !Number.isInteger(a) || a < 1 || a > 20)
    || (n !== null && !(Number.isInteger(n) && n > 0))) {
    console.error(`Opciones: --larga, --modo=${MODOS.join('|')}, --anillo=1..20, --partidas=N`)
    process.exit(2)
  }
  const partidas = Object.fromEntries(
    modos.map((m) => [m, n ?? CORTA[m] * (pedidas.larga ? LARGA : 1)]))
  return { modos, anillos, semillas: SEMILLAS, partidas }
}

/** El jugador tipo de cada anillo y las partidas que hay que jugar, del motor. */
function delMotor(pedido) {
  const raiz = fileURLToPath(new URL('../..', import.meta.url))
  const ruta = [fileURLToPath(new URL('../../backend/src', import.meta.url)), process.env.PYTHONPATH]
  return JSON.parse(execFileSync('python', ['-m', 'marsform.medida'], {
    cwd: raiz,
    env: { ...process.env, PYTHONPATH: ruta.filter(Boolean).join(delimiter) },
    input: JSON.stringify(pedido),
    maxBuffer: 1e9,
  }))
}

/** Reparte las partidas entre los núcleos, de una en una según van quedando libres. */
async function juega(partidas) {
  const hechas = new Array(partidas.length)
  let siguiente = 0
  const trabajador = () => new Promise((ok, mal) => {
    const hijo = fork(fileURLToPath(new URL('mide-juega.mjs', import.meta.url)))
    let acabado = false
    hijo.on('message', (m) => {
      if (!m.listo) hechas[m.id] = m
      if (siguiente < partidas.length) {
        hijo.send({ id: siguiente, ...partidas[siguiente] })
        siguiente++
      } else {
        acabado = true
        hijo.send('fin')
      }
    })
    hijo.on('error', mal)
    hijo.on('exit', (codigo) => (acabado ? ok() : mal(new Error(`un trabajador ha muerto (${codigo})`))))
  })
  await Promise.all(Array.from({ length: availableParallelism() }, trabajador))
  return hechas
}

const media = (lista) => (lista.length ? lista.reduce((a, b) => a + b, 0) / lista.length : null)
const redonda = (n) => (n === null ? '—' : String(Math.round(n)))
const decimal = (n) => (n === null ? '—' : n.toFixed(1).replace('.', ','))

function tabla(cabeza, filas) {
  console.log(`| ${cabeza.join(' | ')} |`)
  console.log(`| ${cabeza.map(() => '---').join(' | ')} |`)
  for (const fila of filas) console.log(`| ${fila.join(' | ')} |`)
  console.log()
}

/** «3 Trípode, 1 Rodillo». */
function chasisDe(escuadra) {
  const cuantos = {}
  for (const chasis of escuadra) cuantos[chasis] = (cuantos[chasis] ?? 0) + 1
  return Object.entries(cuantos).map(([c, n]) => `${n} ${CHASIS[c]}`).join(', ')
}

const pedido = opciones()
const empieza = Date.now()
const { jugador, casos } = delMotor(pedido)
const partidas = casos.flatMap((caso) => [false, true].map((torpe) => ({ ...caso, torpe })))
const hechas = await juega(partidas)
const de = (modo, anillo, torpe, primera = false) => hechas.filter((_, i) => {
  const p = partidas[i]
  return p.modo === modo && p.anillo === anillo && p.torpe === torpe && p.primera === primera
})

const suma = (objeto) => Object.values(objeto).reduce((a, b) => a + b, 0)
console.log(`## El jugador tipo\n\nMedia de ${pedido.semillas.length} semillas al llegar a cada anillo. `
  + 'La escuadra, la de la semilla 1.\n')
tabla(['anillo', 'máquinas', 'escuadra', 'módulos montados (niveles)', 'niveles del tirador'],
  pedido.anillos.map((anillo) => {
    const fotos = jugador[anillo]
    return [
      anillo, decimal(media(fotos.map((f) => f.maquinas.length))), chasisDe(fotos[0].escuadra),
      redonda(media(fotos.map((f) => f.maquinas.reduce((a, m) => a + suma(m.modulos), 0)))),
      redonda(media(fotos.map((f) => suma(f.tirador)))),
    ]
  }))

const porciento = (lista) => (100 * lista.filter((p) => p.ganada).length) / lista.length
for (const modo of pedido.modos) {
  const n = pedido.partidas[modo]
  const saqueo = modo === 'saqueo'
  console.log(`## ${NOMBRES[modo]}\n\n${n} partidas por anillo y jugador. `
    + (saqueo ? '«Ganar» es volver en la nave. ' : '')
    + 'Segundos: media de las que gana el bueno. Averiadas: máquinas que caen por partida.\n')
  const filas = []
  let atascadas = 0
  for (const anillo of pedido.anillos) {
    for (const primera of modo === 'nido' && anillo === 2 ? [false, true] : [false]) {
      const bueno = de(modo, anillo, false, primera)
      if (!bueno.length) continue
      const torpe = de(modo, anillo, true, primera)
      atascadas += [...bueno, ...torpe].filter((p) => p.atascada).length
      const [b, t, meta] = [porciento(bueno), porciento(torpe), objetivo(anillo)]
      const veredicto = t > meta ? 'sobra: fácil' : b < meta ? 'no llega: difícil' : 'dentro'
      filas.push([
        primera ? `${anillo} (el primer nido)` : anillo, `${meta} %`, `${redonda(b)} %`, `${redonda(t)} %`,
        redonda(media(bueno.filter((p) => p.ganada).map((p) => p.segundos))),
        `${decimal(media(bueno.map((p) => p.caidos)))} / ${decimal(media(torpe.map((p) => p.caidos)))}`,
        veredicto,
      ])
    }
  }
  tabla(['anillo', 'objetivo', 'bueno', 'torpe', 'segundos', 'averiadas (bueno / torpe)', 'veredicto'],
    filas)
  if (atascadas) console.log(`Sin acabar al llegar al tiempo máximo (cuentan como perdidas): ${atascadas}.\n`)
  if (modo === 'pilones' || modo === 'oruga') {
    console.log('Lo que manda el motor por anillo (primera partida de cada uno):\n')
    tabla(['anillo', 'nivel', 'ritmo de los bichos', 'vida', 'daño'], pedido.anillos.map((anillo) => {
      const d = casos.find((c) => c.modo === modo && c.anillo === anillo).datos.dificultad
      return [anillo, d.nivel, d.ritmo, d.vida, d.dano].map((x) => String(x).replace('.', ','))
    }))
  }
}

console.log('## La economía\n')
console.log('Monedas, media de las semillas. La «siguiente mejora» es la barra más barata que le queda al '
  + 'jugador tipo al llegar. «Celda» es botín más cofre; «saqueo», lo que cobra de media '
  + (pedido.modos.includes('saqueo') ? `el bueno y el torpe (${pedido.partidas.saqueo} saqueos cada uno).\n`
    : 'cada jugador (sin medir: no se ha pedido el saqueo).\n'))
tabla(['anillo', 'paga una celda', 'paga un saqueo (bueno / torpe)', 'siguiente mejora',
  'celdas para comprarla', 'saqueos para comprarla (bueno / torpe)', 'saqueo / celda'],
pedido.anillos.map((anillo) => {
  const fotos = jugador[anillo]
  const celda = media(fotos.map((f) => f.paga_celda))
  const precios = fotos.map((f) => f.siguiente).filter((p) => p !== null)
  const precio = media(precios)
  const [b, t] = [false, true].map((torpe) => media(de('saqueo', anillo, torpe).map((p) => p.cobra)))
  const veces = (paga) => (precio === null || !paga ? '—' : decimal(precio / paga))
  return [anillo, redonda(celda), `${redonda(b)} / ${redonda(t)}`, redonda(precio), veces(celda),
    `${veces(b)} / ${veces(t)}`, b === null ? '—' : decimal(b / celda)]
}))

console.error(`${partidas.length} partidas en ${Math.round((Date.now() - empieza) / 1000)} s, `
  + `en ${availableParallelism()} núcleos.`)
