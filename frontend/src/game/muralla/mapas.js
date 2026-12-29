/**
 * PROTOTIPO. Los mapas de la conquista: qué forma tiene la celda y qué la hace distinta. Sin mapa, la
 * celda de siempre.
 *
 * `P`, el contorno, de la muralla de la colonia por el norte a ella por el sur; `roca`, qué lados son
 * pared de roca y no se levantan; `rocas`, los peñascos; `alturas`, las de los tramos que sí.
 */
const roca = (x, z, r, alto) => ({ x, z, r, alto })

export const MAPAS = {
  desfiladero: {
    nombre: 'Desfiladero', lema: 'Solo dos bocas, y toda la horda por ellas', aviso: 'Solo hay dos bocas', luz: 'dia',
    P: [[-12, -6.5], [-3.5, -7.2], [1, -8], [5.5, -7.2], [17, -5], [18.5, 0], [17, 5], [5, 7.5], [-12, 7]],
    roca: [0, 3, 6, 7],
    alturas: [0.1, 0.1, 0, 0],
    salidas: [[0, -3], [12, 1.5], [12, -2], [3, 1]],
    rocas: [
      // A los lados de la boca del norte.
      roca(-10.3, -9.8, 2.7, 3.4), roca(-6.4, -10.3, 2.7, 4.6), roca(-6.4, -14.9, 3, 5.6), roca(-11, -14.6, 3, 5),
      roca(-7.6, -19.4, 2.7, 6), roca(8.6, -10.1, 2.9, 4.4), roca(8.6, -15, 3, 5.8), roca(9.8, -19.6, 2.7, 6.2),
      // El macizo entre las dos bocas.
      roca(12.9, -9.4, 2.8, 3.6), roca(16.9, -8.4, 2.6, 2.8), roca(21, -8.8, 2.7, 3.2), roca(25.4, -9.6, 3, 4),
      roca(14, -14.4, 3.4, 6.4), roca(20, -14, 3.5, 5.4), roca(26, -15.2, 3.2, 6),
      // Por el sur, bajo: detrás hay que ver.
      roca(-10.2, 10.3, 2.8, 2.3), roca(-5.6, 10.6, 2.8, 2.8), roca(-1, 10.8, 2.8, 2), roca(3.6, 10.8, 2.8, 2.8),
      roca(8.2, 10.3, 2.8, 2.3), roca(12.8, 9.4, 2.8, 2.8), roca(17.3, 8.5, 2.6, 2.3), roca(21.8, 8.9, 2.7, 2.8),
      roca(26.3, 9.5, 2.8, 2.3),
    ],
  },
  frente: {
    nombre: 'El frente', lema: 'Desde detrás del arma: la horda te viene de cara', aviso: 'Vienen de frente', luz: 'frente',
    P: [[-12, -13], [3, -13.5], [6, -6.8], [7, 0], [6, 6.8], [3, 13.5], [-12, 13]],
    roca: [0, 5],
    alturas: [0, 0, 0, 0],
    salidas: [[3, -3], [3, 3.5], [1, -8], [1, 8.5]],
    // Detrás del tirador, por encima del hombro.
    camara: { desde: [-21, 10.2, 3.4], a: [12, 0, 0], fov: 50 },
    // La horda espera solo enfrente, a lo lejos.
    vista: { zN: -24, zS: 24, hwN: 46, hwS: 46, aspecto: 1.9, tramo: [0.39, 0.61] },
    horda: 1.3, tope: 1.5,
    rocas: [
      roca(-9.5, -16.6, 3, 5), roca(-4, -17, 3.2, 6.5), roca(1.6, -17.4, 3.3, 5.5), roca(7, -18.6, 3.4, 7.5), roca(13, -20.6, 3.8, 6),
      roca(20, -22.6, 4.2, 9), roca(28, -24.5, 4.6, 7), roca(-9.5, 16.8, 3, 4), roca(-4, 17.2, 3.2, 5.5), roca(1.6, 17.6, 3.3, 7),
      roca(7, 18.8, 3.4, 5.5), roca(13, 20.8, 3.8, 8), roca(20, 22.8, 4.2, 6.5), roca(28, 24.6, 4.6, 9.5),
      // Dos peñascos en medio que parten la carga.
      roca(22, -5.5, 2.2, 3.2), roca(29, 7, 2.6, 4),
    ],
  },
  hueco: {
    nombre: 'Suelo hueco', lema: 'Se abren túneles dentro. Dos cañonazos los sellan', aviso: 'El suelo suena a hueco',
    luz: 'tormenta',
    P: [[-12, -8], [-6, -11], [6, -11.4], [14.5, -5.5], [14.5, 5.5], [6, 10.4], [-6, 10.4], [-12, 8]],
    roca: [], rocas: [],
    alturas: [0.4, 0.2, 0, 0, 0, 0.2, 0.4],
    // Qué parte de la horda ha salido ya cuando se abre cada uno; el aviso, en segundos; lo que
    // aguantan, en balas del tirador; cada cuánto sueltan y cuántos.
    tuneles: { cuando: [0.1, 0.36, 0.62], aviso: 2.4, balas: 60, cada: 1.5, suelta: 4, cupo: 12 },
  },
  noche: {
    nombre: 'Noche cerrada', lema: 'Tu foco los alumbra y los frena. A oscuras, corren', aviso: 'Alumbra con el ratón',
    luz: 'cerrada',
    P: [[-12, -9], [-2, -10.2], [8, -8.4], [13, 0], [8, 8.4], [-2, 10.2], [-12, 9]],
    roca: [], rocas: [],
    alturas: [0.4, 0.15, 0, 0, 0.15, 0.4],
    // El foco: su radio, a cuánto deja la marcha del alumbrado, la de los que van a oscuras y hasta
    // dónde ve cada autómata por su cuenta.
    foco: { radio: 6, frena: 0.5, oscuras: 1.2, lampara: 5 },
  },
}
