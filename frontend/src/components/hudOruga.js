/** Lo que enseña la pantalla con la oruga (§21), además de las tarjetas. */
import { MANDOS } from '../game/oruga/mandos'
import { flecha, primerosMandos } from './hudAPie'

// Quien ya ha lanzado la descarga alguna vez, no necesita que se la enseñen.
const CLAVE_DESCARGA = 'marsform.descarga_usada'

/** Las flechas: por dónde viene la horda, la oruga si queda lejos y, en la travesía, el recambio más cercano. */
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
  if (lejos(oruga) > 14) out.push(flecha(yo, oruga, mal ? '¡Oruga!' : 'Oruga', mal ? '' : 'azul'))
  if (S.fase === 'viaje') {
    const [r] = J.recambios.filter((o) => o.hay).sort((a, b) => lejos(a) - lejos(b))
    if (r && lejos(r) > 13) out.push(flecha(yo, r, 'Recambio', 'verde'))
  }
  return out
}

/** El marcador: qué toca ahora, lo hecho de la fase, la vida de la oruga y las torres encendidas. */
function mision(J) {
  const { S, oruga } = J
  const vida = { nombre: 'Oruga', lleno: oruga.hp / oruga.max, clase: oruga.hp < oruga.max * 0.35 ? 'vida poca' : 'vida' }
  const fase = { nombre: S.fase === 'viaje' ? 'Camino' : 'Muro', lleno: S.parte }
  // Primero las encendidas: es una cuenta, no un plano de la muralla.
  const torres = J.torres.map((t) => t.encendida).sort((a, b) => b - a)
  return { barras: [fase, vida], torres }
}

/** La descarga se enseña la primera vez que la muerden; el resto, solo en las primeras. */
function consejo(J, hechos, explica) {
  const { S, oruga } = J
  if (S.descargas > 0) localStorage.setItem(CLAVE_DESCARGA, '1')
  else if (S.mordida && !localStorage.getItem(CLAVE_DESCARGA)) return ['F', 'Descarga']
  if (!explica) return null
  const mando = primerosMandos(J, hechos)
  if (mando) return mando
  if (S.fase === 'viaje' && S.t > 16 && S.t < 30) return ['A su lado', 'repara']
  if (S.fase === 'asedio' && oruga.calma < 1.5) return ['Quítaselos']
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
  /** Hasta dónde se ha llegado, para el resumen de una perdida. */
  faltaba: ({ S }) => `${S.fase === 'viaje' ? 'Camino' : 'Muro'} al ${Math.floor(S.parte * 100)} %`,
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
