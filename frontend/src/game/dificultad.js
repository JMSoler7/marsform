/** El marco de cada `nivel`, igual en los tres tipos de conquista (§21). */
const MARCOS = { facil: 'verde', normal: 'ambar', dificil: 'rojo' }

/**
 * El color del marco en el mapa: `'verde'`, `'ambar'` o `'rojo'`, según el `nivel` de la celda
 * (`player.celdas_libres`), el mismo que dice su ficha. Sin él todavía, ámbar.
 */
export function colorDeMarco(nivel) {
  return MARCOS[nivel] ?? 'ambar'
}

/** La palabra de cada `nivel` que manda el servidor, igual en los tres tipos de conquista. */
export const NIVELES = { facil: 'fácil', normal: 'normal', dificil: 'difícil' }

/** La dificultad en pocas palabras, para «Ahora»: «normal, con gigante». */
export function resumen(dificultad) {
  if (!dificultad) return ''
  // De las conquistas a pie (§21) solo se dice cuál es.
  if (dificultad.tipo === 'nido') return 'los pilones'
  if (dificultad.tipo === 'oruga') return 'la oruga'
  const giants = Number(dificultad.gigantes ?? 0)
  return [
    NIVELES[dificultad.nivel],
    giants === 1 && 'con gigante',
    giants > 1 && `con ${giants} gigantes`,
  ].filter(Boolean).join(', ')
}
