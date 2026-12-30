import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { createServer as puerto } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { text } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { build, createServer, preview } from 'vite'
import { juegaPaso } from './muralla-ia.mjs'

const { api, casos } = JSON.parse(await text(process.stdin))
const RAIZ = fileURLToPath(new URL('..', import.meta.url))
const SALIDA = join(RAIZ, 'capturas')
await mkdir(SALIDA, { recursive: true })
const vite = await createServer({ root: RAIZ, logLevel: 'silent', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom' })
const { luzDe } = await vite.ssrLoadModule('/src/game/muralla/campo.js')
await vite.close()
const temporal = await mkdtemp(join(tmpdir(), 'plagas-'))
const libre = () => new Promise((ok) => { const s = puerto(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)) }) })
let servidor
let navegador
try {
  await build({ root: RAIZ, logLevel: 'error', build: { outDir: temporal, emptyOutDir: true } })
  servidor = await preview({ root: RAIZ, logLevel: 'error', build: { outDir: temporal }, preview: { host: '127.0.0.1', port: await libre(), proxy: { '/api': { target: api } } } })
  const base = `http://127.0.0.1:${servidor.httpServer.address().port}/`
  navegador = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const caso of casos) await juega(base, caso)
} finally {
  await navegador?.close()
  await servidor?.httpServer.close()
  await rm(temporal, { recursive: true, force: true })
}

async function juega(base, caso) {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await contexto.newPage()
  page.setDefaultTimeout(120000)
  page.on('pageerror', (e) => console.log('ERROR DE PÁGINA', e.message))
  const cabeceras = { Authorization: `Bearer ${caso.acceso}` }
  const pide = async (ruta, data) => {
    const res = data === undefined
      ? await page.request.get(`${api}/api/marsform/${ruta}`, { headers: cabeceras })
      : await page.request.post(`${api}/api/marsform/${ruta}`, { headers: cabeceras, data })
    if (!res.ok()) throw new Error(`${ruta}: ${res.status()} ${(await res.text()).slice(0, 300)}`)
    return res.json()
  }
  await pide('player/tutorial/', { activo: false })
  await page.addInitScript(([a, r]) => {
    localStorage.setItem('marsform_access', a)
    localStorage.setItem('marsform_refresh', r)
    localStorage.setItem('marsform_prueba', '1')
    localStorage.setItem('marsform.muralla_ganada_raton', '1')
    localStorage.setItem('marsform.muralla_silencio', '1')
  }, [caso.acceso, caso.refresco])
  const conLuz = caso.celdas.map((c) => ({ ...c, luz: luzDe(c.semilla, caso.anillo) }))
  console.log(caso.key, caso.anillo, conLuz.map((c) => `${c.x},${c.y} ${c.luz}`).join(' | '))
  const elegidas = ['dia', 'noche', 'tormenta'].map((l) => conLuz.find((c) => c.luz === l)).filter(Boolean)
  let celda = elegidas[0]
  await page.route('**/parcels/briefing/**', (ruta) => {
    const u = new URL(ruta.request().url())
    u.searchParams.set('x', celda.x)
    u.searchParams.set('y', celda.y)
    ruta.continue({ url: u.toString() })
  })
  await page.route('**/conquista/empezar/', (ruta) => ruta.continue({
    postData: JSON.stringify({ ...ruta.request().postDataJSON(), x: celda.x, y: celda.y }),
  }))
  let ganada = false
  for (const [i, una] of elegidas.entries()) {
    celda = una
    await pide('player/skip-clock/', { seconds: 600 })
    await page.goto(base)
    await page.locator('.game-shell').waitFor()
    const cerrar = page.getByRole('dialog').getByRole('button', { name: /Cerrar|Seguir|Vale/ })
    if (await cerrar.first().isVisible().catch(() => false)) await cerrar.first().click()
    await page.waitForTimeout(1500)
    for (let n = 0; n < 4 && await page.locator('.notice-scrim').count(); n++) {
      await page.keyboard.press('Escape')
      await page.waitForTimeout(500)
    }
    if (!await page.locator('[data-conquistar]').isVisible()) {
      await page.getByRole('button', { name: /^Conquistar/ }).first().click()
    }
    await page.locator('[data-conquistar]').waitFor()
    if (i === 0) {
      await page.locator('.celda-plaga').waitFor()
      console.log('  ficha:', await page.locator('.celda-reto').innerText())
      await page.screenshot({ path: join(SALIDA, `plaga-${caso.key}-ficha.png`) })
    }
    await page.locator('[data-conquistar]').click()
    await page.waitForFunction(() => window.__muralla)
    await page.evaluate(() => window.__muralla.parar())
    console.log('  aviso:', await page.locator('.muralla-mensaje').innerText())
    if (i === 0) await page.screenshot({ path: join(SALIDA, `plaga-${caso.key}-aviso.png`) })
    await pide('player/skip-clock/', { seconds: 400 })
    // Hasta que haya de las nuevas a la vista.
    const t = await page.evaluate(([ia, key]) => {
      const paso = new Function(`return (${ia})`)()
      const M = window.__muralla
      const { J } = M
      const nuevas = () => J.bugs.filter((b) => !b.dead && b.k > 2 && Math.hypot(b.x, b.z) < 21)
      const listo = () => {
        const v = nuevas()
        const de = (k) => v.filter((b) => b.k === k).length
        if (J.S.t < 6) return false
        if (key === 'alado') return de(3) >= 6
        if (key === 'reventon') return de(4) >= 5
        if (key === 'escupidor') return v.some((b) => b.carga > 0.7) && de(5) >= 2
        return de(3) >= 2 && de(4) >= 1 && de(5) >= 1
      }
      for (let n = 0; n < 2400 && !J.S.end && !listo(); n++) {
        paso(J)
        M.avanza(1 / 30, false)
      }
      for (let n = 0; n < 3; n++) M.avanza(1 / 60, true)
      M.repinta()
      return { t: J.S.t, vivas: nuevas().map((b) => b.k).join('') }
    }, [juegaPaso.toString(), caso.key])
    console.log('  captura', una.luz, t)
    await page.screenshot({ path: join(SALIDA, `plaga-${caso.key}-${una.luz}.png`) })
    if (i === 0) {
      let estado = { end: 0 }
      while (!estado.end) {
        estado = await page.evaluate((ia) => {
          const paso = new Function(`return (${ia})`)()
          const M = window.__muralla
          for (let n = 0; n < 300 && !M.J.S.end; n++) {
            paso(M.J)
            M.avanza(1 / 30, false)
          }
          return { end: M.J.S.end, ganada: M.J.S.ganada, t: M.J.S.t }
        }, juegaPaso.toString())
      }
      console.log('  fin:', estado.ganada ? 'ganada' : 'perdida', Math.round(estado.t), 's')
      ganada = estado.ganada
      await page.waitForTimeout(3000)
      const mapa = await pide(`map/?cx=0&cy=0&radius=${caso.anillo}`)
      console.log('  el servidor la da por conquistada:', !!mapa.find((p) => p.x === una.x && p.y === una.y)?.owner)
    } else {
      await page.getByRole('button', { name: 'Retirarse' }).dispatchEvent('click')
      await page.getByRole('button', { name: '¿Seguro?' }).dispatchEvent('click')
      await page.waitForTimeout(1000)
    }
  }
  await contexto.close()
}
