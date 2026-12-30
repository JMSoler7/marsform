/**
 * Comprueba las castas de las plagas de «La muralla avanza» (#824) sin pintar nada. Por la entrada
 * llega `{ casos: [{ dificultad, alturas, automatas, tirador }], partidas }`, cada caso con su
 * `plaga` (el primero, con las tres castas); por la salida:
 *
 * - `alado`: la vida que pierde, de 0 a 1, en unos segundos junto a un autómata que dispara
 *   (`canones`) y ahí mismo un menudo (`menudo`); si el hielo lo tumba (`hielo`), si lo matan el
 *   tirador apuntando a donde se ve (`tirador`) y un estallido (`estallido`), y si pasa por encima
 *   de un muro cerrado (`pasa`);
 * - `reventon`: el daño a un bicho de al lado cuando muere (`estalla`) y cuando muere helado
 *   (`helado`), y lo que pierde un autómata con el reventón encima (`hiere`);
 * - `escupidor`: el `calor` que sube una gota, la vida que quita a los autómatas (`dano`), a cuánto
 *   del centro se para (`lejos`);
 * - `partidas`: por cada caso, las ganadas, las que no acaban (`eternas`) y cuántos salen de cada
 *   casta (`salen`).
 *
 * Lo usan las pruebas del servidor (`tests_muralla.py`).
 */
import { text } from 'node:stream/consumers'
import { createServer } from 'vite'
import { juegaPaso } from './muralla-ia.mjs'

const { casos, partidas } = JSON.parse(await text(process.stdin))
const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const { crearPartida } = await vite.ssrLoadModule('/src/game/muralla/simulacion.js')

const DT = 1 / 30

/** Una partida sin horda, con el primer autómata en el centro y los demás averiados y lejos. */
function vacia({ alturas = [0, 0, 0, 0, 0, 0, 0], solo = true } = {}) {
  const J = crearPartida({
    ...casos[0], semilla: 1, alturas, dificultad: { ...casos[0].dificultad, horda: 0, gigantes: 0 },
  })
  J.bots.forEach((b, i) => {
    if (i || !solo) Object.assign(b, { down: true, x: -10, z: 12 })
    else Object.assign(b, { x: 0, z: 0, tx: 0, tz: 0 })
  })
  return J
}

/** Avanza `s` segundos sin que la partida se dé por acabada. `cada`, en cada paso. */
function pasa(J, s, cada = () => {}) {
  for (let t = 0; t < s; t += DT) {
    J.S.end = 0
    cada()
    J.paso(DT)
    J.sucesos.length = 0
  }
}
const pierde = (o) => 1 - Math.max(0, o.dead ? 0 : o.hp) / o.hp0
const quieto = (b, x, z) => () => Object.assign(b, { x, z, stun: 1 })

const alado = {}
{
  const J = vacia()
  const b = J.casta('alado', 5, 0)
  pasa(J, 3, quieto(b, 5, 0))
  alado.canones = pierde(b)
}
{
  const J = vacia()
  const b = J.bicho(0, 5, 0)
  pasa(J, 3, quieto(b, 5, 0))
  alado.menudo = pierde(b)
}
{
  const J = vacia({ solo: false })
  const b = J.casta('alado', 5, 0)
  b.fz = 2
  pasa(J, 0.2)
  alado.hielo = b.dead
}
{
  const J = vacia({ solo: false })
  const b = J.casta('alado', 5, 0)
  J.mando.fuego = true
  pasa(J, 2, () => {
    quieto(b, 5, 0)()
    const [x, z] = J.aparente(b)
    Object.assign(J.mando, { tiro: { x, z }, fuego: true })
  })
  alado.tirador = b.dead
}
{
  const J = vacia()
  const b = J.casta('alado', 5, 0)
  Object.assign(J.mando, { x: 5, z: 0 })
  J.habilidad(J.bots[0])
  pasa(J, 2, quieto(b, 5, 0))
  alado.estallido = b.dead
}
{
  const J = vacia({ alturas: [1, 1, 1, 1, 1, 1, 1] })
  J.bots[0].hp = J.bots[0].hp0 = 1e6
  const b = J.casta('alado', 20, 0)
  let cerca = Infinity
  pasa(J, 6, () => { cerca = Math.min(cerca, Math.hypot(b.x, b.z)) })
  alado.pasa = cerca < 3
}

const reventon = {}
for (const [clave, fz] of [['estalla', 0], ['helado', 3]]) {
  const J = vacia({ solo: false })
  const b = J.casta('reventon', 5, 0)
  const vecino = J.bicho(2, 7.5, 0)
  b.fz = fz
  J.golpea(b, 1e4)
  pasa(J, 0.5)
  reventon[clave] = vecino.hp0 - vecino.hp
}
{
  const J = vacia()
  const [bot] = J.bots
  const b = J.casta('reventon', 2, 0)
  // Que no lo mate antes de hincharse.
  b.hp = b.hp0 = 1e6
  const antes = bot.hp
  let minimo = antes
  pasa(J, 2.5, () => { minimo = Math.min(minimo, bot.hp) })
  reventon.hiere = b.dead ? antes - minimo : 0
}

const escupidor = {}
{
  const J = vacia()
  const b = J.casta('escupidor', 24, 0)
  // Con más bichos esperando que los últimos, que van directos.
  for (let i = 0; i < 14; i++) J.bicho(0, 40, i)
  const lejanos = J.bugs.filter((o) => o !== b)
  const vida = J.bots[0].hp
  let calor = 0
  pasa(J, 9, () => {
    lejanos.forEach((o, i) => quieto(o, 40, i)())
    calor = Math.max(calor, J.tirador.calor)
  })
  Object.assign(escupidor, { calor, dano: vida - J.bots[0].hp, lejos: Math.hypot(b.x, b.z) })
}

const jugadas = casos.map((caso) => {
  const cuenta = { ganadas: 0, eternas: 0, salen: {} }
  for (let k = 1; k <= partidas; k++) {
    const J = crearPartida({ ...caso, semilla: k * 7919 })
    const vistos = new Set()
    while (!J.S.end && J.S.t < 240) {
      juegaPaso(J)
      J.paso(DT)
      J.sucesos.length = 0
      for (const b of J.bugs) {
        if (!b.tipo || vistos.has(b.uid)) continue
        vistos.add(b.uid)
        cuenta.salen[b.tipo] = (cuenta.salen[b.tipo] ?? 0) + 1
      }
    }
    if (!J.S.end) cuenta.eternas++
    if (J.S.ganada) cuenta.ganadas++
  }
  return cuenta
})

await vite.close()
process.stdout.write(JSON.stringify({ alado, reventon, escupidor, partidas: jugadas }))
