/**
 * Las piezas del nido (§19), hechas con lo mismo que los bichos (`muralla/bichos.js`): quitina negra
 * con la raya encendida, filas de dientes, patas de guadaña y ojos de luz. Todo alrededor del origen;
 * las usan la incursión, a su tamaño, y el mapa, en pequeño.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bola, dientes, entre, luz, rayado, tramo } from '../muralla/bichos'

const { PI, cos, sin } = Math
const une = (...g) => mergeGeometries(g.flat(Infinity))
const varios = (n, f) => Array.from({ length: n }, (_, i) => f(i))
const polar = (a, r, y = 0) => [cos(a) * r, y, sin(a) * r]
const vivo = (c, k) => new THREE.Color(c).multiplyScalar(k)

/** Los colores del nido: los del bicho alfa, con la carne de la boca y el marfil de los dientes. */
export const NIDO = {
  negro: '#1c1216', raya: '#ff4a1c', carne: '#6a1712', hondo: '#2a0908', marfil: '#f2e9d6', sarro: '#b09a78',
}

/** Un colmillo curvo en su encía: nace en el radio `r` y se vence hacia dentro. */
function colmillo(a, r, alto, grueso, c) {
  const medio = polar(a, r - alto * 0.14, alto * 0.55)
  return [
    bola(c.carne, ...polar(a, r + grueso * 0.35, grueso * 0.3), grueso * 1.7, grueso * 1.05, grueso * 1.7, 0, 1),
    tramo(polar(a, r, 0), polar(a, r - alto * 0.05, alto * 0.24), grueso * 1.12, grueso * 0.9, c.sarro, 5),
    tramo(polar(a, r - alto * 0.05, alto * 0.24), medio, grueso * 0.9, grueso * 0.58, c.marfil, 5),
    tramo(medio, polar(a, r - alto * 0.52, alto), grueso * 0.58, 0, c.marfil, 5),
  ]
}

/** Un anillo de carne a la altura `y`, con nudos y una fila de dientecillos hacia dentro. */
function anillo(r, y, grueso, n, color, c, diente = 0) {
  return varios(n, (i) => {
    const [a, b] = [(i / n) * PI * 2, ((i + 1) / n) * PI * 2]
    return [
      tramo(polar(a, r, y), polar(b, r, y), grueso, grueso, color, 5),
      bola(color, ...polar(a, r, y), grueso * 1.25, grueso * 1.1, grueso * 1.25),
      diente ? tramo(polar(a + PI / n, r - grueso * 0.5, y + grueso * 0.3),
        polar(a + PI / n, r - grueso - diente, y + grueso * 0.2 + diente * (i % 2 ? 0.55 : 0.25)), grueso * 0.42, 0, c.marfil, 4) : [],
    ]
  })
}

/**
 * Las fauces: dos corros de colmillos en su encía y la garganta, que baja en anillos cada vez más
 * oscuros. `R` es el radio de la boca.
 */
export const fauces = (R, c = NIDO) => une(
  varios(24, (i) => colmillo((i / 24) * PI * 2, R, R * (i % 2 ? 0.34 : 0.2), R * 0.052, c)),
  varios(15, (i) => colmillo((i / 15) * PI * 2 + 0.2, R * 0.8, R * (i % 2 ? 0.17 : 0.11), R * 0.036, c)),
  anillo(R * 1.02, R * 0.02, R * 0.06, 24, c.carne, c),
  anillo(R * 0.66, R * 0.015, R * 0.05, 18, c.carne, c, R * 0.09),
  anillo(R * 0.5, R * 0.01, R * 0.045, 14, c.hondo, c, R * 0.07),
  // Los pliegues de la garganta, de la encía hacia el fondo.
  varios(12, (i) => {
    const a = (i / 12) * PI * 2 + 0.13
    return tramo(polar(a, R * 0.98, R * 0.025), polar(a + 0.12, R * 0.42, R * 0.01), R * 0.035, R * 0.02, i % 2 ? c.hondo : c.carne, 4)
  }))

/**
 * Una pata de guadaña gigante clavada en `(bx, bz)`: sube hacia fuera y la hoja vuelve sobre la boca.
 * `a` es su ángulo visto desde el centro; `alto`, lo que levanta.
 */
