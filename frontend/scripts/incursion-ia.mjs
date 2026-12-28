/** PROTOTIPO. Juega incursiones sin dibujo: `node scripts/incursion-ia.mjs [cuántas]`. */
import { build } from 'vite'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
const n = Number(process.argv[2] ?? 12)
const dir = await mkdtemp(`${tmpdir()}/incursion-`)
await build({ configFile: false, logLevel: 'error', build: { ssr: true, outDir: dir, emptyOutDir: false, rollupOptions: { input: { s: 'src/incursion/simulacion.js', i: 'src/incursion/ia.js', g: 'src/game/muralla/geometria.js' }, preserveEntrySignatures: 'strict', output: { entryFileNames: '[name].mjs' } } } })
const { crearIncursion } = await import(`${dir}/s.mjs`); const { crearIA } = await import(`${dir}/i.mjs`); const { azar } = await import(`${dir}/g.mjs`)
for (const [nombre, o] of [['bueno', {}], ['bueno, con desvío', { desvio: true }], ['torpe', { torpe: 0.6 }], ['muy torpe', { torpe: 1 }]]) {
  const L = []
  for (let k = 0; k < n; k++) {
    const J = crearIncursion(k + 1); const ia = crearIA(J, { ...o, azar: azar(k + 99) }); const hitos = {}; let pico = 0
    const t0 = performance.now()
    while (!J.S.fin && J.S.t < 420) { ia(1 / 30); J.paso(1 / 30); J.sucesos.length = 0; hitos[J.S.fase] ??= J.S.t; pico = Math.max(pico, J.bichos.filter((b) => !b.dead && !b.dormido).length); if (!(J.yo.x > -99)) throw new Error('posición inválida') }
    L.push({ f: J.S.fin ?? 'atascado', fase: J.S.fase, t: J.S.t, x: J.yo.x, sobra: J.S.cuenta, m: J.S.muertos, s: J.S.sellados, carga: hitos.carga, pico, ms: (performance.now() - t0) / (J.S.t * 30) })
  }
  const med = (f, l = L) => { const a = l.map(f).filter((x) => x !== undefined).sort((x, y) => x - y); return a.length ? a[a.length >> 1].toFixed(1) : '–' }
  const g = L.filter((x) => x.f === 'ganas')
  console.log(`${nombre}: gana ${g.length}/${n} · dura ${med((x) => x.t, g)} s · llega al nido ${med((x) => x.carga)} s · le sobran ${med((x) => x.sobra, g)} s · bajas ${med((x) => x.m)} · sellados ${med((x) => x.s)} · pico ${med((x) => x.pico)} · ${med((x) => x.ms * 100)}/100 ms por paso · pierde: ${L.filter((x) => x.f !== 'ganas').map((x) => `${x.f}/${x.fase}@${x.x.toFixed(0)}`).join(' ')}`)
}
