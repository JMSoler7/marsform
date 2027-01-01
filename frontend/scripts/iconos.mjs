/**
 * Los iconos de la app, pintados con el arte del juego (el Trípode, ver `horno.js`) sobre
 * Marte. Los PNG van versionados en `public/icons/`; solo hay que repetirlo si cambia el dibujo:
 *
 *   npm --prefix frontend run iconos
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const RAIZ = fileURLToPath(new URL('..', import.meta.url))
const SALIDA = join(RAIZ, 'public', 'icons')

/** `marca`: qué parte del lado ocupa el dibujo. La versión maskable deja margen para el recorte. */
const ICONOS = [
  { nombre: 'icono-192.png', lado: 192, marca: 1 },
  { nombre: 'icono-512.png', lado: 512, marca: 1 },
  { nombre: 'icono-maskable-512.png', lado: 512, marca: 0.76 },
  { nombre: 'apple-touch-icon.png', lado: 180, marca: 0.92 },
]

async function pintar({ lado, marca }) {
  const { retrato } = await import('/scripts/horno.js')
  const { P } = await import('/src/render/palette.js')
  const lienzo = document.createElement('canvas')
  lienzo.width = lienzo.height = lado
  const ctx = lienzo.getContext('2d')

  // El cielo y el suelo llegan a los bordes: es lo que se puede recortar sin perder nada.
  ctx.fillStyle = '#150f0e'
  ctx.fillRect(0, 0, lado, lado)
  ctx.translate(lado / 2, lado / 2)
  ctx.scale(marca, marca)
  ctx.translate(-lado / 2, -lado / 2)

  const disco = (x, y, r, color) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x * lado, y * lado, r * lado, 0, Math.PI * 2)
    ctx.fill()
  }
  disco(0.5, 0.5, 0.46, P.oxideLo)
  disco(0.47, 0.47, 0.42, P.regolith)
  disco(0.27, 0.33, 0.07, P.oxide)
  disco(0.76, 0.6, 0.05, P.oxide)
  disco(0.3, 0.74, 0.04, P.oxide)

  // Se revela al doble de tamaño y se reduce, para que el contorno salga sin dientes.
  const foto = retrato('raso', lado * 0.4)
  const k = (lado * 0.8) / Math.max(foto.width, foto.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(foto, (lado - foto.width * k) / 2, (lado - foto.height * k) / 2, foto.width * k, foto.height * k)
  return lienzo.toDataURL('image/png').split(',')[1]
}

const servidor = await createServer({
  root: RAIZ,
  logLevel: 'warn',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  optimizeDeps: {
    include: ['three', 'three/addons/utils/BufferGeometryUtils.js', 'three/addons/geometries/RoundedBoxGeometry.js'],
  },
})
let navegador
try {
  await servidor.listen()
  navegador = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await navegador.newPage()
  // Una dirección del mismo origen que no arranca el juego: solo hace falta para importar.
  await page.goto(new URL('manifest.webmanifest', servidor.resolvedUrls.local[0]).href)
  await mkdir(SALIDA, { recursive: true })
  for (const icono of ICONOS) {
    const png = await page.evaluate(pintar, icono)
    await writeFile(join(SALIDA, icono.nombre), Buffer.from(png, 'base64'))
    console.log(icono.nombre)
  }
} finally {
  await navegador?.close()
  await servidor.close()
}