export function guadana(bx, bz, a, alto, c = NIDO) {
  const en = (k, y) => [bx - cos(a) * alto * k, y, bz - sin(a) * alto * k]
  const [pie, rodilla, codo, punta] = [en(0, 0), en(-0.1, alto * 0.5), en(0.12, alto * 0.95), en(0.62, alto * 0.42)]
  const bajo = ([x, y, z], d = alto * 0.045) => [x, y - d, z]
  return [
    bola(c.negro, bx, alto * 0.03, bz, alto * 0.13, alto * 0.08, alto * 0.13, 0, 1),
    rayado(pie, rodilla, alto * 0.085, alto * 0.068, c, 0.3, 0.62, 6),
    bola(c.negro, ...rodilla, alto * 0.088, alto * 0.088, alto * 0.088, 0, 1),
    tramo(rodilla, codo, alto * 0.068, alto * 0.052, c.negro, 6),
    tramo(bajo(rodilla), bajo(entre(rodilla, codo, 0.85)), alto * 0.04, alto * 0.02, c.raya, 3),
    bola(c.negro, ...codo, alto * 0.066),
    // El espolón de la rodilla.
    tramo(rodilla, [rodilla[0] + cos(a) * alto * 0.2, rodilla[1] + alto * 0.16, rodilla[2] + sin(a) * alto * 0.2], alto * 0.04, 0, c.negro, 4),
    // La hoja, con el filo encendido y la sierra por debajo.
    tramo(codo, punta, alto * 0.055, 0, c.negro, 5, 0.6),
    tramo(bajo(codo, alto * 0.03), bajo(entre(codo, punta, 0.82), alto * 0.03), alto * 0.026, 0, c.raya, 3),
    dientes(bajo(entre(codo, punta, 0.08)), bajo(entre(codo, punta, 0.78)), [0, -alto * 0.075, 0], 7, alto * 0.016, c.raya),
    bola(luz, ...bajo(codo, -alto * 0.05), alto * 0.014),
  ]
}

/** Una de las garras que sujetan el núcleo: sube del fondo y se cierra sobre él. */
export function garra(a, c = NIDO) {
  const [pie, nudo, punta] = [polar(a, 4.3, 0), polar(a, 3.9, 1.8), polar(a, 2.3, 2.7)]
  return [
    rayado(pie, nudo, 0.44, 0.32, c, 0.3, 0.65, 6),
    bola(c.negro, ...nudo, 0.4),
    tramo(nudo, punta, 0.3, 0, c.negro, 5, 0.7),
    tramo(polar(a, 3.8, 1.55), polar(a, 2.6, 2.3), 0.13, 0, c.raya, 3),
    dientes(polar(a, 3.7, 1.6), polar(a, 2.7, 2.2), [0, -0.38, 0], 4, 0.08, c.raya),
  ].flat(Infinity)
}

/** La coraza sobre el núcleo: dos pisos de placas montadas, con púas en el borde, y la cresta. */
export const coraza = (c = NIDO) => {
  const placa = (a, r, y, ancho, alto, vence) => {
    const ojo = polar(a, r + 0.28, y + alto * 0.25)
    return [
      // Plana y vencida hacia el centro.
      new THREE.IcosahedronGeometry(1, 1).scale(0.34, alto, ancho).rotateZ(vence).rotateY(-a)
        .translate(...polar(a, r, y)),
      [-1, 1].map((s) => tramo(polar(a + s * 0.2, r + 0.1, y + alto * 0.55), polar(a + s * 0.27, r + 0.75, y + alto * 1.25), 0.17, 0, c.raya, 4)),
      tramo(polar(a, r + 0.36, y - alto * 0.5), polar(a, r + 0.12, y + alto * 0.85), 0.11, 0.05, c.raya, 3),
      bola(luz, ...ojo, 0.09),
    ]
  }
  const negras = []
  const resto = []
  const monta = (n, r, y, ancho, alto, vence, giro) => varios(n, (i) => {
    const [cuerpo, ...adornos] = placa((i / n) * PI * 2 + giro, r, y, ancho, alto, vence)
    negras.push(cuerpo)
    resto.push(adornos)
  })
  monta(9, 2.25, 1.15, 0.95, 1.35, 0.3, 0)
  monta(6, 1.45, 2.35, 0.8, 1.05, 0.6, 0.35)
  return une(
    negras.map((g, i) => tinteDe(g, i % 3 ? c.negro : '#2a1a20')),
    resto,
    bola(c.negro, 0, 3.15, 0, 1.25, 0.5, 1.25, 0, 1),
    varios(5, (i) => tramo(polar((i / 5) * PI * 2, 0.55, 3.3), polar((i / 5) * PI * 2, 0.95, 4.25), 0.16, 0, c.raya, 4)))
}

