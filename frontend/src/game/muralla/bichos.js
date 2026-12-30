/**
 * Los bichos de «La muralla»: el menudo y el gordo son guerreros (cabeza en huso, mandíbula
 * dentada, brazos plegados por encima y patas de guadaña) y el gigante, un tanque de la misma
 * familia. Las tres castas de las plagas son el mismo guerrero de otro color y con lo suyo: el
 * alado, dos alas y su sombra; el reventón, un saco a la espalda; el escupidor, la cola en alto con
 * el veneno y la boca que se enciende. Miran a +x. Con ochenta vivos a la vez, cada uno va con las piezas justas: los ojos van
 * fundidos con el cuerpo.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BICHOS } from './colores'
import { brillo, ico, M, malla, pon, tinta } from './modelos'

const { PI, sin, cos, max, min, abs } = Math
const Y = new THREE.Vector3(0, 1, 0)

/** Un tramo de `p` a `q`, de grueso `a` a grueso `b`, sin tapas; `plano` lo afila. */
function tramo(p, q, a, b, color, n = 5, plano = 1) {
  const P = new THREE.Vector3(...p)
  const d = new THREE.Vector3(...q).sub(P)
  const largo = d.length()
  const g = new THREE.CylinderGeometry(b, a, largo, n, 1, true).scale(plano, 1, 1)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()))
  g.translate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2)
  return tinta(g, color)
}
const bola = (color, x, y, z, sx, sy = sx, sz = sx, rz = 0, detalle = 0) => (
  tinta(pon(ico(1, detalle), x, y, z, sx, sy, sz, 0, 0, rz), color))
const une = (...g) => mergeGeometries(g.flat(Infinity))
const lados = (f) => [-1, 1].map(f)
const entre = (p, q, u) => p.map((v, i) => v + (q[i] - v) * u)

/** Un tramo a franjas: de `desde` a `hasta`, del color de la raya. */
const rayado = (p, q, a, b, c, desde = 0.4, hasta = 0.62, n = 5) => [[0, desde], [desde, hasta], [hasta, 1]]
  .map(([u, v], i) => tramo(entre(p, q, u), entre(p, q, v), a + (b - a) * u, a + (b - a) * v,
    i === 1 ? c.raya : c.negro, n))
/** Una fila de `n` dientes de `p` a `q`, uno largo y uno corto, que apuntan hacia `d`. */
const dientes = (p, q, d, n, r, color) => Array.from({ length: n }, (_, i) => {
  const o = entre(p, q, i / (n - 1))
  return tramo(o, o.map((v, j) => v + d[j] * (i % 2 ? 0.65 : 1)), r, 0, color, 3)
})
// Más que blanco: brilla con el resplandor de la escena sin ser una pieza aparte.
const luz = new THREE.Color('#ffb02a').multiplyScalar(9)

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

/** Un ala: una lámina en punta hacia el lado `s`, con sus dos nervios. */
function ala(s) {
  const g = new THREE.BufferGeometry()
  const p = [[0.45, 0, 0], [0.15, 0.25, 2.5 * s], [-0.85, 0.15, 2.9 * s], [-1.45, 0, 1.5 * s], [-0.6, 0, 0]]
  g.setAttribute('position', new THREE.Float32BufferAttribute(
    [1, 2, 3].flatMap((i) => [...p[0], ...p[i], ...p[i + 1]]), 3))
  g.computeVertexNormals()
  return g
}

/**
 * El material propio de una casta de plaga: brilla un poco de su color, para que se distinga también
 * de noche y con polvo.
 */
const propio = (color) => M('#fff', {
  vertexColors: true, roughness: 0.3, emissive: color, emissiveIntensity: 0.28,
})

