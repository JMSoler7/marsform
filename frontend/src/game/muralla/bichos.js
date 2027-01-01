/**
 * Los tres bichos de «La muralla»: el menudo y el gordo son guerreros (cabeza en huso, mandíbula
 * dentada, brazos plegados por encima y patas de guadaña) y el gigante, un tanque de la misma
 * familia. Miran a +x. Con ochenta vivos a la vez, cada uno va con las piezas justas: los ojos van
 * fundidos con el cuerpo.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BICHOS } from './colores'
import { brillo, ico, M, malla, pon, tinta } from './modelos'

const { PI, sin, cos, max, min, abs } = Math
const Y = new THREE.Vector3(0, 1, 0)

/** Un tramo de `p` a `q`, de grueso `a` a grueso `b`, sin tapas; `plano` lo afila. */
export function tramo(p, q, a, b, color, n = 5, plano = 1) {
  const P = new THREE.Vector3(...p)
  const d = new THREE.Vector3(...q).sub(P)
  const largo = d.length()
  const g = new THREE.CylinderGeometry(b, a, largo, n, 1, true).scale(plano, 1, 1)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()))
  g.translate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2)
  return tinta(g, color)
}
export const bola = (color, x, y, z, sx, sy = sx, sz = sx, rz = 0, detalle = 0) => (
  tinta(pon(ico(1, detalle), x, y, z, sx, sy, sz, 0, 0, rz), color))
const une = (...g) => mergeGeometries(g.flat(Infinity))
const lados = (f) => [-1, 1].map(f)
export const entre = (p, q, u) => p.map((v, i) => v + (q[i] - v) * u)

/** Un tramo a franjas: de `desde` a `hasta`, del color de la raya. */
export const rayado = (p, q, a, b, c, desde = 0.4, hasta = 0.62, n = 5) => [[0, desde], [desde, hasta], [hasta, 1]]
  .map(([u, v], i) => tramo(entre(p, q, u), entre(p, q, v), a + (b - a) * u, a + (b - a) * v,
    i === 1 ? c.raya : c.negro, n))
/** Una fila de `n` dientes de `p` a `q`, uno largo y uno corto, que apuntan hacia `d`. */
export const dientes = (p, q, d, n, r, color) => Array.from({ length: n }, (_, i) => {
  const o = entre(p, q, i / (n - 1))
  return tramo(o, o.map((v, j) => v + d[j] * (i % 2 ? 0.65 : 1)), r, 0, color, 3)
})
const vivo = (c, k) => new THREE.Color(c).multiplyScalar(k)
// Más que blanco: brilla con el resplandor de la escena sin ser una pieza aparte.
export const luz = new THREE.Color('#ffb02a').multiplyScalar(9)

/** Las patas de los dos lados: `xs`, dónde nacen; `abre`, lo que se abren las de los extremos. */
const patas = (xs, y, z, g, abre) => xs.flatMap((x, f) => lados((s) => (
  { g, s, f, x, y, z: z * s, abre: (1 - (2 * f) / (xs.length - 1)) * abre })))

