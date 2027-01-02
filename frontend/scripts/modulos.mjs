/**
 * Juega el arranque nuevo (#831) de punta a punta, con el servidor de verdad y el juego compilado:
 *
 *   npm --prefix frontend run modulos:navegador
 *
 * Una cuenta nueva con el tutorial: gana la única batalla que enseña (juega la IA de
 * `muralla-ia.mjs`, a tiempo real), construye el módulo del plano junto al taller, lo sube, abre
 * «Máquinas», compra la primera mejora del tirador, termina el tutorial y sigue ganando celdas hasta tomar el taller más cercano, que trae otra máquina.
 * Guarda capturas en `frontend/capturas/modulos-*.png`. Solo escritorio.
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
import { juegaPaso } from './muralla-ia.mjs'
import { adelanta } from './navegador.mjs'
import { cacheMap } from '../src/game/terrain.js'

const RAIZ = fileURLToPath(new URL('..', import.meta.url))
const REPO = fileURLToPath(new URL('../..', import.meta.url))
const SALIDA = join(RAIZ, 'capturas')
// Cuántas batallas como mucho hasta el taller, contando las que se pierdan.
const BATALLAS = 9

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
const temporal = await mkdtemp(join(tmpdir(), 'marsform-modulos-'))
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
  console.log('modulos: bien')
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
  const foto = (nombre) => page.screenshot({ path: join(SALIDA, `modulos-${nombre}.png`) })

  const cuenta = { username: 'modulos_prueba', password: 'modulos-de-prueba-1' }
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
  // Todas las celdas, de muralla: es la batalla que la IA de pruebas sabe jugar.
  await pide('player/a-pie/', { activas: false })
  await page.addInitScript(([acceso, refresco]) => {
    localStorage.setItem('marsform_access', acceso)
    localStorage.setItem('marsform_refresh', refresco)
    localStorage.setItem('marsform_prueba', '1')
  }, [alta.access, alta.refresh])

  await page.goto(base)
  await page.locator('.game-shell').waitFor()
  // Las novedades del juego, si salen, y la pregunta del tutorial: sí.
  const novedades = page.locator('.news-card button').last()
  if (await novedades.isVisible().catch(() => false)) await novedades.click()
  await page.locator('.tutorial-card .btn-go').click()

  let jugador = await pide('player/')
  assert.equal(jugador.soldiers.length, 1, 'se empieza con una sola máquina')

  /** La IA juega la batalla a saltos, y al servidor se le adelanta el reloj. Devuelve si se ha ganado. */
  const batalla = async () => {
    await page.locator('[data-conquistar]').click()
    await page.waitForFunction(() => window.__muralla && !window.__muralla.J.S.end, null, { timeout: 90000 })
    await page.evaluate(() => window.__muralla.parar())
    adelanta(600)
    for (;;) {
      const fin = await page.evaluate((ia) => {
        // eslint-disable-next-line no-new-func
        const paso = new Function(`return (${ia})`)()
        const M = window.__muralla
        for (let i = 0; i < 90 && !M.J.S.end; i++) {
          paso(M.J)
          M.avanza(1 / 30, false)
        }
        return M.J.S.end ? { ganada: !!M.J.S.ganada } : null
      }, juegaPaso.toString())
      if (fin) return fin.ganada
    }
  }
  /** De vuelta al mapa tras la batalla, ganada o perdida. */
  const alMapa = async (ganada) => {
    if (!ganada) await page.getByRole('button', { name: 'Mapa', exact: true }).click()
    await page.locator('.muralla').waitFor({ state: 'detached', timeout: 90000 })
  }
  /** Que haya una máquina libre: las averías pasan solas. */
  const esperaMaquina = async () => {
    adelanta(600)
    jugador = await pide('player/')
    assert.ok(jugador.soldiers.some((one) => one.slots - one.out > 0), 'ninguna máquina vuelve de la avería')
  }

  // ── el tutorial: una sola batalla ─────────────────────────────────────────
  const aro = page.locator('.coach-ring').first()
  await aro.waitFor()
  await foto('1-tutorial')
  let ganada = false
  for (let intento = 0; intento < 4 && !ganada; intento++) {
    await esperaMaquina()
    if (!await page.locator('[data-conquistar]').isVisible()) {
      const caja = await page.locator('.coach-ring').first().boundingBox()
      await page.mouse.click(caja.x + caja.width / 2, caja.y + caja.height / 2)
    }
    await page.locator('[data-conquistar]').waitFor()
    assert.equal(await page.locator('[data-premio="plano"]').count(), 1, 'la ficha no dice que da un plano')
    if (intento === 0) await foto('2-ficha')
    ganada = await batalla()
    await alMapa(ganada)
  }
  assert.ok(ganada, 'la IA no gana la primera celda')

  const tarjeta = page.locator('.coach-card')
  const ganado = page.locator('[data-testid="ganado"]')
  await ganado.getByText('Plano nuevo').waitFor()
  await ganado.locator('.ganado-retrato.is-listo').waitFor()
  await ganado.locator('[data-testid="ganado-construir"]').waitFor()
  await page.waitForTimeout(1300)
  await foto('3-plano')

  // «Construir», elegir el módulo, pulsar el hueco junto al taller y subirlo un nivel.
  await page.keyboard.press('Escape')
  await tarjeta.getByText('Pulsa «Construir».').waitFor()
  await page.locator('[data-coach="tab-build"]').click()
  await tarjeta.getByText('Elige el módulo.').waitFor()
  await foto('4-menu')
  await page.locator('.construir-modulos [data-modulo]:not([disabled])').first().click()
  await tarjeta.getByText('Pulsa el hueco junto a tu taller.').waitFor()
  await page.waitForTimeout(1500)
  await foto('4-hueco')
  const hueco = await aro.boundingBox()
  await page.mouse.click(hueco.x + hueco.width / 2, hueco.y + hueco.height / 2)
  await tarjeta.getByText('Sube de nivel').waitFor()
  await foto('4-subir')
  await page.locator('[data-subir]').click()

  // «Máquinas» y la primera mejora del tirador.
  await tarjeta.getByText('Tu máquina mejora').waitFor()
  jugador = await pide('player/')
  assert.ok(jugador.soldiers[0].modulos.some((one) => one.nivel === 2), 'el módulo no ha subido')
  await foto('5-base')
  await page.locator('[data-coach="tab-machines"]').click()
  await tarjeta.getByText('Tu ametralladora').waitFor()
  await foto('6-maquinas')
  const barra = page.locator('[data-barra]:not([disabled])').first()
  assert.ok(await barra.count(), 'no llega para la primera mejora del tirador')
  await barra.click()

  // El cierre: extractores, niebla, el mapa y el saqueo.
  for (const titulo of ['Extractores', 'Niebla', 'Ahora, el mapa', 'Saqueo']) {
    await tarjeta.getByText(titulo, { exact: true }).waitFor()
    await page.locator('.coach-card .btn-go').click()
  }
  await page.locator('.coach').waitFor({ state: 'detached' })
  assert.equal((await pide('player/')).tutorial, 'no', 'el tutorial no ha terminado')
  await page.keyboard.press('Escape')
  await foto('7-terminado')

  // ── hasta el taller más cercano ───────────────────────────────────────────
  const config = await pide('config/')
  const talleres = []
  cacheMap(config.caches, Number(jugador.map_seed)).forEach((key, celda) => {
    const [x, y] = celda.split(',').map(Number)
    talleres.push({ key, x, y })
  })
  assert.equal(talleres.length, 23, 'los talleres por encontrar')
  const lejos = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
  const centro = { x: config.origin.x, y: config.origin.y }
  const meta = talleres.sort((a, b) => lejos(a, centro) - lejos(b, centro))[0]
  console.log(`  taller más cercano: ${meta.key} en (${meta.x}, ${meta.y})`)

  let tomado = false
  for (let n = 0; n < BATALLAS && !tomado; n++) {
    await esperaMaquina()
    const mapa = await pide('map/?cx=0&cy=0&radius=6')
    const mias = new Set(mapa.filter((one) => one.owner).map((one) => `${one.x},${one.y}`))
    const pegada = (c) => [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .some(([dx, dy]) => mias.has(`${c.x + dx},${c.y + dy}`))
    // La celda libre pegada a la colonia que más acerca al taller.
    let mejor = null
    for (let x = meta.x - 6; x <= meta.x + 6; x++) {
      for (let y = meta.y - 6; y <= meta.y + 6; y++) {
        const c = { x, y }
        if (mias.has(`${x},${y}`) || (x === centro.x && y === centro.y) || !pegada(c)) continue
        if (!mejor || lejos(c, meta) < lejos(mejor, meta)) mejor = c
      }
    }
    const ficha = await pide(`parcels/briefing/?x=${mejor.x}&y=${mejor.y}`)
    if (ficha.adjacent === false) assert.fail(`(${mejor.x}, ${mejor.y}) no colinda`)
    await page.evaluate(([x, y]) => window.__juego.elige(x, y), [mejor.x, mejor.y])
    await page.locator('[data-conquistar]').waitFor()
    const esTaller = mejor.x === meta.x && mejor.y === meta.y
    if (esTaller) {
      assert.equal(await page.locator('[data-premio="taller"]').count(), 1, 'la ficha no enseña el taller')
      await foto('8-ficha-taller')
    }
    const bien = await batalla()
    await alMapa(bien)
    console.log(`  (${mejor.x}, ${mejor.y}) ${ficha.tipo}: ${bien ? 'ganada' : 'perdida'}`)
    if (!bien) continue
    if (esTaller) {
      tomado = true
      break
    }
    await ganado.waitFor()
    await foto('3-sin-tutorial')
    await ganado.getByRole('button', { name: 'Al mapa' }).click()
  }
  assert.ok(tomado, 'no se ha llegado al taller')
  // La máquina nueva se anuncia y queda en el parque, con su número.
  await ganado.getByText('Autómata nuevo').waitFor()
  await ganado.locator('.ganado-retrato.is-listo').waitFor()
  await page.waitForTimeout(400)
  await foto('9-maquina-nueva')
  await ganado.getByRole('button', { name: 'Al mapa' }).click()
  jugador = await pide('player/')
  assert.equal(jugador.soldiers.length, 2, 'el taller no ha dado una máquina')
  await page.locator('[data-coach="tab-machines"]').click()
  // Cada chasis en su pestaña.
  let maquinas = 0
  for (const pestana of await page.locator('[data-pestana]:not([data-pestana="tu"]):enabled').all()) {
    await pestana.click()
    maquinas += await page.locator('[data-testid="maquina"]').count()
  }
  assert.equal(maquinas, 2)
  await foto('10-dos-maquinas')
  // Los talleres que faltan se ven a través de la niebla: de lejos en el mapa.
  await page.keyboard.press('Escape')
  await page.mouse.move(640, 300)
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 600)
  await page.waitForTimeout(1500)
  await foto('11-niebla')
  assert.deepEqual(errores, [], `errores en la página:\n${errores.join('\n')}`)
  await contexto.close()
}
