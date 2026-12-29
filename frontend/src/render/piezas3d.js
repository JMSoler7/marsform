/**
 * Las imágenes sacadas del 3D (`npm run hornea`): autómatas, muralla, tramos a medias y edificios.
 *
 * Cada pieza se recorta de la hoja la primera vez que se pide y se guarda también a la mitad, al
 * cuarto y al octavo: se pinta siempre la primera que no sea menor que su sitio en pantalla, que es
 * lo que la deja nítida y sin dientes en todos los aumentos.
 */
import hoja from './piezas3d.webp'
import INDICE from './piezas3d.json'

const imagen = typeof Image === 'undefined' ? null : new Image()

/** Se cumple cuando la hoja ya se puede pintar. */
export const piezasListas = new Promise((listo) => {
  if (!imagen) return
  imagen.onload = imagen.onerror = () => listo()
  imagen.src = hoja
})

const cache = new Map()

function lienzo(origen, x, y, w, h, ancho, alto, filtro = 'none') {
  const c = document.createElement('canvas')
  c.width = ancho
  c.height = alto
  const ctx = c.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.filter = filtro
  ctx.drawImage(origen, x, y, w, h, 0, 0, ancho, alto)
  return c
}

/** Las copias de una pieza; en `gris`, la de lo que lleva años enterrado. */
function copias(nombre, gris) {
  const clave = gris ? `${nombre} gris` : nombre
  let c = cache.get(clave)
  if (c) return c
  const [x, y, w, h] = INDICE[nombre]
  c = [lienzo(imagen, x, y, w, h, w, h, gris ? 'saturate(0.15) brightness(0.85)' : 'none')]
  for (let i = 1; i < 4; i++) {
    const a = c[i - 1]
    c.push(lienzo(a, 0, 0, a.width, a.height, Math.max(1, a.width >> 1), Math.max(1, a.height >> 1)))
  }
  cache.set(clave, c)
  return c
}

/**
 * Pinta `nombre` con su punto de apoyo en (`x`, `y`). `unidad` es cuánto mide en el lienzo una
 * unidad del 3D.
 */
export function pintaPieza(ctx, nombre, x, y, unidad, gris = false) {
  const datos = INDICE[nombre]
  if (!datos || !imagen?.complete || !imagen.naturalWidth) return
  const [, , w, h, ax, ay, ppu] = datos
  const k = unidad / ppu
  const m = ctx.getTransform()
  const enPantalla = k * Math.hypot(m.a, m.b)
  const nivel = Math.max(0, Math.min(3, Math.floor(-Math.log2(enPantalla || 1))))
  ctx.drawImage(copias(nombre, gris)[nivel], x - ax * k, y - ay * k, w * k, h * k)
}

/** La pieza entera, centrada en (`cx`, `cy`) y ocupando `lado`: para los iconos. */
export function piezaEncajada(ctx, nombre, cx, cy, lado) {
  const [, , w, h, ax, ay, ppu] = INDICE[nombre]
  const k = lado / Math.max(w, h)
  pintaPieza(ctx, nombre, cx + (ax - w / 2) * k, cy + (ay - h / 2) * k, k * ppu)
}
