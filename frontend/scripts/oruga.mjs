/**
 * La oruga de punta a punta, con el servidor de verdad y el juego compilado:
 *
 *   npm --prefix frontend run oruga:navegador
 *
 * Una partida nueva: gana la primera celda (la muralla), llega a una celda de oruga, mira su ficha,
 * entra en los cuatro recorridos, se retira, pierde la oruga, cae y gana, comprobando el premio y las averías. Las
 * capturas quedan en `frontend/capturas/oruga-*.png`. Como `pilones.mjs`, necesita el Python del
 * backend y el Chromium de Playwright.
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
import { crearIA } from '../src/game/oruga/ia.js'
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
const temporal = await mkdtemp(join(tmpdir(), 'marsform-oruga-'))
const vacia = join(temporal, 'vacia.json')
await writeFile(vacia, '[]')
const django = spawn('python',
  ['backend/manage.py', 'testserver', vacia, '--noinput', '--addrport', `127.0.0.1:${puerto}`],
  // Sin niebla: la celda de oruga más cercana tiene que poder pulsarse.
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

/**
 * Adelanta el reloj de las partidas y las averías tocando la base de pruebas: el servidor ya no
 * tiene ninguna puerta para hacerlo.
 */
function adelanta(segundos) {
  const orden = [
    'from datetime import timedelta as t',
    'from django.db import connection as c',
    'from django.db.models import F',
    'from marsform.models import Averia, ConquistaJugada',
    "c.settings_dict['NAME'] = c.creation._get_test_db_name()",
    `ConquistaJugada.objects.update(iniciada_en=F('iniciada_en') - t(seconds=${segundos}))`,
    `Averia.objects.update(hasta=F('hasta') - t(seconds=${segundos}))`,
  ].join('\n')
  const hecho = spawnSync('python', ['backend/manage.py', 'shell', '-c', orden], { cwd: REPO, encoding: 'utf8' })
  assert.equal(hecho.status, 0, hecho.stderr)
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
  const foto = (nombre) => page.screenshot({ path: join(SALIDA, `oruga-${nombre}.png`) })

  const cuenta = { username: 'oruga', password: 'oruga-de-prueba-1' }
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
    adelanta(600)
    await page.reload()
    await page.locator('.game-shell').waitFor()
    await page.waitForTimeout(2500)
    if (await cerrar.first().isVisible().catch(() => false)) await cerrar.first().click()
  }
  await page.goto(base)
  await page.locator('.game-shell').waitFor()
  await recarga()

  // ── la primera conquista es la muralla ────────────────────────────────
  const { origin } = await pide('config/')
  const elige = ({ x, y }) => page.evaluate(([a, b]) => window.__juego.elige(a, b), [x, y])
  let primera
  for (const [dx, dy] of [[1, 1], [-1, 1], [0, 1], [1, 0], [-1, 0], [1, 2], [0, 2], [0, -1]]) {
    const [x, y] = [origin.x + dx, origin.y + dy]
    const res = await page.request.get(`${api}/api/marsform/parcels/briefing/?x=${x}&y=${y}`, { headers: cabeceras })
    if (res.ok() && (await res.json()).adjacent) { primera = { x, y }; break }
  }
  assert.ok(primera, 'ninguna celda pegada a la colonia')
  await elige(primera)
  await foto('0-primera')
  await page.locator('.celda-tipo[data-tipo="muralla"]').waitFor()
  await page.locator('[data-conquistar]').click()
  await page.waitForFunction(() => window.__muralla)
  await page.evaluate(() => window.__muralla.parar())
  adelanta(240)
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

  // ── una celda de oruga a mano ─────────────────────────────────────────
  /** Una celda de oruga que toca la colonia; si no la hay, se gana otra por la API y se vuelve a mirar. */
  const busca = async () => {
    for (let vez = 0; vez < 8; vez++) {
      const mapa = await pide('map/?cx=0&cy=0&radius=20')
      const yo = (await jugador()).username
      const mias = [[origin.x, origin.y], ...mapa.filter((p) => p.owner === yo).map((p) => [p.x, p.y])]
      let otra
      for (const [mx, my] of mias) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1], [0, 1]]) {
          const [x, y] = [mx + dx, my + dy]
          if (mias.some(([a, b]) => a === x && b === y)) continue
          const res = await page.request.get(`${api}/api/marsform/parcels/briefing/?x=${x}&y=${y}`, { headers: cabeceras })
          if (!res.ok()) continue
          const ficha = await res.json()
          if (!ficha.adjacent) continue
          if (ficha.tipo === 'oruga') return ficha
          otra ||= ficha
        }
      }
      const partida = await pide('conquista/empezar/', { x: otra.x, y: otra.y })
      adelanta(600)
      await pide('conquista/terminar/', {
        partida: partida.partida, ganada: true, duracion: 300, caidos: [],
        alturas: Array(7).fill(1), pilones: partida.dificultad.pilones,
      })
    }
    throw new Error('no hay ninguna oruga a mano')
  }
  const abre = async (celda) => {
    await elige(celda)
    await page.locator('.celda-tipo').waitFor()
  }
  const celda = await busca()
  await recarga()
  await abre(celda)
  await page.locator('.celda-tipo[data-tipo="oruga"]').waitFor()
  await page.waitForTimeout(800)
  await foto('1-ficha')

  const entra = async () => {
    await page.locator('[data-conquistar]').click()
    await page.waitForFunction(() => window.__oruga && !window.__oruga.J.S.fin)
  }
  const otraVez = async () => {
    await page.getByRole('button', { name: 'Otra vez' }).click()
    await page.waitForFunction(() => window.__oruga && !window.__oruga.J.S.fin)
  }
  const averiados = async () => (await jugador()).soldiers.reduce((n, s) => n + s.averiados, 0)
  const propias = async () => (await jugador()).parcels_owned

  // ── los cuatro recorridos ─────────────────────────────────────────────
  // La celda tiene el suyo: para mirarlos todos, se cambia lo que manda el servidor.
  for (let recorrido = 0; recorrido < 4; recorrido++) {
    await page.route('**/conquista/empezar/', async (ruta) => {
      const res = await ruta.fetch()
      const json = await res.json()
      json.dificultad.recorrido = recorrido
      await ruta.fulfill({ response: res, json })
    })
    await entra()
    await page.waitForTimeout(3000)
    await page.evaluate(() => window.__oruga.parar())
    await foto(`1-recorrido-${recorrido}-salida`)
    // A medio camino y con la cámara más lejos, para ver cómo encaja la escena.
    await page.evaluate(() => {
      const N = window.__oruga
      N.J.oruga.s = N.J.total * 0.4
      N.J.zoom = 1.6
      Object.assign(N.J.yo, N.J.en(N.J.oruga.s - 6))
      for (let i = 0; i < 60 && !N.J.S.fin; i++) N.avanza(1 / 30, true)
    })
    await foto(`1-recorrido-${recorrido}-medio`)
    await page.getByRole('button', { name: 'Retirarse' }).click()
    await page.getByRole('button', { name: '¿Seguro?' }).click()
    await page.evaluate(() => window.__oruga.seguir())
    await page.getByRole('button', { name: 'Mapa' }).click()
    await page.locator('.muralla').waitFor({ state: 'detached' })
    await page.unroute('**/conquista/empezar/')
    await recarga()
    await abre(celda)
  }

  // ── retirarse ─────────────────────────────────────────────────────────
  const tenia = await propias()
  await entra()
  await page.waitForTimeout(2000)
  // Sin tarjeta gráfica cada fotograma tarda, y «¿Seguro?» caducaría antes del segundo clic.
  await page.evaluate(() => window.__oruga.parar())
  await page.getByRole('button', { name: 'Retirarse' }).click()
  await page.getByRole('button', { name: '¿Seguro?' }).click()
  await page.evaluate(() => window.__oruga.seguir())
  await page.getByRole('button', { name: 'Otra vez' }).waitFor()
  assert.equal(await propias(), tenia, 'retirarse no conquista')
  assert.equal(await averiados(), 0, 'sin caídos no hay averías')

  // ── perder por la oruga ───────────────────────────────────────────────
  await otraVez()
  await page.evaluate(() => window.__oruga.parar())
  adelanta(240)
  await page.evaluate(() => {
    const N = window.__oruga
    N.J.oruga.hp = 0.1
    for (let i = 0; i < 6000 && !N.J.S.fin; i++) N.avanza(1 / 30, false)
    N.avanza(1 / 30, true)
  })
  await page.getByText('La oruga no ha llegado').waitFor()
  await foto('2-oruga-perdida')
  assert.equal(await propias(), tenia)

  // ── perder porque caes tú ─────────────────────────────────────────────
  await recarga()
  await abre(celda)
  await entra()
  await page.evaluate(() => window.__oruga.parar())
  adelanta(240)
  await page.evaluate(() => {
    const N = window.__oruga
    N.J.yo.hp = 0.1
    // Y la escolta contigo, para ver las averías.
    for (const m of N.J.escolta) m.down = true
    for (let i = 0; i < 6000 && !N.J.S.fin; i++) {
      // Se planta delante de una madriguera.
      const h = N.J.madrigueras[0]
      if (i < 5) Object.assign(N.J.yo, { x: h.x + 2, z: h.z })
      N.avanza(1 / 30, false)
    }
    N.avanza(1 / 30, true)
  })
  await page.getByText('Has caído').waitFor()
  // Con la única máquina averiada, en vez de las averías se ofrece el saqueo (§20).
  await page.locator('.muralla-panel').getByRole('button', { name: 'Saqueo' }).waitFor()
  assert.ok(await averiados() > 0, 'los caídos quedan averiados')
  assert.equal(await propias(), tenia)
  await foto('3-tripode-perdido')
  await page.getByRole('button', { name: 'Mapa' }).click()
  await page.locator('.muralla').waitFor({ state: 'detached' })

  // ── ganar ─────────────────────────────────────────────────────────────
  await recarga()
  const dinero = Number((await jugador()).money)
  await abre(celda)
  await entra()
  const respuesta = page.waitForResponse((r) => r.url().endsWith('/conquista/terminar/'), { timeout: 600000 })
  // Si algo falla antes de esperarla, que se vea ese fallo y no este.
  respuesta.catch(() => {})
  await page.evaluate(() => window.__oruga.parar())
  adelanta(300)
  const hasta = (condicion, pintados = 12) => page.evaluate(([ia, semillas, donde, n]) => {
    // eslint-disable-next-line no-new-func
    window.__ia ||= new Function(`const azarDe = ${semillas}; return (${ia})`)()(window.__oruga.J)
    // eslint-disable-next-line no-new-func
    const llega = new Function('J', `return ${donde}`)
    const N = window.__oruga
    for (let i = 0; i < 30000 && !N.J.S.fin && !llega(N.J); i++) {
      window.__ia(1 / 30)
      N.avanza(1 / 30, false)
    }
    // Unos fotogramas pintados, para que la escena alcance a la partida.
    for (let i = 0; i < n && !N.J.S.fin; i++) {
      window.__ia(1 / 30)
      N.avanza(1 / 30, true)
    }
    return { fin: N.J.S.fin, obra: N.J.S.obra, t: N.J.S.t, vida: N.J.oruga.hp / N.J.oruga.max }
  }, [crearIA.toString(), azar.toString(), condicion, pintados])
  console.log('travesía', await hasta('J.S.parte > 0.45 && J.bichos.filter((b) => !b.dormido).length > 15'))
  await foto('4-travesia')
  /** El jugador suelta los mandos hasta que pase algo: los que le siguen siguen disparando. */
  const quieto = (condicion, despues = '') => page.evaluate(([donde, luego]) => {
    // eslint-disable-next-line no-new-func
    const llega = new Function('J', `return ${donde}`)
    const N = window.__oruga
    Object.assign(N.J.mando, { x: 0, z: 0, fuego: false, canon: false, salto: false })
    for (let i = 0; i < 6000 && !N.J.S.fin && !llega(N.J); i++) N.avanza(1 / 30, false)
    // eslint-disable-next-line no-new-func
    if (luego) new Function('J', luego)(N.J)
    for (let i = 0; i < 5 && !N.J.S.fin; i++) N.avanza(1 / 30, true)
    return { fin: N.J.S.fin, muerden: N.J.oruga.muerden, mordida: N.J.S.mordida }
  }, [condicion, despues])
  // El jugador simulado puede haber usado ya la descarga: se olvida, para ver cómo se enseña.
  console.log('mordida', await quieto('J.S.mordida', "J.S.descargas = 0; localStorage.removeItem('marsform.descarga_usada')"))
  await page.locator('.incursion-ayuda', { hasText: 'Descarga' }).waitFor()
  await foto('5-consejo')
  console.log('asedio', await hasta('J.S.obra >= 4.4'))
  await foto('6-asedio')
  // Las torres, apagadas y encendidas, con la cámara más lejos para que quepan las tres. Luego,
  // como estaban: las que han encendido los recambios del jugador simulado.
  const recogidas = await page.evaluate(() => window.__oruga.J.torres.map((t) => t.encendida))
  console.log('torres encendidas por el jugador simulado', recogidas.filter(Boolean).length)
  assert.ok(recogidas.some(Boolean), 'el jugador simulado no ha ido a por ningún recambio')
  const torres = (estado, zoom) => page.evaluate(([si, z]) => {
    const N = window.__oruga
    N.J.zoom = z
    N.J.torres.forEach((t, i) => { t.encendida = Array.isArray(si) ? si[i] : si })
    for (let i = 0; i < 45 && !N.J.S.fin; i++) N.avanza(1 / 30, true)
  }, [estado, zoom])
  await torres(false, 1.45)
  await foto('6a-torres-apagadas')
  await torres(true, 1.45)
  await foto('6b-torres-encendidas')
  await torres(recogidas, 1)
  console.log('descarga', await quieto('J.S.descarga <= 0 && J.oruga.muerden >= 4', 'J.descarga()'))
  await foto('7-descarga')
  // El cierre dura tres segundos, y sin tarjeta gráfica no da tiempo a fotografiarlo: se alarga.
  await page.evaluate(() => {
    const espera = window.setTimeout.bind(window)
    window.setTimeout = (f, ms, ...resto) => espera(f, ms === 3000 ? 120000 : ms, ...resto)
  })
  const ultimo = await hasta('false')
  console.log('final', ultimo)
  assert.equal(ultimo.fin, 'ganas', 'el jugador simulado no ha ganado')
  await page.evaluate(() => { for (let i = 0; i < 20; i++) window.__oruga.avanza(1 / 30, true) })
  await foto('8-muro')
  // Una pulsación da el cierre por visto.
  await page.mouse.click(640, 400)
  await page.locator('.muralla').waitFor({ state: 'detached' })
  assert.equal(await propias(), tenia + 1, 'ganar conquista la celda')
  const final = await (await respuesta).json()
  assert.equal(Number(final.botin), Number(celda.loot), 'el botín no es el de la ficha')
  const entrado = Number((await jugador()).money) - dinero
  assert.ok(entrado >= Number(celda.loot) + Number(celda.chest), `el premio no ha entrado: ${entrado}`)
  assert.equal(await averiados(), 0, 'ganando no hay averías')

  assert.deepEqual(rechazados, [])
  assert.deepEqual(errores, [])
  console.log('La oruga, de punta a punta: bien.')
}
