/**
 * Las novedades: qué hay en `/novedades.json` y cuáles no ha visto todavía este navegador.
 *
 * El fichero lo escribe el torno de noche, con la más nueva primero.
 */

const SEEN_KEY = 'marsform:novedades-vistas'

/** La lista publicada. Si no carga o no es lo que se espera, vacía: el juego entra igual. */
export async function loadNews() {
  try {
    // Sin caché a ciegas: el fichero cambia de una noche a otra y la dirección no.
    const res = await fetch('/novedades.json', { cache: 'no-cache' })
    if (!res.ok) return []
    const list = await res.json()
    return Array.isArray(list) ? list.filter((entry) => entry?.fecha && entry?.titulo) : []
  } catch {
    return []
  }
}

/**
 * Las novedades posteriores a la última vista. La primera vez, solo la más reciente.
 *
 * La marca es la fecha **y** el título: en un mismo día puede entrar más de una, así que la fecha
 * sola se comería las que llegan después de haber mirado. Si la marcada ya no está en la lista, se
 * tira de la fecha.
 */
export function unseenNews(list, seen) {
  if (!seen) return list.slice(0, 1)
  const at = list.findIndex((entry) => entry.fecha === seen.fecha && entry.titulo === seen.titulo)
  if (at >= 0) return list.slice(0, at)
  return list.filter((entry) => entry.fecha > seen.fecha)
}

export function readSeen() {
  try {
    const seen = JSON.parse(localStorage.getItem(SEEN_KEY))
    return seen?.fecha ? seen : null
  } catch {
    return null
  }
}

export function markSeen(list) {
  if (list.length === 0) return
  const { fecha, titulo } = list[0]
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify({ fecha, titulo }))
  } catch {
    // Sin almacenamiento (modo privado, cuota llena) volverá a salir, y no pasa nada más.
  }
}
