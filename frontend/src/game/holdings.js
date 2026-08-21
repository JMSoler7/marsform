/**
 * Los nidos que ocupan el suelo libre.
 *
 * El suelo libre no es tierra de nadie: está infestado, y por eso hay que combatirlo. El tamaño
 * del nido se deriva de la defensa de la celda, que el servidor ya calcula y ya envía, así que
 * esto es una lectura del mundo y no una mecánica nueva.
 *
 * **Los nidos solo están en las celdas de jefe** — ver `isBossCell` en `game/terrain.js`. Uno
 * por celda empapelaba el mapa: veinte montículos equidistantes se leen como cuadrícula, que es
 * exactamente lo que la ley II quita. El resto del suelo libre lleva bichos rondando.
 */

/**
 * En qué escalón cae una celda por su defensa.
 *
 * Los cortes están puestos sobre la curva real del servidor - base 5 creciendo un 25 % por
 * anillo, con un ±30 % de variación por celda - de forma que los anillos bajos den
 * avanzadillas y campamentos, y los escalones altos aparezcan cuando la frontera ya se ha
 * endurecido de verdad.
 */
export function holdingTier(defence) {
  if (defence < 7) return 1
  if (defence < 12) return 2
  if (defence < 20) return 3
  if (defence < 34) return 4
  return 5
}

/**
 * En qué escalón se dibuja el nido de un jefe.
 *
 * Con suelo a 3, porque un jefe **nunca** puede verse como una bocamina. La escala de
 * `holdingTier` estaba pensada para cuando cada celda tenía nido y el escalón era la forma de
 * leer su dificultad; ahora el nido en sí ya dice «jefe», y lo que gradúa es lo grande que es.
 * Un jefe del anillo 3 sale colmena pequeña, uno del 12 sale colmena entera.
 */
export function bossTier(defence) {
  return Math.max(3, holdingTier(defence))
}

/**
 * Cuánto queda en pie de un asentamiento, de 0 a 1.
 *
 * 1 es intacto. Sale de la defensa que le queda contra la que tendría a full, que es
 * justo lo que `Parcel.current_defence` ya devuelve curándose sola con el tiempo.
 */
export function holdingIntegrity(parcel, fullDefence, liveDefenceValue) {
  if (!parcel || parcel.defence == null || !fullDefence) return 1
  return Math.max(0, Math.min(1, liveDefenceValue / fullDefence))
}
