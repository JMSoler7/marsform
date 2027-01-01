/**
 * El menú de «Construir» (§24) de punta a punta, con el servidor de verdad y el juego compilado:
 *
 *   npm --prefix frontend run construir:navegador
 *
 * Una cuenta nueva con el tutorial: gana celdas con la conquista rápida, elige un módulo en
 * «Construir», ve encenderse sus celdas, lo construye con un clic, lo sube desde su ficha y desde
 * «Máquinas», mira el 3×3 del taller y levanta un extractor desde una celda vacía. Guarda capturas
 * en `frontend/capturas/construir-*.png`. Solo escritorio.
 *
 * Necesita el entorno de Python del backend (`PYTHONPATH`, base de datos) y el Chromium de Playwright.
 */
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { build, preview } from 'vite'

const RAIZ = fileURLToPath(new URL('..', import.meta.url))
const REPO = fileURLToPath(new URL('../..', import.meta.url))
const SALIDA = join(RAIZ, 'capturas')

const puertoLibre = () => new Promise((ok, mal) => {
  const sonda = createServer()
  sonda.on('error', mal)
  sonda.listen(0, '127.0.0.1', () => {
    const { port } = sonda.address()
    sonda.close(() => ok(port))
  })
})

const puerto = await puertoLibre()
const api = `http://127.0.0.1:${puerto}`
const temporal = await mkdtemp(join(tmpdir(), 'marsform-construir-'))
const vacia = join(temporal, 'vacia.json')
await writeFile(vacia, '[]')
const django = spawn('python',
  ['backend/manage.py', 'testserver', vacia, '--noinput', '--addrport', `127.0.0.1:${puerto}`],
  { cwd: REPO, env: { ...process.env, GAME_NIEBLA: '0' }, stdio: ['ignore', 'ignore', 'pipe'] })
let registro = ''
django.stderr.on('data', (d) => { registro = (registro + d).slice(-4000) })

async function esperaServidor() {
  for (let i = 0; i < 120; i++) {
    assert.equal(django.exitCode, null, `el servidor no arranca:\n${registro}`)
    try {
      await fetch(`${api}/api/marsform/config/`)
      return
    } catch {
      await new Promise((ok) => setTimeout(ok, 1000))
    }
  }
  throw new Error(`el servidor no contesta:\n${registro}`)
}

await mkdir(SALIDA, { recursive: true })
const compilado = join(temporal, 'dist')
let servidor
let navegador
try {
  await build({ root: RAIZ, logLevel: 'error', build: { outDir: compilado, emptyOutDir: true } })
  servidor = await preview({
    root: RAIZ,
    logLevel: 'error',
    build: { outDir: compilado },
    preview: { host: '127.0.0.1', port: await puertoLibre(), proxy: { '/api': { target: api } } },
  })
  const base = `http://127.0.0.1:${servidor.httpServer.address().port}/`
  await esperaServidor()
  navegador = await chromium.launch({
    // Otro Chromium, si el de Playwright no está instalado.
    executablePath: process.env.CHROMIUM || undefined,
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
  })
  await juega(base)
  console.log('construir: bien')
} finally {
  await navegador?.close()
  await servidor?.httpServer.close()
  if (django.exitCode === null) {
    const fin = new Promise((ok) => django.once('exit', ok))
    django.kill()
    await fin
  }
  const orden = 'from django.db import connection as c; '
    + 'c.creation._destroy_test_db(c.creation._get_test_db_name(), 0)'
  spawnSync('python', ['backend/manage.py', 'shell', '-c', orden], { cwd: REPO })
  await rm(temporal, { recursive: true, force: true })
}

