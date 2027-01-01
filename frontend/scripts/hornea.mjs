/**
 * Las imágenes del mapa que salen del 3D: `src/render/piezas3d.webp` y su índice, `.json`. Van
 * versionadas; solo hay que repetirlo si cambia el dibujo de los autómatas, de la muralla o de los edificios:
 *
 *   npm --prefix frontend run hornea
 */
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const RAIZ = fileURLToPath(new URL('..', import.meta.url))
const SALIDA = join(RAIZ, 'src', 'render', 'piezas3d')

const vite = await createServer({
  root: RAIZ,
  logLevel: 'error',
  server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
  optimizeDeps: {
    include: ['three', 'three/addons/utils/BufferGeometryUtils.js', 'three/addons/geometries/RoundedBoxGeometry.js'],
  },
})
await vite.listen()
const navegador = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const pagina = await navegador.newPage()
  // Una página vacía del mismo origen: ni el juego ni sus llamadas.
  await pagina.route('**/_horno.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await pagina.goto(`${vite.resolvedUrls.local[0]}_horno.html`)
  const { webp, piezas, tamano } = await pagina.evaluate(async () => (await import('/scripts/horno.js')).hornea())
  await writeFile(`${SALIDA}.webp`, Buffer.from(webp.split(',')[1], 'base64'))
  const filas = Object.entries(piezas).map(([n, v]) => `"${n}":${JSON.stringify(v)}`)
  await writeFile(`${SALIDA}.json`, `{\n${filas.join(',\n')}\n}\n`)
  console.log(`${filas.length} piezas en una hoja de ${tamano.join(' × ')}`)
} finally {
  await navegador.close()
  await vite.close()
}
