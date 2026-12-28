/**
 * La muralla «Presa»: hormigón claro, contrafuertes, torres y luz azul. La de la colonia, los tramos
 * de la celda en sus cuatro estados (a medias, cerrado, roído y roto) y los postes.
 *
 * El muro tiene su cara buena en +z y mide `WH` de alto. Cada pieza sale fundida en una geometría.
 */
import * as THREE from 'three'
import { azar, WH } from './geometria'
import { B, C, lados, luces, T, une, varios } from './piezas'

const { PI, abs, sin, cos, max, min, round } = Math

export const AZUL = '#58e6ff'
/**
 * Los tramos y los postes se estrechan para que lo que se ve coincida con lo que choca: los bichos
 * se paran a la misma distancia de siempre (`simulacion.js`).
 */
export const GROSOR = 0.8
const GROSOR_POSTE = 0.82
const GROSOR_TORRE = 0.75

const reparte = (len, paso, f) => {
  const n = max(1, round(len / paso))
  return varios(n, (i) => f(-len / 2 + ((i + 0.5) * len) / n, len / n, i))
}

const muro = (len) => [
  C('#b3a596', len, 0.95, 1.15, 0, 0.47, 0), C('#c4b7a6', len, 0.95, 0.85, 0, 1.4, -0.1),
  C('#d4c8b6', len, 0.8, 0.6, 0, 2.25, -0.18), C('#8c7f73', len, 0.08, 1.18, 0, 0.93, 0),
  C('#8c7f73', len, 0.08, 0.88, 0, 1.86, -0.1),
  reparte(len, 2.4, (x, w, i) => [
    C('#a3968a', 0.42, 2.45, 0.55, x - w / 2, 1.2, 0.42, -0.2), C('#4a4e57', w - 0.8, 0.42, 0.08, x, 1.42, 0.34),
    lados((s) => T('#6d5f55', [x + s * 0.32, 0.55, 0.55], [x + s * 0.32, 0.55, 0.66], 0.1, 0.1, 8)),
    C(i % 2 ? '#a8512f' : '#d9a13a', w - 0.6, 0.14, 0.03, x, 2.42, 0.135),
    C('#8c7f73', 0.5, 0.26, 0.5, x - w / 2, WH + 0.05, -0.12),
  ]),
]
const brilla = (len) => reparte(len, 2.4, (x, w) => C('#fff', w - 1.1, 0.09, 0.05, x, 1.42, 0.38))

/** El muro terminado y sus luces. */
export const muroEntero = (len) => ({ cuerpo: une(muro(len)), luz: luces(brilla(len)) })
/** La franja de luz de la coronación. */
export const coronaGeo = (len) => new THREE.BoxGeometry(len, 0.1, 0.34).translate(0, WH + 0.1, -0.12)

export const posteGeo = () => une(
  T('#b3a596', [0, 0, 0], [0, WH + 0.4, 0], 0.88, 0.62, 8), T('#8c7f73', [0, 0, 0], [0, 0.35, 0], 1.02, 0.98, 8),
  T('#d4c8b6', [0, WH + 0.3, 0], [0, WH + 0.62, 0], 0.76, 0.76, 8), T('#4a4e57', [0, 1.35, 0], [0, 1.6, 0], 0.82, 0.8, 8),
).scale(GROSOR_POSTE, 1, GROSOR_POSTE)

export const torreGeo = () => ({
  cuerpo: une(
    T('#b3a596', [0, 0, 0], [0, 4.6, 0], 1.45, 0.85, 8), T('#8c7f73', [0, 0, 0], [0, 0.6, 0], 1.65, 1.55, 8),
    T('#d4c8b6', [0, 4.6, 0], [0, 5.15, 0], 1.15, 1.15, 8),
    varios(4, (i) => {
      const a = (i * PI) / 2 + PI / 4
      return T('#4a4e57', [cos(a) * 0.85, 5.1, sin(a) * 0.85], [cos(a) * 0.4, 6.5, sin(a) * 0.4], 0.09, 0.05, 5)
    }),
  ).scale(GROSOR_TORRE, 1, GROSOR_TORRE),
  luz: luces(B('#fff', 0.34, 0, 5.75, 0, 1, 1, 1, 1), T('#fff', [0, 3.1, 0], [0, 3.22, 0], 1.08, 1.06, 8))
    .scale(GROSOR_TORRE, 1, GROSOR_TORRE),
})