function guerrero(c, { cresta, puas, brazo }) {
  const punta = [-2.15 * cresta, 2.5 + 0.85 * cresta, 0]
  const cuerpo = [
    bola(c.negro, -0.15, 1.3, 0, 0.55, 0.42, 0.45),
    tramo([-0.35, 1.35, 0], [-1.05, 0.75, 0], 0.32, 0, c.negro),
    rayado([-0.1, 1.3, 0], [0.15, 2.25, 0], 0.36, 0.44, c, 0.25, 0.7),
    // La cabeza: por arriba negra; por debajo, la raya.
    tramo([0.15, 2.45, 0], punta, 0.58, 0, c.negro, 6),
    tramo([0.1, 2.27, 0], entre([0.1, 2.27, 0], punta, 0.72), 0.5, 0, c.raya),
    tramo([0.05, 2.45, 0], [2, 2.4, 0], 0.58, 0.27, c.negro, 6),
    tramo([0.15, 2.28, 0], [1.85, 2.25, 0], 0.5, 0.22, c.raya),
    tramo([1.95, 2.43, 0], [2.6, 2.15, 0], 0.28, 0.16, c.negro),
    tramo([2.54, 2.22, 0], [2.68, 1.5, 0], 0.18, 0, c.negro),
    dientes([1.3, 2.75, 0], [-1.05 * cresta, 2.95 + 0.35 * cresta, 0], [-0.16, 0.24, 0], 5, 0.08, c.negro),
    lados((s) => [
      dientes([0.55, 2.18, 0.4 * s], [2.25, 2.14, 0.17 * s], [0.05, -0.38, 0], 7, 0.085, c.raya),
      dientes([-0.15, 2.35, 0.48 * s], [-1.15 * cresta, 2.4 + 0.45 * cresta, 0.24 * s], [-0.12, -0.32, 0.1 * s], 5, 0.09, c.raya),
      // Las llamas de los costados: es lo que se ve desde arriba.
      [0, 1, 2].map((i) => tramo([1.25 - i * 0.62, i === 2 ? 2.52 : 2.42, (0.36 + i * 0.07) * s],
        [1 - i * 0.7, 2.86 + i * 0.07, 0.16 * s], 0.15, 0.02, c.raya, 3)),
      Array.from({ length: puas }, (_, i) => tramo([-0.1 - i * 0.45, 2.75 + i * 0.12, 0.35 * s],
        [-0.85 - i * 0.6, 3.35 + i * 0.12, (1 - i * 0.18) * s], 0.13, 0, c.raya, 4)),
      bola(luz, 0.78, 2.5, 0.58 * s, 0.07),
    ]),
  ]
  // Muslo caído, fémur que sube y guadaña curva hasta el suelo.
  const pata = une(
    tramo([0, 0, 0], [0, -0.4, 0.5], 0.17, 0.15, c.negro, 4),
    rayado([0, -0.4, 0.5], [0, 0.42, 1.4], 0.17, 0.25, c, 0.3, 0.6),
    bola(c.negro, 0, 0.42, 1.42, 0.23),
    tramo([0, 0.42, 1.42], [0, -0.35, 2.08], 0.21, 0.18, c.negro, 4, 0.8),
    tramo([0, 0.2, 1.42], [0, -0.42, 1.9], 0.15, 0.07, c.raya, 3),
    tramo([0, -0.33, 2.07], [0, -1.3, 2.3], 0.18, 0, c.negro, 4, 0.8))
  const garra = (s) => {
    const codo = [-0.15, 0.62, 0.42 * s]
    const muneca = [0.85 * brazo, 0.98, 0.5 * s]
    const filo = [1.65 * brazo, 0.95, 0.46 * s]
    const bajo = ([x, y, z]) => [x, y - 0.12, z]
    return une(
      tramo([0, 0, 0], codo, 0.14, 0.15, c.negro, 4),
      rayado(codo, muneca, 0.15, 0.13, c, 0.35, 0.65, 4),
      bola(c.negro, ...muneca, 0.18),
      tramo(muneca, filo, 0.17, 0.15, c.negro, 4),
      tramo(bajo(muneca), bajo(filo), 0.12, 0.08, c.raya, 3),
      tramo(filo, [2.45 * brazo, 0.35, 0.36 * s], 0.15, 0, c.negro, 4))
  }
  return {
    cuerpo: une(cuerpo).scale(1, 1, 1.2),
    patas: patas([0.15, -0.4], 1.3, 0.25, pata, 0.72),
    garras: lados((s) => ({ g: garra(s), s, x: -0.25, y: 2.65, z: 0.38 * s })),
    boca: {
      x: 0.3, y: 1.72, z: 0,
      g: une(
        tramo([-0.15, 0.05, 0], [1.3, -0.5, 0], 0.36, 0.19, c.negro),
        tramo([0, 0.14, 0], [1.2, -0.35, 0], 0.3, 0.13, c.raya),
        tramo([1.25, -0.48, 0], [1.8, -0.1, 0], 0.19, 0, c.negro, 4),
        lados((s) => dientes([0.3, 0.08, 0.24 * s], [1.3, -0.3, 0.12 * s], [0.06, 0.34, 0], 5, 0.075, c.raya))),
    },
  }
}

