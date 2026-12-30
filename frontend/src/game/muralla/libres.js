import { repairLeft } from '../clock'

/** Los autómatas que pueden entrar ahora en una partida: ni trabajando, ni jugando, ni averiados. */
export function automatasLibres(player) {
  return (player?.soldiers ?? []).reduce(
    (total, one) => total + Math.max(0, Number(one.slots ?? 0) - Number(one.out ?? 0)), 0)
}

/** Los libres de cada chasis: `{ chasis, role, level, libres }`, sin los que no tienen ninguno. */
export function libresPorChasis(player) {
  const clases = new Map()
  for (const one of player?.soldiers ?? []) {
    const libres = Math.max(0, Number(one.slots ?? 0) - Number(one.out ?? 0))
    if (libres === 0 || !one.type) continue
    const { key, role } = one.type
    const clase = clases.get(key) ?? { chasis: key, role, level: one.level, libres: 0 }
    clases.set(key, { ...clase, libres: clase.libres + libres })
  }
  return [...clases.values()]
}

/** Segundos hasta que vuelve el primer autómata averiado, o `null` si no hay ninguno. */
export function primerRegreso(player) {
  const esperas = (player?.soldiers ?? [])
    .map((one) => repairLeft(one)).filter((left) => left != null)
  return esperas.length > 0 ? Math.min(...esperas) : null
}

/**
 * Si la ficha de una celda libre ofrece el saqueo en vez de «Conquistar»: es de la muralla, no queda
 * nadie libre ni partida abierta y alguno está por volver (`CeldaMuralla`).
 */
export function ofreceSaqueo(briefing, player) {
  return !!briefing?.partida && briefing.adjacent !== false
    && automatasLibres(player) === 0 && (player?.conquistas ?? []).length === 0
    && primerRegreso(player) != null
}
