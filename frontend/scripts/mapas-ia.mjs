/** PROTOTIPO. Mide los mapas sin pintar: `node scripts/mapas-ia.mjs MAPA NIVEL PARTIDAS [torpe]`. */
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { juegaPaso } from './muralla-ia.mjs'
import * as T from './muralla-torpe.mjs'
const [mapa, nivel, n, torpe] = process.argv.slice(2)
const v = await createServer({ configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
const { crearPartida } = await v.ssrLoadModule('/src/game/muralla/simulacion.js')
const { MAPAS } = await v.ssrLoadModule('/src/game/muralla/mapas.js')
const D = JSON.parse(readFileSync('src/mapas/datos.json', 'utf8'))
const filas = []
for (let k = 1; k <= n; k++) {
  const J = crearPartida({ ...structuredClone(D[nivel]), tirador: D.tirador, alturas: MAPAS[mapa]?.alturas ?? D.alturas, semilla: k * 7919, mapa })
  const estado = {}
  const juega = torpe ? T.juegaTorpe : juegaPaso
  let pico = 0, asoman = 0, sellados = 0, quieto = 0
  const antes = new Map()
  while (!J.S.end && J.S.t < 300) {
    juega(J, estado)
    // La IA también sella: si hay un túnel abierto cerca, el cañonazo es para él.
    const u = !process.env.NOSELLA && J.tuneles.find((o) => !o.dead)
    if (u) for (const b of J.bots) if (b.habilidad === 'canonazo' && !b.down && b.c <= 0 && Math.hypot(b.x - u.x, b.z - u.z) < 19 && (!torpe || J.S.t % 2 < 0.02)) {
      const m = { x: J.mando.x, z: J.mando.z }; Object.assign(J.mando, { x: u.x, z: u.z }); J.habilidad(b); Object.assign(J.mando, m)
    }
    J.paso(1 / 60)
    for (const e of J.sucesos) { if (e.tipo === 'sellado') sellados++; if (e.tipo === 'asoma') asoman++ }
    J.sucesos.length = 0
    pico = Math.max(pico, J.bugs.filter((b) => !b.dead).length)
    if (Math.round(J.S.t * 60) % 240 === 0) for (const b of J.bugs) {
      if (b.dead || b.fz > 0 || b.wind > 0) continue
      const p = antes.get(b.uid)
      if (p && b.run && Math.hypot(p[0] - b.x, p[1] - b.z) < 0.3) { quieto++; if (process.env.VER) console.log(J.S.t | 0, b.k, b.x.toFixed(1), b.z.toFixed(1), b.wp, b.seg?.i) }
      antes.set(b.uid, [b.x, b.z])
    }
  }
  filas.push({ g: J.S.ganada, t: J.S.duracion ?? J.S.t, pico, asoman, sellados, quieto, caidos: J.bots.filter((b) => b.down).length, restan: J.restan })
}
const med = (k) => (filas.reduce((a, f) => a + Number(f[k]), 0) / n).toFixed(1)
console.log(mapa.padEnd(12), nivel, torpe ?? 'ia', `gana ${filas.filter((f) => f.g).length}/${n} · ${med('t')} s · pico ${med('pico')} · asoman ${med('asoman')} · sellados ${med('sellados')} · quietos ${med('quieto')} · caídos ${med('caidos')} · restan ${med('restan')}`)
await v.close()
process.exit(0)
