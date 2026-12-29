/** PROTOTIPO. `node scripts/mapas.mjs SALIDA.html`: los conquistar andando en un solo fichero. */
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { writeFile } from 'node:fs/promises'
const falso = fileURLToPath(new URL('../src/mapas/api.js', import.meta.url))
const api = { name: 'api-falsa', enforce: 'pre', resolveId: (id) => (/api\/client(\.js)?$/.test(id) ? falso : null) }
const r = await build({ configFile: false, logLevel: 'error', publicDir: false, plugins: [api, react()],
  build: { write: false, assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false, rollupOptions: { input: 'conquistas.html', output: { inlineDynamicImports: true } } } })
const de = (f) => r.output.filter(f)
const js = de((o) => o.type === 'chunk').map((o) => o.code).join('\n').replaceAll('</script', '<\\/script')
const css = de((o) => o.fileName.endsWith('.css')).map((o) => o.source).join('\n')
const html = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>MarsForm: conquistar andando</title><meta name="claude:search" content="Prototipo jugable en 3D de cuatro formas de conquistar una celda de Marte llevando un robot: encerrar tres nidos distintos encendiendo pilones y proteger una máquina que levanta una muralla. Se elige sitio y dificultad y se juega con teclado y ratón. Juego de acción visto desde arriba."><style>${css}</style></head>
<body><div id="root"></div><script type="module">${js}</script></body></html>`
await writeFile(process.argv[2], html)
console.log(Math.round(html.length / 1024), 'KB ·', de((o) => o.type === 'asset').map((o) => o.fileName).join(' '))
