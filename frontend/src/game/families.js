/**
 * Las familias de instalaciones: su color y su icono, iguales en toda la interfaz (diseño §17.4).
 *
 * A qué familia va cada edificio lo dice el catálogo del servidor (`familia`); aquí solo está cómo
 * se ve. Sin nada de React, para que el mapa pueda usarlo también.
 *
 * Los colores salen de la paleta de `docs/direccion-artistica.md`, sin el rojo, que es lo que va
 * mal. `glyph` es el nombre del icono en `components/Glyph.jsx`.
 */
export const FAMILIES = {
  energia: { glyph: 'bolt', color: '#E0A33A' }, // ámbar
  terraformacion: { glyph: 'terraformacion', color: '#7FC96B' }, // verde nuevo
  extraccion: { glyph: 'extraccion', color: '#8FB8C4' }, // hielo
  poblacion: { glyph: 'poblacion', color: '#3F7FBF' }, // azul propio
  obra: { glyph: 'build', color: '#8A6242' }, // madera y chapa
  dinero: { glyph: 'coins', color: '#E8C08A' }, // duna
  maquinas: { glyph: 'maquinas', color: '#C97A4A' }, // regolito
}
