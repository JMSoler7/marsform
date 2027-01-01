/**
 * Saca del juego la imagen fija de la entrada y de la carga (`src/pages/entrada.webp`): la noche a
 * ras de suelo, entre los bichos, con el tirador, la muralla y los autómatas de la batalla.
 *
 *   node scripts/entrada.mjs
 *
 * Necesita el Python del backend (las cifras de la partida salen del motor) y el Chromium de
 * Playwright.
 */
import { execFileSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const RAIZ = fileURLToPath(new URL('..', import.meta.url))
const REPO = fileURLToPath(new URL('../..', import.meta.url))
const SALIDA = fileURLToPath(new URL('../src/pages/entrada.webp', import.meta.url))

// La cámara de cine, a ras de suelo, y el momento de la partida que se retrata.
const TOMA = {
  desde: [15.5, 2.6, -9.5], a: [-8, 2.6, 0.5], fov: 40,
  // La noche de la batalla, algo más cerrada.
  luz: {
    niebla: [40, 95], hemi: ['#6f8cd0', '#2a1c34', 1.15], sol: ['#a8c4ff', 1.7, [-20, 28, -18]],
    expo: 1.08, sinHaces: true,
  },
}
const SEMILLA = 7
const SEGUNDOS = 12
// El retrato: dónde se planta cada cosa, a tantos metros de la cámara (`fondo`) y a su derecha
// (`lado`, negativo a la izquierda). La izquierda queda libre: ahí va el panel.
const BICHOS = [
  [10, 3.6], [14, 7.6], [15, 1.4], [19, 4.6], [24, 1], [22, 11], [30, 6], [14, -8.5], [18, -10.5],
]
const AUTOMATAS = [[20, -0.5], [15, 9], [23, 5.5], [27, -9], [17, 4.5], [29, 8]]
const TAMANO = { width: 1600, height: 900 }

const MOTOR = `
import json
from decimal import Decimal
from marsform.motor import muralla

def lee(nombre):
    with open('backend/src/marsform/catalogo/' + nombre, encoding='utf-8') as fichero:
        return json.load(fichero)

reglas = lee('muralla.json')
crece = {one['key']: Decimal(one['power_growth']) for one in lee('chasis.json')}
# El retrato es siempre el de la primera forma.
alturas = muralla.alturas_de([], 0, reglas=reglas)
automatas = [
    {'id': i, 'chasis': key, 'nombre': key,
     **muralla.estadisticas(key, 3, crece[key], reglas=reglas)}
    for i, key in enumerate(['raso', 'raso', 'cryo', 'mortero', 'rodillo', 'remachadora'])]
print(json.dumps({
    'alturas': alturas, 'automatas': automatas,
    'dificultad': muralla.dificultad(
        5, nido=False, guardia=False, alturas=alturas, cuadrilla=automatas, reglas=reglas),
    'tirador': muralla.tirador(reglas=reglas),
}))
`

const caso = {
  semilla: SEMILLA,
  ...JSON.parse(execFileSync('python', ['-c', MOTOR], { cwd: REPO, encoding: 'utf8' })),
}
const vite = await createServer({
  root: RAIZ, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
})
await vite.listen()
const navegador = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const page = await navegador.newPage({ viewport: TAMANO })
  page.on('pageerror', (e) => { throw e })
  await page.route('**/toma.html', (ruta) => ruta.fulfill({
    contentType: 'text/html',
    body: '<canvas style="display:block;width:100vw;height:100vh"></canvas>',
  }))
  await page.goto(`${vite.resolvedUrls.local[0]}toma.html`)
  const imagen = await page.evaluate(async ({ caso, TOMA, SEGUNDOS, BICHOS, AUTOMATAS }) => {
    const { crearPartida } = await import('/src/game/muralla/simulacion.js')
    const { crearEscena } = await import('/src/game/muralla/escena.js')
    const { juegaPaso } = await import('/scripts/muralla-ia.mjs')
    const lienzo = document.querySelector('canvas')
    const J = crearPartida(caso)
    const escena = crearEscena(lienzo, J, { semilla: caso.semilla, anillo: 5, toma: TOMA })
    while (J.S.t < SEGUNDOS && !J.S.end) {
      juegaPaso(J)
      J.paso(1 / 30)
      J.sucesos.length = 0
    }
    // La partida da los cuerpos; el encuadre se compone a mano.
    const [dx, dz] = [TOMA.a[0] - TOMA.desde[0], TOMA.a[2] - TOMA.desde[2]]
    const largo = Math.hypot(dx, dz)
    const [fx, fz] = [dx / largo, dz / largo]
    const sitio = ([fondo, lado]) => ({
      x: TOMA.desde[0] + fx * fondo - fz * lado, z: TOMA.desde[2] + fz * fondo + fx * lado,
    })
    const vivos = J.bugs.filter((b) => !b.dead && !b.fly && b.k < 2)
    for (const b of J.bugs) b.x += 200
    vivos.slice(0, BICHOS.length).forEach((b, i) => Object.assign(b, sitio(BICHOS[i]), {
      y: 0, salta: null, fz: 0, hurt: 0, dir: Math.atan2(fz, fx) + Math.sin(i * 7) * 0.5,
    }))
    J.bots.forEach((b, i) => Object.assign(b, sitio(AUTOMATAS[i]), {
      y: 0, mv: 0, dash: 0, down: false, a: Math.atan2(-fz, -fx) + Math.sin(i * 3) * 0.6, aim: null,
    }))
    J.shells.length = 0
    J.sucesos.length = 0
    for (let i = 0; i < 40; i++) escena.pinta(1 / 30, 0.01)
    escena.pinta(0, 0.01)
    // En la misma tarea que el último fotograma: después, el lienzo ya está vacío.
    return lienzo.toDataURL('image/webp', 0.78)
  }, { caso, TOMA, SEGUNDOS, BICHOS, AUTOMATAS })
  const bytes = Buffer.from(imagen.split(',')[1], 'base64')
  await writeFile(SALIDA, bytes)
  console.log(`${SALIDA}: ${Math.round(bytes.length / 1024)} kB`)
} finally {
  await navegador.close()
  await vite.close()
}
