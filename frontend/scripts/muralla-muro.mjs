/**
 * Comprueba que en «La muralla avanza» el muro solo sube matando y se cierra con el último bicho.
 * Por la entrada llega `{ casos: [{ dificultad, alturas, automatas, tirador, modo, inmortales }],
 * semillas }`. Con `modo: 'quietos'` los autómatas no se mueven y solo se dispara; con `'ia'` juega
 * la de `muralla-ia.mjs`, que los mueve y usa sus habilidades. Con `inmortales`, no caen.
 *
 * Por la salida, de cada caso, sumando sus partidas:
 *
 * - `ganadas`, de `partidas`, y lo que dura la más larga (`peor`);
 * - `antes`: veces ganada quedando alguno por matar; `despues`: veces sin nadie y sin ganar;
 * - `sin_baja`: pasos en que sube el muro sin que muera nadie; `descuadres`: pasos en que, quedando
 *   alguno, no queda muro libre que repartir;
 * - `roido` (metros de tramo que han roído o tumbado), `tumbados`, `gigantes` e `imanes`.
 *
 * Lo usan las pruebas del servidor (`tests_muralla.py`).
 */
import { text } from 'node:stream/consumers'
import { createServer } from 'vite'
import { juegaPaso } from './muralla-ia.mjs'

const { casos, semillas } = JSON.parse(await text(process.stdin))
const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const { crearPartida } = await vite.ssrLoadModule('/src/game/muralla/simulacion.js')

const DT = 1 / 30

/** Solo el tirador: al que más cerca esté de la colonia, sin llegar a bloquear el arma. */
function dispara(J) {
  const blanco = J.bugs.filter((b) => !b.dead).sort((a, c) => a.x - c.x)[0]
  if (blanco) J.mando.tiro = { x: blanco.x, z: blanco.z }
  J.mando.fuego = !!blanco && J.tirador.calor < 0.85
}

const falta = (J) => J.segs.reduce((a, s) => a + (s.lock ? 0 : (1 - s.h) * s.len), 0)

function juega({ modo, inmortales, ...caso }) {
  const m = {
    partidas: semillas, ganadas: 0, peor: 0, antes: 0, despues: 0, sin_baja: 0, descuadres: 0,
    roido: 0, tumbados: 0, gigantes: 0, imanes: 0,
  }
  const jugador = modo === 'ia' ? juegaPaso : dispara
  for (let semilla = 1; semilla <= semillas; semilla++) {
    const J = crearPartida({ semilla: semilla * 7919, ...caso })
    const roido = new Map()
    while (!J.S.end) {
      if (inmortales) for (const b of J.bots) b.hp = b.max
      const antes = { falta: falta(J), muertos: J.S.muertos }
      jugador(J)
      J.paso(DT)
      for (const e of J.sucesos) {
        if (e.tipo === 'tramoroto') m.tumbados++
        if (e.tipo === 'gigante') m.gigantes++
        if (e.tipo === 'remache') m.imanes++
      }
      J.sucesos.length = 0
      let encima = 0
      for (const b of J.bugs) {
        if (b.botin) roido.set(b.uid, Math.max(roido.get(b.uid) ?? 0, b.botin))
        if (!b.dead) encima += b.botin
      }
      if (J.S.muertos === antes.muertos && falta(J) < antes.falta - 1e-9) m.sin_baja++
      if (J.S.ganada && J.restan) m.antes++
      if (!J.restan && !J.S.ganada) m.despues++
      if (J.restan && !J.S.end && falta(J) - encima <= 0) m.descuadres++
    }
    for (const v of roido.values()) m.roido += v
    if (J.S.ganada) m.ganadas++
    m.peor = Math.max(m.peor, J.S.duracion)
  }
  return m
}

const salida = JSON.stringify(casos.map(juega))
await vite.close()
process.stdout.write(salida)
