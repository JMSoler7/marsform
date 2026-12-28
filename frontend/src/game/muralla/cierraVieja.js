import api from '../../api/client'

/**
 * Cerrar como perdida una partida que se quedó abierta (se recargó la página), para que sus
 * autómatas vuelvan. La celda conserva los tramos que tenía al empezarla.
 *
 * Va aparte del minijuego para que la pantalla principal lo use sin bajarse su trozo del build.
 */
export async function cierraVieja({ partida, x, y }) {
  try {
    const informe = await api.get('/marsform/parcels/briefing/', { params: { x, y } })
    await api.post('/marsform/conquista/terminar/', {
      partida, ganada: false, alturas: informe.data.partida.alturas, duracion: 0, caidos: [],
    })
  } catch {
    // Si ya no está abierta, el servidor lo dirá al empezar la nueva.
  }
}
