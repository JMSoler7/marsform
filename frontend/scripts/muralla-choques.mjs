/**
 * Comprueba los choques de «La muralla avanza» sin pintar nada. Por la entrada llega
 * `{ casos: [{ dificultad, automatas }], semillas, alturas }` (sin `alturas`, las de aquí); por la
 * salida:
 *
 * - de las partidas de la IA: los `cruces` de un tramo cerrado, los de uno a medias sin saltar
 *   (`andando`), los `saltos`, las veces que un bicho se queda `encima` de un muro o está metido
 *   en una piedra (`enPiedra`), los `atascados` (mucho rato sin moverse, lejos del muro y de los
 *   autómatas) y cuántos `bichos` se han mirado;
 * - con un solo hueco, cada uno de los siete, y los autómatas apartados: de `sueltos`, los que han
 *   `entrado`;
 * - con todos los tramos a la misma altura (`ALTOS`) y los mismos bichos, cuántos han entrado
 *   `porAltura` al cabo de un rato;
 * - `altura` mínima de un muro cerrado del todo y bajo tras roerlo, en `roido`.
 *
 * Lo usan las pruebas del servidor (`tests_muralla.py`).
 */
import { text } from 'node:stream/consumers'
import { createServer } from 'vite'
import { juegaPaso } from './muralla-ia.mjs'

const { casos, semillas, alturas: pedidas } = JSON.parse(await text(process.stdin))
const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const { crearPartida, ASOMA, CASTAS } = await vite.ssrLoadModule('/src/game/muralla/simulacion.js')
const { cruza } = await vite.ssrLoadModule('/src/game/muralla/caminos.js')
const { piedras } = await vite.ssrLoadModule('/src/game/muralla/piedras.js')
const { cerca, dentro } = await vite.ssrLoadModule('/src/game/muralla/geometria.js')

const DT = 1 / 30
const ALTURAS = [
  [0.42, 0.22, 0, 0, 0, 0.22, 0.42],
  [0.15, 0.15, 0.15, 0, 0.15, 0.15, 0.15],
  [0.3, 0.2, 0.14, 0.13, 0.14, 0.2, 0.3],
]
const ALTOS = [0.2, 0.6, 0.9, 1]
// Desde dónde llegan los que se sueltan a mano.
const DESDE = [[26, 0], [20, 17], [20, -17], [0, 19], [0, -19], [-9, 16], [-9, -16]]
const salida = {
  cruces: 0, andando: 0, saltos: 0, encima: 0, enPiedra: 0, atascados: 0, bichos: 0, sueltos: 0,
  entrado: 0, porAltura: ALTOS.map(() => 0),
}

/** Un paso, mirando que nadie atraviese lo que no debe. */
function paso(J, rocas, rastro) {
  const antes = new Map(J.bugs.map((b) => [b.uid, [b.x, b.z, !!b.salta]]))
  const muros = J.segs.filter((s) => s.h >= ASOMA).map((s) => ({ ...s }))
  J.paso(DT)
  J.sucesos.length = 0
  for (const b of J.bugs) {
    const a = antes.get(b.uid)
    for (const s of a ? muros : []) {
      if (!cruza(s, a[0], a[1], b.x, b.z)) continue
      if (s.h >= 1) salida.cruces++
      else if (!a[2]) salida.andando++
    }
    if (a && !a[2] && b.salta) salida.saltos++
    // Vivo y en el suelo, nadie se queda sobre un muro.
    if (a && !b.dead && !b.fly && !b.salta && muros.some((s) => cerca(s, b.x, b.z)[2] < 0.3)) {
      salida.encima++
    }
    if (rocas.some((o) => Math.hypot(b.x - o.x, b.z - o.z) < o.r + CASTAS[b.k].s * 0.9 - 0.05)) {
      salida.enPiedra++
    }
    if (!rastro) continue
    let r = rastro.get(b.uid)
    if (!r) {
      r = { x: b.x, z: b.z, t: J.S.t }
      rastro.set(b.uid, r)
      salida.bichos++
    }
    // Quieto con motivo: helado, aturdido, royendo o esperando turno en el muro, o mordiendo.
    const ocupado = b.dead || b.fly || b.fz > 0 || b.stun > 0 || J.S.end
      || J.segs.some((s) => s.h >= ASOMA && cerca(s, b.x, b.z)[2] < 6)
      || J.bots.some((o) => !o.down && Math.hypot(o.x - b.x, o.z - b.z) < 6)
    if (ocupado || Math.hypot(b.x - r.x, b.z - r.z) > 1.5) Object.assign(r, { x: b.x, z: b.z, t: J.S.t })
    else if (J.S.t - r.t > 6) {
      salida.atascados++
      r.t = J.S.t
    }
  }
}

