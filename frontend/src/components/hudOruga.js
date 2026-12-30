/** Lo que enseña la pantalla con la oruga (§21), además de las tarjetas. */
import { MANDOS } from '../game/oruga/mandos'
import { flecha, primerosMandos } from './hudAPie'

// Quien ya ha lanzado la descarga alguna vez, no necesita que se la enseñen.
const CLAVE_DESCARGA = 'marsform.descarga_usada'

/** Las flechas: por dónde viene la horda, la oruga si queda lejos y el recambio que le hace falta. */
function flechas(J) {
  const { S, yo, oruga } = J
  if (S.fin) return []
  const lejos = (o) => Math.hypot(o.x - yo.x, o.z - yo.z)
  const out = []
  for (const v of S.vienen) {
    if (lejos(v) <= 12) continue
    const nueva = flecha(yo, v, '', '')
    if (!out.some((f) => Math.abs(f.a - nueva.a) < 0.35)) out.push(nueva)
  }
  const mal = oruga.calma < 1.2
  if (lejos(oruga) > 14) out.push(flecha(yo, oruga, mal ? 'Muerden la oruga' : 'Oruga', mal ? '' : 'azul'))
  if (S.fase === 'viaje' && oruga.hp < oruga.max * 0.8) {
    const [r] = J.recambios.filter((o) => o.hay).sort((a, b) => lejos(a) - lejos(b))
    if (r && lejos(r) > 13) out.push(flecha(yo, r, 'Recambio', 'verde'))
  }
  return out
}

/** El marcador: qué toca ahora, lo hecho de la fase y la vida de la oruga. */
function mision(J) {
  const { S, oruga } = J
  const vida = { nombre: 'Oruga', lleno: oruga.hp / oruga.max, clase: oruga.hp < oruga.max * 0.35 ? 'vida poca' : 'vida' }
  if (S.fase === 'viaje') {
    return { texto: 'Llévala a la muralla', barras: [{ nombre: 'Camino', lleno: S.parte }, vida] }
  }
  return {
    texto: S.parada ? 'La muerden: obra parada' : 'Protégela: levanta el muro',
    alerta: S.parada, barras: [{ nombre: 'Muro', lleno: S.parte }, vida],
  }
}

/** La descarga se enseña la primera vez que la muerden; el resto, solo en las primeras. */
function consejo(J, hechos, explica) {
  const { S, oruga } = J
  if (S.descargas > 0) localStorage.setItem(CLAVE_DESCARGA, '1')
  else if (S.mordida && !localStorage.getItem(CLAVE_DESCARGA)) return ['F', 'la oruga se los quita de encima']
  if (!explica) return null
  const mando = primerosMandos(J, hechos)
  if (mando) return mando
  if (S.fase === 'viaje' && S.t > 16 && S.t < 30) return ['A su lado', 'la reparas, si nadie la muerde']
  if (S.fase === 'asedio' && oruga.calma < 1.5) return ['Quítaselos', 'mientras la muerden no construye']
  return null
}

export const ORUGA = {
  prueba: '__oruga',
  mandos: MANDOS,
  mapa: 'La oruga y la muralla',
  ganadas: 'marsform.oruga_ganadas',
  carga: () => Promise.all([
    import('../game/oruga/simulacion'), import('../game/oruga/escena'),
    import('../game/oruga/minimapa'),
  ]),
  foto: (J, hechos, explica) => ({
    mision: mision(J), flechas: flechas(J), consejo: consejo(J, hechos, explica),
    descarga: 1 - J.S.descarga / J.DESCARGA.cada,
  }),
  tecla: (codigo, J, quieto) => {
    if (codigo !== 'KeyF') return false
    if (!quieto) J.descarga()
    return true
  },
}
