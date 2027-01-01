/**
 * Los edificios del catálogo: los seis talleres, que son reductos (`reductos.js`). Miran a +z y caben
 * en una casilla de 3,4. El mapa en 2D no los monta: pinta las imágenes que saca de aquí el horno
 * (`npm run hornea`).
 */
import * as THREE from 'three'
import { brillo, malla } from './modelos'
import { AZUL } from './muralla'
import { reducto, REDUCTOS } from './reductos'

/** Las claves del catálogo que tienen modelo. */
export const EDIFICIOS = REDUCTOS

/** El edificio `clave`, montado. Lanza si no es del catálogo. */
export function modeloEdificio(clave, mat) {
  if (!REDUCTOS.includes(clave)) throw new Error(`No hay modelo de «${clave}»`)
  const r = reducto(clave)
  const o = new THREE.Group()
  malla(o, r.cuerpo, mat.METAL)
  malla(o, r.azul, brillo(AZUL, 1.3), false)
  malla(o, r.calida, brillo('#ffc468', 1.4), false)
  if (r.propia) malla(o, r.propia, brillo(r.tono, 1.2), false)
  return o
}
