/** PROTOTIPO. `node scripts/conquistas-ia.mjs SITIO NIVEL PARTIDAS TORPE` */
import { readFileSync } from 'node:fs'
import { crearConquista } from '../src/game/conquistas/simulacion.js'
import { crearIA } from '../src/game/conquistas/ia.js'
const [sitio, nivel, n, torpe = 0.4] = process.argv.slice(2)
const { automatas } = JSON.parse(readFileSync('src/mapas/datos.json', 'utf8')).normal
const filas = []; const a0 = performance.now(); let pasos = 0; let error = 0
for (let k = 1; k <= n; k++) {
  const J = crearConquista({ sitio, nivel, semilla: k * 7919, automatas: structuredClone(automatas) })
  const ia = crearIA(J, { torpe: +torpe, semilla: k })
  let pico = 0; let quietos = 0; let choques = 0; let apagados = 0; const antes = new Map()
  while (!J.S.fin && J.S.t < 400) {
    ia(1 / 60); J.paso(1 / 60); pasos++
    for (const e of J.sucesos) { if (e.tipo === 'aturdido') choques++; if (e.tipo === 'apagado') apagados++ }
    J.sucesos.length = 0
    pico = Math.max(pico, J.bichos.length)
    if (!Number.isFinite(J.yo.x + J.yo.z)) { error++; break }
    if (pasos % 240 === 0) for (const b of J.bichos) { const p = antes.get(b.uid); if (p && b.run && Math.hypot(p[0] - b.x, p[1] - b.z) < 0.4) { quietos++; if (process.env.VER) console.log(b.k, b.x.toFixed(1), b.z.toFixed(1), b.va && [b.va.x | 0, b.va.z | 0]) } antes.set(b.uid, [b.x, b.z]) }
  }
  filas.push({ g: J.S.fin === 'ganas', t: J.S.t, pico, quietos, choques, apagados, causa: J.S.causa, parte: J.S.parte })
}
const med = (k) => (filas.reduce((a, f) => a + Number(f[k]), 0) / n).toFixed(1)
console.log(sitio.padEnd(8), nivel.padEnd(6), 'torpe', torpe, `gana ${filas.filter((f) => f.g).length}/${n} · ${med('t')} s · pico ${med('pico')} · quietos ${med('quietos')} · aturdido ${med('choques')} · apagados ${med('apagados')} · hecho ${(med('parte') * 100).toFixed(0)}% · ${((performance.now() - a0) / pasos).toFixed(2)} ms/paso${error ? ` · ERROR ${error}` : ''}`, [...new Set(filas.map((f) => f.causa).filter(Boolean))].join('; '))
