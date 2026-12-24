/**
 * El planeta a pie (`planeta/`, exportado con `planeta/scripts/exporta.sh`), servido junto al juego
 * en `/planeta/`: en el mismo origen, para que el visor use el token que guarda la consola.
 *
 * No va en `public/` porque Vite no sirve el `index.html` de una carpeta: contestaría con el juego.
 */
import { createReadStream } from 'node:fs'
import { cp, stat } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const EXPORTADO = fileURLToPath(new URL('../planeta/dist', import.meta.url))

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
}

const SIN_EXPORTAR = 'El planeta no está exportado todavía: bash planeta/scripts/exporta.sh'

async function servir(req, res, next) {
  const [ruta, consulta] = req.url.split('?')
  if (ruta === '/planeta') {
    res.writeHead(301, { Location: `/planeta/${consulta ? `?${consulta}` : ''}` })
    res.end()
    return
  }
  if (!ruta.startsWith('/planeta/')) {
    next()
    return
  }
  const fichero = resolve(join(EXPORTADO, ruta.slice('/planeta/'.length) || 'index.html'))
  const existe = fichero.startsWith(EXPORTADO + sep)
    && await stat(fichero).then((datos) => datos.isFile(), () => false)
  if (!existe) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end(SIN_EXPORTAR)
    return
  }
  res.writeHead(200, {
    'Content-Type': TIPOS[extname(fichero)] ?? 'application/octet-stream',
    // Una exportación nueva cambia los ficheros sin cambiarles el nombre.
    'Cache-Control': 'no-cache',
  })
  createReadStream(fichero).pipe(res)
}

export default function planeta() {
  let salida
  return {
    name: 'marsform-planeta',
    configResolved(config) {
      salida = resolve(config.root, config.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use(servir)
    },
    configurePreviewServer(server) {
      server.middlewares.use(servir)
    },
    // Y al compilar, el planeta viaja con el juego, si está exportado.
    async closeBundle() {
      const hay = await stat(join(EXPORTADO, 'index.html')).then(() => true, () => false)
      if (hay) await cp(EXPORTADO, join(salida, 'planeta'), { recursive: true })
    },
  }
}
