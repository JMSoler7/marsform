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
