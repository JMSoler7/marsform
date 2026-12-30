/**
 * Las capturas de las páginas de prueba: un PNG por página y tamaño en `frontend/capturas/`.
 *
 *   npm --prefix frontend run capturas                         (solo escritorio)
 *   npm --prefix frontend run capturas -- apaisado            (solo los tamaños que contengan eso)
 *   npm --prefix frontend run capturas -- apaisado principal  (y solo esas páginas)
 *
 * Las páginas de prueba no forman parte de `vite build`, así que aquí se compilan aparte, en una
 * carpeta temporal, y se sirven con `vite preview`. El `dist` del juego no se toca.
 *
 * El navegador no se instala desde aquí: Playwright usa el de `PLAYWRIGHT_BROWSERS_PATH`.
 *
 * Quedan fuera `token.html` y `click.html`, que necesitan el backend y un usuario.
 */

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { build, preview } from 'vite'

const RAIZ = fileURLToPath(new URL('..', import.meta.url))
const SALIDA = join(RAIZ, 'capturas')
const ESPERA_MS = 15000

/**
 * Qué se fotografía y cómo se sabe que ha terminado de pintar: `lista` corre dentro de la página.
 * Para mirar otra combinación de la query, basta con añadir una línea con otro `nombre`.
 */
const marcada = () => document.documentElement.dataset.listo === '1'
const PAGINAS = [
  { nombre: 'mapcheck', url: 'mapcheck.html?still', lista: marcada },
  // Las familias de instalaciones: el aro de color, de cerca y de lejos; el icono, solo en la elegida.
  { nombre: 'familias', url: 'mapcheck.html?still&dock=closed&sel=no', lista: marcada },
  { nombre: 'familias-lejos', url: 'mapcheck.html?still&dock=closed&sel=no&out=3', lista: marcada },
  { nombre: 'familias-ficha', url: 'mapcheck.html?still&dock=closed&sel=-1,3', lista: marcada },
  // La niebla y sus pistas, con la ficha de una celda de la que se intuye algo.
  { nombre: 'niebla', url: 'mapcheck.html?still&niebla&dock=closed&sel=no', lista: marcada },
  { nombre: 'niebla-ficha', url: 'mapcheck.html?still&niebla&dock=closed&sel=0,-2', lista: marcada },
  // Una partida nueva: la Nevera en la niebla, con su silueta en el mapa y su chapa en el sector.
  { nombre: 'niebla-nevera', url: 'mapcheck.html?still&fresh&niebla&dock=closed&sel=no', lista: marcada },
  { nombre: 'niebla-nevera-sector', url: 'mapcheck.html?still&fresh&niebla&sector&dock=closed&sel=no', lista: marcada },
  // El sector de una colonia grande con niebla: el encuadre crece con ella.
  { nombre: 'niebla-grande-sector', url: 'mapcheck.html?still&big&niebla&sector&dock=closed&sel=no', lista: marcada },
  // La ficha de la celda: libre encima de la muralla, libre debajo y el Núcleo.
  { nombre: 'ficha-arriba', url: 'mapcheck.html?still&dock=closed&sel=0,-1', lista: marcada },
  { nombre: 'ficha-abajo', url: 'mapcheck.html?still&dock=closed&sel=0,4', lista: marcada },
  { nombre: 'ficha-nucleo', url: 'mapcheck.html?still&dock=closed&sel=0,0', lista: marcada },
  // Una celda libre vecina, con cofre y algo enterrado, y otra que no toca la colonia.
  { nombre: 'celda-libre', url: 'mapcheck.html?still&dock=closed&sel=2,3&boveda&cofre', lista: marcada },
  // Otra con yacimiento, con quién entra: plegado y, tras pulsar un retrato, con los contadores.
  { nombre: 'celda-escuadra', url: 'mapcheck.html?still&dock=closed&sel=3,1&escuadra&plazas', lista: marcada },
  { nombre: 'celda-escuadra-abierta', url: 'mapcheck.html?still&dock=closed&sel=3,1&escuadra&plazas', lista: marcada, pulsa: '.escuadra-plegada [data-chasis]' },
  // La primera, dura y con gigante.
  { nombre: 'celda-gigante', url: 'mapcheck.html?still&dock=closed&sel=2,3&boveda&cofre&gigante', lista: marcada },
  { nombre: 'celda-fuera', url: 'mapcheck.html?still&dock=closed&sel=2,3&boveda&fuera', lista: marcada },
  // «Ahora»: con cosas que hacer, sin ninguna y con la ficha abierta. En el móvil sale plegada
  // (desplegada: `principal`).
  { nombre: 'ahora', url: 'mapcheck.html?still&ahora&dock=closed&sel=no', lista: marcada },
  // Sin nada en marcha, y sin autómata libre (sin «Conquistar»).
  { nombre: 'ahora-libre', url: 'mapcheck.html?still&ahora=libre&dock=closed&sel=no', lista: marcada },
  { nombre: 'ahora-ocupadas', url: 'mapcheck.html?still&ahora=ocupadas&dock=closed&sel=no', lista: marcada },
  { nombre: 'ahora-nada', url: 'mapcheck.html?still&ahora=nada&dock=closed&sel=no', lista: marcada },
  { nombre: 'ahora-ficha', url: 'mapcheck.html?still&ahora&dock=closed&sel=0,-1', lista: marcada },
  // Con el catálogo abierto: en el móvil, la hoja de situación se quita.
  { nombre: 'ahora-catalogo', url: 'mapcheck.html?still&ahora&sel=1,3', lista: marcada },
  // Una partida recién empezada, con una obra en marcha: recursos en una fila y la hoja en el móvil.
  { nombre: 'inicio', url: 'mapcheck.html?still&ahora=inicio&dock=closed&sel=no', lista: marcada },
  // La pantalla principal de una partida avanzada: tormenta, almacén lleno y algo en marcha.
  { nombre: 'principal', url: 'mapcheck.html?still&ahora&tormenta&agua&sel=no&situacion&dock=closed', lista: marcada },
  // La columna en su caso más alto: tres botones, una obra y una expedición.
  { nombre: 'columna', url: 'mapcheck.html?still&ahora&expedicion&tormenta&agua&sel=no&dock=closed', lista: marcada },
  // Marte sin moverse, plegado; ya tocado (desplegado y, en escritorio, con el detalle de la Presión)
  // y con un parámetro subiendo.
  { nombre: 'marte-quieto', url: 'mapcheck.html?still&ahora=inicio&sinplazas&sinreservas&situacion&dock=closed&sel=no', lista: marcada },
  { nombre: 'marte-desplegado', url: 'mapcheck.html?still&ahora=inicio&sinplazas&sinreservas&situacion&dock=closed&sel=no', lista: marcada, pulsa: ['.marte .hud-planet-head, .situation .hud-planet-head', '.marte [aria-label^="Presión"], .situation [aria-label^="Presión"]'] },
  { nombre: 'marte-sube', url: 'mapcheck.html?still&ahora&marte=sube&situacion&dock=closed&sel=no', lista: marcada },
  // Un umbral recién cruzado.
  { nombre: 'umbral', url: 'mapcheck.html?still&agua&umbral&dock=closed&sel=no', lista: marcada },
  // Una nave que trae una cuadrilla nueva.
  { nombre: 'cuadrilla-nueva', url: 'mapcheck.html?still&cuadrilla&dock=closed&sel=no', lista: marcada },
  // Con una versión nueva desplegada: el botón «Recargar», en la fila de recursos.
  { nombre: 'version-nueva', url: 'mapcheck.html?still&ahora&version&dock=closed&sel=no', lista: marcada },
  // El parte de la colonia al volver.
  { nombre: 'parte', url: 'mapcheck.html?still&parte&novedades&dock=closed', lista: marcada },
  // Ayuda → Novedades: las cinco últimas, y el historial entero tras «Anteriores».
  { nombre: 'novedades', url: 'mapcheck.html?still&releer&dock=closed', lista: () => !!document.querySelector('.news-list') && document.documentElement.dataset.listo === '1' },
  { nombre: 'novedades-anteriores', url: 'mapcheck.html?still&releer&dock=closed', lista: () => !!document.querySelector('.news-list') && document.documentElement.dataset.listo === '1', pulsa: 'text=Anteriores' },
  // La Ayuda y sus botones.
  { nombre: 'ayuda', url: 'mapcheck.html?still&tab=ayuda', lista: marcada },
  // Los botones de depuración, apagados de serie: aquí se encienden desde su interruptor de la
  // Ayuda y, aparte, con `?debug` sobre el mapa.
  { nombre: 'ayuda-depuracion', url: 'mapcheck.html?still&tab=ayuda', lista: marcada, pulsa: 'text=Botones de depuración' },
  { nombre: 'depuracion', url: 'mapcheck.html?still&debug&dock=closed&sel=no', lista: marcada },
  // El catálogo de «Otros», con luz de sobra y con solo 5 libres.
  { nombre: 'otros', url: 'mapcheck.html?still&tab=otros', lista: marcada },
  { nombre: 'otros-sin-luz', url: 'mapcheck.html?still&tab=otros&luz=5', lista: marcada },
  // La columna de situación sin plazas, antes y después de que pueda haber celdas verdes.
  { nombre: 'colonia', url: 'mapcheck.html?still&sinplazas&situacion&dock=closed&sel=no', lista: marcada },
  { nombre: 'colonia-plantas', url: 'mapcheck.html?still&sinplazas&plantas&situacion&dock=closed&sel=no', lista: marcada },
  // Sin perforadora ni vivienda: ni fila de reservas, ni plazas, ni nave.
  { nombre: 'colonia-nueva', url: 'mapcheck.html?still&sinplazas&sincolonos&sinreservas&situacion&dock=closed&sel=no', lista: marcada },
  // Lo mismo con un módulo de vivienda: salen la línea de colonia y los colonos de la cuadrilla.
  { nombre: 'colonia-vivienda', url: 'mapcheck.html?still&sincolonos&sinreservas&situacion&dock=closed&sel=no', lista: marcada },
  // «Construir» con todo el catálogo: ninguna pestaña puede necesitar scroll.
  { nombre: 'construir', url: 'mapcheck.html?still&avanzada&plantas&sel=no', lista: marcada, sinScroll: true },
  // El sector (▦) sin niebla: lo tuyo y las chapas de las máquinas que faltan; la segunda, con una ya tenida.
  { nombre: 'sector', url: 'mapcheck.html?still&sector&dock=closed&sel=no', lista: marcada },
  { nombre: 'sector-con-cryo', url: 'mapcheck.html?still&sector&tienes=cryo&dock=closed&sel=no', lista: marcada },
  // La brigada: un autómata jugando y otro averiado, y la ficha de una celda dura.
  { nombre: 'brigada', url: 'mapcheck.html?still&jugando&ahora&dock=closed&sel=no&situacion', lista: marcada },
  { nombre: 'brigada-averiados', url: 'mapcheck.html?still&averiados&ahora&dock=closed&sel=no&situacion', lista: marcada },
  // Todos averiados: la barra y la ficha enseñan la cuenta atrás.
  { nombre: 'todos-averiados', url: 'mapcheck.html?still&averiados&vuelve=108&ahora&dock=closed&sel=2,3', lista: marcada },
  // La ficha de un nido con el Trípode averiado: en vez de «Entrar», el saqueo.
  { nombre: 'nido-averiado', url: 'mapcheck.html?still&niebla&nido&averiados&dock=closed&sel=0,-2', lista: marcada },
  { nombre: 'celda-dura', url: 'mapcheck.html?still&boveda&gigante&dock=closed&sel=2,3', lista: marcada },
  // La ficha del taller y la de la cochera, con la tabla abierta.
  { nombre: 'taller-series', url: 'mapcheck.html?still&dock=closed&sel=0,1', lista: marcada, pulsa: '.ladder-toggle' },
  { nombre: 'cochera-niveles', url: 'mapcheck.html?still&dock=closed&sel=1,2', lista: marcada, pulsa: '.ladder-toggle' },
  { nombre: 'llegada', url: 'mapcheck.html?still&llegada&dock=closed&sel=no', lista: marcada },
  { nombre: 'castecheck', url: 'castecheck.html', lista: marcada },
  // Las sondas escriben en `#out` cuando han acabado su gesto. Si no encuentran lo que buscan,
  // escriben otra cosa, se agota la espera y sale como error.
  {
    nombre: 'probe-lift',
    url: 'probe-lift.html?on=still&hold',
    lista: () => document.getElementById('out').textContent.includes('en el aire'),
  },
]

