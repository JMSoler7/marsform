/**
 * Qué se puede construir y dónde (`docs/diseno.md` §23 y §24). Las mismas preguntas que hace el
 * servidor (`views.build_module` y `build_extractor`), para no ofrecer nada que vaya a rechazar.
 *
 * Una `opcion` es `{ tipo: 'modulo', chasis, key }` o `{ tipo: 'extractor', material }`.
 */
import { cacheMap, inWorld } from './terrain'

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

/** Lo que cuesta construir esta opción. El extractor, más con cada uno: lo dice el servidor. */
export function precioDe(opcion, obras, player) {
  if (opcion.tipo === 'extractor') return { monedas: player?.extractor?.precio ?? obras.extractor.monedas }
  return { monedas: obras.modulo.monedas, material: obras.modulo.de[opcion.key], cantidad: obras.modulo.material }
}

/**
 * Lo que cuesta subir un nivel un módulo construido. Lo que se pasa lleva `subir` y `subir_material`:
 * el de la celda (`parcel.modulo`) o el de la máquina (`soldier.modulos`).
 */
export function precioDeSubir({ subir, subir_material: de }) {
  return { monedas: subir, material: de?.clase, cantidad: de?.cantidad }
}

export function alcanza(player, { monedas, material, cantidad }) {
  const hay = Number(player?.reservas?.find((one) => one.key === material)?.cantidad ?? 0)
  return Number(player?.money ?? 0) >= monedas && (!material || hay >= cantidad)
}

/** Lo primero que no llega para pagar este precio, `{ recurso, cantidad }`, o `null` si llega todo. */
export function loQueFalta(player, { monedas, material, cantidad }) {
  const dinero = Math.ceil(monedas - Number(player?.money ?? 0))
  if (dinero > 0) return { recurso: 'money', cantidad: dinero }
  const hay = Number(player?.reservas?.find((one) => one.key === material)?.cantidad ?? 0)
  const resto = material ? Math.ceil(cantidad - hay) : 0
  return resto > 0 ? { recurso: material, cantidad: resto } : null
}

/** Los niveles de módulo que suma una máquina: lo fuerte que es. */
export function nivelesDe(soldier) {
  return (soldier?.modulos ?? []).reduce((sum, one) => sum + Number(one.nivel ?? 0), 0)
}

/** Las máquinas de su chasis que aún no llevan el módulo. */
export function maquinasSin(player, { chasis, key }) {
  return (player?.soldiers ?? []).filter((one) => one.type?.key === chasis && !nivelDe(one, key))
}

/** Si la opción se puede elegir: se paga y, si es un módulo, hay plano y máquina que no lo lleve. */
export function sePuedeElegir(opcion, { player, config }) {
  if (!config?.obras || !alcanza(player, precioDe(opcion, config.obras, player))) return false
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

/**
 * Lo que se levanta al arrastrar lo construido en `cell`: `{ tipo, x, y, taller, piezas }`, o `null`
 * si no hay nada. Un taller va con sus módulos; `piezas` son las celdas que ocupa todo, contadas
 * desde `cell`.
 */
export function mudanzaDe(parcels, player, cell) {
  const parcel = parcels.get(`${cell.x},${cell.y}`)
  if (!parcel || parcel.owner !== player?.username) return null
  const { x, y } = cell
  if (parcel.extractor) {
    return { tipo: 'extractor', x, y, piezas: [{ dx: 0, dy: 0, kind: `extractor:${parcel.extractor}` }] }
  }
  const soldiers = player.soldiers ?? []
  if (parcel.modulo) {
    const suyo = soldiers.find((one) => one.id === parcel.modulo.soldier)
    return suyo ? {
      tipo: 'modulo', x, y, taller: { x: suyo.x, y: suyo.y },
      piezas: [{ dx: 0, dy: 0, kind: `modulo:${parcel.modulo.key}` }],
    } : null
  }
  const maquina = soldiers.find((one) => one.x === x && one.y === y)
  if (!maquina || !parcel.blueprint) return null
  const suyos = [...parcels.values()].filter((one) => one.modulo?.soldier === maquina.id)
  return {
    tipo: 'taller', x, y,
    piezas: [
      { dx: 0, dy: 0, kind: parcel.blueprint, level: parcel.level },
      ...suyos.map((one) => ({ dx: one.x - x, dy: one.y - y, kind: `modulo:${one.modulo.key}` })),
    ],
  }
}

/** Por qué no cabe la mudanza en `cell`, en palabras, o `null` si cabe. Como `views.move_building`. */
export function pegaDeMudanza(mudanza, cell, { player, config, parcels, origin }) {
  const deja = new Set(mudanza.piezas.map(({ dx, dy }) => `${mudanza.x + dx},${mudanza.y + dy}`))
  const cabe = mudanza.piezas.every(({ dx, dy }) => {
    const key = `${cell.x + dx},${cell.y + dy}`
    const parcel = parcels.get(key)
    return estaVacia(parcel, { player, origin })
      || (deja.has(key) && parcel?.owner === player?.username)
  })
  if (!cabe) return mudanza.piezas.length > 1 ? 'No cabe con sus módulos' : 'Ahí no cabe'
  const lejos = (one) => Math.max(Math.abs(one.x - cell.x), Math.abs(one.y - cell.y))
  if (mudanza.tipo === 'modulo') return lejos(mudanza.taller) === 1 ? null : 'Tiene que tocar su taller'
  if (mudanza.tipo !== 'taller') return null
  const talleres = (player?.soldiers ?? []).filter((one) => one.x !== mudanza.x || one.y !== mudanza.y)
  if (config?.caches && player?.map_seed != null) {
    cacheMap(config.caches, Number(player.map_seed)).forEach((_, key) => {
      if (parcels.get(key)?.owner) return
      const [x, y] = key.split(',').map(Number)
      talleres.push({ x, y })
    })
  }
  const aparte = config?.caches?.separation ?? 3
  return talleres.every((one) => lejos(one) >= aparte) ? null : 'Demasiado cerca de otro taller'
}
