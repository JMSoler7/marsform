/**
 * Juega «La muralla avanza» de punta a punta, con el servidor de verdad y el juego compilado:
 *
 *   npm --prefix frontend run muralla
 *
 * Arranca `manage.py testserver` (base de datos de pruebas, recién creada), compila el juego en una
 * carpeta temporal y, en escritorio (el móvil está aparcado, ver `TAMANOS`): abre una partida nueva, entra en una celda
 * desde el mapa, se retira (la celda queda a medias; en escritorio, además, «Otra vez» abre otra
 * partida ahí mismo), vuelve y deja jugar a la IA
 * (`muralla-ia.mjs`) hasta ganarla. Comprueba que el resultado ha llegado al servidor y que, sin
 * pulsar nada, se acaba en el mapa con la celda ganada centrada, elegida y con el catálogo abierto,
 * sin que lo que venga de la batalla pulse nada; en escritorio, además, que el tutorial sigue por
 * ahí. Gana otra celda con el guardado fallando y una más, saltando en las dos el cierre (con Intro
 * y con un clic). Guarda las capturas en
 * `frontend/capturas/muralla-*.png`. La primera entrada y la salida de cada partida perdida por la
 * IA van con Intro mantenida.
 *
 * Necesita el entorno de Python del backend (`PYTHONPATH`, base de datos) y el Chromium de
 * Playwright.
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

const RAIZ = fileURLToPath(new URL('..', import.meta.url))
const REPO = fileURLToPath(new URL('../..', import.meta.url))
const SALIDA = join(RAIZ, 'capturas')
const INTENTOS = 8

const TAMANOS = [
  { nombre: 'escritorio', opciones: { viewport: { width: 1280, height: 800 } } },
  // El móvil está aparcado (`docs/diseno.md` §17). Para volver a probarlo, basta con descomentarlo.
  // {
  //   nombre: 'apaisado',
  //   opciones: { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true },
  // },
]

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
const temporal = await mkdtemp(join(tmpdir(), 'marsform-muralla-'))
// `testserver` pide una carga de datos; las migraciones ya ponen el catálogo, así que va vacía.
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
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
  })
  for (const tamano of TAMANOS) await juega(base, tamano)
} finally {
  await navegador?.close()
  await servidor?.httpServer.close()
  if (django.exitCode === null) {
    const fin = new Promise((ok) => django.once('exit', ok))
    django.kill()
    await fin
  }
  borraBaseDePruebas()
  await rm(temporal, { recursive: true, force: true })
}

/**
 * `testserver` deja creada su base de datos, y con ella en pie la siguiente batería de tests se para
 * a preguntar si la borra.
 */
function borraBaseDePruebas() {
  const orden = 'from django.db import connection as c; '
    + 'c.creation._destroy_test_db(c.creation._get_test_db_name(), 0)'
  const { status, stderr } = spawnSync('python', ['backend/manage.py', 'shell', '-c', orden],
    { cwd: REPO, encoding: 'utf8' })
  if (status !== 0) console.error(`No se ha podido borrar la base de pruebas:\n${stderr}`)
}

