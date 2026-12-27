/**
 * Si todavía no puede llegar nadie ni hay a quién contar: sin vivienda, sin colonos, sin nave de
 * camino y sin comida. Entonces no salen ni la línea de la colonia ni los colonos de la próxima
 * cuadrilla. `population` es lo que manda `serialize_population`.
 */
export function colonyIdle(population) {
  if (!population) return false
  return Number(population.plazas) === 0
    && Number(population.colonos) === 0
    && population.segundos_para_la_nave == null
    && population.faltas.includes('comida')
}
