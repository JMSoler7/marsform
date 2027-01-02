/** Lo que enseña la pantalla en un nido (§21), además de las tarjetas. */
import { MANDOS } from '../game/pilones/mandos'
import { flecha, primerosMandos } from './hudAPie'

/** Las flechas de lo que no se ve: el pilón que muerden o, si no toca otra cosa, el más cercano por encender. */
function flechas(J) {
  const { S, yo, pilones } = J
  if (S.fin) return []
  const lejos = (o) => Math.hypot(o.x - yo.x, o.z - yo.z)
  const out = pilones
    .filter((p) => !p.down && p.calma < 1.2 && p.hp < p.max * 0.8 && lejos(p) > 14)
    .map((p) => flecha(yo, p, '¡Pilón!', ''))
  if (!out.length && !S.encendiendo) {
    const [p] = pilones.filter((o) => o.down).sort((a, b) => lejos(a) - lejos(b))
    if (p && lejos(p) > 13) out.push(flecha(yo, p, 'Pilón', 'azul'))
  }
  return out
}

/** El marcador: qué toca ahora, y la carga o la vida de cada pilón. */
function mision(J) {
  const { S, nido, G } = J
  const casillas = J.pilones.map((p) => ({
    hecho: !p.down, lleno: p.down ? p.carga : p.hp / p.max, mal: !p.down && p.calma < 1.2,
  }))
  const dice = (texto, alerta = false) => ({ texto, alerta, pilones: casillas })
  if (S.cartel && !nido.cerrado) return dice(S.cartel.texto, true)
  if (nido.cerrado) {
    const { reina } = S
    if (!reina) return dice(S.fin ? 'Encerrado' : 'Algo sube de la guarida…', true)
    return {
      ...dice(reina.dead ? 'La reina ha caído'
        : S.aturdida > 0 ? '¡Aturdida! ¡Ahora!' : 'Coraza cerrada: haz que se estrelle', true),
      barras: [{ nombre: 'Reina', lleno: Math.max(0, reina.hp / reina.hp0) }],
    }
  }
  if (J.pilones.every((p) => !p.down)) {
    return dice(`Aguanta · ${Math.max(0, Math.ceil(G.aguanta - nido.aguanta))} s`, true)
  }
  if (S.queda != null) return dice(`¡Ciérralo! ${Math.max(0, Math.ceil(S.queda))} s`, true)
  if (S.encendiendo) return dice('Aguanta')
  if (J.pilones.every((p) => p.down && !p.base)) return dice('Enciende un pilón')
  if (!nido.despierto) return dice('Encierra')
  return dice(nido.oleada ? 'Oleada' : 'Calma', nido.oleada)
}

/** En las primeras, los mandos y las reglas sobre la marcha, de uno en uno. */
function consejo(J, hechos, explica) {
  if (!explica) return null
  const { t } = J.S
  const mando = primerosMandos(J, hechos)
  if (mando) return mando
  // Un pilón que se ha apagado conserva parte de la carga (`base`): ya se sabe encender.
  if (J.pilones.every((p) => p.down && !p.base)) return ['Junto al pilón', 'se enciende']
  // Los demás van después, se encienda cuando se encienda el primero.
  J.muroDesde ??= Math.max(16, t)
  if (t >= J.muroDesde && t < J.muroDesde + 14) return ['Muro', 'entre pilones']
  const canon = Math.max(32, J.muroDesde + 16)
  if (t >= canon && t < canon + 12) return ['Espacio', 'el cañonazo rompe a los blindados']
  return null
}

export const NIDO = {
  prueba: '__nido',
  mandos: MANDOS,
  mapa: 'Los pilones',
  ganadas: 'marsform.nido_ganadas',
  carga: () => Promise.all([
    import('../game/pilones/simulacion'), import('../game/pilones/escena'),
    import('../game/pilones/minimapa'),
  ]),
  /** Hasta dónde se ha llegado, para el resumen de una perdida. */
  faltaba: ({ S, pilones }) => (S.reina
    ? `La reina, al ${Math.ceil(Math.max(0, S.reina.hp / S.reina.hp0) * 100)} %`
    : `Pilones encendidos: ${pilones.filter((p) => !p.down).length} de ${pilones.length}`),
  foto: (J, hechos, explica) => ({
    mision: mision(J), flechas: flechas(J), consejo: consejo(J, hechos, explica),
  }),
}
