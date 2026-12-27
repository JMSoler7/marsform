/**
 * Las preferencias de depuración de este dispositivo: si se ven los botones y la obra instantánea.
 *
 * **Los botones están escondidos por defecto** y se encienden en la Ayuda. Con ellos escondidos la
 * obra instantánea tampoco vale: un mando que no se ve no puede seguir actuando.
 *
 * ## La obra instantánea
 *
 * Con él encendido, construir y subir de nivel pasan al momento: sin obra y sin cuadrilla. Existe
 * porque **probar un edificio de conquista cuesta seis horas de reloj**, y comprobar que una batería
 * ablanda lo que debe no puede depender de esperarse una tarde.
 *
 * Tres decisiones:
 *
 * 1. **Lo concede el servidor, no el cliente.** Esto solo pone una cabecera en cada petición; si
 *    `GAME_DEBUG_TOOLS` está apagado, el servidor la ignora. Así no hay forma de saltarse el reloj
 *    desde fuera, y el interruptor no aparece donde no funcionaría.
 * 2. **Sobrevive al recargar.** Vive en `localStorage`: un interruptor de desarrollo que se apaga
 *    en cada recarga se enciende cuarenta veces por sesión y estorba más que ayuda.
 * 3. **Se avisa a quien mire.** Un `Set` de oyentes en vez de un evento del DOM, porque lo único
 *    que escucha está en esta misma aplicación.
 */

import { useSyncExternalStore } from 'react'

const KEY = 'marsform_instant'
const SHOWN_KEY = 'marsform_debug'

const read = (key) => {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

const write = (key, on) => {
  try {
    if (on) localStorage.setItem(key, '1')
    else localStorage.removeItem(key)
  } catch {
    // Sin almacenamiento — pestaña privada, permisos — el interruptor sigue valiendo para esta
    // sesión. Perder la preferencia es peor que no poder usarla, pero no mucho peor.
  }
}

let shown = read(SHOWN_KEY)
let instant = read(KEY)

const listeners = new Set()

/** Si la obra instantánea está encendida. Con los botones escondidos, nunca. */
export const isInstant = () => shown && instant

/** Encenderla o apagarla. Devuelve el valor nuevo. */
export function setInstant(on) {
  instant = !!on
  write(KEY, instant)
  listeners.forEach((listener) => listener(instant))
  return instant
}

/** Escuchar los cambios. Devuelve la función para dejar de escuchar. */
export function onInstantChange(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const shownListeners = new Set()

const onDebugShownChange = (listener) => {
  shownListeners.add(listener)
  return () => shownListeners.delete(listener)
}

/** Enseñar o esconder los botones. Al esconderlos se apaga también la obra instantánea. */
export function setDebugShown(on) {
  shown = !!on
  write(SHOWN_KEY, shown)
  if (!shown) setInstant(false)
  shownListeners.forEach((listener) => listener())
}

/** Si los botones de depuración se ven, al día con el interruptor. */
export const useDebugShown = () => useSyncExternalStore(onDebugShownChange, () => shown)
