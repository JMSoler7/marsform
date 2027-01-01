/** El taller (la máquina) al que quedaría anexionado un módulo puesto en `cell`, si lo hay (§24). */
export function tallerAlLado(player, cell) {
  return (player?.soldiers ?? []).find(
    (one) => Math.max(Math.abs(one.x - cell.x), Math.abs(one.y - cell.y)) === 1)
}

/** Los planos de su chasis que esta máquina todavía no lleva. */
export function planosPara(player, soldier) {
  return (player?.planos ?? []).filter((plano) => plano.chasis === soldier.type?.key
    && !(soldier.modulos ?? []).some((one) => one.key === plano.key && one.nivel > 0))
}

/**
 * El 3×3 de la máquina de `cell`, si es su taller o uno de sus módulos; si no, `null`. `parcel` es
 * la de `cell`.
 */
export function baseDe(player, parcel, cell) {
  const dueno = parcel?.modulo?.soldier
  const taller = (player?.soldiers ?? []).find((one) => (dueno != null
    ? one.id === dueno : one.x === cell.x && one.y === cell.y))
  if (!taller) return null
  return [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => ({ x: taller.x + dx, y: taller.y + dy })))
}
