/**
 * La app instalada (PWA): registra el service worker (`public/sw.js`) y avisa cuando hay una
 * versión nueva desplegada. Recargar es cosa de `components/News`, con el aviso de siempre.
 */

export const NEW_VERSION = 'marsform:version-nueva'

const CHECK_EVERY_MS = 2 * 60 * 1000

/**
 * Si el juego que sirve el servidor ya no es el que está corriendo en esta página. Es lo que impide
 * los bucles: tras recargar coinciden, así que no se vuelve a avisar. También calla la primera
 * instalación y el caso en que las novedades ya habían recargado la página.
 */
async function isStale() {
  try {
    const res = await fetch('/', { cache: 'no-store' })
    if (!res.ok) return false
    const html = await res.text()
    return [...document.querySelectorAll('script[src], link[rel="stylesheet"][href]')]
      .map((el) => el.getAttribute('src') || el.getAttribute('href'))
      .filter((url) => url.startsWith('/assets/'))
      .some((url) => !html.includes(url))
  } catch {
    return false
  }
}

export function registerServiceWorker() {
  // Solo existe con HTTPS o en localhost; sin él, el juego funciona igual.
  if (!('serviceWorker' in navigator)) return

  navigator.serviceWorker.addEventListener('controllerchange', async () => {
    if (await isStale()) window.dispatchEvent(new Event(NEW_VERSION))
  })

  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      // Una app abierta no navega, así que el navegador no miraría solo en horas.
      const update = () => { if (!document.hidden) registration.update().catch(() => {}) }
      setInterval(update, CHECK_EVERY_MS)
      document.addEventListener('visibilitychange', update)
    } catch (error) {
      console.warn('Sin service worker:', error)
    }
  })
}
