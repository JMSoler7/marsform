/** El ritmo al que llegan los bichos de una celda, en una palabra. */
export function cuantos(ritmo) {
  if (ritmo <= 0.75) return 'pocos'
  if (ritmo <= 1.05) return 'muchos'
  return 'enjambre'
}

/** La dificultad entera en pocas palabras, para «Ahora»: «muchos, gigante». */
export function resumen(dificultad) {
  if (!dificultad) return ''
  const giants = Number(dificultad.gigantes ?? 0)
  return [
    cuantos(dificultad.ritmo),
    giants === 1 && 'gigante',
    giants > 1 && `${giants} gigantes`,
  ].filter(Boolean).join(', ')
}