// El móvil está aparcado (`docs/diseno.md` §17): sus tamaños solo salen si se piden por su nombre.
const TAMANOS = [
  { nombre: 'escritorio', opciones: { viewport: { width: 1280, height: 800 } } },
  { nombre: 'movil', opciones: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  { nombre: 'movil-grande', opciones: { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true } },
  // El móvil en horizontal, que es como se abre la app instalada.
  { nombre: 'apaisado', opciones: { viewport: { width: 915, height: 412 }, isMobile: true, hasTouch: true } },
  { nombre: 'apaisado-bajo', opciones: { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true } },
]

const [soloTamano = 'escritorio', ...soloPaginas] = process.argv.slice(2)
const tamanos = TAMANOS.filter((t) => t.nombre.includes(soloTamano))
const paginas = PAGINAS.filter((p) => soloPaginas.length === 0 || soloPaginas.includes(p.nombre))

function puertoLibre() {
  return new Promise((resolve, reject) => {
    const sonda = createServer()
    sonda.on('error', reject)
    sonda.listen(0, '127.0.0.1', () => {
      const { port } = sonda.address()
      sonda.close(() => resolve(port))
    })
  })
}

/** Compila las páginas de prueba en `outDir` y las sirve. */
async function servir(outDir) {
  // `index.html` entra aunque no se fotografíe: es a lo que `preview` contesta cuando se pide un
  // sprite que todavía no existe (ver `game/sprites.js`), como pasa en el juego.
  const entradas = ['index.html', ...PAGINAS.map((p) => p.url.split('?')[0])]
  await build({
    root: RAIZ,
    logLevel: 'warn',
    build: {
      outDir,
      emptyOutDir: true,
      rollupOptions: { input: entradas.map((fichero) => join(RAIZ, fichero)) },
    },
  })
  return preview({
    root: RAIZ,
    logLevel: 'warn',
    build: { outDir },
    preview: { host: '127.0.0.1', port: await puertoLibre(), strictPort: true },
  })
}

/**
 * Corre dentro de la página. Para cada botón a la vista mira si el dedo acierta en un cuadrado de
 * 44 px alrededor de su centro (cuenta lo que añada un `::after`). Fuera quedan la bandeja de
 * depuración y las chapas del sector.
 */
function tactil() {
  const fallos = []
  const raiz = document.documentElement
  if (raiz.scrollWidth > innerWidth || raiz.scrollHeight > innerHeight) {
    fallos.push(`la página se desplaza: ${raiz.scrollWidth}×${raiz.scrollHeight}`)
  }
  document.querySelectorAll('button, summary, a[href]').forEach((nodo) => {
    // Las chapas del sector son marcas sobre un plano de 320 px: a 44 se pisarían unas a otras.
    if (nodo.closest('.hud-debug-tray') || nodo.matches('.world-chassis')) return
    const caja = nodo.getBoundingClientRect()
    const x = caja.left + caja.width / 2
    const y = caja.top + caja.height / 2
    const toca = (dx, dy) => nodo.contains(document.elementFromPoint(x + dx, y + dy))
    if (!caja.width || !toca(0, 0)) return
    // Lo que queda cortado por el scroll de su panel no cuenta: se ve entero al desplazar.
    const marco = nodo.closest('.console-body, .pop-body, .situation-body, .news-list, .fleet-works')
      ?.getBoundingClientRect()
    if (marco && (y - 24 < marco.top || y + 24 > marco.bottom)) return
    if (toca(-21, 0) && toca(21, 0) && toca(0, -21) && toca(0, 21)) return
    const nombre = nodo.getAttribute('aria-label') || nodo.textContent.trim() || nodo.title
    fallos.push(`${Math.round(caja.width)}×${Math.round(caja.height)} .${nodo.classList[0]} «${nombre.slice(0, 40)}»`)
  })
  return fallos
}

async function capturar(navegador, base, pagina, tamano) {
  const errores = []
  const contexto = await navegador.newContext(tamano.opciones)
  try {
    const page = await contexto.newPage()
    // Los eventos de la página incluyen los de sus `iframe`, que es donde juegan las sondas.
    page.on('console', (m) => { if (m.type() === 'error') errores.push(`consola: ${m.text()}`) })
    page.on('pageerror', (e) => errores.push(`excepción: ${e.message}`))
    page.on('requestfailed', (r) => errores.push(`red: ${r.url()} · ${r.failure()?.errorText}`))
    page.on('response', (r) => { if (r.status() >= 400) errores.push(`red: ${r.url()} · ${r.status()}`) })

    try {
      await page.goto(new URL(pagina.url, base).href, {
        waitUntil: 'networkidle', timeout: ESPERA_MS,
      })
      await page.waitForFunction(pagina.lista, null, { timeout: ESPERA_MS })
      // `pulsa` es un selector o varios, que se pulsan en orden.
      for (const selector of [pagina.pulsa ?? []].flat()) {
        await page.click(selector, { timeout: ESPERA_MS })
      }
      // Dos fotogramas para que lo último que ha cambiado llegue a la pantalla.
      await page.evaluate(() => new Promise((ok) => {
        requestAnimationFrame(() => requestAnimationFrame(ok))
      }))
    } catch (error) {
      errores.push(`espera: ${error.message.split('\n')[0]}`)
    }

    // Aunque haya fallado, la captura se guarda: es la mejor pista de qué ha pasado.
    // La página tal como se abre, o tras los toques que pida con `pulsa`.
    const fichero = `${pagina.nombre}-${tamano.nombre}.png`
    await page.screenshot({ path: join(SALIDA, fichero), fullPage: true })

    // Cada pestaña de familia, una captura; y si alguna necesita scroll, es un error.
    // En horizontal el carril sí hace scroll por dentro: ahí solo cuenta el de la página.
    if (pagina.sinScroll && !tamano.nombre.startsWith('apaisado')) {
      const pestanas = await page.locator('.family-tab').all()
      for (const pestana of pestanas.length > 0 ? pestanas : [null]) {
        const familia = await pestana?.getAttribute('data-familia')
        await pestana?.click()
        const sobra = await page.locator('.console-body').evaluate((e) => e.scrollHeight - e.clientHeight)
        console.log(`  ${tamano.nombre} ${familia ?? 'lista'}: sobran ${sobra} px`)
        if (sobra > 0) errores.push(`scroll: ${familia ?? 'lista'} · ${sobra} px`)
        if (familia) {
          await page.screenshot({ path: join(SALIDA, `${pagina.nombre}-${familia}-${tamano.nombre}.png`) })
        }
      }
    }

    // En horizontal no puede haber scroll de página, y todo lo que se pulsa mide 44 px de dedo.
    if (tamano.nombre.startsWith('apaisado')) {
      // Las páginas de sondas no son el juego: su marco no tiene que caber en un móvil.
      const fallos = await page.locator('.game-shell').count() ? await page.evaluate(tactil) : []
      fallos.forEach((fallo) => errores.push(`táctil: ${fallo}`))
    }

    return {
      pagina: pagina.nombre,
      tamano: tamano.nombre,
      fichero,
      ...(errores.length > 0 && { errores }),
    }
  } finally {
    await contexto.close()
  }
}

await rm(SALIDA, { recursive: true, force: true })
await mkdir(SALIDA, { recursive: true })
const compilado = await mkdtemp(join(tmpdir(), 'marsform-capturas-'))
let servidor
let navegador
try {
  servidor = await servir(compilado)
  navegador = await chromium.launch()
  const base = servidor.resolvedUrls.local[0]
  const indice = []
  for (const pagina of paginas) {
    for (const tamano of tamanos) {
      if (pagina.soloMovil && tamano.nombre === 'escritorio') continue
      const entrada = await capturar(navegador, base, pagina, tamano)
      indice.push(entrada)
      console.log(`${entrada.errores ? '✗' : '✓'} ${entrada.fichero}`)
      entrada.errores?.forEach((error) => console.error(`    ${error}`))
    }
  }
  await writeFile(join(SALIDA, 'indice.json'), `${JSON.stringify(indice, null, 2)}\n`)
  if (indice.some((entrada) => entrada.errores)) process.exitCode = 1
} finally {
  await navegador?.close()
  await new Promise((ok) => (servidor ? servidor.httpServer.close(ok) : ok()))
  await rm(compilado, { recursive: true, force: true })
}
