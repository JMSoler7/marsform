/**
 * La escalera de un taller, en palabras.
 *
 * El servidor manda los hitos como datos crudos — `{'5': {'slots': 2}}` — porque es lo que la
 * simulación de balance necesita leer y escribir. Aquí se traducen, y se traducen **una sola vez
 * para toda la interfaz**: la ficha del parque, el anuncio de un chasis nuevo y lo que venga
 * después tienen que llamar «dos autómatas en el asedio» a lo mismo, o el jugador acaba creyendo
 * que son dos cosas distintas.
 *
 * Algunas ganancias significan cosas distintas según el chasis. `cadence` en una Oruga es cada
 * cuánto bombardea y en una Remachadora cada cuánto recose; `reach` en un Rodillo no es a qué
 * distancia llega sino cuántas casillas de camino tapona. Esas son las excepciones y están todas
 * aquí abajo: el resto se dice igual para los seis.
 */

const VERB = {
  mortar: 'Bombardea',
  mender: 'Recose',
  freezer: 'Enfría',
  shooter: 'Dispara',
  roller: 'Machaca',
  scout: 'Barre',
}

/** Una ganancia de un hito, en una frase corta. `null` si no se sabe nombrar. */
export function milestoneLabel(key, value, role = 'shooter') {
  const n = Number(value)
  switch (key) {
    case 'slots':
      return `${n} autómatas a la vez en el asedio`
    case 'targets':
      return `Ataca a ${n} bichos de golpe`
    case 'reach':
      return role === 'roller'
        ? `Tapona ${n} casillas de camino`
        : `Alcance de ${n} casillas`
    case 'spot':
      return `Presta ${n} casillas de alcance a los tuyos`
    case 'splash':
      return `Revienta en un radio de ${n} casillas`
    case 'cadence':
      return `${VERB[role] ?? 'Actúa'} cada ${n} rondas`
    case 'chill_factor':
      return `Ralentiza a la ${n}ª parte de su paso`
    case 'chill_ticks':
      return `El frío le dura ${n} rondas`
    default:
      return null
  }
}

/** Los hitos de un tramo de la escalera, ya en frases. `from` es exclusivo. */
export function milestonesAhead(ladder, from = 0, role = 'shooter', limit = 3) {
  return (ladder ?? [])
    .filter((step) => Number(step.level) > from)
    .slice(0, limit)
    .map((step) => ({
      level: Number(step.level),
      gains: Object.entries(step.gains ?? {})
        .map(([key, value]) => milestoneLabel(key, value, role))
        .filter(Boolean),
    }))
    .filter((step) => step.gains.length > 0)
}
