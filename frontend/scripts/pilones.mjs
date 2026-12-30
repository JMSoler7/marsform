/**
 * La conquista a pie de punta a punta, con el servidor de verdad y el juego compilado:
 *
 *   npm --prefix frontend run pilones:navegador
 *
 * Una partida nueva: gana la primera celda (la muralla), mira la ficha de un nido, apaga y enciende
 * «Conquistas a pie», se retira, pierde y gana, comprobando el premio y las averías. Las capturas
 * quedan en `frontend/capturas/pilones-*.png`. Como `muralla.mjs`, necesita el Python del backend y
 * el Chromium de Playwright.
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
import { crearIA } from '../src/game/pilones/ia.js'
import { azar } from '../src/game/muralla/geometria.js'
import { juegaPaso } from './muralla-ia.mjs'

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
const temporal = await mkdtemp(join(tmpdir(), 'marsform-pilones-'))
const vacia = join(temporal, 'vacia.json')
await writeFile(vacia, '[]')
const django = spawn('python',
  ['backend/manage.py', 'testserver', vacia, '--noinput', '--addrport', `127.0.0.1:${puerto}`],
  { cwd: REPO, stdio: ['ignore', 'ignore', 'pipe'] })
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
  await esperaServidor()
  navegador = await chromium.launch({
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
  })
  await juega(`http://127.0.0.1:${servidor.httpServer.address().port}/`)
} finally {
  await navegador?.close()
  await servidor?.httpServer.close()
  if (django.exitCode === null) {
    const fin = new Promise((ok) => django.once('exit', ok))
    django.kill()
    await fin
  }
  // `testserver` deja creada su base, y la siguiente batería de tests preguntaría si la borra.
  const orden = 'from django.db import connection as c; '
    + 'c.creation._destroy_test_db(c.creation._get_test_db_name(), 0)'
  spawnSync('python', ['backend/manage.py', 'shell', '-c', orden], { cwd: REPO })
  await rm(temporal, { recursive: true, force: true })
}

async function juega(base) {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await contexto.newPage()
  page.setDefaultTimeout(90000)
  const errores = []
  page.on('pageerror', (e) => errores.push(e.message))
  // El servidor tiene que dar por buenos todos los finales.
  const rechazados = []
  page.on('response', (r) => {
    if (r.url().endsWith('/conquista/terminar/') && !r.ok()) rechazados.push(r.status())
  })
  const foto = (nombre) => page.screenshot({ path: join(SALIDA, `pilones-${nombre}.png`) })

  const cuenta = { username: 'pilones', password: 'pilones-de-prueba-1' }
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
  const jugador = () => pide('player/')
  await jugador()
  await pide('player/tutorial/', { activo: false })
  await page.addInitScript(([acceso, refresco]) => {
    localStorage.setItem('marsform_access', acceso)
    localStorage.setItem('marsform_refresh', refresco)
    localStorage.setItem('marsform_prueba', '1')
  }, [alta.access, alta.refresh])
  const cerrar = page.getByRole('dialog').getByRole('button', { name: /Cerrar|Seguir|Vale|Entendido/ })
  // Los autómatas de vuelta, y el mapa recién cargado: la cámara arranca sobre la colonia.
  const recarga = async () => {
    await pide('player/skip-clock/', { seconds: 600 })
    await page.reload()
    await page.locator('.game-shell').waitFor()
    await page.waitForTimeout(2500)
    if (await cerrar.first().isVisible().catch(() => false)) await cerrar.first().click()
  }
  await page.goto(base)
  await page.locator('.game-shell').waitFor()
  await recarga()

  // ── la primera conquista es la muralla ────────────────────────────────
  await page.getByRole('button', { name: /^Conquistar/ }).first().click()
  await page.locator('.celda-tipo[data-tipo="muralla"]').waitFor()
  await page.locator('[data-conquistar]').click()
  await page.waitForFunction(() => window.__muralla)
  await page.evaluate(() => window.__muralla.parar())
  await pide('player/skip-clock/', { seconds: 240 })
  for (let ganada = false; !ganada;) {
    ganada = await page.evaluate((ia) => {
      // eslint-disable-next-line no-new-func
      const paso = new Function(`return (${ia})`)()
      const M = window.__muralla
      for (let i = 0; i < 90 && !M.J.S.end; i++) {
        paso(M.J)
        M.avanza(1 / 30, false)
      }
      if (M.J.S.end && !M.J.S.ganada) throw new Error('la conquista se ha perdido')
      return !!M.J.S.end
    }, juegaPaso.toString())
  }
  await page.locator('.muralla').waitFor({ state: 'detached' })
  await recarga()

  // ── la ficha de un nido y el interruptor ──────────────────────────────
  const { origin } = await pide('config/')
  /** Una celda libre que toca la colonia y es un nido. */
  const busca = async () => {
    const mapa = await pide('map/?cx=0&cy=0&radius=20')
    const jugadas = (await jugador()).username
    const mias = [[origin.x, origin.y], ...mapa.filter((p) => p.owner === jugadas).map((p) => [p.x, p.y])]
    for (const [mx, my] of mias) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1], [0, 1]]) {
        const [x, y] = [mx + dx, my + dy]
        if (mias.some(([a, b]) => a === x && b === y)) continue
        const res = await page.request.get(`${api}/api/marsform/parcels/briefing/?x=${x}&y=${y}`, { headers: cabeceras })
        if (!res.ok()) continue
        const ficha = await res.json()
        if (ficha.tipo === 'nido' && ficha.adjacent) return ficha
      }
    }
    throw new Error('no hay ningún nido a mano')
  }
  const abre = async ({ x, y }) => {
    const lienzo = await page.locator('canvas').first().boundingBox()
    await page.mouse.click(
      lienzo.x + lienzo.width / 2 + (x - origin.x) * 96,
      lienzo.y + lienzo.height / 2 + (y - origin.y) * 96)
    await page.locator('.celda-tipo').waitFor()
  }
  const celda = await busca()
  await abre(celda)
  await page.locator('.celda-tipo[data-tipo="nido"]').waitFor()
  await page.waitForTimeout(800)
  await foto('1-ficha')
  const ajustes = async () => page.getByRole('button', { name: 'Ayuda' }).click()
  await ajustes()
  const interruptor = page.getByRole('switch', { name: /Conquistas a pie/ })
  await interruptor.click()
  await page.getByRole('switch', { name: 'Conquistas a pie', checked: false }).waitFor()
  if (!await page.locator('.celda-tipo').isVisible()) await abre(celda)
  await page.locator('.celda-tipo[data-tipo="muralla"]').waitFor()
  await foto('2-apagado')
  if (!await interruptor.isVisible()) await ajustes()
  await interruptor.click()
  await page.getByRole('switch', { name: 'Conquistas a pie', checked: true }).waitFor()
  if (!await page.locator('.celda-tipo').isVisible()) await abre(celda)
  await page.locator('.celda-tipo[data-tipo="nido"]').waitFor()

  const entra = async () => {
    await page.locator('[data-conquistar]').click()
    await page.waitForFunction(() => window.__nido && !window.__nido.J.S.fin)
  }
  const averiados = async () => (await jugador()).soldiers.reduce((n, s) => n + s.averiados, 0)
  const propias = async () => (await jugador()).parcels_owned

  // ── retirarse ─────────────────────────────────────────────────────────
  const tenia = await propias()
  await entra()
  await page.waitForTimeout(2000)
  // Sin tarjeta gráfica cada fotograma tarda, y «¿Seguro?» caducaría antes del segundo clic.
  await page.evaluate(() => window.__nido.parar())
  await page.getByRole('button', { name: 'Retirarse' }).click()
  await page.getByRole('button', { name: '¿Seguro?' }).click()
  await page.evaluate(() => window.__nido.seguir())
  await page.getByRole('button', { name: 'Otra vez' }).waitFor()
  await foto('3-retirada')
  assert.equal(await propias(), tenia, 'retirarse no conquista')
  assert.equal(await averiados(), 0, 'sin caídos no hay averías')

  // ── perder: cae el Trípode ────────────────────────────────────────────
  await page.getByRole('button', { name: 'Otra vez' }).click()
  await page.waitForFunction(() => window.__nido && !window.__nido.J.S.fin)
  await pide('player/skip-clock/', { seconds: 240 })
  await page.evaluate(() => {
    const N = window.__nido
    N.parar()
    const p = N.J.pilones[0]
    Object.assign(N.J.yo, { x: p.x + 3, z: p.z })
    for (let i = 0; i < 400 && !N.J.S.fin; i++) N.avanza(1 / 30, false)
    N.J.yo.hp = 1
    for (let i = 0; i < 3000 && !N.J.S.fin; i++) N.avanza(1 / 30, false)
    N.avanza(1 / 30, true)
  })
  await page.getByText('Celda perdida').waitFor()
  await page.locator('.muralla-averias').waitFor()
  // Antes de la captura: una avería cercana dura medio minuto, y sin tarjeta gráfica se va en fotos.
  assert.ok(await averiados() > 0, 'los caídos quedan averiados')
  assert.equal(await propias(), tenia)
  await foto('4-perdida')
  await page.getByRole('button', { name: 'Mapa' }).click()
  await page.locator('.muralla').waitFor({ state: 'detached' })

  // ── ganar ─────────────────────────────────────────────────────────────
  await recarga()
  const dinero = Number((await jugador()).money)
  await abre(celda)
  await entra()
  const respuesta = page.waitForResponse((r) => r.url().endsWith('/conquista/terminar/'))
  await page.evaluate(() => window.__nido.parar())
  await pide('player/skip-clock/', { seconds: 400 })
  const hasta = (condicion) => page.evaluate(([ia, semillas, donde]) => {
    // eslint-disable-next-line no-new-func
    window.__ia ||= new Function(`const azarDe = ${semillas}; return (${ia})`)()(window.__nido.J)
    // eslint-disable-next-line no-new-func
    const llega = new Function('J', `return ${donde}`)
    const N = window.__nido
    for (let i = 0; i < 20000 && !N.J.S.fin && !llega(N.J); i++) {
      window.__ia(1 / 30)
      N.avanza(1 / 30, false)
    }
    // Unos fotogramas pintados, para que la escena alcance a la partida.
    for (let i = 0; i < 12 && !N.J.S.fin; i++) {
      window.__ia(1 / 30)
      N.avanza(1 / 30, true)
    }
    return N.J.S.fin
  }, [crearIA.toString(), azar.toString(), condicion])
  await hasta('J.pilones.filter((p) => !p.down).length >= 2 && J.nido.oleada && J.bichos.length > 25')
  await foto('5-oleada')
  await hasta('J.pilones.every((p) => !p.down) && J.nido.aguanta > 4')
  await foto('6-encerrando')
  // El cierre dura tres segundos, y sin tarjeta gráfica no da tiempo a fotografiarlo: se alarga.
  await page.evaluate(() => {
    const espera = window.setTimeout.bind(window)
    window.setTimeout = (f, ms, ...resto) => espera(f, ms === 3000 ? 120000 : ms, ...resto)
  })
  assert.equal(await hasta('false'), 'ganas', 'el jugador simulado no ha ganado')
  await page.evaluate(() => { for (let i = 0; i < 20; i++) window.__nido.avanza(1 / 30, true) })
  await foto('7-encerrado')
  // Una pulsación da el cierre por visto.
  await page.mouse.click(640, 400)
  await page.locator('.muralla').waitFor({ state: 'detached' })
  await page.waitForTimeout(1500)
  await foto('8-mapa')
  assert.equal(await propias(), tenia + 1, 'ganar conquista la celda')
  // El premio es el de la ficha: el botín y, si lo hay, el cofre.
  const final = await (await respuesta).json()
  assert.equal(Number(final.botin), Number(celda.loot), 'el botín no es el de la ficha')
  const entrado = Number((await jugador()).money) - dinero
  assert.ok(entrado >= Number(celda.loot) + Number(celda.chest), `el premio no ha entrado: ${entrado}`)
  assert.equal(await averiados(), 0, 'ganando no hay averías')

  assert.deepEqual(rechazados, [])
  assert.deepEqual(errores, [])
  console.log('La conquista a pie, de punta a punta: bien.')
}