async function juega(base, tamano) {
  const contexto = await navegador.newContext(tamano.opciones)
  const page = await contexto.newPage()
  page.setDefaultTimeout(90000)
  const errores = []
  page.on('pageerror', (e) => errores.push(e.message))
  const foto = (nombre) => page.screenshot({ path: join(SALIDA, `muralla-${nombre}-${tamano.nombre}.png`) })

  // Una cuenta y una partida nuevas, sin tutorial y con las herramientas del reloj.
  const cuenta = { username: `muralla_${tamano.nombre}`, password: 'muralla-de-prueba-1' }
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
  await pide('player/tutorial/', { activo: false })
  await page.addInitScript(([acceso, refresco]) => {
    localStorage.setItem('marsform_access', acceso)
    localStorage.setItem('marsform_refresh', refresco)
    localStorage.setItem('marsform_prueba', '1')
  }, [alta.access, alta.refresh])

  // Desde el mapa: la entrada «Conquistar» de «Ahora» lleva a la ficha de la celda.
  const abreFicha = async () => {
    const boton = page.locator('[data-conquistar]')
    if (!await boton.isVisible()) {
      const entrada = page.getByRole('button', { name: /^Conquistar/ }).first()
      // En el móvil la columna puede estar plegada.
      if (!await entrada.isVisible()) await page.locator('.situation button').first().click()
      await entrada.click()
    }
    await boton.waitFor()
  }
  const entra = async () => {
    await page.locator('[data-conquistar]').click()
    await page.waitForFunction(() => window.__muralla)
  }
  // Las partidas que se piden al servidor, para ver que una tecla mantenida no abre otra.
  let pedidas = 0
  page.on('request', (req) => { if (req.url().includes('/conquista/empezar/')) pedidas++ })
  // Intro mantenida: la primera pulsación y varias repeticiones (`event.repeat`).
  const mantenIntro = async () => {
    for (let i = 0; i < 6; i++) await page.keyboard.down('Enter')
  }

  await page.goto(base)
  await page.locator('.game-shell').waitFor()
  const cerrar = page.getByRole('dialog').getByRole('button', { name: /Cerrar|Seguir|Vale/ })
  if (await cerrar.first().isVisible().catch(() => false)) await cerrar.first().click()
  await abreFicha()
  assert.match(await page.locator('[data-conquistar]').innerText(), /^Conquistar · \d+/i)
  await foto('1-ficha')

  // Primera partida: se juega un rato y se retira.
  const primera = page.waitForRequest((req) => req.url().includes('/conquista/empezar/'))
  await mantenIntro()
  await page.waitForFunction(() => window.__muralla)
  await page.keyboard.up('Enter')
  const jugada = (await primera).postDataJSON()
  assert.equal(pedidas, 1, 'Intro mantenida abre más de una partida')
  // Los mandos se explican con ratón y teclado; con el dedo, no.
  const conAyuda = tamano.opciones.hasTouch ? 0 : 1
  assert.equal(await page.locator('.muralla-ayuda').count(), conAyuda, 'los mandos en la primera partida')
  // Solo disparar y mover: lo demás ya se ve arriba.
  assert.equal(await page.locator('.muralla-ayuda li').count(), 2 * conAyuda, 'solo dos mandos')
  await page.waitForTimeout(1500)
  const ritmo = await page.evaluate(() => new Promise((ok) => {
    const t = performance.now()
    let n = 0
    const f = () => {
      n++
      if (performance.now() - t > 3000) ok((n * 1000) / (performance.now() - t))
      else requestAnimationFrame(f)
    }
    requestAnimationFrame(f)
  }))
  console.log(`  ${tamano.nombre}: ${ritmo.toFixed(1)} fotogramas por segundo (sin tarjeta gráfica)`)
  // El silencio se pone con la tecla o con el botón; más abajo se mira que se recuerde.
  const silencio = page.getByRole('button', { name: 'Silencio' })
  assert.equal(await silencio.getAttribute('aria-pressed'), 'false')
  if (tamano.opciones.hasTouch) await silencio.tap()
  else await page.keyboard.press('m')
  await page.locator('.muralla-sonido[aria-pressed="true"]').waitFor()
  await compruebaPausa(page, tamano, foto)
  const { width, height } = tamano.opciones.viewport
  const donde = () => page.evaluate(() => {
    const b = window.__muralla.J.bots[window.__muralla.J.mando.sel]
    return [b.tx, b.tz]
  })
  const segunda = page.locator('.muralla-tarjetas button').nth(1)
  if (tamano.opciones.hasTouch) {
    const antes = await donde()
    await arrastra(contexto, page, tamano, [width * 0.5, height * 0.5], [width * 0.62, height * 0.42])
    assert.notDeepEqual(await donde(), antes, 'arrastrar no mueve al autómata')
    // La tarjeta elige; tocada otra vez, usa la habilidad.
    await segunda.tap()
    assert.equal(await page.evaluate(() => window.__muralla.J.mando.sel), 1)
    await segunda.tap()
    await page.waitForFunction(() => window.__muralla.J.bots[1].c > 0)
  } else {
    await compruebaRaton(page, tamano, segunda, donde, foto)
    await compruebaPunteria(page, tamano)
  }
  await foto('2-partida')
  // El botón redondo es solo del dedo; con ratón y teclado, Espacio.
  assert.equal(await page.locator('.muralla-habilidad').isVisible(), !!tamano.opciones.hasTouch,
    'el botón redondo')
  if (!tamano.opciones.hasTouch) {
    const usada = async (mando, lanza) => {
      await page.evaluate(() => { window.__muralla.J.bots[1].c = 0 })
      await lanza()
      await page.waitForFunction(() => window.__muralla.J.bots[1].c > 0, null, { timeout: 10000 })
        .catch(() => assert.fail(`${mando} no lanza la habilidad`))
    }
    await usada('Espacio', () => page.keyboard.press('Space'))
  }
  // Sin las esperas de Playwright: con la horda, sin tarjeta gráfica, el «¿Seguro?» caduca antes.
  await page.getByRole('button', { name: 'Retirarse' }).dispatchEvent('click')
  await page.getByRole('button', { name: '¿Seguro?' }).dispatchEvent('click')
  // El muro tal como estaba al retirarse.
  const retirado = await page.evaluate(() => window.__muralla.J.resultado().alturas)
  if (!tamano.opciones.hasTouch) await otraVez(page, pide, foto, jugada, retirado)
  assert.match(await page.locator('.muralla-panel').innerText(), /Muro al \d+ %/i)
  await page.getByRole('button', { name: 'Mapa', exact: true }).click()
  let jugador = await pide('player/')
  assert.equal(jugador.conquistas.length, 0, 'la partida perdida sigue abierta')
  await abreFicha()
  await page.locator('[data-conquistar]', { hasText: '%' }).waitFor()
  const [, muro] = (await page.locator('[data-conquistar]').innerText()).match(/(\d+) %/)
  const alRetirarse = (100 * retirado.reduce((a, h) => a + h, 0)) / retirado.length
  assert.ok(Math.abs(muro - alRetirarse) < 2, `la ficha dice ${muro} % y quedó ${alRetirarse} %`)
  await foto('3-retirada')

  // Recargar a media partida: se cierra sola, con el muro levantado y el caído averiado.
  await pide('player/skip-clock/', { seconds: 300 })
  await page.reload()
  await page.locator('.game-shell').waitFor()
  await abreFicha()
  await entra()
  const [abierta] = (await pide('player/')).conquistas
  const muroDe = async () => (
    await pide(`parcels/briefing/?x=${abierta.x}&y=${abierta.y}`)).partida.alturas
  // Con el reloj parado: un tramo a medias y un autómata en el suelo.
  const muroAntes = await page.evaluate(() => {
    const M = window.__muralla
    M.parar()
    M.J.segs[3].h = 0.5
    M.J.bots[1].down = true
    return M.J.resultado().alturas
  })
  assert.notDeepEqual(muroAntes, await muroDe(), 'no hay nada nuevo que guardar')
  await page.reload()
  await page.locator('.game-shell').waitFor()
  await page.getByRole('button', { name: /^Conquistar/ }).first().waitFor()
  assert.equal((await pide('player/')).conquistas.length, 0, 'la partida recargada sigue abierta')
  assert.deepEqual(await muroDe(), muroAntes, 'al recargar se pierde el muro levantado')
  const averiados = (await pide('player/')).soldiers.reduce((n, s) => n + s.averiados, 0)
  assert.equal(averiados, 1, 'el autómata caído no sale averiado')
  await foto('7-recargada')
  await abreFicha()
  // Con muro levantado en la primera partida, el botón dice por dónde va.
  const media = muroAntes.reduce((a, h) => a + h, 0) / muroAntes.length
  assert.equal((await page.locator('[data-conquistar]').innerText()).toUpperCase(),
    `SEGUIR · ${Math.round(media * 100)} %`)
  assert.equal(await page.getByText(/^Falta /).count(), 0, 'la ficha dice que falta algo')
  await foto('8-ficha-recargada')

  // Las siguientes, con la IA. En escritorio se gana con el tutorial en marcha.
  const construye = !tamano.opciones.hasTouch

  /**
   * Juega la IA hasta ganar la celda que proponga «Ahora»; si pierde, sigue desde donde quedó el
   * muro. Con `falla`, el primer intento de guardar la victoria se corta. Con `salta` (`'clic'` o
   * `'Enter'`), el cierre se salta con esa pulsación; el ratón e Intro apretados desde antes, no.
   */
  async function gana({ tutorial = false, falla = false, salta = null } = {}) {
    let ganada = false
    let celda
    if (falla) {
      await page.route('**/conquista/terminar/', async (ruta) => {
        if (!ruta.request().postDataJSON().ganada) return ruta.continue()
        await ruta.abort()
        return page.unroute('**/conquista/terminar/')
      })
    }
    for (let intento = 1; intento <= INTENTOS && !ganada; intento++) {
      // Que pasen las averías.
      await pide('player/skip-clock/', { seconds: 300 })
      await page.reload()
      await page.locator('.game-shell').waitFor()
      await abreFicha()
      if (intento === 1 && !falla) await foto('3-a-medias')
      await entra()
      ;[celda] = (await pide('player/')).conquistas
      assert.equal(await page.locator('.muralla-sonido').getAttribute('aria-pressed'), 'true',
        'el silencio no se recuerda en otra partida')
      // Usados los dos en la primera partida, no vuelven; ni tras ganar.
      assert.equal(await page.locator('.muralla-ayuda').count(), 0, 'los mandos usados vuelven')
      if (intento === 1 && !falla) await foto('3-segunda')
      // Más de un minuto en pausa (el reloj del servidor sigue): la partida se gana igual.
      await page.keyboard.press('p')
      await page.locator('.muralla-pausa').waitFor()
      // Con `falla` ya se ha ganado una: la pausa los sigue enseñando.
      await compruebaMandos(page)
      const parada = await page.evaluate(() => window.__muralla.J.S.t)
      await pide('player/skip-clock/', { seconds: 90 })
      await page.waitForTimeout(500)
      assert.equal(await page.evaluate(() => window.__muralla.J.S.t), parada, 'en pausa corre el tiempo')
      await page.keyboard.press('p')
      await page.locator('.muralla-pausa').waitFor({ state: 'detached' })
      // La IA avanza el reloj de la partida mucho más deprisa que el de verdad: se le cuenta al
      // servidor adelantando el suyo.
      await page.evaluate(() => window.__muralla.parar())
      // Durante la partida el tour no sale; el jugador que devuelve el final ya lo trae puesto.
      if (tutorial) await pide('player/tutorial/', { activo: true })
      await pide('player/skip-clock/', { seconds: 240 })
      if (salta) {
        // Apretados desde antes de ganar, como quien sigue disparando.
        const { width, height } = tamano.opciones.viewport
        await page.mouse.move(width / 2, height / 2)
        await page.mouse.down()
        await page.keyboard.down('Enter')
        await page.evaluate(() => { window.__ganadaEn = 0 })
      }
      let estado = { end: 0, t: 0 }
      let fotografiada = false
      let ultimoHueco = false
      while (!estado.end) {
        estado = await page.evaluate((ia) => {
          // eslint-disable-next-line no-new-func
          const paso = new Function(`return (${ia})`)()
          const M = window.__muralla
          for (let i = 0; i < 90 && !M.J.S.end; i++) {
            paso(M.J)
            // Se pintan solo los últimos pasos de cada tanda, para que la escena siga a la partida y
            // se vea el material en vuelo.
            M.avanza(1 / 30, i >= 82)
            // Al quedar un solo hueco se para ahí, para la foto.
            if (!M.enElUltimo && M.J.segs.filter((s) => !s.lock).length === 1) {
              M.enElUltimo = true
              for (let j = 0; j < 6 && !M.J.S.end; j++) {
                paso(M.J)
                M.avanza(1 / 30, true)
              }
              break
            }
          }
          if (M.J.S.end) window.__ganadaEn ||= performance.now()
          M.repinta()
          const huecos = M.J.segs.filter((s) => !s.lock).length
          return {
            end: M.J.S.end, t: M.J.S.t, muro: M.J.prog(), huecos, ganada: M.J.S.ganada,
            alturas: M.J.resultado().alturas,
          }
        }, juegaPaso.toString())
        if (!fotografiada && estado.muro > 0.5 && !estado.end) {
          await foto('4-casi')
          fotografiada = true
        }
        if (!ultimoHueco && !estado.end && estado.huecos === 1) {
          await foto('4-ultimo-hueco')
          ultimoHueco = true
        }
      }
      ganada = estado.ganada
      console.log(`  ${tamano.nombre}: intento ${intento}, ${ganada ? 'ganada' : 'perdida'} en ${Math.round(estado.t)} s`)
      console.log(`  muro: ${estado.alturas.join(' ')}`)
      if (salta) {
        if (ganada) await saltaCierre(page, salta)
        else {
          await page.mouse.up()
          await page.keyboard.up('Enter')
        }
      }
      // Lo que dura el cierre, para que la captura lo enseñe.
      if (!salta || !ganada) {
        await page.evaluate(() => {
          for (let i = 0; i < 160; i++) window.__muralla?.avanza(1 / 30, i % 80 === 79)
        })
        await foto('5-final')
      }
      if (ganada) {
        if (falla) {
          // Sin guardar, se queda en la partida con el error.
          await page.locator('.muralla-panel .alarm').waitFor()
          await page.waitForTimeout(1000)
          assert.equal(await page.locator('.muralla').count(), 1, 'sin guardar se sale de la partida')
          await foto('5-sin-guardar')
          await page.getByRole('button', { name: 'Reintentar' }).click()
        }
        // Sin pulsar nada (más que «Reintentar»), al mapa.
        await page.locator('.muralla').waitFor({ state: 'detached' })
        break
      }
      await page.getByRole('button', { name: 'Mapa', exact: true }).waitFor()
      assert.equal(await page.locator('.muralla-panel .alarm').count(), 0, 'el servidor rechaza el final')
      // Intro pulsa el botón principal, sea «Otra vez», «Saqueo» o «Mapa».
      const principal = page.locator('.muralla-panel .btn-go')
      await page.locator('.muralla-panel .btn-go:enabled').waitFor()
      assert.equal(await principal.getAttribute('title'), 'Intro')
      const nombre = await principal.innerText()
      const antes = pedidas
      await page.evaluate(() => { window.__vieja = window.__muralla })
      // Mantenida: no encadena salir y volver a entrar.
      await mantenIntro()
      await page.keyboard.up('Enter')
      if (/otra vez/i.test(nombre)) {
        await page.waitForFunction(() => window.__muralla && window.__muralla !== window.__vieja)
        assert.equal(pedidas, antes + 1, 'Intro en «Otra vez» no abre una partida')
        await page.getByRole('button', { name: 'Retirarse' }).dispatchEvent('click')
        await page.getByRole('button', { name: '¿Seguro?' }).dispatchEvent('click')
        await page.getByRole('button', { name: 'Mapa', exact: true }).click()
      } else {
        await page.locator('.muralla').waitFor({ state: 'detached' })
      }
      if (tutorial) await pide('player/tutorial/', { activo: false })
    }
    assert.ok(ganada, `la IA no ha ganado en ${INTENTOS} intentos`)
    await compruebaVuelta(`${celda.x},${celda.y}`)
    return celda
  }

  /** En el mapa: la celda ganada, elegida y centrada, y nada que venga de la batalla la toca. */
  async function compruebaVuelta(clave) {
    const elegida = () => page.locator('.game-shell').getAttribute('data-celda')
    // Un clic y unas teclas nada más volver.
    await page.mouse.click(200, 300)
    await page.keyboard.press('Space')
    await page.keyboard.press('Escape')
    await mantenIntro()
    await page.keyboard.up('Enter')
    assert.equal(await elegida(), clave, 'la celda ganada no queda elegida')
    await page.locator('.aviso-botin', { hasText: /\+.+ monedas/ }).waitFor()
    await page.locator('[data-coach="build-solar"]').waitFor()
    await foto('6-vuelta')
    await page.locator('.escudo').waitFor({ state: 'detached' })
    assert.equal(await elegida(), clave)
  }

  const conquistada = await gana({ tutorial: construye })
  jugador = await pide('player/')
  assert.equal(jugador.parcels_owned >= 1, true)
  assert.equal(jugador.conquistas.length, 0)
  const mapa = await pide('map/?cx=0&cy=0&radius=3')
  assert.ok(mapa.some((p) => p.owner === cuenta.username && !p.blueprint),
    'el servidor no da la celda por conquistada')
  await foto('6-mapa')
  if (construye) {
    // El catálogo está abierto y el tour ya pide colocar la ficha.
    const ficha = page.locator('[data-coach="build-solar"]')
    await ficha.waitFor()
    await page.getByText('Pulsa la ficha y después la celda marcada.').waitFor()
    await foto('9-construir')
    // La celda elegida está en el centro del mapa: pulsar ahí la deja como está.
    const lienzo = await page.locator('.map-canvas').boundingBox()
    await page.mouse.click(lienzo.x + lienzo.width / 2, lienzo.y + lienzo.height / 2)
    assert.equal(await page.locator('.game-shell').getAttribute('data-celda'),
      `${conquistada.x},${conquistada.y}`, 'la celda ganada no queda centrada')
    // Con el catálogo cerrado, el tour ilumina «Construir» en la barra de abajo, y abre desde ahí.
    await page.keyboard.press('Escape')
    await page.getByText('Ya puedes construir. Abre «Construir».').waitFor()
    await page.waitForFunction(() => {
      const aro = document.querySelector('.coach-ring')?.getBoundingClientRect()
      const boton = document.querySelector('.barra [data-coach="tab-build"]').getBoundingClientRect()
      const tarjeta = document.querySelector('.coach-card').getBoundingClientRect()
      return aro && Math.abs(aro.left + 8 - boton.left) < 1 && Math.abs(aro.top + 8 - boton.top) < 1
        && tarjeta.bottom <= document.querySelector('.barra').getBoundingClientRect().top
    })
    await foto('9-barra')
    await page.locator('.barra [data-coach="tab-build"]').click()
    await page.getByText('Pulsa la ficha y después la celda marcada.').waitFor()
    // Dos clics: la ficha y la celda, en el segundo aro (el primero es la ficha).
    const dosClics = async (plano) => {
      await page.locator(`[data-coach="build-${plano}"]`).click()
      await page.locator(`[data-coach="build-${plano}"].is-armed`).waitFor()
      await page.locator('.coach-ring').nth(1).waitFor()
      await page.waitForTimeout(500)
      const aro = await page.locator('.coach-ring').nth(1).boundingBox()
      const obra = page.waitForResponse((res) => res.url().includes('/parcels/build/'))
      await page.mouse.click(aro.x + aro.width / 2, aro.y + aro.height / 2)
      assert.ok((await obra).ok(), `no se levanta ${plano}`)
      // El tour avanza: ya no pide este edificio.
      await page.locator(`[data-coach="build-${plano}"]`)
        .and(page.locator('.is-armed')).waitFor({ state: 'detached' })
    }
    await dosClics('solar')
    const despues = await pide('map/?cx=0&cy=0&radius=3')
    const celda = despues.find((p) => p.x === conquistada.x && p.y === conquistada.y)
    assert.equal(celda?.blueprint, 'solar', 'la placa no cae en la celda ganada')
    await page.locator('.coach-title', { hasText: 'Otra celda' }).waitFor()
    await foto('9-despues')
    await pide('player/tutorial/', { activo: false })
  }
  // Otra celda, con el guardado fallando. Ganada una, los mandos ya no salen.
  // Con Intro se salta el cierre y queda el resumen del error, sin pulsar nada de él.
  await gana({ falla: true, salta: 'Enter' })
  // Y otra más: con un clic se vuelve al mapa sin esperar al cierre. Con dos celdas ganadas puede
  // salir un aviso de la colonia que tapa el mapa: se cierra.
  await page.addLocatorHandler(page.locator('.notice-scrim button.btn-go'), (boton) => boton.click())
  await gana({ salta: 'clic' })
  assert.deepEqual(errores, [])
  console.log(`✓ ${tamano.nombre}: celda conquistada jugando y guardada en el servidor`)
  await contexto.close()
}