for (const { dificultad, automatas } of casos) {
  for (let semilla = 1; semilla <= semillas; semilla++) {
    for (const alturas of pedidas ?? ALTURAS) {
      const J = crearPartida({ semilla: semilla * 7919, dificultad, alturas, automatas })
      const rocas = piedras(semilla * 7919).filter((o) => o.r)
      const rastro = new Map()
      while (!J.S.end) {
        juegaPaso(J)
        paso(J, rocas, rastro)
      }
    }
  }
}

// Con un solo hueco, desde todos lados llegan y entran.
const { dificultad, automatas } = casos[0]
for (let semilla = 1; semilla <= semillas; semilla++) {
  for (let hueco = 0; hueco < 7; hueco++) {
    const alturas = [1, 1, 1, 1, 1, 1, 1].map((h, i) => (i === hueco ? 0 : h))
    const J = crearPartida({
      semilla: semilla * 7919, alturas, automatas: automatas.slice(0, 1),
      dificultad: { ...dificultad, tope: 0, horda: 0, gigantes: 0 },
    })
    const rocas = piedras(semilla * 7919).filter((o) => o.r)
    // El autómata, lejos y averiado: que no haya a quién perseguir.
    Object.assign(J.bots[0], { down: true, x: -10, z: 0 })
    const puestos = DESDE.map(([x, z]) => J.bicho(0, x, z))
    J.bicho(1, 24, 12)
    const lista = [...J.bugs]
    const dentroYa = new Set()
    for (let t = 0; t < 30; t += DT) {
      // Sin autómatas en pie la partida se daría por perdida.
      J.S.end = 0
      paso(J, rocas, null)
      for (const b of lista) if (dentro(b.x, b.z)) dentroYa.add(b.uid)
    }
    salida.sueltos += puestos.length + 1
    salida.entrado += dentroYa.size
  }
}

// Cuanto más altos los tramos, menos saltan; cerrados, ninguno.
for (let semilla = 1; semilla <= semillas; semilla++) {
  ALTOS.forEach((alto, i) => {
    const J = crearPartida({
      semilla: semilla * 7919, alturas: Array(7).fill(alto), automatas: automatas.slice(0, 1),
      dificultad: { ...dificultad, tope: 0, horda: 0, gigantes: 0 },
    })
    const rocas = piedras(semilla * 7919).filter((o) => o.r)
    Object.assign(J.bots[0], { down: true, x: -10, z: 0 })
    const lista = [0, 1, 2].flatMap(() => DESDE.map(([x, z]) => J.bicho(0, x, z)))
    const dentroYa = new Set()
    for (let t = 0; t < 8; t += DT) {
      J.S.end = 0
      // Roer no los baja: se mide cada altura.
      for (const s of J.segs) s.h = alto
      paso(J, rocas, null)
      for (const b of lista) if (dentro(b.x, b.z)) dentroYa.add(b.uid)
    }
    salida.porAltura[i] += dentroYa.size
  })
}

await vite.close()
process.stdout.write(JSON.stringify(salida))
