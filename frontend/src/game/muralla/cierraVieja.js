import api from '../../api/client'
import { cierraVieja as cierraNido } from '../pilones/cierraVieja'

// La partida que se está jugando, por si se recarga a medias: `{ partida, ...resultado() }`.
const CLAVE = 'marsform.muralla_a_medias'
// Como `CERRADO` en `motor/muralla.py`.
const CERRADO = 0.99

function guardada(partida) {
  try {
    const datos = JSON.parse(localStorage.getItem(CLAVE))
    return datos?.partida === partida ? datos : null
  } catch {
    return null
  }
}

/** Apuntar cómo va la partida. `resultado` es lo que da `J.resultado()`. */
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

async function mandaGuardada(partida, { alturas, duracion, caidos, detalle: visto }) {
  // No se jugó hasta el final: lo dice el detalle, que es solo para medir la dificultad.
  const detalle = { ...visto, abandonada: true }
  let tramos = alturas
  if (alturas.every((a) => a >= CERRADO)) {
    // Estaba ganada y no llegó a mandarse.
    try {
      return (await termina(partida, { ganada: true, alturas, duracion, caidos, detalle })).data
    } catch (e) {
      if (e.response?.status !== 400) throw e
    }
    // No ha durado lo mínimo: como perdida no puede ir toda cerrada, se le baja un tramo.
    tramos = [0.98, ...alturas.slice(1)]
  }
  return (await termina(partida, { ganada: false, alturas: tramos, duracion, caidos, detalle })).data
}

/**
 * Cerrar una partida que se quedó abierta (se recargó la página), para que sus autómatas vuelvan.
 * Con lo que se guardó mientras se jugaba, la celda conserva los tramos levantados y los caídos se
 * averían. Sin ello, o si el servidor no lo acepta, la celda se queda como al empezar.
 *
 * Va aparte del minijuego para que la pantalla principal lo use sin bajarse su trozo del build.
 * `abierta` es una de `player.conquistas`: una a pie (§21, con `tipo`) se cierra a su manera. Devuelve lo que
 * contestó el servidor a lo guardado, o `null`.
 */
export async function cierraVieja(abierta) {
  if (abierta.tipo) {
    return cierraNido(abierta)
  }
  const { partida, x, y } = abierta
  const datos = guardada(partida)
  if (datos) {
    try {
      const dado = await mandaGuardada(partida, datos)
      olvidaAMedias(partida)
      return dado
    } catch (e) {
      // Sin respuesta o con el servidor caído no se toca: se reintenta otra vez con lo guardado.
      if (e.response?.status !== 400) return null
    }
  }
  try {
    const informe = await api.get('/marsform/parcels/briefing/', { params: { x, y } })
    await termina(partida, {
      ganada: false, alturas: informe.data.partida.alturas, duracion: 0, caidos: [],
      detalle: { abandonada: true },
    })
    olvidaAMedias(partida)
  } catch {
    // Si ya no está abierta, el servidor lo dirá al empezar la nueva.
  }
  return null
}
