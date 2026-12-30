/** El ritmo al que llegan los bichos de una celda, en una palabra. */
export function cuantos(ritmo) {
  if (ritmo <= 0.75) return 'pocos'
  if (ritmo <= 1.05) return 'muchos'
  return 'enjambre'
}

/**
 * El ritmo y los gigantes de la partida de una celda: la misma cuenta que
 * `motor.muralla.dificultad` en el servidor, para una brigada de referencia (con menos, la ficha
 * puede decir un ritmo más bajo). `curvas` son las de `/config/`.
 */
export function ritmoYGigantes(anillo, { nido, guardia }, curvas) {
  const { base, por_anillo: porAnillo, max } = curvas.ritmo
  let ritmo = Math.min(max, base + porAnillo * (anillo - 1))
  const escalon = curvas.gigantes
  let gigantes = 0
  if (anillo >= escalon.desde_anillo) {
    gigantes = Math.min(
      escalon.max, 1 + Math.floor((anillo - escalon.desde_anillo) / escalon.cada_anillos))
  }
  // En el anillo 1 no hay ni nido ni La Guardia.
  const extras = anillo > 1 ? [nido && curvas.nido, guardia && curvas.guardia] : []
  extras.filter(Boolean).forEach((extra) => {
    ritmo *= extra.ritmo
    gigantes += extra.gigantes
  })
  if (anillo <= curvas.primeras.hasta_anillo) ritmo *= curvas.primeras.ritmo
  // `toFixed` y no `Math.round`: redondea como el `round` del servidor.
  return { ritmo: Number(ritmo.toFixed(2)), gigantes }
}

/** El marco de cada nivel de una conquista a pie (§21). */
const MARCO_A_PIE = { facil: 'verde', normal: 'ambar', dificil: 'rojo' }

/**
 * El color del marco en el mapa: `'verde'`, `'ambar'` o `'rojo'`. `nivelAPie` es el de una celda de
 * nido o de oruga (`player.celdas_a_pie`); sin él la celda es de muralla y salen sus curvas. Sin
 * curvas todavía, ámbar.
 */
export function colorDeMarco(anillo, celda, curvas, nivelAPie) {
  if (nivelAPie) return MARCO_A_PIE[nivelAPie]
  if (!curvas) return 'ambar'
  const { ritmo, gigantes } = ritmoYGigantes(anillo, celda, curvas)
  if (cuantos(ritmo) === 'enjambre' || gigantes >= 2) return 'rojo'
  if (cuantos(ritmo) === 'pocos' && gigantes === 0) return 'verde'
  return 'ambar'
}

/**
 * Cuántos bichos hay que matar en una partida, gigantes incluidos: lo que enseña la barra al
 * empezar (`J.restan`). `dificultad` es la del servidor, con su `horda` sin gigantes.
 */
export function bichos(dificultad) {
  return Number(dificultad.horda ?? 0) + Number(dificultad.gigantes ?? 0)
}

/** La dificultad entera en pocas palabras, para «Ahora»: «155 bichos, con gigante». */
export function resumen(dificultad) {
  if (!dificultad) return ''
  // Las conquistas a pie (§21) no se cuentan en bichos.
  if (dificultad.tipo === 'nido') return 'un nido'
  if (dificultad.tipo === 'oruga') return 'la oruga'
  const giants = Number(dificultad.gigantes ?? 0)
  return [
    `${bichos(dificultad)} bichos`,
    giants === 1 && 'con gigante',
    giants > 1 && `con ${giants} gigantes`,
  ].filter(Boolean).join(', ')
}
