/**
 * **La moneda del botón «Máquinas»** (#890): se enciende cuando las monedas llegan para una mejora
 * del tirador que todavía no se ha visto, y se apaga al abrir «Máquinas».
 *
 * Lo visto es, por barra, el nivel que tenía cuando estuvo al alcance con «Máquinas» abierta. Va en
 * `localStorage`, uno por partida (`map_seed`), y que la moneda esté encendida sale de ahí y del
 * jugador: recargar no la cambia.
 */

const clave = (player) => `marsform:mejoras-vistas:${player.map_seed}`

/** Las barras que se pueden pagar ya: sin llegar al tope y con `precio <= money`. */
function alAlcance(player) {
  const money = Number(player?.money ?? 0)
  return (player?.tirador?.barras ?? []).filter((one) => !one.tope && Number(one.precio) <= money)
}

function vistas(player) {
  try {
    return JSON.parse(localStorage.getItem(clave(player))) ?? {}
  } catch {
    return {}
  }
}

/** Si hay alguna al alcance que no se haya visto, por barra y nivel. */
export function hayMejoraNueva(player) {
  const visto = vistas(player)
  return alAlcance(player).some((one) => visto[one.key] !== one.nivel)
}

/** Con «Máquinas» abierta: lo que está al alcance queda visto. */
export function apuntaMejorasVistas(player) {
  const visto = vistas(player)
  alAlcance(player).forEach((one) => { visto[one.key] = one.nivel })
  try {
    localStorage.setItem(clave(player), JSON.stringify(visto))
  } catch {
    // Sin almacenamiento la moneda volverá a salir, y no pasa nada más.
  }
}

/** «Empezar de nuevo»: la partida conserva su `map_seed`, así que lo visto se borra aparte. */
export function olvidaMejorasVistas(player) {
  try {
    localStorage.removeItem(clave(player))
  } catch {
    // Ídem.
  }
}
