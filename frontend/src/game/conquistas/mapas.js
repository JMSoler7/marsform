/** PROTOTIPO. Los cuatro sitios que se conquistan andando. */
import { azar } from '../muralla/geometria.js'
const { cos, sin, PI, hypot } = Math
const polar = (a, q) => [cos(a) * q, sin(a) * q]

export const SITIOS = {
  mesetas: {
    modo: 'pilones', nombre: 'Los pilones: mesetas', lema: 'Enciende cuatro pilones entre barrancos. Solo se cruza por los puentes', color: '#c0693c',
    crea: () => ({
      abismo: true, muro: 'luz',
      claros: [[-32, 0, 11], [-10, -24, 9.5], [21, -20, 10.5], [23, 17, 10.5], [-7, 22, 9.5], [4, -1, 8.5], [50, -2, 8], [6, -50, 7], [9, 48, 7]],
      pasos: [
        [-32, 0, -10, -24, 2.3], [-32, 0, -7, 22, 2.3], [-32, 0, 4, -1, 2.6], [4, -1, 21, -20, 2.3], [4, -1, 23, 17, 2.3],
        [-10, -24, 21, -20, 2.1], [-7, 22, 23, 17, 2.1],
        [50, -2, 21, -20, 2.3], [50, -2, 23, 17, 2.3], [6, -50, -10, -24, 2.3], [6, -50, 21, -20, 2.3], [9, 48, -7, 22, 2.3], [9, 48, 23, 17, 2.3],
      ],
      penas: [[1, -4.5, 1.6], [-13.5, -28, 1.6], [26, -24.5, 1.8], [28, 21, 1.7], [-11, 26, 1.5]],
      salida: [-32, 0], casa: -41,
      pilones: [[-10, -23], [22, -18], [23, 16], [-7, 21]],
      nidos: [[50, -2], [6, -50], [9, 48]],
      muros: [[[-39, -8], 0], [0, 1], [1, 2], [2, 3], [3, [-39, 8]]],
    }),
  },
  crater: {
    modo: 'pilones', nombre: 'Los pilones: el nido', lema: 'Cinco pilones alrededor de un nido. Enciérralo antes de que os coma', color: '#8a4229',
    crea: (semilla) => {
      const R = azar(semilla)
      const pilones = Array.from({ length: 5 }, (_, i) => polar(PI + (i + 0.5) * (2 * PI / 5), 19))
      const penas = [[0, 0, 4.6]]
      for (let i = 0; i < 900 && penas.length < 13; i++) {
        const [x, z] = polar(R() * 6.3, 25 + R() * 13)
        const r = 1.7 + R() * 1.8
        if (x < -24 || penas.some((p) => hypot(p[0] - x, p[1] - z) < p[2] + r + 5) || pilones.some((p) => hypot(p[0] - x, p[1] - z) < r + 6)) continue
        penas.push([x, z, r])
      }
      return {
        muro: 'piedra', claros: [[0, 0, 42], [-38, 0, 12]], penas, salida: [-37, 0], casa: -49,
        pilones, nidos: [[6.5, 0], [-6.5, 0], [0, 6.5], [0, -6.5]], nido: [0, 0],
        muros: [0, 1, 2, 3, 4].map((i) => [i, (i + 1) % 5]),
      }
    },
  },
  oruga: {
    modo: 'oruga', nombre: 'La oruga', lema: 'Una máquina cruza el cañón y deja el muro detrás. Escóltala hasta el final', color: '#a9582f',
    crea: () => {
      const ruta = [[-52, 6], [-34, 8], [-20, -8], [-2, -14], [14, -4], [18, 14], [36, 20], [52, 6], [66, -8]]
      return {
        ruta, salida: [-49, 2], casa: -62,
        claros: [[-52, 6, 10], [-20, -8, 9], [-2, -14, 9], [16, 5, 10], [36, 20, 9.5], [66, -8, 11], [-6, 9, 5.5], [40, -7, 6]],
        pasos: [...ruta.slice(1).map((p, i) => [...ruta[i], ...p, 6]), [-20, -8, -6, 9, 3], [-6, 9, 16, 5, 3], [16, 5, 40, -7, 3], [40, -7, 52, 6, 3]],
        penas: [[-24, -13, 1.6], [2, -19, 1.8], [22, 1, 1.7], [31, 25.5, 1.6]],
        recambios: [[-6, 9], [40, -7]],
        sucesos: [
          { s: 14, tipo: 'emboscada', n: 10 }, { s: 38, tipo: 'derrumbe' }, { s: 60, tipo: 'emboscada', n: 16 },
          { s: 84, tipo: 'derrumbe' }, { s: 98, tipo: 'gigante' }, { s: 122, tipo: 'emboscada', n: 24 },
        ],
      }
    },
  },
  caza: {
    modo: 'caza', nombre: 'La caza', lema: 'La celda es de un solo bicho, enorme. Haz que se estrelle contra las rocas', color: '#6b2f24',
    crea: (semilla) => {
      const R = azar(semilla)
      const penas = []
      for (let i = 0; i < 2000 && penas.length < 11; i++) {
        const [x, z] = polar(R() * 6.3, 9 + R() * 21)
        if (x < -20 || penas.some((p) => hypot(p[0] - x, p[1] - z) < 12)) continue
        penas.push([x, z, 2.1 + R() * 0.9])
      }
      return { claros: [[0, 0, 36], [-33, 0, 10]], penas, salida: [-31, 0], casa: -42, guarida: [14, 0] }
    },
  },
}
