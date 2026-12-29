/** PROTOTIPO. El servidor de mentira: da la partida y acepta el resultado. */
import { MAPAS } from '../game/muralla/mapas'
import D from './datos.json'

export const eleccion = { mapa: 'desfiladero', nivel: 'normal', semilla: null }
export const player = {
  conquistas: [],
  soldiers: [{ type: { key: 'raso', role: 'raso' }, level: 3, slots: 4, out: 0 }],
}
const post = async (url) => {
  if (url.includes('empezar')) {
    return { data: structuredClone({
      ...D[eleccion.nivel], tirador: D.tirador, alturas: MAPAS[eleccion.mapa]?.alturas ?? D.alturas, mapa: eleccion.mapa,
      partida: Date.now(), semilla: eleccion.semilla ?? 1 + Math.floor(Math.random() * 1e6), player,
    }) }
  }
  return { data: { player, parcel: {}, botin: 0, averia_segundos: 0 } }
}
export default { post, get: async () => ({ data: {} }) }
