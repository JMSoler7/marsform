/**
 * Comprueba el tirador de «La muralla avanza» sin pintar nada. Por la entrada llega `{ dificultad,
 * automatas, tirador }`; por la salida:
 *
 * - `menudo` y `tras_el_muro`: las balas que hacen falta para un bicho menudo, delante y al otro
 *   lado de un muro cerrado; `despedido`, si el que cae sale por los aires; `clic`, los tiros de un
 *   clic más corto que un paso;
 * - apuntando lejos de un bicho: los `fallos` y el `dano_al_fallar`;
 * - con el gatillo apretado: los segundos `hasta_bloquear`, los `tiros_bloqueada`, lo que dura el
 *   `bloqueo` y los `tiros_despues`; suelto un rato, el calor que queda (`frio`);
 * - `sin_disparar` y `al_disparar`: si con todos los tramos llenos se cierra el muro antes y después
 *   del primer tiro;
 * - `gigante`: la vida que le queda, de 0 a 1, tras una ráfaga hasta el bloqueo.
 *
 * Lo usan las pruebas del servidor (`tests_muralla.py`).
 */
import { text } from 'node:stream/consumers'
import { createServer } from 'vite'

const { dificultad, automatas, tirador } = JSON.parse(await text(process.stdin))
const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const { crearPartida } = await vite.ssrLoadModule('/src/game/muralla/simulacion.js')

const DT = 1 / 30

/** Una partida sin horda ni gigantes, con los autómatas averiados y lejos. */
function partida(alturas = [0, 0, 0, 0, 0, 0, 0]) {
  const J = crearPartida({
    semilla: 1, alturas, automatas, tirador,
    dificultad: { ...dificultad, horda: 0, gigantes: 0 },
  })
  J.bots.forEach((b) => Object.assign(b, { down: true, x: -10, z: 12 }))
  return J
}

/** Avanza un paso y devuelve los tiros que han salido. */
function paso(J, quieto) {
  // Sin autómatas en pie la partida se da por perdida y suelta el gatillo: se deshace.
  const { fuego } = J.mando
  J.S.end = 0
  if (quieto) Object.assign(quieto.b, { x: quieto.x, z: quieto.z, stun: 1 })
  J.paso(DT)
  J.mando.fuego = fuego
  const tiros = J.sucesos.filter((e) => e.tipo === 'tiro')
  J.sucesos.length = 0
  return tiros
}

/** Las balas que hacen falta para tumbar a un menudo quieto en (x, z). */
function tumba(J, x, z) {
  const quieto = { b: J.bicho(0, x, z), x, z }
  Object.assign(J.mando, { tiro: { x, z }, fuego: true })
  let balas = 0
  for (let t = 0; t < 3 && !quieto.b.dead; t += DT) balas += paso(J, quieto).length
  return { balas: quieto.b.dead ? balas : 0, volando: quieto.b.fly }
}

const delante = tumba(partida(), 4, 0)
const detras = tumba(partida([1, 1, 1, 1, 1, 1, 1]), 18, 0)
const salida = { menudo: delante.balas, despedido: delante.volando, tras_el_muro: detras.balas }

{
  const J = partida()
  J.mando.pulso = true
  salida.clic = paso(J).length + paso(J).length
}

{
  const J = partida()
  const quieto = { b: J.bicho(0, 4, 0), x: 4, z: 0 }
  Object.assign(J.mando, { tiro: { x: 4, z: 6 }, fuego: true })
  let fallos = 0
  for (let t = 0; t < 2; t += DT) fallos += paso(J, quieto).filter((e) => !e.dio).length
  Object.assign(salida, { fallos, dano_al_fallar: quieto.b.hp0 - quieto.b.hp })
}

{
  const J = partida()
  J.mando.fuego = true
  let t = 0
  for (; !J.tirador.bloqueada && t < 30; t += DT) paso(J)
  let bloqueo = 0
  let tiros = 0
  for (; J.tirador.bloqueada && bloqueo < 30; bloqueo += DT) tiros += paso(J).length
  let despues = 0
  for (let i = 0; i < 15; i++) despues += paso(J).length
  J.mando.fuego = false
  for (let s = 0; s < 3; s += DT) paso(J)
  Object.assign(salida, {
    hasta_bloquear: t, bloqueo, tiros_bloqueada: tiros, tiros_despues: despues,
    frio: J.tirador.calor,
  })
}

{
  const J = partida()
  const quieto = { b: J.bicho(2, 6, 0), x: 6, z: 0 }
  Object.assign(J.mando, { tiro: { x: 6, z: 0 }, fuego: true })
  for (let t = 0; !J.tirador.bloqueada && t < 30; t += DT) paso(J, quieto)
  salida.gigante = quieto.b.hp / quieto.b.hp0
}

{
  const J = partida()
  J.segs.forEach((s) => { s.h = 1 })
  const cierra = () => {
    for (let t = 0; t < 1; t += DT) paso(J)
    return J.segs.every((s) => s.lock)
  }
  salida.sin_disparar = cierra()
  J.mando.pulso = true
  salida.al_disparar = cierra()
}

await vite.close()
process.stdout.write(JSON.stringify(salida))