function alado() {
  const c = BICHOS.alado
  return {
    ...guerrero(c, { cresta: 0.85, puas: 0, brazo: 0.95 }),
    alas: [-1, 1].map((s) => ({ g: ala(s), s, x: 0.2, y: 2.75, z: 0.35 * s })),
    matAla: new THREE.MeshBasicMaterial({
      color: '#a6e4ff', transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false,
      toneMapped: false,
    }),
    sombra: {
      g: new THREE.CircleGeometry(1.7, 16).rotateX(-PI / 2),
      m: new THREE.MeshBasicMaterial({
        color: '#0b0610', transparent: true, opacity: 0.45, depthWrite: false,
      }),
    },
  }
}

function reventon() {
  const c = BICHOS.reventon
  return {
    ...guerrero(c, { cresta: 0.8, puas: 0, brazo: 0.9 }),
    saco: {
      x: -1.25, y: 2.35, z: 0,
      g: une(
        bola(new THREE.Color('#9dff3c'), 0, 0, 0, 1.25, 1.1, 1.2, 0.2, 1),
        [[0.3, 0.9, 0.5], [-0.8, 0.6, -0.3], [-0.2, 0.95, -0.6], [-1, 0.1, 0.55]]
          .map(([x, y, z]) => bola(new THREE.Color('#f2ff9a'), x, y, z, 0.27))),
      // Tranquilo y a punto de estallar.
      m: M('#fff', { vertexColors: true, roughness: 0.4, emissive: '#3fae12', emissiveIntensity: 0.55 }),
      ya: M('#fff', { vertexColors: true, emissive: '#e8ff70', emissiveIntensity: 2.6 }),
    },
  }
}

function escupidor() {
  const c = BICHOS.escupidor
  const base = guerrero(c, { cresta: 1, puas: 2, brazo: 0.8 })
  const veneno = new THREE.Color('#e58cff')
  return {
    ...base,
    // La cola en alto con la bolsa de veneno: es lo que lo distingue desde arriba.
    cuerpo: mergeGeometries([base.cuerpo, une(
      tramo([-0.5, 1.6, 0], [-1.7, 2.9, 0], 0.42, 0.34, c.negro),
      tramo([-1.7, 2.9, 0], [-0.9, 4, 0], 0.34, 0.2, c.raya),
      bola(veneno, -0.8, 4.05, 0, 0.62, 0.55, 0.55, 0, 1),
      tramo([-0.4, 4.05, 0], [0.4, 3.7, 0], 0.18, 0, veneno))]),
    fuego: pon(ico(0.42, 1), 2.55, 1.75, 0),
    colorFuego: '#d24cff',
  }
}