/**
 * «Otra vez», tras retirarse: partida nueva en la misma celda, con el muro como quedó. La deja
 * también retirada, en el panel final.
 */
async function otraVez(page, pide, foto, jugada, vieja) {
  const boton = page.getByRole('button', { name: 'Otra vez' })
  await boton.waitFor()
  await foto('2-otra-vez')
  await page.evaluate(() => { window.__vieja = window.__muralla })
  const empieza = page.waitForResponse((res) => res.url().includes('/conquista/empezar/'))
  await boton.click()
  const respuesta = await empieza
  const celda = respuesta.request().postDataJSON()
  const nueva = await respuesta.json()
  assert.ok(respuesta.ok(), `«Otra vez» no empieza: ${JSON.stringify(nueva)}`)
  assert.deepEqual(celda, jugada, '«Otra vez» cambia de celda')
  const guardadas = (await pide(`parcels/briefing/?x=${celda.x}&y=${celda.y}`)).partida.alturas
  assert.deepEqual(nueva.alturas, guardadas, 'no se parte de las alturas guardadas')
  assert.equal(guardadas.length, vieja.length)
  guardadas.forEach((h, i) => assert.ok(Math.abs(h - vieja[i]) < 0.02,
    `el tramo ${i} no quedó como estaba: ${h} y ${vieja[i]}`))
  await page.waitForFunction(() => window.__muralla && window.__muralla !== window.__vieja)
  assert.equal((await pide('player/')).conquistas.length, 1, 'no hay partida nueva abierta')
  // La escena nueva tarda en sus primeros fotogramas sin tarjeta gráfica, y el «¿Seguro?» caduca a
  // los 3 s: los dos clics van sin las esperas de Playwright.
  await page.getByRole('button', { name: 'Retirarse' }).dispatchEvent('click')
  await page.getByRole('button', { name: '¿Seguro?' }).dispatchEvent('click')
  await boton.waitFor()
}

