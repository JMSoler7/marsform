/**
 * Los seis chasis y lo que hace cada uno en la partida (`catalogo/muralla.json`). Lo usa el aviso
 * de chasis recuperado.
 *
 * `habilidad`, de una a tres palabras, es la línea del aviso.
 */
export const CHASSIS = [
  { role: 'shooter', name: 'Trípode', habilidad: 'Lanza cañonazos' },
  { role: 'freezer', name: 'Nevera', habilidad: 'Congela' },
  { role: 'mortar', name: 'Oruga', habilidad: 'Planta barreras' },
  { role: 'scout', name: 'Zumbador', habilidad: 'Atrae bichos' },
  { role: 'roller', name: 'Rodillo', habilidad: 'Embiste' },
  { role: 'mender', name: 'Remachadora', habilidad: 'Atrae el muro' },
]