/**
 * El gigante: un ariete acorazado. Lomo jorobado de placas solapadas con una cresta de espinas,
 * grietas encendidas entre ellas, testuz con cuernos y gorguera, dos mazas por delante (con las
 * que pisa), seis patas como columnas y una cola con aguijón.
 */
function tanque(c) {
  const claro = '#4b4552'
  const hueso = '#b9a98f'
  const brasa = vivo(c.raya, 2.6)
  const cuerpo = [
    // El vientre, por debajo de las placas, y las brasas que se le ven por los costados.
    bola(c.negro, -0.45, 1.05, 0, 1.75, 0.6, 0.95, 0, 1),
    bola(brasa, -0.35, 1.32, 0, 1.5, 0.42, 1.06, 0, 1),
  ]
  // Cinco placas, de la cola a la cruz: [x, alto del lomo, ancho].
  const placas = [[-1.85, 1.35, 0.72], [-1.3, 1.78, 1], [-0.65, 2.12, 1.2], [0.05, 2.25, 1.28], [0.72, 1.98, 1.1]]
  placas.forEach(([x, h, w], i) => {
    cuerpo.push(
      // La placa y, encima, su canto claro: así se ve dónde acaba una y empieza la otra.
      bola(c.negro, x, h * 0.62, 0, 0.56, h * 0.42, w, 0.28, 1),
      bola(claro, x + 0.14, h * 0.66, 0, 0.36, h * 0.42, w * 0.93, 0.28, 1),
      // La cresta: una espina grande en medio, con la punta de hueso.
      tramo([x + 0.1, h * 0.98, 0], [x - 0.3, h + 0.42 + i * 0.07, 0], 0.24, 0.1, c.negro, 5, 0.6),
      tramo([x - 0.3, h + 0.42 + i * 0.07, 0], [x - 0.62, h + 0.78 + i * 0.09, 0], 0.1, 0, hueso, 5, 0.6),
      lados((s) => [
        // Dos espinas por lado, hacia atrás, y el colmillo del borde.
        tramo([x + 0.08, h * 0.9, w * 0.5 * s], [x - 0.45, h * 0.9 + 0.5, w * 0.78 * s], 0.17, 0, c.raya, 4),
        tramo([x + 0.05, h * 0.66, w * 0.86 * s], [x - 0.5, h * 0.62 + 0.2, (w + 0.5) * s], 0.17, 0, c.negro, 4),
        tramo([x + 0.12, h * 0.4, w * 0.9 * s], [x - 0.08, h * 0.16, (w + 0.16) * s], 0.15, 0, hueso, 4),
      ]))
  })
  cuerpo.push(
    // La cola, en tres nudos, y el aguijón.
    tramo([-2, 1.05, 0], [-2.75, 1.2, 0], 0.46, 0.3, c.negro, 6),
    bola(claro, -2.75, 1.22, 0, 0.32, 0.3, 0.34),
    tramo([-2.75, 1.2, 0], [-3.3, 1.72, 0], 0.27, 0.17, c.negro, 6),
    bola(brasa, -3.3, 1.74, 0, 0.2),
    tramo([-3.3, 1.72, 0], [-3.2, 2.5, 0], 0.17, 0, hueso, 5),
    lados((s) => tramo([-2.75, 1.2, 0.2 * s], [-3.15, 1.3, 0.72 * s], 0.13, 0, c.raya, 4)),
    // El cuello y la testuz, que embiste baja.
    tramo([0.9, 1.15, 0], [1.6, 1, 0], 0.72, 0.56, c.negro, 7),
    bola(c.negro, 1.72, 1.02, 0, 0.6, 0.5, 0.64, -0.15, 1),
    bola(claro, 1.8, 1.24, 0, 0.5, 0.3, 0.5, -0.2, 1),
    tramo([2, 1.16, 0], [2.62, 0.82, 0], 0.4, 0.2, c.negro, 6),
    tramo([2.56, 0.86, 0], [2.72, 0.42, 0], 0.17, 0, hueso, 4),
    // El cuerno del morro.
    tramo([2.25, 1.15, 0], [2.6, 1.85, 0], 0.18, 0, hueso, 5),
    lados((s) => [
      // La gorguera: un abanico de puntas detrás de la cabeza.
      [0.25, 0.75, 1.25].map((a, i) => tramo([1.35, 1.25 + cos(a) * 0.35, sin(a) * 0.5 * s],
        [0.95 - i * 0.05, 1.35 + cos(a) * 1.15, sin(a) * 1.3 * s], 0.24, 0, i % 2 ? c.raya : claro, 4, 0.5)),
      // Los cuernos: salen de lado y se curvan hacia delante.
      tramo([1.65, 1.3, 0.42 * s], [1.75, 1.72, 0.98 * s], 0.22, 0.17, c.negro, 6),
      tramo([1.75, 1.72, 0.98 * s], [2.35, 1.95, 1.08 * s], 0.17, 0.1, hueso, 6),
      tramo([2.35, 1.95, 1.08 * s], [2.95, 1.75, 0.86 * s], 0.1, 0, hueso, 6),
      // Tres ojos por lado.
      bola(luz, 2.08, 1.24, 0.37 * s, 0.1),
      bola(luz, 1.9, 1.1, 0.52 * s, 0.07),
      bola(luz, 2.26, 1.1, 0.3 * s, 0.06),
      dientes([1.9, 0.82, 0.42 * s], [2.52, 0.74, 0.17 * s], [0.04, -0.3, 0], 5, 0.085, hueso),
    ]))
  // La pata: muslo acorazado que sube, rodilla con púa y una caña que baja como una columna.
  const pata = une(
    tramo([0, 0, 0], [0, 0.5, 0.72], 0.3, 0.36, c.negro, 6),
    bola(claro, 0, 0.42, 0.62, 0.3, 0.26, 0.4, 0),
    bola(c.negro, 0, 0.52, 0.84, 0.34),
    tramo([0, 0.6, 0.9], [-0.1, 1.05, 1.28], 0.15, 0, hueso, 4),
    tramo([0, 0.46, 0.9], [0, -0.35, 1.24], 0.3, 0.22, c.negro, 6),
    tramo([0.06, 0.3, 1.1], [0.05, -0.28, 1.34], 0.13, 0.09, brasa, 4),
    bola(c.negro, 0, -0.38, 1.25, 0.25),
    // La pezuña, en tres garras.
    [-0.55, 0, 0.55].map((a) => tramo([0, -0.4, 1.26], [sin(a) * 0.42, -0.98, 1.3 + cos(a) * 0.3], 0.16, 0, hueso, 4)))
  // La maza: un brazo corto y grueso que acaba en un puño de placas con púas.
  const maza = (s) => une(
    tramo([0, 0, 0], [0.45, 0.28, 0.4 * s], 0.3, 0.3, c.negro, 6),
    bola(claro, 0.45, 0.3, 0.42 * s, 0.34),
    tramo([0.45, 0.28, 0.42 * s], [1.15, -0.32, 0.5 * s], 0.28, 0.36, c.negro, 6),
    tramo([0.6, 0.26, 0.44 * s], [1.1, -0.12, 0.52 * s], 0.16, 0.14, brasa, 4),
    bola(c.negro, 1.3, -0.5, 0.5 * s, 0.5, 0.46, 0.46, 0, 1),
    bola(claro, 1.38, -0.38, 0.5 * s, 0.4, 0.34, 0.4, 0, 1),
    [-0.7, 0, 0.7].map((a) => tramo([1.55, -0.5 + cos(a) * 0.1, (0.5 + sin(a) * 0.34) * s],
      [2.05, -0.62, (0.5 + sin(a) * 0.5) * s], 0.15, 0, hueso, 4)),
    tramo([1.25, -0.1, 0.5 * s], [1.05, 0.38, 0.62 * s], 0.15, 0, c.raya, 4))
  return {
    cuerpo: une(cuerpo),
    // El fuego de la boca, que se enciende antes de pisar.
    fuego: pon(ico(0.26, 1), 2.05, 0.66, 0, 1.2, 0.7, 1.1),
    patas: patas([0.6, -0.45, -1.4], 1, 0.72, pata, 0.55),
    garras: lados((s) => ({ g: maza(s), s, x: 1, y: 1.05, z: 0.72 * s })),
    boca: {
      x: 1.6, y: 0.58, z: 0,
      g: une(
        tramo([0, 0, 0], [0.9, -0.1, 0], 0.4, 0.2, c.negro, 6),
        lados((s) => [
          tramo([0.75, -0.06, 0.16 * s], [1.15, 0.3, 0.3 * s], 0.14, 0, hueso, 4),
          dientes([0.25, 0.14, 0.27 * s], [0.8, 0.04, 0.13 * s], [0.03, 0.24, 0], 4, 0.075, hueso),
        ])),
    },
  }
}