/**
 * Recién ganada, con el ratón e Intro apretados desde antes: pasado el primer segundo el cierre sigue,
 * y una pulsación nueva lo acaba antes de sus 4,2 s.
 */
async function saltaCierre(page, salta) {
  const desdeQueGana = () => page.evaluate(() => performance.now() - window.__ganadaEn)
  await page.waitForFunction(() => performance.now() - window.__ganadaEn > 1500)
  // Otra vez abajo sin haberla soltado: llega con `repeat`.
  await page.keyboard.down('Enter')
  await page.waitForTimeout(200)
  assert.equal(await page.locator('.muralla-barra').count(), 1,
    'lo que ya estaba apretado salta el cierre')
  await page.mouse.up()
  await page.keyboard.up('Enter')
  if (salta === 'clic') await page.mouse.down()
  else await page.keyboard.press(salta)
  await page.locator('.muralla-barra').waitFor({ state: 'detached' })
  const tardado = await desdeQueGana()
  assert.ok(tardado < 4200, `${salta} no salta el cierre: ${Math.round(tardado)} ms`)
  if (salta === 'clic') await page.mouse.up()
}

/** La pausa enseña los seis mandos, cada uno con su tecla. */
async function compruebaMandos(page) {
  const filas = await page.locator('.muralla-pausa li').allTextContents()
  assert.deepEqual(filas, [
    'Disparar Clic izquierdo', 'Mover Clic derecho', 'Habilidad Espacio, Q',
    'Cambiar 1–9, clic derecho', 'Pausa P, Esc', 'Silencio M',
  ], 'los mandos en la pausa')
}

