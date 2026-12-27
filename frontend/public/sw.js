/**
 * El service worker de la app instalada: guarda el armazón (HTML, JS, CSS e iconos) para que abra
 * rápido. Todo lo demás va siempre a la red, y `/api/` no se toca nunca.
 *
 * Al compilar, `vite-pwa.js` rellena las dos constantes de abajo. Con ellas cambia el fichero en
 * cada despliegue, y es así como el navegador se entera de que hay versión nueva.
 */
const VERSION = 'dev'
const SHELL = ['/']

const CACHE = `marsform-${VERSION}`
/** Lo que se sirve en el mismo origen y no es el juego: ni se guarda ni se suplanta. */
const AJENO = /^\/(api|ws|admin|static|planeta)(\/|$)/

/** Si se puede guardar. Un fichero que falta puede contestar con el HTML del juego y un 200. */
function sirve(url, respuesta) {
  const esHtml = respuesta.headers.get('Content-Type')?.includes('text/html')
  return respuesta.ok && (url === '/' || !esHtml)
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    await Promise.all(SHELL.map(async (url) => {
      const respuesta = await fetch(url, { cache: 'reload' })
      if (!sirve(url, respuesta)) throw new Error(`No se puede guardar ${url}`)
      await cache.put(url, respuesta)
    }))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const viejas = (await caches.keys()).filter((n) => n.startsWith('marsform-') && n !== CACHE)
    await Promise.all(viejas.map((n) => caches.delete(n)))
    await self.clients.claim()
  })())
})

/** Los ficheros con huella y los del armazón no cambian dentro de una versión. */
async function deLaCache(request) {
  const cache = await caches.open(CACHE)
  const guardada = await cache.match(request, { ignoreVary: true })
  if (guardada) return guardada
  const respuesta = await fetch(request)
  if (sirve(new URL(request.url).pathname, respuesta)) await cache.put(request, respuesta.clone())
  return respuesta
}

/** La página, de la red; la guardada, solo si no hay conexión. */
async function pagina(request) {
  try {
    return await fetch(request)
  } catch (error) {
    const guardada = await caches.match('/', { cacheName: CACHE, ignoreVary: true })
    if (guardada) return guardada
    throw error
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  if (request.method !== 'GET' || origin !== self.location.origin || AJENO.test(pathname)) return

  if (request.mode === 'navigate') {
    event.respondWith(pagina(request))
  } else if (pathname.startsWith('/assets/') || (pathname !== '/' && SHELL.includes(pathname))) {
    event.respondWith(deLaCache(request))
  }
})
