/**
 * El set de iconos del juego.
 *
 * Existe para retirar los ~22 emoji que llevaban información primaria. Un emoji se
 * renderiza con la fuente del sistema operativo, así que el juego se veía *distinto* en
 * Windows, macOS y Linux y no podía casar con ningún estilo gráfico.
 *
 * Trazo de 2 sobre una rejilla de 24, esquinas redondeadas, un solo color heredado de
 * `currentColor`. Deliberadamente simples: a 15 px lo único que importa es la silueta.
 */

/**
 * Los cuatro recursos, como siluetas macizas.
 *
 * Van aparte porque se dibujan rellenos y no a trazo: a 14 px, dentro de una etiqueta de
 * coste, un contorno de 1,4 px se convierte en papilla y una silueta llena sigue leyéndose.
 * El relleno usa `evenodd`, que es lo que deja hacer el anillo de la moneda con un solo
 * trazado, y se conserva el trazo para los subtrazados abiertos - el tallo del brote.
 */
const SOLID = {
  bolt: 'M13.8 2 4.5 14.2h5.3L8.4 22l9.1-12.4h-5.2L13.8 2Z',
  drop: 'M12 2.5C15.7 6.7 18 9.7 18 12.7a6 6 0 0 1-12 0C6 9.7 8.3 6.7 12 2.5Z',
  // Los seis componentes de la escalera. Trazo suelto y silueta reconocible a diecisiete
  // píxeles, que es el tamaño al que viven: en la fila de recursos y en las chapas de oficio.
  // Una tuerca y no un engranaje: a diecisiete píxeles un piñón es un sol, y un hexágono con un
  // agujero dentro se lee de un golpe y dice «pieza».
  gear: 'M12 3.2l7.6 4.4v8.8L12 20.8 4.4 16.4V7.6L12 3.2Z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  snow: 'M12 3v18 M4.2 7.5l15.6 9 M19.8 7.5l-15.6 9 M9 5l3 2 3-2 M9 19l3-2 3 2',
  blast: 'M12 3l2.2 5.1L19 6.4l-2 4.9 4 2.4-4.7 1.1L17 20l-4.6-2.6L8 21l.6-5.2L4 14l4.4-1.9L6 7.2l4.4 1.4L12 3Z',
  lens: 'M12 4.5c4.5 0 7.5 7.5 7.5 7.5S16.5 19.5 12 19.5 4.5 12 4.5 12 7.5 4.5 12 4.5Z M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z',
  piston: 'M9 3h6v5H9z M12 8v5 M6.5 13h11v8h-11z M9 16.5h6',
  rivet: 'M7 5.5h10l-2 3.5H9L7 5.5Z M10.5 9v10 M13.5 9v10 M9 19h6',
  sprout: 'M12 21.5v-7.2 M12 14.3c0-3.4 2.6-6.1 6-6.1 0 3.4-2.6 6.1-6 6.1Z '
    + 'M12 16.4c0-2.9-2.3-5.2-5.2-5.2 0 2.9 2.3 5.2 5.2 5.2Z',
  coins: 'M12 2.8a9.2 9.2 0 1 0 0 18.4 9.2 9.2 0 0 0 0-18.4Zm0 3.6a5.6 5.6 0 1 1 0 11.2 '
    + '5.6 5.6 0 0 1 0-11.2Z',
  // Las tres reservas, con la forma de su yacimiento en el mapa (ver `render/yacimiento.js`):
  // un cubo de hielo, tres lingotes apilados y prismas en punta.
  ice: 'M12 2.5 19.5 6.5 12 10.5 4.5 6.5Z M3.5 9 10.8 13v8.5L3.5 17.5Z M20.5 9 13.2 13v8.5l7.3-4Z',
  ingot: 'M9 5h6l2 6H7l2-6Z M4 14h5l2 6H2l2-6Z M15 14h5l2 6h-9l2-6Z',
  crystal: 'M9 3l3.5 5v13h-7V8L9 3Z M17 9l3 4v8h-6v-8l3-4Z',
}

