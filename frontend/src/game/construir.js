/**
 * Qué se puede construir y dónde (`docs/diseno.md` §23 y §24). Las mismas preguntas que hace el
 * servidor (`views.build_module` y `build_extractor`), para no ofrecer nada que vaya a rechazar.
 *
 * Una `opcion` es `{ tipo: 'modulo', chasis, key }` o `{ tipo: 'extractor', material }`.
 */
import { inWorld } from './terrain'

/** Las ocho celdas que rodean a `cell`. */
export function alrededor(cell) {
  const celdas = []
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx || dy) celdas.push({ x: cell.x + dx, y: cell.y + dy })
    }
  }
  return celdas
}

/**
 * El 3×3 de la máquina de `cell`, si es su taller o uno de sus módulos; si no, `null`. `parcel` es
 * la de `cell`.
 */
export function baseDe(player, parcel, cell) {
  const dueno = parcel?.modulo?.soldier
  const taller = (player?.soldiers ?? []).find((one) => (dueno != null
    ? one.id === dueno : one.x === cell.x && one.y === cell.y))
  return taller ? [{ x: taller.x, y: taller.y }, ...alrededor(taller)] : null
}

/** Si en esta celda cabe algo: tuya, vacía, y ni el Núcleo ni un taller. */
export function estaVacia(parcel, { player, origin }) {
  return !!parcel && parcel.owner === player?.username
    && !(origin && parcel.x === origin.x && parcel.y === origin.y)
    && !parcel.blueprint && !parcel.covered && !parcel.modulo && !parcel.extractor
}

/** El nivel que lleva esta máquina de ese módulo; cero si no lo tiene. */
export function nivelDe(soldier, key) {
  return soldier?.modulos?.find((one) => one.key === key)?.nivel ?? 0
}

export function tienePlano(player, chasis, key) {
  return (player?.planos ?? []).some((one) => one.chasis === chasis && one.key === key)
}

/** Lo que cuesta construir esta opción. */
export function precioDe(opcion, obras) {
  if (opcion.tipo === 'extractor') return { monedas: obras.extractor.monedas }
  return { monedas: obras.modulo.monedas, material: obras.modulo.de[opcion.key], cantidad: obras.modulo.material }
}

export function alcanza(player, { monedas, material, cantidad }) {
  const hay = Number(player?.reservas?.find((one) => one.key === material)?.cantidad ?? 0)
  return Number(player?.money ?? 0) >= monedas && (!material || hay >= cantidad)
}

/** Las máquinas de su chasis que aún no llevan el módulo. */
export function maquinasSin(player, { chasis, key }) {
  return (player?.soldiers ?? []).filter((one) => one.type?.key === chasis && !nivelDe(one, key))
}

/** Si la opción se puede elegir: se paga y, si es un módulo, hay plano y máquina que no lo lleve. */
export function sePuedeElegir(opcion, { player, config }) {
  if (!config?.obras || !alcanza(player, precioDe(opcion, config.obras))) return false
  if (opcion.tipo === 'extractor') return true
  return tienePlano(player, opcion.chasis, opcion.key) && maquinasSin(player, opcion).length > 0
}

/**
 * Dónde cabe la opción: `{ celdas, talleres, huecos }`. Sin ninguna celda, `talleres` y `huecos`
 * (los de alrededor que faltan por conquistar) dicen por dónde seguir.
 */
export function sitiosDe(opcion, { player, config, parcels, origin }) {
  const vale = sePuedeElegir(opcion, { player, config })
  const en = (cell) => parcels.get(`${cell.x},${cell.y}`)
  if (opcion.tipo === 'extractor') {
    const celdas = vale
      ? [...parcels.values()].filter((one) => estaVacia(one, { player, origin })).map(({ x, y }) => ({ x, y }))
      : []
    return { celdas, talleres: [], huecos: [] }
  }
  const talleres = maquinasSin(player, opcion).map(({ x, y }) => ({ x, y }))
  const vecinas = talleres.flatMap(alrededor)
  const celdas = vale ? vecinas.filter((cell) => estaVacia(en(cell), { player, origin })) : []
  const huecos = vecinas.filter((cell) => inWorld(cell.x, cell.y, config, origin)
    && !(origin && cell.x === origin.x && cell.y === origin.y)
    && en(cell)?.owner !== player?.username)
  return { celdas, talleres, huecos }
}
