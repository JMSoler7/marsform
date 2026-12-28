/** Las capturas de las propuestas: `node scripts/propuestas.mjs SALIDA CASO tema:variantes:vistas …`. */
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const [salida, caso, ...que] = process.argv.slice(2)
const datos = JSON.parse(await readFile(caso, 'utf8'))
const vite = await createServer({ logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } })
await vite.listen()
const navegador = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const tomas = que.flatMap((l) => {
    const [tema, vs, vistas] = l.split(':')
    return vs.split(',').flatMap((v) => vistas.split(',').map((vista) => ({ tema, v, vista })))
  })
  const una = async ({ tema, v, vista }) => {
    const p = await navegador.newPage({ viewport: vista === 'partida' ? { width: 1440, height: 738 } : { width: 960, height: 720 } })
    p.on('pageerror', (e) => console.log(`ERROR ${tema} ${v} ${vista}: ${e.message}`))
    await p.route('**/_caso.json', (r) => r.fulfill({ json: datos }))
    await p.goto(`${vite.resolvedUrls.local[0]}propuestas.html?tema=${tema}&v=${v}&vista=${vista}`)
    await p.waitForFunction(() => document.documentElement.dataset.listo === '1', null, { timeout: 45000 })
    await p.screenshot({ path: `${salida}/${tema}-${v}-${vista}.png` })
    await p.close()
  }
  // De tres en tres: sin tarjeta gráfica, más a la vez va peor.
  for (let i = 0; i < tomas.length; i += 3) await Promise.all(tomas.slice(i, i + 3).map(una))
} finally {
  await navegador.close()
  await vite.close()
}
