/** El color de cada chasis dentro de la partida: el mismo en el 3D y en su tarjeta. */
export const COLORES = {
  raso: '#ff8a4c', cryo: '#62cbff', rodillo: '#ffc53d', remachadora: '#c58bff',
  mortero: '#ff6f8e', zumbador: '#8ee06a',
}

/**
 * Los colores de los bichos. Los comparten la batalla (`bichos.js`, en 3D) y el mapa
 * (`render/fighters.js`, en 2D): son los mismos bichos.
 */
export const BICHOS = {
  menudo: { negro: '#33292a', raya: '#ff8420' },
  alfa: { negro: '#262029', raya: '#ff4a1c' },
  tanque: { negro: '#2b272e', raya: '#ff7a1c' },
  // Las castas de las plagas: cada una de su color, para reconocerla de un vistazo.
  alado: { negro: '#1f4a9a', raya: '#5cc8ff' },
  reventon: { negro: '#24501c', raya: '#7dff2e' },
  escupidor: { negro: '#4a2274', raya: '#d066ff' },
}
/** El color de las castas de las plagas en el minimapa, por su índice en `simulacion.castas`. */
export const PUNTOS_PLAGA = { 3: '#3fa9ff', 4: '#00e676', 5: '#c45cff' }
