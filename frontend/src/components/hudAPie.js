/** Lo que comparten las pantallas de las conquistas a pie (§21): las flechas y los primeros mandos. */

/** Una flecha hacia `o`, que no se ve desde `yo`. */
export function flecha(yo, o, texto, clase) {
  const a = Math.atan2((o.z - yo.z) * 0.82, o.x - yo.x)
  const x = Math.cos(a) * Math.min(window.innerWidth * 0.36, 520)
  // Que no tape el marcador.
  const y = Math.max(Math.abs(x) < 260 ? 230 - window.innerHeight / 2 : -999, Math.sin(a) * window.innerHeight * 0.23 - 30)
  return { a, texto, clase, x, y }
}

// Lo que aguanta en pantalla el consejo de guardia, se use o no la orden.
const DURA_GUARDIA = 10

/** Los mandos que aún no se han usado, de uno en uno. */
export function primerosMandos(J, hechos) {
  const { t } = J.S
  if (!hechos.has('andar')) return ['W A S D', 'Andar']
  if (!hechos.has('disparar')) return ['Clic izquierdo', 'Disparar']
  if (!hechos.has('canon') && t > 8) return ['Espacio', 'Cañonazo']
  if (!hechos.has('habilidad') && J.escolta.length > 0 && t > 14) return ['1–4', 'La habilidad de cada máquina']
  if (!hechos.has('escolta') && J.escolta.length > 0 && t > 22) {
    J.guardiaDesde ??= t
    if (t < J.guardiaDesde + DURA_GUARDIA) return ['Clic derecho', 'Mandarlas a un sitio']
  }
  return null
}