/**
 * En pausa no corre el tiempo ni entran órdenes; se entra con `P` o `Esc`, al perder el foco o al
 * ocultar la pestaña, y el clic con el que se sigue no manda nada.
 */
async function compruebaPausa(page, tamano, foto) {
  const velo = page.locator('.muralla-pausa')
  const estado = () => page.evaluate(() => {
    const { J } = window.__muralla
    return {
      t: J.S.t, sel: J.mando.sel, sujeta: J.mando.sujeta,
      bots: J.bots.map((b) => [b.x, b.z, b.tx, b.tz, b.c]),
    }
  })
  const sigue = async () => {
    const { width, height } = tamano.opciones.viewport
    const antes = await estado()
    if (tamano.opciones.hasTouch) await page.touchscreen.tap(width * 0.7, height * 0.4)
    else await page.mouse.click(width * 0.7, height * 0.4)
    await velo.waitFor({ state: 'detached' })
    await page.waitForFunction((t) => window.__muralla.J.S.t > t, antes.t)
    const despues = await estado()
    assert.equal(despues.sujeta, false, 'el clic de seguir mueve al autómata')
    assert.deepEqual(despues.bots.map((b) => b.slice(2, 4)), antes.bots.map((b) => b.slice(2, 4)),
      'el clic de seguir da una orden')
  }

  await page.keyboard.press('p')
  await velo.waitFor()
  await compruebaMandos(page)
  const antes = await estado()
  await page.keyboard.press('2')
  await page.keyboard.press('Space')
  await page.waitForTimeout(1000)
  assert.deepEqual(await estado(), antes, 'en pausa avanza la partida o entra una orden')
  await foto('2-pausa')
  await sigue()
  assert.equal(await page.locator('.muralla-pausa li').count(), 0, 'los mandos siguen al reanudar')

  // Con el botón de la barra, lo mismo; y un clic sobre la propia lista también reanuda.
  await page.locator('.muralla-botones').getByRole('button', { name: 'Pausa' }).click()
  await velo.waitFor()
  await compruebaMandos(page)
  await velo.locator('ul').click()
  await velo.waitFor({ state: 'detached' })

  // Esc pausa y reanuda; repetido, no se rinde ni pide confirmarlo.
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('Escape')
    await velo.waitFor()
    await compruebaMandos(page)
    await page.keyboard.press('Escape')
    await velo.waitFor({ state: 'detached' })
  }
  assert.equal(await page.getByRole('button', { name: '¿Seguro?' }).count(), 0, 'Esc pide rendirse')
  assert.equal(await page.evaluate(() => window.__muralla.J.S.end), 0, 'Esc acaba la partida')

  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await velo.waitFor()
  await sigue()

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
  })
  await velo.waitFor()
  await sigue()
}