const PATHS = {
  // Navegación
  parcel: 'M12 21s-7-6.1-7-11a7 7 0 1 1 14 0c0 4.9-7 11-7 11Z M12 10.5v.01',
  build: 'M4 20h7 M8 20V9 M8 9 3.5 6.5 8 4l4.5 2.5L8 9 M13 20l7-7 M17 9l3 3',
  help: 'M12 17v.01 M9 8.5a3 3 0 1 1 4.5 2.6c-.9.6-1.5 1.2-1.5 2.4',
  chevron: 'M9 5l7 7-7 7',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  exit: 'M14 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4 M10 8 6 12l4 4 M6 12h8',

  // Economía
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 7.5V12l3 2',
  stable: 'M4 12a8 8 0 0 1 13.5-5.8 M20 12a8 8 0 0 1-13.5 5.8 M17 3v3.5h-3.5 M7 21v-3.5h3.5',
  market: 'M12 4v14 M6 8h12 M6 8 4 14h4L6 8Z M18 8l-2 6h4l-2-6Z M8 20h8',
  coin: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 8v8 M9.5 10a2.5 2.5 0 0 1 5 0c0 2.5-5 1.5-5 4a2.5 2.5 0 0 0 5 0',

  // Los cuatro parámetros del planeta, con su clave: termómetro, manómetro, burbujas y olas.
  temperatura: 'M10 14.2V5a2 2 0 0 1 4 0v9.2a4 4 0 1 1-4 0Z M12 9.5v7.5',
  presion: 'M5.6 19a9 9 0 1 1 12.8 0 M12 13l4-4 M12 13v.01',
  oxigeno: 'M9 10a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z M17 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z M7.5 3.5v.01',
  agua: 'M3 7c3-3 6 3 9 0s6-3 9 0 M3 12.5c3-3 6 3 9 0s6-3 9 0 M3 18c3-3 6 3 9 0s6-3 9 0',

  // La tormenta de polvo (ráfagas), las plazas libres (una casa) y la nave de colonos.
  tormenta: 'M3 8h11a3 3 0 1 0-3-3 M3 12h15a3 3 0 1 1-3 3 M3 16h7',
  plaza: 'M3 11 12 4l9 7 M6 10v10h12V10 M10 20v-5h4v5',
  nave: 'M12 3c4 3 5 8 3 13H9C7 11 8 6 12 3Z M9 13l-4 4v3l4-2 M15 13l4 4v3l-4-2 M12 9v.01 M12 19v2',

  // Las familias de instalaciones que no tenían ya icono (ver `game/families.js`): planeta con
  // anillo, pico, dos personas y cabeza de autómata.
  terraformacion: 'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z '
    + 'M6.3 10.5C3 13 2 15 3.5 16c2.5 1.5 8-.5 12.5-3.5s6.5-6 4.5-7c-.8-.4-2-.2-3.5.3',
  extraccion: 'M14.5 9.5 4 20 M7 4c7-1 14 6 13 13',
  poblacion: 'M9 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z M3 20c0-8 12-8 12 0 M16 5a3 3 0 0 1 0 6 M18 14.5c2 .8 3 2.8 3 5.5',
  maquinas: 'M5 8h14v11H5z M12 8V4 M12 4v.01 M9 12.5v.01 M15 12.5v.01 M9 16h6',

  // Los tipos de conquista de una celda: el muro almenado, los tres pilones alrededor y la oruga.
  muralla: 'M3 20V8h3v3h3V8h3v3h3V8h3v3h3v9H3Z M3 15.5h18',
  nido: 'M12 9.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z M12 2.5v4 M3.5 17v4 M20.5 17v4 M10 3.5 4.5 15 M14 3.5 19.5 15 M6 20h12',
  oruga: 'M5 14h14a3 3 0 0 1 0 6H5a3 3 0 0 1 0-6Z M5 14V8h9l4 6 M8 8V4h4v4 M7 17v.01 M12 17v.01 M17 17v.01',

  // Guerra
  shield: 'M12 21s7-3.2 7-9V6l-7-3-7 3v6c0 5.8 7 9 7 9Z',
  sword: 'M14.5 3H21v6.5L11 19.5 4.5 13 14.5 3Z M9 15l-4 4 M4 19l1 1',
  heart: 'M12 20S4 15 4 9.8A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.8C20 15 12 20 12 20Z',
  flag: 'M6 21V4 M6 4h11l-2.5 4L17 12H6',
  reach: 'M3 12h18 M7 8l-4 4 4 4 M17 8l4 4-4 4',

  // El sonido de la partida, puesto y quitado.
  sonido: 'M4 9h4l5-4v14l-5-4H4z M16.5 9a4 4 0 0 1 0 6 M19 6.5a8 8 0 0 1 0 11',
  silencio: 'M4 9h4l5-4v14l-5-4H4z M16.5 9.5l5 5 M21.5 9.5l-5 5',

  // Estado
  warn: 'M12 3 2.5 20h19L12 3Z M12 9v5 M12 17.5v.01',
  // El visto de «esto ya está». Solo trazo, como todo lo de aquí: a 9 píxeles, un visto relleno se
  // convierte en una mancha.
  check: 'M4.5 12.5 10 18 19.5 6.5',
  // El cofre enterrado de una celda: la tapa redonda lo separa de las monedas sueltas.
  chest: 'M4 11h16v9H4z M4 11a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5 M12 11v4',
  lock: 'M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  unlock: 'M6 11h12v9H6z M8.5 11V7a3.5 3.5 0 0 1 7 0',
  // La cruz de cerrar. No vale la puerta de `exit`: ésa dice «me voy del juego», y en la esquina de
  // una ventana eso es lo único que no hay que insinuar.
  close: 'M6 6l12 12 M18 6 6 18',
  upgrade: 'M12 4v14 M6 10l6-6 6 6',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  stop: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M9 9h6v6H9z',
  play: 'M8 5.5v13l11-6.5-11-6.5Z',
  pause: 'M9 5h3v14H9z M15 5h3v14h-3z',
  // Dos triángulos: el icono universal de avance rápido, y el que la caja de «×2» necesita para
  // que se entienda sin leer la etiqueta.
  fast: 'M4 5.5v13l8-6.5-8-6.5Z M13 5.5v13l8-6.5-8-6.5Z',
  trophy: 'M7 4h10v4a5 5 0 0 1-10 0V4Z M7 6H4.5V8a3 3 0 0 0 2.5 3 M17 6h2.5V8a3 3 0 0 1-2.5 3 M12 13v4 M8.5 20h7',
}

/** El trazado de un icono, para quien lo pinta en el lienzo del mapa (`render/families.js`). */
export function glyphPath(name) {
  const d = SOLID[name] ?? PATHS[name]
  return d ? { d, solid: name in SOLID } : null
}

export default function Glyph({ name, size = 16, className, title }) {
  const solid = SOLID[name]
  const path = solid ?? PATHS[name]
  if (!path) return null
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={solid ? 'currentColor' : 'none'}
      fillRule={solid ? 'evenodd' : undefined}
      stroke="currentColor"
      strokeWidth={solid ? 1.4 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : 'true'}
      role={title ? 'img' : undefined}
      focusable="false"
    >
      {title && <title>{title}</title>}
      <path d={path} />
    </svg>
  )
}
