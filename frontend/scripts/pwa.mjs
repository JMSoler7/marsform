/**
 * Comprueba la app instalable contra el juego compilado, con Chromium y una API de mentira:
 *
 *   npm --prefix frontend run pwa
 *
 * Que Chrome la da por instalable, que el manifest y el service worker se sirven, que `/api/` no se
 * cachea, que la sesión se conserva y que un despliegue nuevo no recarga la pestaña que está delante:
 * sale «Recargar», y al ocultarla se coge con una sola recarga.
 * El `dist` del juego no se toca: se compila en una carpeta temporal.
 */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { build, preview } from 'vite'

const RAIZ = fileURLToPath(new URL('..', import.meta.url))

const pedidas = []
const api = createServer((req, res) => {
  pedidas.push({ url: req.url, auth: req.headers.authorization })
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify({ n: pedidas.length }))
})
await new Promise((ok) => api.listen(0, '127.0.0.1', ok))

await mkdir(join(RAIZ, 'capturas'), { recursive: true })
const temporal = await mkdtemp(join(tmpdir(), 'marsform-pwa-'))
const salida = join(temporal, 'dist')
const compilar = (extra = {}) => build({
  root: RAIZ, logLevel: 'warn', build: { outDir: salida, emptyOutDir: true, ...extra },
})

let servidor
let contexto
try {
  await compilar()
  servidor = await preview({
    root: RAIZ,
    logLevel: 'silent',
    build: { outDir: salida },
    preview: {
      host: '127.0.0.1',
      port: 0,
      proxy: { '/api': { target: `http://127.0.0.1:${api.address().port}` } },
    },
  })
  const base = `http://127.0.0.1:${servidor.httpServer.address().port}/`

  // Un perfil de verdad: en modo incógnito Chrome nunca da nada por instalable.
  contexto = await chromium.launchPersistentContext(join(temporal, 'perfil'), {
    viewport: { width: 844, height: 390 }, hasTouch: true,
  })
  const page = contexto.pages()[0] ?? await contexto.newPage()
  let cargas = 0
  page.on('load', () => { cargas += 1 })

  await page.goto(new URL('login', base).href)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)

  const cdp = await contexto.newCDPSession(page)
  const manifest = await cdp.send('Page.getAppManifest')
  assert.ok(manifest.url.endsWith('/manifest.webmanifest'), 'no hay manifest')
  assert.deepEqual(manifest.errors, [])
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  assert.deepEqual(installabilityErrors, [])
  console.log('✓ Chrome la da por instalable')

  for (const ruta of ['manifest.webmanifest', 'sw.js', 'icons/icono-maskable-512.png']) {
    const res = await page.request.get(new URL(ruta, base).href)
    assert.equal(res.status(), 200, ruta)
    assert.ok(!res.headers()['content-type'].includes('text/html'), ruta)
  }
  console.log('✓ el manifest, el service worker y los iconos se sirven')

  await page.evaluate(() => localStorage.setItem('marsform_access', 'ficha-de-prueba'))
  await page.reload()
  await page.waitForLoadState('networkidle')
  assert.ok(pedidas.some((p) => p.auth === 'Bearer ficha-de-prueba'), 'la sesión no llega a la API')
  console.log('✓ la sesión guardada sigue llegando a la API')

  const dos = await page.evaluate(async () => {
    const pide = async () => (await (await fetch('/api/prueba/')).json()).n
    return [await pide(), await pide()]
  })
  assert.notEqual(dos[0], dos[1], '/api/ ha salido de la caché')
  const guardado = await page.evaluate(async () => {
    const nombres = await caches.keys()
    const listas = await Promise.all(nombres.map(async (n) => (await (await caches.open(n)).keys())))
    return { nombres, rutas: listas.flat().map((r) => new URL(r.url).pathname) }
  })
  assert.ok(guardado.rutas.includes('/'), 'no se ha guardado el armazón')
  assert.ok(guardado.rutas.some((r) => r.endsWith('.js')), 'no se ha guardado el JS')
  assert.ok(!guardado.rutas.some((r) => r.startsWith('/api')), 'hay /api/ en la caché')
  console.log('✓ el armazón se guarda y /api/ no')

  // Un despliegue: otros ficheros en el servidor, con la app abierta.
  const antes = cargas
  await compilar({ minify: false })
  await page.evaluate(async () => (await navigator.serviceWorker.ready).update())
  await page.waitForSelector('.news-reload', { timeout: 15000 })
  await page.waitForTimeout(8000)
  assert.equal(cargas - antes, 0, 'con la pestaña delante no se recarga sola')
  await page.locator('.news-reload').scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(RAIZ, 'capturas', 'version-nueva-real.png') })
  console.log('✓ con la pestaña delante sale «Recargar» y no se recarga sola')
  // Se oculta la pestaña: sin ventanas de verdad, se finge lo que diría el navegador.
  const recarga = page.waitForEvent('load', { timeout: 15000 })
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await recarga
  await page.waitForTimeout(8000)
  assert.equal(cargas - antes, 1, 'tenía que recargar una vez, y solo una')
  const nombres = await page.evaluate(() => caches.keys())
  assert.equal(nombres.length, 1, 'quedan cachés viejas')
  assert.notEqual(nombres[0], guardado.nombres[0], 'no ha cambiado de versión')
  console.log('✓ al ocultar la pestaña, la versión nueva entra con una recarga')
} finally {
  await contexto?.close()
  await new Promise((ok) => (servidor ? servidor.httpServer.close(ok) : ok()))
  api.close()
  await rm(temporal, { recursive: true, force: true })
}
