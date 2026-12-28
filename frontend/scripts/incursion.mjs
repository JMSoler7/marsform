/** PROTOTIPO. `node scripts/incursion.mjs SALIDA.html`: la incursión entera en un solo fichero. */
import { build } from 'vite'
import { readFile, writeFile } from 'node:fs/promises'
const r = await build({ configFile: false, logLevel: 'error', publicDir: false, build: { write: false, rollupOptions: { input: 'incursion.html' }, modulePreload: false } })
const js = r.output.find((o) => o.type === 'chunk').code.replaceAll('</script', '<\\/script')
const html = (await readFile('incursion.html', 'utf8')).replace(/<script type="module"[^>]*><\/script>/, () => `<script type="module">${js}</script>`)
await writeFile(process.argv[2], html)
console.log(Math.round(html.length / 1024), 'KB')
