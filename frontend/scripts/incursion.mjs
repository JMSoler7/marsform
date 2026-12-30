/**
 * La incursión de punta a punta, con el servidor de verdad y el juego compilado:
 *
 *   npm --prefix frontend run incursion:navegador
 *
 * Una partida nueva: conquista una celda, entra en un nido, pierde, repite, gana y ve abrirse la
 * zona. Después apaga y enciende el interruptor «Incursiones». Las capturas quedan en
 * `frontend/capturas/incursion-*.png`. Como `muralla.mjs`, necesita el Python del backend y el
 * Chromium de Playwright.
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
import { crearIA } from '../src/game/incursion/ia.js'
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
const temporal = await mkdtemp(join(tmpdir(), 'marsform-incursion-'))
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
  const foto = (nombre) => page.screenshot({ path: join(SALIDA, `incursion-${nombre}.png`) })

  const cuenta = { username: 'incursion', password: 'incursion-de-prueba-1' }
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
  await pide('player/tutorial/', { activo: false })
  await page.addInitScript(([acceso, refresco]) => {
    localStorage.setItem('marsform_access', acceso)
    localStorage.setItem('marsform_refresh', refresco)
    localStorage.setItem('marsform_prueba', '1')
  }, [alta.access, alta.refresh])
  // El parte y los avisos de vuelta pueden tardar un momento en salir.
  const cierraAvisos = async () => {
    await page.waitForTimeout(2500)
    if (await cerrar.first().isVisible().catch(() => false)) await cerrar.first().click()
  }
  const cerrar = page.getByRole('dialog').getByRole('button', { name: /Cerrar|Seguir|Vale|Entendido/ })
  await page.goto(base)
  await page.locator('.game-shell').waitFor()
  await cierraAvisos()

  // ── conquistar ────────────────────────────────────────────────────────
  await page.getByRole('button', { name: /^Conquistar/ }).first().click()
  await page.locator('[data-conquistar]').click()
  await page.waitForFunction(() => window.__muralla)
  await page.evaluate(() => window.__muralla.parar())
  // La partida se juega a saltos: al servidor hay que darle el tiempo que dice haber durado.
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
  assert.equal((await jugador()).parcels_owned > 1, true, 'no se ha ganado la celda')
  // Que vuelvan los autómatas que hayan caído.
  await pide('player/skip-clock/', { seconds: 600 })
  await page.reload()
  await page.locator('.game-shell').waitFor()
  await cierraAvisos()

  // ── el mapa con los nidos ─────────────────────────────────────────────
  const antes = await jugador()
  assert.ok(antes.niebla.nidos.length > 0, 'no hay nidos a tiro')
  const vistas = antes.niebla.conocidas.length
  await page.waitForTimeout(2000)
  await foto('0-mapa')
  await abreNido(page, antes)
  await page.locator('.nido-ficha').waitFor()
  await page.waitForTimeout(1500)
  await foto('1-mapa-y-ficha')

  // ── entrar y perder ───────────────────────────────────────────────────
  const entra = async () => {
    await page.locator('.nido-ficha .btn-go').click()
    await page.waitForFunction(() => window.__incursion)
  }
  await entra()
  await page.waitForTimeout(2500)
  await foto('2-ida')
  await pide('player/skip-clock/', { seconds: 240 })
  await page.evaluate(() => {
    const I = window.__incursion
    I.parar()
    // Al medio de los que duermen, y quieto.
    const g = I.J.canon.grupos.at(-1)
    Object.assign(I.J.yo, { x: g.x, z: g.z, hp: 5 })
    for (let i = 0; i < 900 && !I.J.S.fin; i++) I.avanza(1 / 30, i % 90 === 0)
    I.avanza(1 / 30, true)
  })
  await page.getByRole('button', { name: 'Otra vez' }).waitFor()
  await foto('3-perdida')
  const perdida = await jugador()
  assert.equal(perdida.niebla.conocidas.length, vistas, 'perder no despeja')
  assert.ok(perdida.niebla.nidos.length > 0)

  // ── repetir y ganar ───────────────────────────────────────────────────
  await page.getByRole('button', { name: 'Otra vez' }).click()
  await page.waitForFunction(() => window.__incursion && !window.__incursion.J.S.fin)
  await page.evaluate(() => window.__incursion.parar())
  await pide('player/skip-clock/', { seconds: 400 })
  const hasta = (condicion) => page.evaluate(([ia, semillas, donde]) => {
    // eslint-disable-next-line no-new-func
    window.__ia ||= new Function(`const azarDe = ${semillas}; return (${ia})`)()(window.__incursion.J)
    // eslint-disable-next-line no-new-func
    const llega = new Function('J', `return ${donde}`)
    const I = window.__incursion
    for (let i = 0; i < 20000 && !I.J.S.fin && !llega(I.J); i++) {
      window.__ia(1 / 30)
      I.avanza(1 / 30, false)
    }
    // Unos fotogramas pintados, para que la escena alcance a la partida.
    for (let i = 0; i < 12 && !I.J.S.fin; i++) {
      window.__ia(1 / 30)
      I.avanza(1 / 30, true)
    }
    return I.J.S.fin
  }, [crearIA.toString(), azar.toString(), condicion])
  await hasta('J.S.fase === "carga" && J.S.carga > 0.3')
  await foto('4-carga')
  await hasta('J.S.fase === "huida" && Math.hypot(J.yo.x - J.canon.nido[0], J.yo.z - J.canon.nido[1]) > 30')
  await foto('5-huida')
  assert.equal(await hasta('false'), 'ganas', 'el jugador simulado no ha ganado')

  // ── la niebla abriéndose ──────────────────────────────────────────────
  await page.locator('.muralla').waitFor({ state: 'detached' })
  await page.waitForTimeout(500)
  await foto('6-abriendose')
  await page.waitForTimeout(4000)
  await foto('7-abierta')
  const ganada = await jugador()
  assert.ok(ganada.niebla.conocidas.length > vistas, 'ganar no ha despejado la zona')

  // ── el interruptor ────────────────────────────────────────────────────
  await page.getByRole('button', { name: 'Ayuda' }).click()
  const interruptor = page.getByRole('switch', { name: /Incursiones/ })
  await interruptor.click()
  await page.getByRole('switch', { name: 'Incursiones', checked: false }).waitFor()
  await foto('8-apagado')
  const apagado = await jugador()
  assert.equal(apagado.niebla.nidos.length, 0)
  assert.ok(apagado.niebla.conocidas.length >= ganada.niebla.conocidas.length)
  await interruptor.click()
  await page.getByRole('switch', { name: 'Incursiones', checked: true }).waitFor()
  const encendido = await jugador()
  assert.ok(encendido.niebla.nidos.length > 0)
  assert.ok(encendido.niebla.conocidas.length >= apagado.niebla.conocidas.length)
  await foto('9-encendido')

  assert.deepEqual(errores, [])
  console.log('La incursión, de punta a punta: bien.')
}

/** Pulsa en el mapa el nido más a la vista: la cámara arranca sobre la colonia, a 96 px la celda. */
async function abreNido(page, jugador) {
  const { origin } = await page.evaluate(() => (
    fetch('/api/marsform/config/', {
      headers: { Authorization: `Bearer ${localStorage.getItem('marsform_access')}` },
    }).then((res) => res.json())))
  const lejos = (n) => Math.hypot(n.x - origin.x, n.y - origin.y)
  const { x, y } = [...jugador.niebla.nidos].sort((a, b) => lejos(a) - lejos(b))[0]
  const lienzo = await page.locator('canvas').first().boundingBox()
  await page.mouse.click(
    lienzo.x + lienzo.width / 2 + (x - origin.x) * 96,
    lienzo.y + lienzo.height / 2 + (y - origin.y) * 96)
}