/**
 * Los mandos de ratón: el izquierdo dispara sin mover a nadie, el derecho mueve (y mantenido, sigue
 * al ratón) o elige, y ninguno pisa al otro ni a la habilidad.
 */
async function compruebaRaton(page, tamano, segunda, donde, foto) {
  const { width, height } = tamano.opciones.viewport
  const mando = () => page.evaluate(() => {
    const { J } = window.__muralla
    return {
      sel: J.mando.sel, fuego: J.mando.fuego, sujeta: J.mando.sujeta, calor: J.tirador.calor,
      habilidad: J.bots[J.mando.sel].c,
    }
  })
  const espera = (f, mensaje) => page.waitForFunction(f, null, { timeout: 20000 })
    .catch(() => assert.fail(mensaje))

  // Cada mando explicado se quita al usarlo.
  const filas = () => page.locator('.muralla-ayuda li').allTextContents()
  assert.deepEqual(await filas(), ['Disparar Clic izquierdo', 'Mover Clic derecho'])
  await foto('2-mandos')

  // Izquierdo mantenido: dispara y los autómatas no se mueven.
  const antes = await donde()
  await page.mouse.move(width * 0.5, height * 0.5)
  await page.mouse.down()
  await page.mouse.move(width * 0.66, height * 0.45, { steps: 4 })
  await espera(() => window.__muralla.J.tirador.calor > 0.1, 'el clic izquierdo no dispara')
  await page.locator('.muralla-mira').waitFor()
  assert.deepEqual(await donde(), antes, 'el clic izquierdo mueve al autómata')
  assert.deepEqual(await filas(), ['Mover Clic derecho'], 'disparar no quita su fila')
  await foto('2-tiroteo')

  // Sin soltarlo, el derecho manda al autómata y lo lleva; y se sigue disparando.
  await page.mouse.down({ button: 'right' })
  const primera = await donde()
  assert.notDeepEqual(primera, antes, 'el clic derecho no mueve al autómata')
  await page.locator('.muralla-ayuda').waitFor({ state: 'detached' })
  await page.mouse.move(width * 0.6, height * 0.35, { steps: 4 })
  await espera(() => {
    const { J } = window.__muralla
    return J.bots[J.mando.sel].tx === J.mando.x
  }, 'mantenido, el autómata no sigue al ratón')
  assert.notDeepEqual(await donde(), primera)
  assert.equal((await mando()).fuego, true, 'el clic derecho corta el disparo')
  await page.mouse.up({ button: 'right' })
  let ahora = await mando()
  assert.deepEqual([ahora.fuego, ahora.sujeta], [true, false], 'al soltar el derecho')
  // Espacio, con el arma disparando.
  await page.keyboard.press('Space')
  await espera(() => window.__muralla.J.bots[window.__muralla.J.mando.sel].c > 0,
    'Espacio no lanza la habilidad disparando')
  await page.mouse.up()
  assert.equal((await mando()).fuego, false, 'al soltar se sigue disparando')

  // La foto en pleno tiroteo: con el reloj parado y una tanda de bichos delante, hasta justo
  // después de un tiro.
  await page.mouse.move(width * 0.68, height * 0.5)
  await page.evaluate(() => {
    const M = window.__muralla
    M.parar()
    const { J } = M
    const { x, z } = J.mando.tiro
    for (let i = 0; i < 14; i++) {
      J.bicho(i % 7 ? 0 : 1, x + Math.cos(i * 2.4) * 0.5 * Math.sqrt(i), z + Math.sin(i * 2.4) * 0.5 * Math.sqrt(i))
    }
    J.tirador.calor = 0.6
    J.tirador.bloqueada = false
    J.mando.fuego = true
    for (let i = 0; i < 24; i++) M.avanza(1 / 30, true)
    for (let i = 0; i < 12 && J.tirador.fire < 0.08; i++) M.avanza(1 / 30, true)
    J.mando.fuego = false
  })
  await foto('2-fuego')
  await page.evaluate(() => window.__muralla.seguir())

  // La tarjeta solo elige, también tocada dos veces.
  await segunda.click()
  await segunda.click()
  ahora = await mando()
  assert.deepEqual([ahora.sel, ahora.habilidad], [1, 0], 'la tarjeta elige y no lanza')
  // El derecho sobre otro autómata lo elige, sin mover al que estaba. Con el reloj quieto, el
  // punto de la pantalla donde está se busca apuntando.
  const sitio = await page.evaluate(([w, h]) => {
    const M = window.__muralla
    M.parar()
    const b = M.J.bots[0]
    Object.assign(b, { x: 2, z: 0, tx: 2, tz: 0 })
    M.avanza(0, true)
    const lienzo = document.querySelector('.muralla canvas')
    let mejor = null
    for (let x = w * 0.2; x < w * 0.8; x += 6) {
      for (let y = h * 0.2; y < h * 0.8; y += 6) {
        lienzo.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, pointerType: 'mouse', isPrimary: true, clientX: x, clientY: y,
        }))
        const d = Math.hypot(M.J.mando.x - b.x, M.J.mando.z - b.z)
        if (!mejor || d < mejor.d) mejor = { x, y, d }
      }
    }
    return mejor
  }, [width, height])
  const destino = await donde()
  await page.mouse.click(sitio.x, sitio.y, { button: 'right' })
  assert.equal((await mando()).sel, 0, 'el clic derecho sobre un autómata no lo elige')
  await segunda.click()
  assert.deepEqual(await donde(), destino, 'elegir con el derecho mueve al otro')
  await page.evaluate(() => window.__muralla.seguir())
}

