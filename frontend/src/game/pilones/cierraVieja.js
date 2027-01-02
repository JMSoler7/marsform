import api from '../../api/client'

// La conquista a pie que se está jugando, por si se recarga a medias: `{ partida, ...resultado() }`.
const CLAVE = 'marsform.nido_a_medias'

function guardada(partida) {
  try {
    const datos = JSON.parse(localStorage.getItem(CLAVE))
    return datos?.partida === partida ? datos : null
  } catch {
    return null
  }
}

/** Apuntar cómo va. `resultado` es lo que da `J.resultado()`. */
export function guardaAMedias(partida, resultado) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify({ partida, ...resultado }))
  } catch {
    // Sin sitio donde guardar, al recargar se cierra como estaba al empezar.
  }
}

export function olvidaAMedias(partida) {
  if (guardada(partida)) localStorage.removeItem(CLAVE)
}

const termina = (partida, final) => api.post('/marsform/conquista/terminar/', { partida, ...final })

/**
 * Cerrar una conquista a pie (nido u oruga) que se quedó abierta (se recargó la página), para que sus autómatas
 * vuelvan. Con lo que se guardó mientras se jugaba, los caídos se averían; si ya estaba ganada, se
 * gana. La celda perdida empieza de cero. Devuelve lo que
 * contestó el servidor a lo guardado, o `null`.
 */
export async function cierraVieja({ partida }) {
  const datos = guardada(partida)
  if (datos) {
    // Lo guardado, menos a qué partida pertenece.
    const { partida: _, ...final } = datos
    try {
      const { data } = await termina(partida, { ...final, detalle: { ...final.detalle, abandonada: true } })
      olvidaAMedias(partida)
      return data
    } catch (e) {
      // Sin respuesta o con el servidor caído no se toca: se reintenta con lo guardado.
      if (e.response?.status !== 400) return null
    }
  }
  try {
    await termina(partida, {
      ganada: false, pilones: 0, tramos: 0, duracion: 0, caidos: [], detalle: { abandonada: true },
    })
    olvidaAMedias(partida)
  } catch {
    // Si ya no está abierta, el servidor lo dirá al empezar otra.
  }
  return null
}
