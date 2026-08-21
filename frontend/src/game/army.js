/**
 * El parque de máquinas.
 *
 * Una lista de talleres: **uno por chasis y como máximo uno de cada**, cada uno con su serie. Y
 * ahí está la diferencia que hay que tener en la cabeza al leer este fichero — un taller no es una
 * máquina, es *tantas* máquinas como plazas le dé su nivel. Un trípode de serie 5 pone dos en el
 * tablero y de serie 15, tres.
 *
 * Así que hay dos recuentos distintos y confundirlos es fácil: **cuántos talleres tienes** no dice
 * nada de un asedio, y **cuántas plazas suman** lo dice todo. Todo lo de aquí cuenta plazas.
 *
 * **Sin vida.** Lo que se puede perder en un asedio es el control del terreno, no gente, así que
 * un autómata es una torreta que se coloca, dispara y vuelve entera.
 */

/** Las plazas de un taller y cuántas tiene ya fuera. Con valores viejos cae a una y ninguna. */
const slotsOf = (soldier) => Math.max(1, Number(soldier?.slots ?? 1))
const outOf = (soldier) => Math.max(0, Number(soldier?.out ?? (soldier?.deployed ? 1 : 0)))

/** El parque en tres cifras, para el informe de una celda. */
export function armyTotals(player) {
  const soldiers = player?.soldiers ?? []
  return soldiers.reduce((totals, soldier) => {
    const slots = slotsOf(soldier)
    return {
      // Máquinas plantables, no talleres: seis talleres de serie 1 y dos de serie 15 dan seis
      // máquinas los dos, y lo que decide un asedio es eso.
      soldiers: totals.soldiers + slots,
      deployed: totals.deployed + outOf(soldier),
      // Y el daño de todas ellas, que es lo que la sombra del mapa convierte en «esta celda la
      // puedes aguantar». Sin multiplicar por las plazas, subir un taller al nivel 5 no movía el
      // mapa aunque duplicara el ejército.
      power: totals.power + Number(soldier.power ?? 0) * slots,
    }
  }, { soldiers: 0, deployed: 0, power: 0 })
}

/**
 * Los talleres con alguna plaza libre, el mejor primero: el orden en que la bandeja los ofrece.
 *
 * Un taller aparece **mientras le quede plaza**, no hasta que saque la primera máquina. Es lo que
 * hace que se pueda plantar dos veces el mismo chasis, que es justamente lo que compra el hito del
 * nivel 5.
 */
export function availableSoldiers(player) {
  return (player?.soldiers ?? [])
    .filter((soldier) => outOf(soldier) < slotsOf(soldier))
    .sort((a, b) => b.level - a.level)
}

/** Cuántas plazas le quedan libres a este taller. */
export function freeSlots(soldier) {
  return Math.max(0, slotsOf(soldier) - outOf(soldier))
}
