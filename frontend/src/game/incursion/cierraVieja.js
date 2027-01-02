import api from '../../api/client'

// La incursión que se está jugando, por si se recarga a medias: `{ incursion, ...resultado() }`.
const CLAVE = 'marsform.incursion_a_medias'

function guardada(incursion) {
  try {
    const datos = JSON.parse(localStorage.getItem(CLAVE))
    return datos?.incursion === incursion ? datos : null
  } catch {
    return null
  }
}

/** Apuntar cómo va. `resultado` es lo que da `J.resultado()`. */
export function guardaAMedias(incursion, resultado) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify({ incursion, ...resultado }))
  } catch {
    // Sin sitio donde guardar, al recargar se cierra como estaba al empezar.
  }
}

export function olvidaAMedias(incursion) {
  if (guardada(incursion)) localStorage.removeItem(CLAVE)
}

const termina = (incursion, final) => (
  api.post('/marsform/incursion/terminar/', { incursion, ...final }))

/**
 * Cerrar una incursión que se quedó abierta (se recargó la página), para que sus autómatas vuelvan.
 * Con lo que se guardó mientras se jugaba, se quedan los túneles sellados y los caídos se averían;
 * si ya estaba ganada, se gana. `abierta` es una de `player.incursiones`. Devuelve lo que
 * contestó el servidor a lo guardado, o `null`.
 */
export async function cierraVieja({ incursion, sellados }) {
  const datos = guardada(incursion)
  if (datos) {
    try {
      const { data } = await termina(incursion, {
        ganada: datos.ganada, sellados: datos.sellados, caidos: datos.caidos,
        duracion: datos.duracion, detalle: { ...datos.detalle, abandonada: true },
      })
      olvidaAMedias(incursion)
      return data
    } catch (e) {
      // Sin respuesta o con el servidor caído no se toca: se reintenta con lo guardado.
      if (e.response?.status !== 400) return null
    }
  }
  try {
    await termina(incursion, {
      ganada: false, sellados, caidos: [], duracion: 0, detalle: { abandonada: true },
    })
    olvidaAMedias(incursion)
  } catch {
    // Si ya no está abierta, el servidor lo dirá al empezar otra.
  }
  return null
}