async function juega(base) {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await contexto.newPage()
  page.setDefaultTimeout(60000)
  const errores = []
  page.on('pageerror', (e) => errores.push(e.message))
  // Lo que el servidor rechace: no debe haber nada.
  const rechazos = []
  page.on('response', (r) => {
    if (r.request().method() === 'POST' && r.status() >= 400) rechazos.push(`${r.status()} ${r.url()}`)
  })
  const foto = async (nombre) => {
    await page.waitForTimeout(1200)
    await page.screenshot({ path: join(SALIDA, `construir-${nombre}.png`) })
  }

  const cuenta = { username: 'construir_prueba', password: 'construir-de-prueba-1' }
  const alta = await (await page.request.post(`${api}/api/auth/register/`, { data: cuenta })).json()
  assert.ok(alta.access, `no se ha podido crear la cuenta: ${JSON.stringify(alta)}`)
  const cabeceras = { Authorization: `Bearer ${alta.access}` }
  const pide = async (ruta, data) => {
    const res = data === undefined
      ? await page.request.get(`${api}/api/marsform/${ruta}`, { headers: cabeceras })
      : await page.request.post(`${api}/api/marsform/${ruta}`, { headers: cabeceras, data })
    assert.ok(res.ok(), `${ruta}: ${res.status()} ${await res.text()}`)
    return res.json()
  }
  await page.addInitScript(([acceso, refresco]) => {
    localStorage.setItem('marsform_access', acceso)
    localStorage.setItem('marsform_refresh', refresco)
    localStorage.setItem('marsform_prueba', '1')
  }, [alta.access, alta.refresh])
  await pide('player/tutorial/', { activo: true })

  // Celdas alrededor del primer taller, ganadas sin jugar.
  let jugador = await pide('player/')
  const taller = jugador.soldiers[0]
  const { origin } = await pide('config/')
  const vecinas = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]
    .map(([dx, dy]) => ({ x: taller.x + dx, y: taller.y + dy }))
    .filter((c) => c.x !== origin.x || c.y !== origin.y)
  let ganadas = 0
  for (const celda of vecinas) {
    if (ganadas === 4) break
    const res = await page.request.post(`${api}/api/marsform/conquista/rapida/`, { headers: cabeceras, data: celda })
    if (res.ok()) ganadas += 1
  }
  assert.ok(ganadas >= 3, 'no se han ganado celdas')
  jugador = await pide('player/')
  const plano = jugador.planos[0]
  assert.ok(plano, 'no hay plano')

  await page.goto(base)
  await page.locator('.game-shell').waitFor()
  const novedades = page.locator('.news-card button').last()
  await page.waitForTimeout(1500)
  if (await novedades.isVisible().catch(() => false)) await novedades.click()

  // ── primero qué ───────────────────────────────────────────────────────────
  await page.locator('.coach-card').getByText('Pulsa «Construir».').waitFor()
  await foto('1-tutorial')
  await page.locator('[data-coach="tab-build"]').click()
  await page.locator('[data-testid="construir"]').waitFor()
  assert.ok(await page.locator('.construir-ficha.is-sin-plano:disabled').count() > 0, 'no se ven los que no tienen plano')
  await foto('2-menu')
  await page.locator(`[data-chasis="${plano.chasis}"] [data-modulo="${plano.key}"]`).click()

  // ── luego dónde ───────────────────────────────────────────────────────────
  await page.locator('[data-testid="colocando"]').getByText('Elige celda').waitFor()
  await foto('3-celdas')
  // Esc cancela; y se vuelve a elegir.
  await page.keyboard.press('Escape')
  await page.locator('[data-testid="colocando"]').waitFor({ state: 'detached' })
  await page.locator('[data-coach="tab-build"]').click()
  await page.locator(`[data-chasis="${plano.chasis}"] [data-modulo="${plano.key}"]`).click()
  // El foco del tutorial está sobre la primera celda encendida: se pulsa ahí.
  await page.waitForTimeout(1500)
  const aro = await page.locator('.coach-ring').first().boundingBox()
  await page.mouse.click(aro.x + aro.width / 2, aro.y + aro.height / 2)
  // El módulo abre la ficha de su taller, con su fila marcada.
  const fila = page.locator(`[data-testid="celda-taller"] [data-fila="${plano.key}"].is-elegida`)
  await fila.waitFor()
  await foto('4-construido')

  // ── subir: desde su ficha y desde «Máquinas» ──────────────────────────────
  const nivel = async () => (await pide('player/')).soldiers[0].modulos.find((one) => one.key === plano.key).nivel
  assert.equal(await nivel(), 1)
  await page.locator('.coach-close').click()
  await fila.locator('[data-subir]').click()
  await fila.locator('.taller-barra b').getByText('2').waitFor()
  await foto('5-subido')
  await page.locator('[data-coach="tab-machines"]').click()
  await page.locator('[data-pestana="shooter"]').click()
  const otra = page.locator(`[data-testid="maquina"] [data-subir="${plano.key}"]`)
  await otra.waitFor()
  await foto('6-maquinas')
  if (await otra.isEnabled()) {
    await otra.click()
    await page.waitForFunction(() => !document.querySelector('.console-error'))
    await page.waitForTimeout(1500)
    assert.equal(await nivel(), 3, 'no sube desde «Máquinas»')
  } else {
    console.log('  sin monedas para subir también desde «Máquinas»')
  }
  await page.keyboard.press('Escape')

  // ── el 3×3 del taller ─────────────────────────────────────────────────────
  await page.evaluate(([x, y]) => window.__juego.elige(x, y), [taller.x, taller.y])
  await page.locator('[data-testid="huecos"]').waitFor()
  await page.locator(`[data-fila="${plano.key}"] [data-subir]`).waitFor()
  assert.ok(await page.locator('[data-testid="taller-lista"]').getByText('Sin plano').count() > 0)
  await foto('7-taller')

  // ── arrastrar el módulo a otro hueco ──────────────────────────────────────
  const celdas = async () => (await pide('map/?cx=0&cy=0&radius=30'))
  const suelto = (await celdas()).find((one) => one.modulo)
  const hueco = (await celdas()).find((one) => one.owner && !one.blueprint && !one.modulo
    && Math.max(Math.abs(one.x - taller.x), Math.abs(one.y - taller.y)) === 1)
  const punto = (c) => page.evaluate(([x, y]) => window.__celdaEn(x, y), [c.x, c.y])
  const [de, a] = [await punto(suelto), await punto(hueco)]
  await page.mouse.move(de.x, de.y)
  await page.mouse.down()
  await page.mouse.move((de.x + a.x) / 2, (de.y + a.y) / 2, { steps: 5 })
  await page.mouse.move(a.x, a.y, { steps: 5 })
  await foto('7b-arrastrando')
  await page.mouse.up()
  await page.waitForTimeout(1500)
  assert.equal((await celdas()).find((one) => one.modulo && one.x === hueco.x && one.y === hueco.y)?.modulo.key,
    plano.key, 'el módulo no se ha movido')
  await foto('7c-movido')
  await page.evaluate(([x, y]) => window.__juego.elige(x, y), [taller.x, taller.y])

  // ── y al revés: desde una celda vacía ─────────────────────────────────────
  await page.locator('[data-testid="huecos"] .hueco.is-libre').first().click()
  await page.locator('[data-testid="construir"]').getByText('Aquí').waitFor()
  await foto('8-aqui')
  assert.equal(await page.locator(`[data-modulo="${plano.key}"]`).count(), 0, 'ofrece el que ya lleva')
  const extractor = page.locator('[data-extractor="hielo"]')
  if (await extractor.isEnabled()) {
    await extractor.click()
    await page.locator('[data-testid="extractor"]').waitFor()
    await foto('9-extractor')
  } else {
    console.log('  sin monedas para el extractor')
  }

  // ── sin tutorial: las celdas encendidas, y sin ninguna, el taller y sus huecos ──
  await page.keyboard.press('Escape')
  const arriba = await pide(`map/?cx=0&cy=0&radius=30`)
  const puesto = arriba.find((one) => one.modulo)
  await pide('obras/demoler/', { x: puesto.x, y: puesto.y })
  const elige = async () => {
    await page.reload()
    await page.locator('.game-shell').waitFor()
    await page.waitForTimeout(2500)
    await page.locator('[data-coach="tab-build"]').click()
    await page.locator(`[data-chasis="${plano.chasis}"] [data-modulo="${plano.key}"]`).click()
  }
  await pide('player/tutorial/', { activo: false })
  await elige()
  await page.locator('[data-testid="colocando"]').getByText('Elige celda').waitFor()
  await foto('10-celdas-sin-tutorial')

  const libres = (await pide('map/?cx=0&cy=0&radius=30')).filter((one) => one.owner
    && !one.blueprint && !one.modulo && !one.extractor
    && Math.max(Math.abs(one.x - taller.x), Math.abs(one.y - taller.y)) === 1)
  for (const { x, y } of libres) await pide('obras/extractor/', { x, y, material: 'hielo' })
  await elige()
  await page.locator('[data-testid="colocando"]').getByText('Conquista un hueco').waitFor()
  await foto('11-sin-hueco')

  // ── construir desde la lista del taller, en el hueco que queda libre ──────
  await pide('obras/demoler/', { x: libres[0].x, y: libres[0].y })
  await page.reload()
  await page.locator('.game-shell').waitFor()
  await page.waitForTimeout(2500)
  await page.evaluate(([x, y]) => window.__juego.elige(x, y), [taller.x, taller.y])
  const levanta = page.locator(`[data-levantar="${plano.key}"]`)
  await levanta.waitFor()
  await foto('12-lista')
  if (await levanta.isEnabled()) {
    await levanta.click()
    await page.locator(`[data-fila="${plano.key}"] [data-subir]`).waitFor()
    assert.equal(await nivel(), 1, 'no construye desde la lista')
    await foto('13-lista-construido')
  } else {
    console.log('  sin fondos para construir desde la lista')
  }

  // Sin dinero o sin sitio no se puede pulsar nada que el servidor rechace.
  assert.deepEqual(rechazos, [], `el servidor ha rechazado:\n${rechazos.join('\n')}`)
  assert.deepEqual(errores, [], `errores en la página:\n${errores.join('\n')}`)
  await contexto.close()
}
