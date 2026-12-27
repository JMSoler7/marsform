/**
 * Al compilar, escribe en `sw.js` qué ficheros forman el armazón y una versión sacada de ellos.
 * Un despliegue que cambia el juego cambia el `sw.js`; uno que no, lo deja igual.
 */
import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

export default function pwa() {
  let salida
  return {
    name: 'marsform-pwa',
    apply: 'build',
    configResolved(config) {
      salida = resolve(config.root, config.build.outDir)
    },
    async closeBundle() {
      const html = await readFile(join(salida, 'index.html'), 'utf8')
      const compilados = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1])
      const iconos = (await readdir(join(salida, 'icons'))).sort().map((n) => `/icons/${n}`)
      const fijos = ['/manifest.webmanifest', ...iconos]

      const huella = createHash('sha256').update(html)
      for (const fichero of fijos) huella.update(await readFile(join(salida, fichero)))

      const ruta = join(salida, 'sw.js')
      let sw = await readFile(ruta, 'utf8')
      const cambios = [
        ["const VERSION = 'dev'", `const VERSION = '${huella.digest('hex').slice(0, 12)}'`],
        ["const SHELL = ['/']", `const SHELL = ${JSON.stringify(['/', ...compilados, ...fijos])}`],
      ]
      for (const [antes, despues] of cambios) {
        if (!sw.includes(antes)) throw new Error(`sw.js ya no tiene «${antes}»`)
        sw = sw.replace(antes, despues)
      }
      await writeFile(ruta, sw)
    },
  }
}