function tanque(c) {
  const cuerpo = [bola(c.negro, -0.4, 0.95, 0, 1.6, 0.5, 1, 0, 1)]
  // Las placas, montadas de atrás adelante, con una fila de púas en cada borde.
  for (let i = 4; i >= 0; i--) {
    const x = 0.55 - i * 0.52
    const r = 1.22 - abs(i - 1.2) * 0.15
    cuerpo.push(bola(c.negro, x, 1.05 + r * 0.12, 0, 0.62, r * 0.92, r * 1.08, 0.3, 1))
    cuerpo.push(lados((s) => [0.35, 0.95].map((a) => tramo(
      [x + 0.25, 1.15 + cos(a) * r * 0.86, sin(a) * r * s],
      [x - 0.4, 1.2 + cos(a) * (r + 0.32), sin(a) * (r + 0.3) * s], 0.2, 0, c.raya, 4))))
  }
  cuerpo.push(
    bola(c.negro, 1.3, 0.98, 0, 0.6, 0.5, 0.66, 0, 1),
    tramo([1.35, 1.2, 0], [2.35, 1.12, 0], 0.46, 0.14, c.negro, 6),
    tramo([1.3, 1.36, 0], [2.2, 1.24, 0], 0.32, 0.06, c.raya),
    tramo([2.3, 1.16, 0], [2.5, 0.72, 0], 0.15, 0, c.negro),
    lados((s) => [
      dientes([1.6, 1, 0.38 * s], [2.2, 0.98, 0.16 * s], [0.04, -0.26, 0], 3, 0.08, c.raya),
      bola(luz, 1.68, 1.3, 0.4 * s, 0.08),
    ]))
  const pata = une(
    rayado([0, 0, 0], [0, 0.42, 0.85], 0.25, 0.29, c, 0.4, 0.7),
    bola(c.negro, 0, 0.42, 0.87, 0.3),
    tramo([0, 0.42, 0.87], [0, -0.3, 1.32], 0.26, 0.2, c.negro),
    tramo([0, -0.28, 1.31], [0, -0.95, 1.42], 0.2, 0, c.negro))
  return {
    cuerpo: une(cuerpo),
    // El fuego de la boca, que se enciende antes de pisar.
    fuego: pon(ico(0.26, 1), 1.75, 0.7, 0, 1.1, 0.7, 1.1),
    patas: patas([0.75, -0.3, -1.25], 0.95, 0.75, pata, 0.5),
    garras: [],
    boca: {
      x: 1.3, y: 0.52, z: 0,
      g: une(
        tramo([0, 0, 0], [0.85, -0.12, 0], 0.32, 0.16, c.negro),
        tramo([0.82, -0.12, 0], [1.15, 0.15, 0], 0.16, 0, c.negro, 4),
        lados((s) => dientes([0.3, 0.12, 0.2 * s], [0.8, 0, 0.1 * s], [0.03, 0.24, 0], 3, 0.07, c.raya))),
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
      { ...alado(), mat: con(propio('#2a8cff')) },
      { ...reventon(), mat: con(propio('#48c414')) },
      { ...escupidor(), mat: con(propio('#a02ce0')) },
    ],
    normal: con(M('#fff', { vertexColors: true, roughness: 0.3 })),
    hielo: new THREE.MeshStandardMaterial({
      color: '#a8e6ff', emissive: '#2d8fc4', emissiveIntensity: 0.5, roughness: 0.12, metalness: 0.1,
      flatShading: true,
    }),
    herido: con(M('#fff', { vertexColors: true, emissive: '#ff5a2a', emissiveIntensity: 0.7 })),
  }
}

export function cuerpoBicho(k, tamano, mat) {
  const molde = mat.moldes[k]
  const g = new THREE.Group()
  const t = new THREE.Group()
  g.add(t)
  const normal = molde.mat ?? mat.normal
  const mallas = [malla(t, molde.cuerpo, normal)]
  // Solo el gigante da sombra con todo: con la horda encima, las patas y los brazos son cientos.
  const pieza = (p) => {
    const o = malla(t, p.g, normal, k === 2)
    o.position.set(p.x, p.y, p.z)
    mallas.push(o)
    return { ...p, o }
  }
  const v = {
    g, t, k, mallas, mat: normal, golpe: 0, cargaba: false,
    patas: molde.patas.map(pieza), garras: molde.garras.map(pieza), boca: pieza(molde.boca),
    // Con material propio: cada gigante enciende el suyo.
    fuego: molde.fuego && malla(t, molde.fuego, brillo(molde.colorFuego ?? '#ff6a1a', 1), false),
    // Las alas, el saco y la sombra van con su material: no se visten de hielo ni de herido.
    alas: molde.alas?.map((p) => {
      const o = malla(t, p.g, molde.matAla, false)
      o.position.set(p.x, p.y, p.z)
      return { ...p, o }
    }),
    saco: null,
    sombra: molde.sombra && malla(g, molde.sombra.g, molde.sombra.m, false),
  }
  if (molde.saco) {
    const o = malla(t, molde.saco.g, molde.saco.m, false)
    o.position.set(molde.saco.x, molde.saco.y, molde.saco.z)
    v.saco = { o, molde: molde.saco }
  }
  g.scale.setScalar(tamano)
  return v
}

