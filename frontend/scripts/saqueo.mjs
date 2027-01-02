/**
 * El saqueo de punta a punta, con el servidor de verdad y el juego compilado:
 *
 *   npm --prefix frontend run saqueo:navegador
 *
 * Una partida nueva: sale, se va con parte del botín, vacía el campo entero y cae; las tres veces
 * comprueba que lo que dice la pantalla es lo que entra en la cartera y en las reservas. Con el
 * Trípode averiado vuelve a salir, y recarga a medias. Las capturas quedan en
 * `frontend/capturas/saqueo-*.png`. Como `incursion.mjs`, necesita el Python del backend y el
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
import { adelanta } from './navegador.mjs'
import { lanzaSolo } from '../src/game/incursion/papeles.js'
import { azar } from '../src/game/muralla/geometria.js'
import { crearIA } from '../src/game/saqueo/ia.js'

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
const temporal = await mkdtemp(join(tmpdir(), 'marsform-saqueo-'))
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
    executablePath: process.env.CHROMIUM,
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
  const foto = (nombre) => page.screenshot({ path: join(SALIDA, `saqueo-${nombre}.png`) })

  const cuenta = { username: 'saqueo', password: 'saqueo-de-prueba-1' }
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
  const reserva = (quien, clase) => Number(quien.reservas.find((one) => one.key === clase).cantidad)
  await pide('player/tutorial/', { activo: false })
  await page.addInitScript(([acceso, refresco]) => {
    localStorage.setItem('marsform_access', acceso)
    localStorage.setItem('marsform_refresh', refresco)
    localStorage.setItem('marsform_prueba', '1')
  }, [alta.access, alta.refresh])
  const cerrar = page.getByRole('dialog').getByRole('button', { name: /Cerrar|Seguir|Vale|Entendido/ })
  const cierraAvisos = async () => {
    await page.waitForTimeout(2500)
    if (await cerrar.first().isVisible().catch(() => false)) await cerrar.first().click()
  }
  await page.goto(base)
  await page.locator('.game-shell').waitFor()
  await cierraAvisos()

  const entrada = page.locator('.saqueo-entrada')
  const salir = async (i, conIntro = false) => {
    const tarjeta = entrada.locator('.saqueo-destinos li button').nth(i)
    if (conIntro) await tarjeta.press('Enter')
    else await tarjeta.click()
    await page.waitForFunction(() => window.__saqueo && !window.__saqueo.J.S.fin)
    await page.evaluate(() => window.__saqueo.parar())
  }
  /** El jugador simulado, hasta la veta `vetas`, hasta que se cumpla `condicion` o se acabe. */
  const hasta = (condicion, vetas, invencible = true) => page.evaluate(
    ([ia, semillas, lanza, donde, ultima, duro]) => {
      const I = window.__saqueo
      if (duro) I.J.yo.hp = I.J.yo.max = 1e6
      // eslint-disable-next-line no-new-func
      const crea = new Function(`${lanza}; const azarDe = ${semillas}; return (${ia})`)()
      const juega = crea(I.J, { hasta: ultima })
      // eslint-disable-next-line no-new-func
      const llega = new Function('J', `return ${donde}`)
      for (let i = 0; i < 20000 && !I.J.S.fin && !llega(I.J); i++) {
        juega(1 / 30)
        I.avanza(1 / 30, false)
      }
      // Unos fotogramas pintados, para que la escena alcance a la partida.
      for (let i = 0; i < 12 && !I.J.S.fin && llega(I.J); i++) {
        juega(1 / 60)
        I.avanza(1 / 60, true)
      }
      return I.J.S.fin
    }, [crearIA.toString(), azar.toString(), lanzaSolo.toString(), condicion, vetas, invencible])
  /** Acabar la partida: da al servidor el tiempo jugado y devuelve lo que contesta. */
  const acaba = async (vetas, invencible) => {
    adelanta(600)
    const antes = await jugador()
    const respuesta = page.waitForResponse((res) => res.url().includes('/saqueo/terminar/'))
    await hasta('false', vetas, invencible)
    // Los que faltan para que la escena dé por visto el final.
    const res = await respuesta
    assert.equal(res.status(), 200, await res.text())
    const { botin } = await res.json()
    await page.locator('.saqueo-final').waitFor()
    const despues = await jugador()
    const entra = Number(despues.money) - Number(antes.money)
    assert.ok(Math.abs(entra - botin.monedas) < 2, `cartera +${entra}, botín ${botin.monedas}`)
    const texto = (await page.locator('.saqueo-botin b').first().innerText()).replace(/[.\s]/g, '')
    assert.equal(texto, `+${botin.monedas}`)
    if (botin.recurso !== 'monedas') {
      const subido = reserva(despues, botin.recurso) - reserva(antes, botin.recurso)
      assert.ok(Math.abs(subido - botin.material) < 0.5, `almacén +${subido}, botín ${botin.material}`)
    }
    console.log(JSON.stringify(botin))
    return botin
  }

  // ── la entrada ────────────────────────────────────────────────────────
  // Con ☰ abierto: al salir al saqueo se cierra, y al volver al mapa sigue cerrado.
  await page.locator('.barra-botones').getByRole('button', { name: /Ayuda|Menú|☰/ }).click()
  await page.locator('.menu-ayuda').waitFor()
  await page.keyboard.press('3')
  await entrada.locator('.saqueo-destinos li').first().waitFor()
  assert.equal(await page.locator('.menu-ayuda').count(), 0, '☰ sigue abierto')
  await page.getByRole('button', { name: 'Volver al mapa' }).click()
  assert.equal(await page.locator('.menu-ayuda').count(), 0, '☰ ha vuelto')
  await page.keyboard.press('3')
  await entrada.locator('.saqueo-destinos li').first().waitFor()
  await page.waitForTimeout(500)
  await foto('1-entrada')
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.waitForTimeout(500)
  await foto('1-entrada-1920')
  await page.setViewportSize({ width: 1280, height: 800 })

  // ── salir e irse con parte ────────────────────────────────────────────
  await salir(0)
  await hasta('J.S.t > 4', 2)
  await foto('2-campo')
  // Con la partida parada, cambiar el tamaño borra el lienzo: primero se espera y luego se pinta.
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.waitForTimeout(500)
  await hasta('J.S.t > 5', 2)
  await foto('2-campo-1920')
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.waitForTimeout(500)
  await hasta('J.S.picando && J.S.picando.pica > 0.4', 2)
  await foto('2-picando')
  await hasta('J.S.viene && !J.S.nave && J.S.viene.falta < 2.8', 2)
  await foto('3-horda')
  await hasta('J.S.nave && J.S.nave.falta < 0.8', 2)
  await foto('4-nave')
  const parte = await acaba(2)
  await foto('5-con-parte')
  assert.ok(parte.monedas > 0 && parte.vetas > 0 && !parte.pleno)

  // ── vaciarlo entero, en un destino con material ───────────────────────
  await page.getByRole('button', { name: 'Otro saqueo' }).click()
  await entrada.locator('.saqueo-destinos li').first().waitFor()
  await salir(1, true)
  const entero = await acaba(5)
  await foto('6-campo-vacio')
  assert.equal(entero.vetas, 6)
  assert.ok(entero.pleno && entero.extra > 0 && entero.material > 0)

  // ── caer ──────────────────────────────────────────────────────────────
  await page.getByRole('button', { name: 'Otro saqueo' }).click()
  await entrada.locator('.saqueo-destinos li').first().waitFor()
  await salir(0)
  await hasta('J.S.vacias >= 2', 5)
  await page.evaluate(() => {
    const { J } = window.__saqueo
    // Al medio de los que más muerden, y sin vida.
    const v = J.vetas[5]
    Object.assign(J.yo, { x: v.x, z: v.z, hp: 1, max: 100 })
    J.mando.x = J.mando.z = 0
  })
  const caida = await acaba(5, false)
  await foto('7-caido')
  assert.ok(caida.perdido > 0 && !caida.pleno)
  const total = caida.monedas + caida.perdido
  assert.ok(Math.abs(caida.monedas - total * 0.2) <= 1, 'se salva una quinta parte')

  // ── sin Trípode en pie, se sale igual ─────────────────────────────────
  await page.getByRole('button', { name: 'Mapa', exact: true }).click()
  await page.keyboard.press('3')
  await entrada.locator('.saqueo-destinos li').first().waitFor()
  await page.waitForTimeout(500)
  await foto('8-entrada-despues')
  await salir(0)
  // Y si se recarga a medias, se cierra solo al volver.
  await hasta('J.S.t > 8', 2)
  await page.waitForTimeout(2500)
  await page.reload()
  await page.locator('.game-shell').waitFor()
  await page.waitForTimeout(3000)
  assert.equal((await jugador()).saqueos.length, 0, 'el saqueo a medias sigue abierto')

  assert.deepEqual(errores, [])
  console.log('El saqueo, de punta a punta: bien.')
}