/** El muro por piezas, cortado a la altura que diga `tope(x)`: para lo que no está entero. */
function mordido(len, semilla, cuanto, tope) {
  const R = azar(semilla)
  const color = (g) => new THREE.Color().fromBufferAttribute(g.attributes.color, 0)
  return muro(len).flat(Infinity).flatMap((g) => {
    g.computeBoundingBox()
    const c = g.boundingBox.getCenter(new THREE.Vector3())
    const t = g.boundingBox.getSize(new THREE.Vector3())
    if (t.x > 0.9) {
      // Las largas se parten en trozos, cada uno a su altura.
      const n = max(3, round(t.x / 0.6))
      return varios(n, (i) => {
        const x = c.x - t.x / 2 + ((i + 0.5) * t.x) / n
        const y1 = min(c.y + t.y / 2, tope(x) + R() * 0.25)
        const y0 = c.y - t.y / 2
        if (y1 - y0 < 0.06) return []
        return C(color(g), t.x / n + 0.02, y1 - y0, t.z * (0.86 + R() * 0.14), x, (y0 + y1) / 2, c.z,
          0, 0, (R() - 0.5) * 0.12 * cuanto)
      }).flat()
    }
    if (c.y + t.y * 0.3 > tope(c.x) || R() < cuanto * 0.25) return []
    return g.translate((R() - 0.5) * 0.12 * cuanto, 0, (R() - 0.5) * 0.12 * cuanto)
  })
}

const cascotes = (len, n, semilla) => {
  const R = azar(semilla)
  return varios(n, (i) => {
    const s = 0.14 + R() * 0.3
    return C(['#b3a596', '#8c7f73'][i % 2], s * 1.5, s, s, (R() - 0.5) * len, s * 0.4, 0.7 + R() * 1.3,
      R() * 3, R() * 3, R())
  })
}

/** El andamio con sus puntales, a la altura que tendrá el muro. */
const andamio = (len) => [
  reparte(len, 1.5, (x, w) => [
    T('#d9a13a', [x - w / 2, 0, 0.85], [x - w / 2, WH + 0.25, 0.85], 0.045, 0.045, 5),
    T('#b98a34', [x - w / 2, 0.2, 0.85], [x + w / 2, WH - 0.2, 0.85], 0.028, 0.028, 4),
  ]),
  [1.45, WH + 0.1].map((y) => T('#d9a13a', [-len / 2, y, 0.85], [len / 2, y, 0.85], 0.04, 0.04, 5)),
  C('#8a6242', len, 0.06, 0.42, 0, 1.52, 0.72),
]

/**
 * Un tramo sin cerrar: `medias`, `roido` o `roto`, levantado `alto` metros (0 si no asoma). El
 * cerrado es `muroEntero`. Devuelve `null` si no hay nada que ver.
 */
export function tramoGeo(estado, len, alto) {
  if (estado === 'roto') {
    // Hundido por el medio, con los hierros al aire y los cascotes por el suelo.
    const hierros = varios(4, (i) => T('#6b4a3a', [-1.2 + i * 0.8, 0.3, 0],
      [-1 + i * 0.75, 0.95 + (i % 2) * 0.35, 0.25 - (i % 3) * 0.2], 0.04, 0.03, 4))
    return une(mordido(len, 23, 1.6, (x) => alto * (0.15 + 0.85 * min(1, (abs(x) / (len / 2)) ** 2))),
      cascotes(len, 24, 8), hierros)
  }
  if (!alto) return null
  if (estado === 'medias') {
    // Sube por hiladas.
    return une(mordido(len, 5, 0.12, (x) => alto + 0.2 * round(sin(x * 1.7))), andamio(len))
  }
  // Roído: bocados arriba, marcas de mandíbula y baba de bicho.
  const k = alto / WH
  return une(
    mordido(len, 11, 0.9, (x) => alto * (1 - 0.45 * max(0, cos((x - len * 0.12) * 1.15)))),
    varios(6, (i) => T('#1d1718', [-1.1 + i * 0.5, (1.75 - (i % 2) * 0.35) * k, 0.5],
      [-0.75 + i * 0.5, (1.05 - (i % 2) * 0.2) * k, 0.62], 0.05, 0.012, 5)),
    varios(5, (i) => T('#8fa632', [-1 + i * 0.52, (1.5 - (i % 2) * 0.4) * k, 0.6],
      [-0.98 + i * 0.52, (0.75 - (i % 3) * 0.2) * k, 0.62], 0.17, 0.04, 6)),
    // Los charcos en el suelo, para que se vea de lejos.
    varios(4, (i) => T('#a9c43a', [(i - 1.5) * len * 0.2, 0.02, 1.05 + (i % 2) * 0.35],
      [(i - 1.5) * len * 0.2, 0.1, 1.05 + (i % 2) * 0.35], 0.5 - (i % 3) * 0.09, 0.3, 7)),
    cascotes(len * 0.8, 9, 3),
  )
}
