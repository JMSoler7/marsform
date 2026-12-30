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
    .map((p) => flecha(yo, p, p.hp < p.max * 0.4 ? '¡Cae un pilón!' : 'Muerden un pilón', ''))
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
  if (nido.cerrado) return dice('Nido encerrado')
  if (J.pilones.every((p) => !p.down)) {
    return dice(`Que no caiga ninguno: ${Math.max(0, Math.ceil(G.aguanta - nido.aguanta))} s`, true)
  }
  if (S.queda != null) return dice(`¡Ciérralo! El nido te echa en ${Math.max(0, Math.ceil(S.queda))} s`, true)
  if (S.encendiendo) return dice('Encendiendo: aguanta aquí')
  if (!nido.despierto) return dice('Encierra el nido')
  return dice(nido.oleada ? 'Oleada: defiende los pilones' : 'Calma: enciende el siguiente', nido.oleada)
}

/** En las primeras, los mandos y las reglas sobre la marcha, de uno en uno. */
function consejo(J, hechos, explica) {
  if (!explica) return null
  const { t } = J.S
  const mando = primerosMandos(J, hechos)
  if (mando) return mando
  if (t > 16 && t < 30) return ['Pilones seguidos', 'el muro los protege']
  if (t > 32 && t < 44) return ['Espacio', 'el cañonazo rompe a los blindados']
  return null
}

export const NIDO = {
  prueba: '__nido',
  mandos: MANDOS,
  mapa: 'El nido y sus pilones',
  ganadas: 'marsform.nido_ganadas',
  carga: () => Promise.all([
    import('../game/pilones/simulacion'), import('../game/pilones/escena'),
    import('../game/pilones/minimapa'),
  ]),
  foto: (J, hechos, explica) => ({
    mision: mision(J), flechas: flechas(J), consejo: consejo(J, hechos, explica),
  }),
}
