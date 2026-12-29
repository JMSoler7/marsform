/**
 * Mira dónde caen los cráteres, los túneles y las chimeneas del campo y qué luz le toca a cada celda,
 * sin pintar nada. Por la entrada llega `{ semillas, anillos, celdas }` (`celdas`, las semillas de
 * las que se quiere la luz); por la salida:
 *
 * - `hueco`: lo que queda, en el peor caso, entre el borde de fuera de cualquiera de ellos y el eje
 *   del muro (los ocho lados de la celda, con sus postes);
 * - `dentro`: cuántos tienen el centro dentro de la celda;
 * - `crateres`, `tuneles` y `chimeneas`: la media de cada uno por anillo;
 * - `luces`: la de cada una de las `celdas`, en el anillo 1 y en el 2.
 *
 * Lo usan las pruebas del servidor (`tests_muralla.py`).
 */
import { text } from 'node:stream/consumers'
import { createServer } from 'vite'

const { semillas, anillos, celdas = [] } = JSON.parse(await text(process.stdin))
const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const { campo, luzDe, REBORDE } = await vite.ssrLoadModule('/src/game/muralla/campo.js')
const { piedras } = await vite.ssrLoadModule('/src/game/muralla/piedras.js')
const { cerca, dentro, P, tramos } = await vite.ssrLoadModule('/src/game/muralla/geometria.js')

// Los siete tramos y, del último poste al primero, la muralla de la colonia.
const [a, b] = [P.at(-1), P[0]]
const len = Math.hypot(b[0] - a[0], b[1] - a[1])
const lados = [...tramos(), { a, len, dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len }]

const salida = {
  hueco: Infinity,
  dentro: 0,
  anillos: {},
  luces: Object.fromEntries([1, 2].map((anillo) => [anillo, celdas.map((s) => luzDe(s, anillo))])),
}
for (const anillo of anillos) {
  const suma = { crateres: 0, tuneles: 0, chimeneas: 0 }
  for (let semilla = 1; semilla <= semillas; semilla++) {
    const { crateres, chimeneas } = campo(semilla, anillo)
    const rocas = piedras(semilla).filter((o) => chimeneas.has(o.i))
    const todos = [...crateres.map((c) => ({ ...c, borde: c.r + REBORDE })),
      ...rocas.map((o) => ({ ...o, borde: o.r }))]
    for (const o of todos) {
      if (dentro(o.x, o.z)) salida.dentro++
      salida.hueco = Math.min(salida.hueco, ...lados.map((s) => cerca(s, o.x, o.z)[2] - o.borde))
    }
    suma.crateres += crateres.length
    suma.tuneles += crateres.filter((c) => c.tunel).length
    suma.chimeneas += rocas.length
  }
  salida.anillos[anillo] = Object.fromEntries(
    Object.entries(suma).map(([clave, n]) => [clave, n / semillas]))
}
await vite.close()
console.log(JSON.stringify(salida))