/**
 * El lienzo empieza debajo de la barra: justo bajo ella y en el borde de abajo, el arma apunta al
 * punto que se ve bajo la mira y la bala va allí.
 */
async function compruebaPunteria(page, tamano) {
  const { width, height } = tamano.opciones.viewport
  const caja = await page.locator('.muralla > canvas').boundingBox()
  const barra = await page.locator('.muralla-barra').boundingBox()
  assert.equal(caja.y, barra.y + barra.height, 'el lienzo no empieza debajo de la barra')
  assert.equal(caja.y + caja.height, height, 'el lienzo no llega al borde de abajo')
  await page.evaluate(() => window.__muralla.parar())
  for (const [x, y] of [
    [width * 0.55, caja.y + 3], [width * 0.55, height - 3], [width * 0.8, caja.y + caja.height / 2],
  ]) {
    await page.mouse.move(x, y)
    const r = await page.evaluate(() => {
      const M = window.__muralla
      const { J } = M
      const { x: tx, z: tz } = J.mando.tiro
      const mira = document.querySelector('.muralla-mira').getBoundingClientRect()
      // Un bicho justo ahí, y unos tiros.
      J.bicho(0, tx, tz)
      const bicho = J.bugs.at(-1)
      const vida = bicho.hp
      J.tirador.calor = 0
      J.tirador.bloqueada = false
      J.mando.fuego = true
      for (let i = 0; i < 9; i++) M.avanza(1 / 30, false)
      J.mando.fuego = false
      return {
        tiro: M.enPantalla(tx, 0.7, tz),
        mira: { x: mira.left + mira.width / 2, y: mira.top + mira.height / 2 },
        tocado: bicho.dead > 0 || bicho.hp < vida,
      }
    })
    const donde = `en ${Math.round(x)},${Math.round(y)}`
    for (const p of [r.tiro, r.mira]) {
      assert.ok(Math.hypot(p.x - x, p.y - y) < 2, `${donde} se apunta a ${p.x},${p.y}`)
    }
    assert.ok(r.tocado, `${donde} la bala no llega a la mira`)
  }
  await page.evaluate(() => window.__muralla.seguir())
}

/** Arrastrar con el ratón o, en el móvil, con un dedo de verdad. */
async function arrastra(contexto, page, tamano, [x0, y0], [x1, y1]) {
  if (!tamano.opciones.hasTouch) {
    await page.mouse.move(x0, y0)
    await page.mouse.down()
    await page.mouse.move(x1, y1, { steps: 8 })
    await page.waitForTimeout(400)
    await page.mouse.up()
    return
  }
  const cdp = await contexto.newCDPSession(page)
  const toca = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
  })
  await toca('touchStart', x0, y0)
  for (let i = 1; i <= 8; i++) await toca('touchMove', x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8)
  await page.waitForTimeout(400)
  await toca('touchEnd')
}
