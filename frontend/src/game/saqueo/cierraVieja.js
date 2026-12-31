import api from '../../api/client'

// El saqueo que se está jugando, por si se recarga a medias: `{ saqueo, ...resultado() }`.
const CLAVE = 'marsform.saqueo_a_medias'

function guardado(saqueo) {
  try {
    const datos = JSON.parse(localStorage.getItem(CLAVE))
    return datos?.saqueo === saqueo ? datos : null
  } catch {
    return null
  }
}

/** Apuntar cómo va. `resultado` es lo que da `J.resultado()`. */
export function guardaAMedias(saqueo, resultado) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify({ saqueo, ...resultado }))
  } catch {
    // Sin sitio donde guardar, al recargar se cierra sin botín.
  }
}

export function olvidaAMedias(saqueo) {
  if (guardado(saqueo)) localStorage.removeItem(CLAVE)
}

const termina = (datos) => api.post('/marsform/saqueo/terminar/', datos)

/** Sin nada en la bodega: lo que se manda cuando no hay nada guardado, o no cuadra. */
const vacio = (saqueo) => ({
  saqueo, fin: 'retirada', picado: [0, 0, 0, 0, 0, 0], monedas: 0, material: 0, duracion: 0, caidos: [],
  detalle: { abandonada: true },
})

/**
 * Cerrar un saqueo que se quedó abierto (se recargó la página), para que sus autómatas vuelvan. Con
 * lo que se guardó mientras se jugaba se salva lo que toque. `abierto` es uno de `player.saqueos`.
 */
export async function cierraVieja({ saqueo }) {
  const datos = guardado(saqueo)
  if (datos) {
    try {
      await termina({ ...datos, detalle: { ...datos.detalle, abandonada: true } })
      olvidaAMedias(saqueo)
      return
    } catch (e) {
      // Sin respuesta o con el servidor caído no se toca: se reintenta con lo guardado.
      if (e.response?.status !== 400) return
    }
  }
  try {
    await termina(vacio(saqueo))
    olvidaAMedias(saqueo)
  } catch {
    // Si ya no está abierto, el servidor lo dirá al salir otra vez.
  }
}
