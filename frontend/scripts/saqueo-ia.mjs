/** PROTOTIPO. Juega saqueos sin dibujo: `node scripts/saqueo-ia.mjs [cuántos] [tipo | carrera]`. */
import { crearSaqueo, TIPOS } from '../src/saqueo/simulacion.js'
import { crearIA } from '../src/saqueo/ia.js'
import { datosDe, MEJORAS, nueva, ofertas, precio } from '../src/saqueo/base.js'
const n = Number(process.argv[2] ?? 8)
const med = (l, f) => { const a = l.map(f).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : NaN }
export function juega(datos, o) {
  const J = crearSaqueo(datos); const ia = crearIA(J, o); let pico = 0; const t0 = performance.now()
  while (!J.S.fin && J.S.t < 500) { ia(1 / 30); J.paso(1 / 30); J.sucesos.length = 0; pico = Math.max(pico, J.bichos.filter((b) => !b.dormido).length); if (!(J.yo.x > -99)) throw new Error('posición inválida') }
  return { fin: J.S.fin ?? 'atascado', t: J.S.t, oro: J.S.monedas, mat: J.S.material, vac: J.S.vacias, h: J.S.hordas, pico, muertos: J.S.muertos, ms: (performance.now() - t0) / (J.S.t * 30) }
}
if (process.argv[3] !== 'carrera') {
  for (const torpe of [0, 0.6]) for (const tipo of process.argv[3] ? [process.argv[3]] : Object.keys(TIPOS)) for (const hasta of [2, 3, 4, 5]) {
    const L = Array.from({ length: n }, (_, k) => juega(datosDe(nueva(), { tipo, recurso: 'monedas', semilla: k * 71 + 5, nivel: 1 }), { hasta, torpe, semilla: k + 9 }))
    const g = L.filter((x) => x.fin === 'ganas')
    console.log(`torpe ${torpe} ${tipo.padEnd(10)} hasta veta ${hasta + 1}: sale ${g.length}/${n} · ${med(L, (x) => x.t).toFixed(0)} s · saca ${med(g, (x) => x.oro).toFixed(0)} · media con caídas ${(L.reduce((a, x) => a + x.oro, 0) / n).toFixed(0)} · hordas ${med(L, (x) => x.h)} · pico ${med(L, (x) => x.pico)} · ${med(L, (x) => x.ms).toFixed(2)} ms/paso · ${L.filter((x) => x.fin === 'atascado').length} atascados`)
  }
} else {
  // Ocho viajes seguidos comprando lo que se pueda.
  for (const [torpe, hasta] of [[0, 3], [0.6, 2]]) for (let r = 0; r < 3; r++) {
    const g = nueva(); g.semilla = 50 + r; const L = []
    for (let v = 0; v < 8; v++) {
      const o = ofertas(g)[v % 3]; const x = juega(datosDe(g, o), { hasta, torpe, semilla: v })
      g.monedas += x.oro; if (o.recurso !== 'monedas') g[o.recurso] += x.mat; g.viajes++
      let compras = 0; for (;;) { const k = Object.keys(MEJORAS).find((c) => { const p = precio(c, g.mejoras[c]); return g.monedas >= p.monedas && g[p.de] >= p[p.de] && g.mejoras[c] < MEJORAS[c].max && g.mejoras[c] <= Math.min(...Object.values(g.mejoras)) + 1 }); if (!k) break; const p = precio(k, g.mejoras[k]); g.monedas -= p.monedas; g[p.de] -= p[p.de]; g.mejoras[k]++; compras++ }
      L.push(`${x.fin === 'ganas' ? '' : 'cae '}${x.oro.toFixed(0)}/${x.t.toFixed(0)}s+${compras}`)
    }
    console.log(`torpe ${torpe}: ${L.join(' · ')} → ${JSON.stringify(g.mejoras)}`)
  }
}
