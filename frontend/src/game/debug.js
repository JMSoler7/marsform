/**
 * El interruptor de obra instantánea.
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

const KEY = 'marsform_instant'

let instant = (() => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
})()

const listeners = new Set()

/** Si la obra instantánea está encendida. */
export const isInstant = () => instant

/** Encenderla o apagarla. Devuelve el valor nuevo. */
export function setInstant(on) {
  instant = !!on
  try {
    if (instant) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // Sin almacenamiento — pestaña privada, permisos — el interruptor sigue valiendo para esta
    // sesión. Perder la preferencia es peor que no poder usarla, pero no mucho peor.
  }
  listeners.forEach((listener) => listener(instant))
  return instant
}

/** Escuchar los cambios. Devuelve la función para dejar de escuchar. */
export function onInstantChange(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