/**
 * Para que se lean de noche y con polvo: un reborde de luz en los cantos (`color` y `fuerza`; `base`
 * es lo que se aclara el cuerpo entero) y menos niebla que el resto (`niebla`, de 0 a 1).
 */
function resalta(m, { color, fuerza, base, niebla }) {
  const u = {
    reborde: { value: new THREE.Color(color).multiplyScalar(fuerza) },
    rebordeBase: { value: base },
    nieblaBicho: { value: niebla },
  }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.fragmentShader = `uniform vec3 reborde;
uniform float rebordeBase;
uniform float nieblaBicho;
${s.fragmentShader}`
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  float canto = 1.0 - abs(dot(normal, normalize(vViewPosition)));
  totalEmissiveRadiance += reborde * (rebordeBase + canto * canto);`)
      .replace('#include <fog_fragment>',
        'gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, '
        + 'nieblaBicho * smoothstep(fogNear, fogFar, vFogDepth));')
  }
  return m
}

/** Qué molde lleva cada casta de las plagas; los tres primeros van por talla. */
export const MOLDE = { alado: 3, reventon: 4, escupidor: 5 }

/**
 * Las piezas y los materiales que comparten todos los bichos de la partida. `luz`, cuánto hay que
 * resaltarlos (`luz.js`); de día, nada.
 */
export function moldesDeBicho(luz) {
  const con = (m) => (luz ? resalta(m, luz) : m)
  return {
    moldes: [
      guerrero(BICHOS.menudo, { cresta: 0.85, puas: 0, brazo: 0.95 }),
      guerrero(BICHOS.alfa, { cresta: 1.25, puas: 3, brazo: 1.15 }),
      tanque(BICHOS.tanque),
      // Las castas de las plagas, en el orden de `MOLDE`.
      {
        ...guerrero({ negro: '#3d5f7a', raya: vivo('#49d8ff', 2.6) }, { cresta: 0.6, puas: 0, brazo: 0.8 }),
        alas: lados((s) => ({
          s, x: -0.2, y: 2.6, z: 0.3 * s,
          g: une(tinta(pon(ico(1, 0), -0.4, 0, 2.1 * s, 1.1, 0.05, 2.1), vivo('#8fe8ff', 1.5)),
            tramo([0, 0, 0], [-0.2, 0.05, 4 * s], 0.1, 0.02, '#1d2a36', 3)),
        })),
      },
      {
        ...guerrero({ negro: '#3f4a16', raya: vivo('#b8f02a', 2) }, { cresta: 1, puas: 0, brazo: 0.9 }),
        fuego: pon(ico(1, 1), -1.25, 2.15, 0, 1.45, 1.25, 1.45), fuegoColor: '#a4dc22', saco: true,
      },
      {
        ...guerrero({ negro: '#5a2a8c', raya: vivo('#d070ff', 2.6) }, { cresta: 1.6, puas: 4, brazo: 0.7 }),
        fuego: pon(ico(0.4, 1), 2.3, 2.1, 0), fuegoColor: '#d6ff3a',
      },
    ],
    normal: con(M('#fff', { vertexColors: true, roughness: 0.3 })),
    hielo: new THREE.MeshStandardMaterial({
      color: '#a8e6ff', emissive: '#2d8fc4', emissiveIntensity: 0.5, roughness: 0.12, metalness: 0.1,
      flatShading: true,
    }),
    herido: con(M('#fff', { vertexColors: true, emissive: '#ff5a2a', emissiveIntensity: 0.7 })),
    // Dormido: apagado, para que no se confunda con uno despierto que se ha quedado parado.
    dormido: con(M('#6c6876', { vertexColors: true, roughness: 0.65 })),
  }
}

export function cuerpoBicho(k, tamano, mat) {
  const molde = mat.moldes[k]
  const g = new THREE.Group()
  const t = new THREE.Group()
  g.add(t)
  const mallas = [malla(t, molde.cuerpo, mat.normal)]
  // Solo el gigante da sombra con todo: con la horda encima, las patas y los brazos son cientos.
  const pieza = (p) => {
    const o = malla(t, p.g, mat.normal, k === 2)
    o.position.set(p.x, p.y, p.z)
    mallas.push(o)
    return { ...p, o }
  }
  const v = {
    g, t, k, mallas, mat: mat.normal, golpe: 0, cargaba: false,
    patas: molde.patas.map(pieza), garras: molde.garras.map(pieza), boca: pieza(molde.boca),
    // Con material propio: cada gigante enciende el suyo.
    // El saco del reventón, además, coge la luz: si no, es un disco.
    fuego: molde.fuego && malla(t, molde.fuego, molde.saco
      ? new THREE.MeshStandardMaterial({ color: molde.fuegoColor, emissive: molde.fuegoColor, flatShading: true, roughness: 0.35 })
      : brillo(molde.fuegoColor ?? '#ff6a1a', 1), false),
    alas: (molde.alas ?? []).map(pieza),
  }
  g.scale.setScalar(tamano)
  return v
}

/** Uno parado del todo: la postura de base de los dormidos. */
export const QUIETO = { run: false, stun: 1, wind: 0, bite: 0.8, ph: 0, sp: 1 }

/** El material de todas las piezas: normal, herido, hielo o dormido. */
export function visteBicho(v, m, mat) {
  if (v.mat === m) return
  v.mat = m
  for (const o of v.mallas) o.material = m
  if (v.fuego) v.fuego.visible = m !== mat.hielo && m !== mat.dormido
}

// Dormido: cuánto baja el cuerpo, cuánto recoge las patas y cuánto agacha el morro, por talla.
const SUENO = [[0.8, 0.34, 0.2], [0.8, 0.34, 0.2], [0.5, 0.22, 0.1]]

/**
 * La postura de dormido, sobre la que deja `animaBicho`: echado en el suelo, con las patas
 * recogidas, las garras bajas y el morro caído, y respirando despacio. `u`, cuánto de dormido:
 * 1 del todo; al despertar baja a 0 y el bicho se levanta.
 */
export function duermeBicho(v, b, t, u = 1) {
  const [baja, recoge, morro] = SUENO[min(v.k, 2)] ?? SUENO[0]
  u = min(1, u)
  const f = u * u * (3 - 2 * u)
  v.t.position.y -= (baja - sin(t * 1.4 + b.ph) * 0.05) * f
  v.t.rotation.z -= morro * f
  for (const p of v.patas) p.o.rotation.x -= recoge * f
  for (const p of v.garras) p.o.rotation.z -= 0.55 * f
  v.boca.o.rotation.z += 0.2 * f
}

/** Mueve el bicho `b` de la partida, en el instante `t`. Congelado, se queda como estaba. */
export function animaBicho(v, b, t, dt) {
  const grande = v.k === 2
  const corre = b.run ? 1 : 0
  // El golpe: coge impulso y suelta. El menudo y el gordo, con cada mordisco; el gigante, al pisar.
  let carga = 0
  let suelta = 0
  if (grande) {
    // En la muralla la levantada es más larga (`b.levanta`): se alza enseguida y aguanta arriba.
    if (b.wind > 0) carga = b.levanta ? min(1, (b.levanta - b.wind) / 0.5) : min(1, 1.05 - b.wind)
    // Si le cortan el pisotón, no da el golpe.
    else if (v.cargaba && !(b.tambaleo > 0)) v.golpe = 0.35
    v.cargaba = b.wind > 0
    v.golpe = max(0, v.golpe - dt)
    suelta = sin((v.golpe / 0.35) * PI)
  } else if (!b.run && b.stun <= 0) {
    const u = min(1, max(0, 1 - b.bite / 0.8))
    if (u < 0.3) suelta = sin((u / 0.3) * PI)
    else carga = (u - 0.3) / 0.7
  }
  v.t.position.set(suelta * 0.5 - carga * 0.2, corre * abs(sin(t * 12 * b.sp + b.ph)) * 0.12, 0)
  v.t.rotation.set(0, 0, carga * (grande ? 0.5 : 0.24) - suelta * 0.16)
  // Tambaleándose: se escora de lado a lado, hundido y con el morro abajo.
  if (b.tambaleo > 0) {
    v.t.position.set(sin(t * 5) * 0.22, -0.18, cos(t * 7) * 0.18)
    v.t.rotation.set(sin(t * 8) * 0.3, sin(t * 5) * 0.14, -0.16)
  }
  for (const p of v.patas) {
    const f = b.ph + ((p.f % 2 ^ (p.s > 0)) ? PI : 0)
    p.o.position.set(p.x, p.y, p.z)
    // Las patas se le abren al tambalearse.
    p.o.rotation.set(-max(0, cos(f)) * (corre ? 0.4 : 0.03) + (b.tambaleo > 0 ? 0.16 : 0),
      (p.s < 0 ? PI : 0) + p.abre * p.s
      + sin(f) * (corre ? 0.42 : 0.04), 0)
  }
  for (const p of v.garras) {
    // Las mazas del gigante se balancean al andar y se alzan más que una garra antes del golpe.
    p.o.rotation.set(0, -p.s * suelta * 0.3, grande
      ? sin(b.ph + p.s) * (corre ? 0.16 : 0.03) + carga * 1.1 - suelta * 0.35
      : sin(b.ph * 0.5 + p.s) * 0.12 + carga * 0.75 - suelta * 0.8)
  }
  v.boca.o.rotation.z = -0.12 - abs(sin(b.ph * 0.3)) * 0.12 - carga * 0.5 + suelta * 0.2
  if (v.fuego) v.fuego.material.emissiveIntensity = 1 + carga * 6 + suelta * 3
  for (const p of v.alas) p.o.rotation.x = -p.s * (0.25 + sin(t * 34 + b.ph) * 0.6)
}
