/** PROTOTIPO. `node scripts/conquistas-ia.mjs SITIO NIVEL PARTIDAS TORPE|prisas` */
import { readFileSync } from 'node:fs'
import { crearConquista, NIVELES } from '../src/game/conquistas/simulacion.js'
import { crearIA } from '../src/game/conquistas/ia.js'
const [sitio, nivel, n, torpe = 0.4] = process.argv.slice(2)
const { automatas } = JSON.parse(readFileSync('src/mapas/datos.json', 'utf8')).normal
// Para probar cifras: `CIFRAS='1,1.4,.6,1.3'` (ritmo, vida, daño, aguante).
if (process.env.CIFRAS) { const [ritmo, vida, dano, cosa] = process.env.CIFRAS.split(',').map(Number); NIVELES[nivel] = { ritmo, vida, dano, cosa } }
const filas = []; let pasos = 0; const lentos = []; let suma = 0
for (let k = 1; k <= n; k++) {
  const J = crearConquista({ sitio, nivel, semilla: k * 7919, automatas: structuredClone(automatas) })
  const ia = crearIA(J, torpe === 'prisas' ? { torpe: 0.5, semilla: k, prisas: true } : { torpe: Math.abs(+torpe), semilla: k, sola: +torpe < 0 })
  const f = { pico: 0, vivos: 0, muestras: 0, apagados: 0, quietos: 0, malo: 0 }; const antes = new Map()
  while (!J.S.fin && J.S.t < 300) {
    ia(1 / 60)
    const a = performance.now(); J.paso(1 / 60); const ms = performance.now() - a
    suma += ms; pasos++; lentos.push(ms)
    for (const e of J.sucesos) if (e.tipo === 'apagado') f.apagados++
    J.sucesos.length = 0
    if (pasos % 30 === 0) { const v = J.bichos.filter((b) => !b.dormido).length; f.pico = Math.max(f.pico, v); f.vivos += v; f.muestras++ }
    if (pasos % 240 === 0) for (const b of J.bichos) {
      if (!Number.isFinite(b.x + b.z + b.hp) || J.canon.pared(b.x, b.z).d > 0.6) f.malo++
      const p = antes.get(b.uid); const m = b.va ?? J.yo
      if (p && b.run && Math.hypot(p[0] - b.x, p[1] - b.z) < 0.3 && Math.hypot(m.x - b.x, m.z - b.z) > 7) { f.quietos++; if (process.env.VER) console.log(b.k, b.x.toFixed(1), b.z.toFixed(1), '→', m.x.toFixed(1), m.z.toFixed(1)) }
      antes.set(b.uid, [b.x, b.z])
    }
  }
  const o = J.modo.oruga
  filas.push({ ...f, g: J.S.fin === 'ganas', t: J.S.t, vivos: f.vivos / f.muestras, muertos: J.S.muertos, causa: J.S.causa || (J.S.fin ? '' : 'NO ACABA'), queda: o ? o.hp / o.max : 0 })
}
lentos.sort((a, b) => a - b)
const med = (k, d = 0) => (filas.reduce((a, f) => a + Number(f[k]), 0) / n).toFixed(d)
const causas = {}; for (const f of filas) if (f.causa) causas[f.causa] = (causas[f.causa] ?? 0) + 1
console.log(`${sitio.padEnd(9)} ${nivel.padEnd(7)} ${String(torpe).padEnd(6)} gana ${filas.filter((f) => f.g).length}/${n} · ${med('t')} s · vivos ${med('vivos')} (pico ${med('pico')}) · muertos ${med('muertos')} · apagados ${med('apagados', 1)} · oruga ${(med('queda', 2) * 100).toFixed(0)}% · quietos ${med('quietos', 1)} · fuera ${med('malo', 1)} · ms ${(suma / pasos).toFixed(2)} p99 ${lentos[Math.floor(lentos.length * 0.99)].toFixed(1)} max ${lentos.at(-1).toFixed(0)}`, JSON.stringify(causas))