function tinteDe(g, color) {
  const plana = g.index ? g.toNonIndexed() : g
  plana.deleteAttribute('uv')
  const k = new THREE.Color(color)
  const a = new Float32Array(plana.attributes.position.count * 3)
  for (let i = 0; i < a.length; i += 3) k.toArray(a, i)
  plana.setAttribute('color', new THREE.BufferAttribute(a, 3))
  plana.computeVertexNormals()
  return plana
}

/**
 * Una raíz de quitina que sale de la boca por el suelo, a tramos con nudos, y se afila. Lleva pústulas
 * de luz. `R` da números entre 0 y 1.
 */
export function raiz(a, r0, largo, R, c = NIDO) {
  const piezas = []
  let [ang, r] = [a, r0]
  let antes = polar(ang, r, 0.1)
  const n = 6
  for (let i = 1; i <= n; i++) {
    const g = 0.5 * (1 - i / (n + 1)) + 0.06
    ang += (R() - 0.5) * 0.28
    r += largo / n
    const ahora = polar(ang, r, g * 0.45)
    piezas.push(tramo(antes, ahora, g + 0.07, g, c.negro, 5), bola(c.negro, ...antes, (g + 0.07) * 1.25))
    if (i % 2) piezas.push(bola(vivo(c.raya, 2.6), ahora[0] + (R() - 0.5) * 0.9, 0.16, ahora[2] + (R() - 0.5) * 0.9, 0.2, 0.15, 0.2, 0, 1))
    // Una raicilla a un lado.
    if (i === 2 || i === 4) {
      const lado = i === 2 ? 1 : -1
      piezas.push(tramo(ahora, polar(ang + lado * 0.16, r + largo * 0.22, 0.05), g * 0.7, 0.03, c.negro, 4))
    }
    antes = ahora
  }
  return piezas
}

/** Un huevo con su casquete encendido. */
export const huevo = (x, z, r, color, c = NIDO) => [
  bola(color, x, r * 0.95, z, r * 0.85, r * 1.25, r * 0.85, 0, 1),
  bola(c.negro, x, r * 0.12, z, r * 1.05, r * 0.22, r * 1.05),
  bola(vivo(c.raya, 1.6), x, r * 2.02, z, r * 0.3, r * 0.2, r * 0.3),
]

/**
 * El nido entero para el mapa, donde se ve muy pequeño: las mismas piezas, pero pocas y gruesas, que
 * el detalle fino a ese tamaño es ruido. Radio ~7,6.
 */
export function nidoEntero(R = Math.random, c = NIDO) {
  const r = 7.6
  return une(
    // El pozo y su encía.
    tramo([0, -0.3, 0], [0, 0.7, 0], r * 1.14, r * 1.04, c.hondo, 20),
    tinteDe(new THREE.CircleGeometry(r * 1.04, 20).rotateX(-PI / 2).translate(0, 0.72, 0), c.hondo),
    tinteDe(new THREE.CircleGeometry(r * 0.78, 18).rotateX(-PI / 2).translate(0, 0.8, 0), '#0c0506'),
    anillo(r * 1.04, 0.35, r * 0.11, 12, c.carne, c),
    varios(12, (i) => colmillo((i / 12) * PI * 2, r, r * (i % 2 ? 0.62 : 0.4), r * 0.1, c)),
    varios(5, (i) => garra((i / 5) * PI * 2 + 0.3, c).map((g) => g.scale(1.25, 1.35, 1.25))),
    varios(5, (i) => {
      const a = (i / 5) * PI * 2 + 0.55
      return guadana(cos(a) * (r + 3.2), sin(a) * (r + 3.2), a, i % 2 ? 13 : 10.5, c)
    }),
    varios(5, (i) => raiz((i / 5) * PI * 2 - 0.1, r + 0.8, 7, R, c).map((g) => g.scale(1, 1.6, 1))),
    varios(6, (i) => {
      const a = (i / 6) * PI * 2 + 1.1
      return huevo(cos(a) * (r + 4.2), sin(a) * (r + 4.2), 1.05, ['#7a2a1a', '#5a1c14'][i % 2], c)
    }))
}
