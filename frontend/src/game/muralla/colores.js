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
}
