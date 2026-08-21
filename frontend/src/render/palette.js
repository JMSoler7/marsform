/**
 * La paleta del mundo, tal y como la fija docs/direccion-artistica.md.
 *
 * Una sola oposición sostiene toda la legibilidad: cálido y mate es el planeta, frío y
 * emisivo es lo humano. Nada de esto se usa en la interfaz DOM - esa tiene sus propios
 * tokens en index.css - porque el mundo y el HUD son dos materiales distintos.
 */

export const P = {
  // Contorno de todo lo accionable. Nunca negro puro: el negro puro sobre regolito
  // cálido lee como un agujero, no como una línea de tinta.
  ink: '#1C1410',
  inkSoft: 'rgba(28,20,16,.45)',

  // El planeta
  regolith: '#C97A4A',
  oxide: '#A65C38',
  oxideLo: '#8E4A2C',
  basalt: '#5E4038',
  basaltHi: '#7A5748',
  // La duna es el bioma más claro del planeta y por eso es el que hay que vigilar: con el
  // valor demasiado alto, el anillo de paisaje que rodea la ciudad brilla más que la ciudad
  // y se lleva el ojo. El paisaje va por debajo de lo accionable, también en valor.
  dune: '#D5A874',
  duneHi: '#E7C296',
  ice: '#8FB8C4',
  iceHi: '#C4DEE6',

  // La colonia
  green: '#4E9E52',
  greenNew: '#7FC96B',
  water: '#2E6B7A',
  path: '#C7B394',
  pathHi: '#DCCBA8',
  wood: '#8A6242',
  woodHi: '#B08256',
  metal: '#8E8F98',
  metalHi: '#C3C4CC',
  // Lona. `canvasMine` es la de tus edificios; `canvas`, más cruda, la de las estructuras que no
  // son de nadie — los escombros del tablero de asedio. Se separaron cuando había campamentos
  // rivales que distinguir, y el par sigue valiendo para eso otro.
  canvasMine: '#93A9C0',
  canvasMineHi: '#B9CBDD',
  canvas: '#D8C4A0',

  // Facciones y avisos
  mine: '#3F7FBF',
  mineHi: '#6FA8DC',
  rival: '#C4432E',
  rivalHi: '#E0684C',
  amber: '#E0A33A',
  crit: '#D9483F',
  ok: '#52BA7C',
}

/*
 * Aquí vivía `STAGES`, la rampa de cinco colores de la terraformación. Se fue con el mosaico de
 * parcelas: la etapa de una celda ya no se pinta como un relleno de color - que es un canal con
 * bordes duros, y de ahí venía la sensación de cuadrícula dentro del muro - sino como la densidad
 * de las matas de hierba. Ver `paintColonyGround` en render/terrain.js.
 */

/*
 * Aquí estaba `factionColour`, que decidía el color de una muralla según de quién fuera: azul la
 * tuya, violeta la del vecino. Se ha ido con el multijugador — no hay vecino — y con ella la
 * entrada `theirs` de la paleta. La muralla es siempre tuya, así que su color es `P.mine` y no hace
 * falta preguntar.
 */
