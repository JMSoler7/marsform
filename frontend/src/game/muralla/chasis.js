/**
 * Los seis chasis y lo que hace cada uno en la partida (`catalogo/muralla.json`). Lo usan la Ayuda
 * y el aviso de chasis recuperado.
 *
 * `ayuda` es la línea de la Ayuda. `habilidad`, de una a tres palabras, es la del aviso: no la
 * tiene quien todavía no tiene habilidad (#505).
 */
export const CHASSIS = [
  { role: 'shooter', name: 'Trípode', ayuda: 'dispara solo; cañonazo', habilidad: 'Lanza cañonazos' },
  { role: 'freezer', name: 'Nevera', ayuda: 'congela', habilidad: 'Congela' },
  { role: 'mortar', name: 'Oruga', ayuda: 'sin habilidad' },
  { role: 'scout', name: 'Zumbador', ayuda: 'atrae bichos', habilidad: 'Atrae bichos' },
  { role: 'roller', name: 'Rodillo', ayuda: 'embiste', habilidad: 'Embiste' },
  { role: 'mender', name: 'Remachadora', ayuda: 'cierra un tramo de golpe', habilidad: 'Cierra un tramo' },
]