/** El material de todas las piezas: normal, herido o hielo. */
export function visteBicho(v, m, mat) {
  if (v.mat === m) return
  v.mat = m
  for (const o of v.mallas) o.material = m
  if (v.fuego) v.fuego.visible = m !== mat.hielo
}

/** Mueve el bicho `b` de la partida, en el instante `t`. Congelado, se queda como estaba. */
export function animaBicho(v, b, t, dt) {
  const grande = v.k === 2
  const corre = b.run ? 1 : 0
  // El golpe: coge impulso y suelta. El menudo y el gordo, con cada mordisco; el gigante, al pisar.
  let carga = 0
  let suelta = 0
  if (grande) {
    if (b.wind > 0) carga = min(1, 1.05 - b.wind)
    else if (v.cargaba) v.golpe = 0.35
    v.cargaba = b.wind > 0
    v.golpe = max(0, v.golpe - dt)
    suelta = sin((v.golpe / 0.35) * PI)
  } else if (!b.run && b.stun <= 0 && !b.d.escupe && b.hincha == null) {
    const u = min(1, max(0, 1 - b.bite / 0.8))
    if (u < 0.3) suelta = sin((u / 0.3) * PI)
    else carga = (u - 0.3) / 0.7
  }
  v.t.position.set(suelta * 0.5 - carga * 0.2, corre * abs(sin(t * 12 * b.sp + b.ph)) * 0.12, 0)
  v.t.rotation.set(0, 0, carga * (grande ? 0.5 : 0.24) - suelta * 0.16)
  for (const p of v.patas) {
    const f = b.ph + ((p.f % 2 ^ (p.s > 0)) ? PI : 0)
    p.o.position.set(p.x, p.y, p.z)
    p.o.rotation.set(-max(0, cos(f)) * (corre ? 0.4 : 0.03), (p.s < 0 ? PI : 0) + p.abre * p.s
      + sin(f) * (corre ? 0.42 : 0.04), 0)
  }
  for (const p of v.garras) {
    p.o.rotation.set(0, -p.s * suelta * 0.3, sin(b.ph * 0.5 + p.s) * 0.12 + carga * 0.75 - suelta * 0.8)
  }
  v.boca.o.rotation.z = -0.12 - abs(sin(b.ph * 0.3)) * 0.12 - carga * 0.5 + suelta * 0.2
  if (v.fuego && grande) v.fuego.material.emissiveIntensity = 1 + carga * 6 + suelta * 3
  // El escupidor: la boca se enciende y crece mientras carga, y el morro se alza.
  else if (v.fuego) {
    v.fuego.material.emissiveIntensity = 0.8 + b.carga * 8
    v.fuego.visible = b.carga > 0
    v.fuego.position.set(-2.55 * b.carga * 0.6, -1.75 * b.carga * 0.6, 0)
    v.fuego.scale.setScalar(1 + b.carga * 0.6)
    v.t.rotation.z = b.carga * 0.3
  }
  // Las alas baten y las patas cuelgan quietas.
  if (v.alas) {
    for (const p of v.alas) p.o.rotation.x = -p.s * (0.15 + sin(t * 34 + b.ph) * 0.65)
    v.t.position.y = sin(t * 7 + b.ph) * 0.2
    for (const p of v.patas) p.o.rotation.set(-0.5, (p.s < 0 ? PI : 0) + p.abre * p.s, 0)
  }
  // El saco late; hinchándose crece y parpadea.
  if (v.saco) {
    const h = b.hincha === null ? 0 : 1 - b.hincha / b.d.hincha
    v.saco.o.scale.setScalar(1 + sin(t * 5 + b.ph) * 0.05 + h * 0.8)
    v.saco.o.material = h && sin(t * (20 + h * 30)) > 0 ? v.saco.molde.ya : v.saco.molde.m
  }
}

/** La sombra del que vuela, siempre en el suelo (`y`, a lo que vuela). */
export function sombraBicho(v, y) {
  if (v.sombra) v.sombra.position.y = (0.25 - y) / v.g.scale.y
}
