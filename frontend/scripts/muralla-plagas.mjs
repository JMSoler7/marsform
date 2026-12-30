/**
 * Comprueba las tres castas de las plagas sin pintar nada. Por la entrada llega `{ dificultad,
 * automatas, tirador, castas, celdas, semillas }` (`celdas`: casos `{ dificultad, automatas }` con
 * plaga, para jugarlas enteras con la IA de `muralla-ia.mjs`); por la salida:
 *
 * - `alado`: el daño que le hacen los cañones (`canon`), si la bala lo mata (`bala`), si cruza un
 *   muro cerrado (`cruza`) y, congelado, si cae (`cae`);
 * - `reventon`: la vida que pierden el vecino (`vecino`) y el autómata (`automata`), cuántos caen en
 *   cadena (`cadena`), lo que pierde el vecino de uno helado (`helado`) y los segundos que tarda en
 *   reventar solo junto a su presa (`solo`);
 * - `escupidor`: a qué distancia del centro escupe (`lejos`), el calor que deja una gota (`calor`),
 *   los segundos hasta la primera y entre dos (`cada`);
 * - `celdas`: por cada caso y semilla, si se acaba (`acabada`), si se gana, lo más que ha habido de
 *   escupidores vivos y cuántas castas de plaga han salido.
 *
 * Lo usan las pruebas del servidor (`tests_muralla.py`).
 */
import { text } from 'node:stream/consumers'
import { createServer } from 'vite'
import { juegaPaso } from './muralla-ia.mjs'

const {
  dificultad, automatas, tirador, castas, celdas, semillas,
} = JSON.parse(await text(process.stdin))
const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const {
  crearPartida, ALADO, REVENTON, ESCUPIDOR,
} = await vite.ssrLoadModule('/src/game/muralla/simulacion.js')

const DT = 1 / 30

/** Una partida sin horda ni gigantes, con los autómatas quietos, sin recarga, donde se pidan. */
function partida({ alturas = [0, 0, 0, 0, 0, 0, 0], bots = [-10, 12] } = {}) {
  const J = crearPartida({
    semilla: 1, alturas, automatas, tirador, castas,
    dificultad: { ...dificultad, horda: 0, gigantes: 0 },
  })
  J.bots.forEach((b) => Object.assign(b, { x: bots[0], z: bots[1], tx: bots[0], tz: bots[1] }))
  return J
}
function avanza(J, segundos, cada) {
  for (let t = 0; t < segundos; t += DT) {
    J.S.end = 0
    J.paso(DT)
    cada?.(t)
  }
}

const salida = {}

{
  // El cañón de un autómata, con el alado encima.
  const J = partida({ bots: [4, 0] })
  const b = J.bicho(ALADO, 7, 0)
  b.sp = 0
  avanza(J, 1.5)
  const canon = b.hp0 - b.hp
  const K = partida()
  const o = K.bicho(ALADO, 4, 0)
  Object.assign(K.mando, { tiro: { x: 4, z: 0 }, fuego: true })
  avanza(K, 0.3)
  // Un muro cerrado no lo para.
  const M = partida({ alturas: [1, 1, 1, 1, 1, 1, 1], bots: [0, 0] })
  M.bots.forEach((x) => { x.stun = 99 })
  const c = M.bicho(ALADO, 19, 0)
  avanza(M, 3)
  // Helado, cae.
  const H = partida({ bots: [4, 0] })
  const h = H.bicho(ALADO, 8, 0)
  H.bots[0].habilidad = 'congelar'
  Object.assign(H.mando, { x: 8, z: 0 })
  H.habilidad(H.bots[0])
  avanza(H, 1.5)
  salida.alado = { canon, bala: !!o.dead, cruza: c.x < 8, cae: !!h.dead && h.y === 0 }
}

{
  const quietos = (J, ...sitios) => sitios.map(([k, x, z]) => {
    const b = J.bicho(k, x, z)
    b.stun = 99
    return b
  })
  const mata = (J, b) => {
    Object.assign(J.mando, { tiro: { x: b.x, z: b.z }, fuego: true })
    for (let t = 0; t < 2 && !b.dead; t += DT) avanza(J, DT)
    J.mando.fuego = false
    avanza(J, 1)
  }
  const J = partida({ bots: [4, 2.5] })
  J.bots.forEach((x) => { x.disparo = 0 })
  const antes = J.bots[0].hp
  const [r, vecino] = quietos(J, [REVENTON, 4, 0], [2, 6.5, 0])
  mata(J, r)
  const automata = antes - J.bots[0].hp
  const C = partida()
  const fila = quietos(C, [REVENTON, 0, 0], [REVENTON, 3, 0], [REVENTON, 6, 0])
  mata(C, fila[0])
  const H = partida()
  const [rh, vh] = quietos(H, [REVENTON, 4, 0], [2, 6.5, 0])
  rh.fz = 99
  mata(H, rh)
  const S = partida({ bots: [4, 0] })
  S.bots.forEach((x) => { x.disparo = 0 })
  const s = S.bicho(REVENTON, 5.5, 0)
  let solo = 0
  for (; solo < 5 && !s.dead; solo += DT) avanza(S, DT)
  salida.reventon = {
    vecino: vecino.hp0 - vecino.hp, automata, cadena: fila.filter((b) => b.dead).length,
    helado: vh.hp0 - vh.hp, solo,
  }
}

{
  const J = partida()
  const b = J.bicho(ESCUPIDOR, 26, 0)
  // Con más de diez vivos no están en las últimas.
  for (let i = 0; i < 11; i++) J.bicho(0, 30 + i * 2, 20).stun = 999
  const gotas = []
  let lejos = 0
  let antes = 0
  avanza(J, 20, (t) => {
    for (const e of J.sucesos) {
      if (e.tipo === 'escupe') lejos = Math.hypot(b.x, b.z)
      if (e.tipo === 'acido') gotas.push({ t, calor: J.tirador.calor - antes })
    }
    J.sucesos.length = 0
    antes = J.tirador.calor
  })
  salida.escupidor = {
    lejos, gotas: gotas.length, calor: gotas[0]?.calor, cada: gotas[1]?.t - gotas[0]?.t,
  }
}

salida.celdas = []
for (const celda of celdas) {
  for (let semilla = 1; semilla <= semillas; semilla++) {
    const J = crearPartida({
      semilla: semilla * 7919, tirador, castas, alturas: celda.alturas,
      automatas: celda.automatas, dificultad: celda.dificultad,
    })
    let escupidores = 0
    const plaga = new Set()
    while (!J.S.end) {
      juegaPaso(J)
      J.paso(DT)
      J.sucesos.length = 0
      let n = 0
      for (const b of J.bugs) {
        if (b.k > 2) plaga.add(b.uid)
        if (b.k === ESCUPIDOR && !b.dead) n++
      }
      escupidores = Math.max(escupidores, n)
    }
    salida.celdas.push({
      plaga: celda.dificultad.plaga.key, anillo: celda.dificultad.anillo, semilla,
      ganada: J.S.ganada, segundos: Math.round(J.S.duracion), restan: J.restan, escupidores,
      nuevas: plaga.size,
    })
  }
}

await vite.close()
process.stdout.write(JSON.stringify(salida))
