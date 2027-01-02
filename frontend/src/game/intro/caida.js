/**
 * La primera escena de la intro: cae el Zumbador, el explorador. Las seis llegan juntas y se
 * reparten, cada una hacia su sector; él va por delante,
 * curioso como un perro, se asoma a un agujero y lo que hay dentro sale a por él. Lo derriban, se le
 * apaga la luz, la horda sigue hacia las demás máquinas y el polvo lo va enterrando.
 *
 * Es un guion: todo sale del instante `t`, en segundos. Solo las chispas y el polvo se lanzan al
 * pasar por su momento.
 */
import * as THREE from 'three'
import { cuerpoAutomata } from '../muralla/automatas'
import { animaBicho, cuerpoBicho, moldesDeBicho } from '../muralla/bichos'
import { crateresGeo } from '../muralla/canones'
import { COLORES } from '../muralla/colores'
import { azar, clamp, lerp } from '../muralla/geometria'
import { brillo, ico, malla } from '../muralla/modelos'
import { SONIDOS } from '../muralla/sonido'
import { entra, pista, quita, recta, senal, suave } from './guion'

const { PI, cos, sin, min, max, atan2, hypot, floor } = Math

export const DURA = 28
// Los cortes: la columna, el agujero, el derribo y lo que queda.
const AGUJERO = 6.8
const SALEN = 12.5
const GOLPE = 15.3
const QUEDA = 17.2
const APAGON = 19.8
const PASA_EL_TIEMPO = 22.4
const FUNDE = 1.2
// Las seis andan juntas hasta aquí, y a este paso.
const SE_ABREN = 2.2
const PASO = 2.8

const HOYO = { x: 0, z: 0, r: 2.3 }
/** Dónde cae. */
const RESTO = { x: -6.6, z: 3.2, giro: 0.7 }
/** Desde qué ángulo, alrededor de los restos, ya no se tapa a la cámara del final. */
const DETRAS = 4.4
const VERDE = COLORES.zumbador

// ---------- el Zumbador ----------
// Por dónde vuela: el suelo del modelo está en sus patines, así que `y` es lo que se levanta.
const vuelo = pista([
  [0, [-34, 1.6, 4]], [AGUJERO, [-12, 1.9, 1]],
  // Llega, frena y mira el agujero por un lado y por otro.
  [8.3, [-3.9, 1.5, 0.3]], [9.2, [-3.5, 1.4, -0.9]], [10.1, [-3.3, 1.3, 0.9]],
  // Baja a asomarse.
  [11.1, [-2.5, 0.35, 0]], [11.95, [-2.4, 0.3, 0]],
  // El susto, y arriba.
  [12.2, [-3.3, 1.3, 0.1]], [13.25, [-4.3, 2.5, 0.6]],
  // Cada bicho que se le cuelga lo hunde; él tira hacia arriba.
  [13.45, [-4.5, 1.9, 0.8]], [13.9, [-5.1, 3.1, 1.3]], [14.08, [-5.2, 2.5, 1.5]],
  [14.45, [-5.6, 3.3, 1.9]], [14.7, [-5.9, 2.9, 2.3]],
])
const cae = pista([[14.7, [-5.9, 2.9, 2.3]], [GOLPE, [RESTO.x, -0.85, RESTO.z]]], (u) => u * u)
// El morro: arriba al frenar, abajo al asomarse.
const morro = pista([
  [AGUJERO, -0.1], [7.7, -0.12], [8.2, 0.3], [8.8, 0], [10.4, 0], [11.1, -0.5], [11.95, -0.55],
  [12.15, 0.4], [12.7, 0.1],
])
// Ladea la cabeza, como un perro.
const ladeo = pista([
  [8.6, 0], [9, 0.38], [9.55, 0.38], [9.95, -0.38], [10.4, -0.3], [10.8, 0], [11.3, 0], [11.55, 0.22],
  [11.9, 0.22], [12.1, 0],
])
// Hacia dónde mira: al agujero, siempre.
const rumbo = pista([[AGUJERO, 0], [9.2, 0.25], [10.1, -0.25], [11.1, 0], [13, 0], [13.4, 2.6]])

function zumbador(t) {
  const [x, y, z] = t < 14.7 ? vuelo(t) : cae(t)
  const herido = clamp((t - 13.25) / 0.4)
  const barrena = max(0, t - 14.1)
  return {
    x, z,
    // En el aire se mece; con los bichos encima, da tumbos.
    y: y + sin(t * 2.7) * 0.09 * (1 - herido) + sin(t * 3.1) * cos(t * 1.3) * 0.35 * (t < AGUJERO ? 1 : 0),
    zz: z + (t < AGUJERO ? sin(t * 1.9) * 2.4 : 0),
    giro: rumbo(t) + barrena * barrena * 9,
    morro: morro(t) + herido * sin(t * 17) * 0.28,
    ladeo: ladeo(t) + herido * sin(t * 13) * 0.45 + (t < AGUJERO ? cos(t * 1.9) * 0.3 : 0),
  }
}

// ---------- los bichos ----------
/** Un camino por el suelo: `[t, x, z]`, a paso seguido. Devuelve dónde está y hacia dónde va. */
function camino(puntos) {
  const en = pista(puntos.map(([t, x, z]) => [t, [x, z]]), recta)
  return (t) => {
    const [x, z] = en(t)
    const [a, b] = en(t + 0.05)
    const anda = hypot(a - x, b - z) > 0.01
    return { x, z, anda, giro: anda ? -atan2(b - z, a - x) : null }
  }
}

/**
 * El reparto. Cada uno es `(t) => { x, y, z, giro, anda, muerde } | null`: sale del agujero, hace lo
 * suyo y se va hacia la columna.
 */
function reparto(altura) {
  const R = azar(7)
  const lista = []
  const borde = (a, r = HOYO.r + 0.4) => [HOYO.x + cos(a) * r, HOYO.z + sin(a) * r]
  const junto = (a, r) => [RESTO.x + cos(a) * r, RESTO.z + sin(a) * r]
  /** Sube por el agujero: medio segundo asomando, y fuera. */
  const sale = (t0, t) => (t < t0 ? null : -1.7 * (1 - suave(clamp((t - t0) / 0.45))))
  const huye = (t1, x, z, v = 7.5) => {
    // Por detrás de los restos, lejos de la cámara.
    const zf = -9 + R() * 9
    return [[t1, x, z], [t1 + (x + 75) / v, -75, zf]]
  }

  // Los tres que se le cuelgan.
  ;[[12.55, 13.25, [0.5, 1.5, 0.75]], [12.8, 13.9, [-0.55, 1.55, -0.7]], [13.2, 14.45, [0.1, 2.0, 0.1]]].forEach(([t0, tSalto, [ox, oy, oz]], i) => {
    const [bx, bz] = borde(PI + (i - 1) * 0.5)
    const z0 = zumbador(tSalto)
    // Corre hasta debajo y salta.
    const pie = camino([[t0, HOYO.x - 0.5, HOYO.z], [t0 + 0.4, bx, bz], [tSalto - 0.4, z0.x + 0.6, z0.z + (i - 1)]])
    const [rx, rz] = junto(DETRAS + 0.2 + i * 0.8, 2.7)
    const seVa = 18.5 + i * 0.35
    const fuera = camino(huye(seVa, rx, rz))
    lista.push({ k: 0, s: 0.46, en: (t) => {
      const hondo = sale(t0, t)
      if (hondo === null) return null
      if (t < tSalto - 0.4) {
        const p = pie(t)
        return { ...p, y: altura(p.x, p.z) + hondo, anda: true }
      }
      if (t < tSalto) {
        const u = (t - tSalto + 0.4) / 0.4
        const p = pie(tSalto - 0.4)
        return {
          x: lerp(p.x, z0.x + ox, u), z: lerp(p.z, z0.z + oz, u),
          y: lerp(0, z0.y + oy, u) + sin(u * PI) * 1.1, giro: -atan2(z0.z - p.z, z0.x - p.x), anda: true, salto: 0.5,
        }
      }
      if (t < GOLPE) {
        // Colgado: va con él y le muerde.
        const q = zumbador(t)
        const c = cos(q.giro)
        const s = sin(q.giro)
        return { x: q.x + ox * c + oz * s, z: q.z - ox * s + oz * c, y: q.y + oy, giro: q.giro + 2.6 + i * 1.7, muerde: true, vuelca: sin(t * 15 + i) * 0.3 }
      }
      if (t < seVa) return { x: rx, z: rz, y: altura(rx, rz), giro: -atan2(RESTO.z - rz, RESTO.x - rx), muerde: true }
      const p = fuera(t)
      return { ...p, y: altura(p.x, p.z), anda: true }
    } })
  })

  // Los que llegan a rematarlo en el suelo.
  for (let i = 0; i < 8; i++) {
    const t0 = 13.6 + i * 0.22
    const gordo = i === 5
    const a = DETRAS + (i % 2 ? 0.6 : 0.2) + floor(i / 2) * 0.45
    const [bx, bz] = borde(PI * 0.85 + (i % 3) * 0.3)
    const [rx, rz] = junto(a, gordo ? 5.4 : 3.3 + (i % 2) * 1.4)
    const llega = max(GOLPE + 0.1 + i * 0.12, t0 + 1.6)
    const seVa = 18.3 + i * 0.27 + (gordo ? 1.2 : 0)
    const pie = camino([[t0, HOYO.x - 0.4, HOYO.z], [t0 + 0.4, bx, bz], [llega, rx, rz]])
    const fuera = camino(huye(seVa, rx, rz, gordo ? 6 : 7.5))
    lista.push({ k: gordo ? 1 : 0, s: gordo ? 0.7 : 0.46, en: (t) => {
      const hondo = sale(t0, t)
      if (hondo === null) return null
      if (t < llega) {
        const p = pie(t)
        return { ...p, y: altura(p.x, p.z) + hondo, anda: true }
      }
      if (t < seVa) return { x: rx, z: rz, y: altura(rx, rz), giro: -atan2(RESTO.z - rz, RESTO.x - rx), muerde: true }
      const p = fuera(t)
      return { ...p, y: altura(p.x, p.z), anda: true }
    } })
  }

  // Y los que ni se paran: salen y van derechos a por las demás.
  for (let i = 0; i < 24; i++) {
    const t0 = 15.8 + i * 0.15 + R() * 0.1
    const [bx, bz] = borde(PI + (R() - 0.5) * 2.2)
    const pie = camino([[t0, HOYO.x, HOYO.z], [t0 + 0.4, bx, bz], ...huye(t0 + 0.4, bx, bz, 8 + R() * 2).slice(1)])
    lista.push({ k: i % 9 === 4 ? 1 : 0, s: i % 9 === 4 ? 0.7 : 0.46, en: (t) => {
      const hondo = sale(t0, t)
      if (hondo === null) return null
      const p = pie(t)
      if (p.x < -70) return null
      return { ...p, y: altura(p.x, p.z) + hondo, anda: true }
    } })
  }
  return lista
}

// ---------- la cámara ----------
/** Desde dónde se mira y adónde, en cada momento. Los saltos entre tramos son los cortes. */
function camara(t) {
  const q = zumbador(t)
  if (t < AGUJERO) {
    // A ras de suelo: la columna viene de frente y el explorador pasa por encima.
    const u = t / AGUJERO
    return { de: [lerp(-17, -14.5, u), 1, lerp(8.5, 7.5, u)], a: [lerp(-36, -27, u), lerp(3, 2.6, u), lerp(0, 1.5, u)], fov: 36 }
  }
  if (t < SALEN) {
    // Desde el otro lado del agujero, con él entre medias.
    const u = suave((t - AGUJERO) / (SALEN - AGUJERO))
    return { de: [lerp(8, 6, u), lerp(1.7, 1.25, u), lerp(7, 4.8, u)], a: [lerp(-3, q.x * 0.55, u), lerp(1.6, 0.7 + q.y * 0.55, u), q.z * 0.3], fov: 34 }
  }
  if (t < QUEDA) {
    // De lado y temblando: el agujero a la derecha y él, que intenta subir.
    const golpe = max(0, 1 - (t - GOLPE) / 0.6) * (t >= GOLPE ? 1 : 0)
    const k = 0.05 + golpe * 0.4
    return {
      de: [-5.5 + sin(t * 23) * k, 1.2 + cos(t * 31) * k, 14.5],
      a: [lerp(-2.6, RESTO.x, suave(clamp((t - 13.2) / 2))) + sin(t * 19) * k, 1.3 + max(0, q.y) * 0.8, 1.2], fov: 40,
    }
  }
  // Pegada al suelo, junto a lo que queda; se aparta despacio mientras pasa el tiempo.
  const u = suave(clamp((t - QUEDA) / (DURA - QUEDA)))
  return { de: [lerp(-10.3, -12.8, u), lerp(0.8, 2, u), lerp(7.7, 10.6, u)], a: [lerp(-6.2, -6.4, u), lerp(0.9, 0.5, u), lerp(2.8, 3, u)], fov: 34 }
}

/** El letrero de abajo y el de la señal, con lo que se ven (de 0 a 1). */
export function rotulos(t) {
  return {
    frase: 'Mandamos seis máquinas por delante.',
    seFrase: entra(t, 1.2, 6.2),
    ...senal(t, 'ZUMBADOR', 'explorador', [7.6, 12.2], APAGON, 25.5),
  }
}
/** Cuánto de negro hay por encima: se abre al empezar y se cierra al acabar. */
export const negro = (t) => 1 - clamp(min(t / FUNDE, (DURA - t) / FUNDE))

export function caida(plato) {
  const { scene, mat, fx, altura } = plato
  const raiz = new THREE.Group()
  scene.add(raiz)

  // El agujero.
  malla(raiz, crateresGeo([{ ...HOYO, tunel: true, dibujo: 5 }], altura), mat.VC)
  // Los ojos que se encienden dentro.
  const ojos = [[-0.9, 0.3, 11.25], [-0.2, -0.9, 11.5], [-1.2, -0.5, 11.7], [0.3, 0.5, 11.85]].map(([x, z, t0]) => {
    const g = new THREE.Group()
    const m = brillo('#ffa01e', 5)
    for (const s of [-1, 1]) malla(g, ico(0.075, 1), m, false).position.set(0, 0, s * 0.19)
    g.position.set(HOYO.x + x, 0.32, HOYO.z + z)
    g.rotation.y = -atan2(-z, -2.4 - x)
    g.visible = false
    raiz.add(g)
    return { g, t0 }
  })

  // El Zumbador, entero y roto, con los rotores girando y su foco.
  const sano = cuerpoAutomata('zumbador', mat, 1)
  const roto = cuerpoAutomata('zumbador', mat, 1, true)
  const nave = new THREE.Group()
  const inclina = new THREE.Group()
  nave.add(inclina)
  inclina.add(sano.b)
  raiz.add(nave, roto.b)
  roto.b.position.set(RESTO.x, altura(RESTO.x, RESTO.z), RESTO.z)
  roto.b.rotation.y = RESTO.giro
  roto.b.visible = false
  const aspas = new THREE.MeshBasicMaterial({ color: '#e8ecf0', transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide })
  const discos = [0, 1, 2, 3].map((i) => {
    const a = (i * PI) / 2 + PI / 4
    const d = malla(sano.b, new THREE.CircleGeometry(0.44, 14).rotateX(-PI / 2), aspas, false)
    d.position.set(cos(a) * 1.08, 1.95, sin(a) * 1.08)
    return d
  })
  const foco = new THREE.SpotLight(VERDE, 0, 16, 0.5, 0.7, 1.4)
  foco.position.set(0.6, 1.3, 0)
  foco.target.position.set(2.2, -1.2, 0)
  sano.b.add(foco, foco.target)
  const haz = malla(sano.b, new THREE.CylinderGeometry(0.05, 0.8, 3, 18, 1, true).translate(0, -1.5, 0), new THREE.MeshBasicMaterial({
    color: VERDE, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }), false)
  haz.position.copy(foco.position)
  haz.rotation.z = 0.57
  // La luz que le queda al caer, y que se apaga.
  const piloto = malla(roto.b, ico(0.13, 1), brillo(VERDE, 0), false)
  piloto.position.set(0.72, 0.62, 0.12)
  const resplandor = new THREE.PointLight(VERDE, 0, 7, 1.6)
  resplandor.position.set(1, 0.9, 0.2)
  roto.b.add(resplandor)
  // Una luz de relleno, para que lo caído no se pierda entre los bichos.
  const relleno = new THREE.PointLight('#ffd9b0', 0, 10, 1.4)
  relleno.position.set(RESTO.x - 1.5, 3.4, RESTO.z + 2.2)
  raiz.add(relleno)

  // La duna que lo entierra: un trozo de suelo que sube por el lado del viento.
  const K = new THREE.Color()
  const duna = new THREE.PlaneGeometry(16, 16, 44, 44).rotateX(-PI / 2).translate(RESTO.x + 0.4, 0, RESTO.z - 0.3)
  const bulto = []
  {
    const p = duna.attributes.position
    const c = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)
      const z = p.getZ(i)
      const dx = x - RESTO.x - 0.9
      const dz = z - RESTO.z + 0.6
      // Alargada con el viento, y con una cola que se pierde.
      bulto.push([altura(x, z) + 0.03, 1.15 * Math.exp(-(dx * dx) / 9 - (dz * dz) / 3.2) + 0.3 * Math.exp(-((dx + 3) ** 2) / 14 - (dz * dz) / 6)])
      plato.colorSuelo(x, z, K).toArray(c, i * 3)
    }
    duna.setAttribute('color', new THREE.BufferAttribute(c, 3))
  }
  const monton = malla(raiz, duna, plato.matSuelo)
  monton.castShadow = false
  let subida = -1

  // Las otras cinco: llegan juntas y se abren en abanico, cada una hacia su sector (`h`, su rumbo).
  const columna = [['raso', 0, 0, 0.12], ['rodillo', -4, -4, -0.7], ['cryo', -5, 4, 0.75], ['remachadora', -10, -7, -1.2], ['mortero', -11, 7, 1.25]]
    .map(([chasis, dx, z, h]) => {
      const o = cuerpoAutomata(chasis, mat, 1)
      raiz.add(o.b)
      return { o, dx, z, h }
    })

  // Los bichos.
  const moldes = moldesDeBicho()
  const bichos = reparto(altura).map((papel, i) => {
    const v = cuerpoBicho(papel.k, papel.s, moldes)
    v.g.visible = false
    raiz.add(v.g)
    return { ...papel, v, b: { run: false, stun: 0, wind: 0, bite: 0.8, ph: i * 1.7, sp: 1 }, fuera: false }
  })

  // Lo que se lanza una vez, al pasar por su momento.
  const POLVO = ['#d08a58', '#b06a40', '#e0a070']
  const sucesos = [
    [SALEN, () => {
      fx.burst(HOYO.x, 0.3, HOYO.z, 40, POLVO, 7, { up: 9 })
      for (let i = 0; i < 5; i++) fx.puff(HOYO.x + cos(i * 1.3) * 1.2, 0.7, HOYO.z + sin(i * 1.3) * 1.2, POLVO[i % 3], 2.6, 1.3, 0.6)
      SONIDOS.oleada()
    }],
    ...[13.25, 13.9, 14.45].map((t0) => [t0, () => {
      const q = zumbador(t0)
      fx.burst(q.x, q.y + 1.6, q.z, 14, ['#ffe08a', '#fff', VERDE], 6, { glow: 1, life: 0.5, s: 0.4 })
      fx.burst(q.x, q.y + 1.5, q.z, 6, ['#a9b0b9', '#3b3f48'], 5)
      SONIDOS.mordisco()
      SONIDOS.metal()
    }]),
    [GOLPE, () => {
      const { x, z } = RESTO
      fx.burst(x, 0.5, z, 60, POLVO, 9, { up: 8 })
      fx.burst(x, 0.8, z, 26, ['#ffe08a', '#fff', VERDE], 8, { glow: 1, life: 0.8, s: 0.4 })
      fx.burst(x, 0.8, z, 16, ['#a9b0b9', '#3b3f48', VERDE], 8)
      for (let i = 0; i < 9; i++) fx.puff(x + cos(i * 0.7) * 1.6, 0.6 + (i % 3) * 0.5, z + sin(i * 0.7) * 1.6, POLVO[i % 3], 3.4, 1.6 + (i % 3) * 0.4, 0.65)
      fx.wave(x, z, 6, '#ffd0a0', 0.5)
      fx.boomLight(x, z, '#ffc080', 60)
      SONIDOS.estallido()
      SONIDOS.metal()
    }],
    [18.4, () => SONIDOS.rugido()],
    [APAGON, () => SONIDOS.caida()],
  ]
  let antes = -1

  function pinta(t, dt) {
    for (const [t0, lanza] of sucesos) if (antes < t0 && t >= t0) lanza()
    antes = t

    // El Zumbador.
    const q = zumbador(t)
    const caido = t >= GOLPE
    nave.visible = !caido
    roto.b.visible = caido
    nave.position.set(q.x, altura(q.x, q.zz) + q.y, q.zz)
    nave.rotation.y = q.giro
    inclina.rotation.set(q.ladeo, 0, q.morro)
    const fallo = clamp((t - 13.25) / 1.4)
    discos.forEach((d, i) => { d.visible = !(fallo > 0.3 && floor(t * 20 + i * 3) % 4 === 0) })
    aspas.opacity = 0.22 + 0.1 * sin(t * 61)
    // El foco: tiembla con cada mordisco.
    const luce = (t < SALEN ? 1 : (floor(t * 14) % 3 ? 1 : 0.2)) * (t > 0.2 ? 1 : 0)
    foco.intensity = 160 * luce
    haz.material.opacity = 0.05 * luce
    // Lo que queda: la luz late, falla y se va.
    const vida = caido ? clamp((APAGON - t) / (APAGON - GOLPE)) : 0
    const late = t >= APAGON ? 0
      : t > APAGON - 1.6 ? (floor(t * 11) % 3 === 0 ? 1 : 0.08) * (0.4 + vida)
        : 0.55 + 0.45 * sin(t * 5)
    piloto.material.emissiveIntensity = caido ? 2.2 * late : 0
    resplandor.intensity = caido ? 14 * late : 0
    relleno.intensity = caido ? 12 : 0
    if (caido && t < APAGON - 0.4 && floor(t * 3.1) !== floor((t - dt) * 3.1)) {
      fx.burst(RESTO.x + 0.5, 1, RESTO.z + 0.3, 5, ['#ffe08a', VERDE], 4, { glow: 1, life: 0.4, s: 0.12 })
    }

    // Los ojos en el agujero.
    for (const o of ojos) {
      o.g.visible = t >= o.t0 && t < SALEN + 0.1
      o.g.scale.setScalar(min(1, (t - o.t0) / 0.15) * (floor(t * 7 + o.t0 * 9) % 11 ? 1 : 0.1))
    }

    // Las otras cinco: un trecho juntas y luego cada una por su lado. Al agujero él llega solo.
    for (const { o, dx, z, h } of columna) {
      const juntas = min(t, SE_ABREN) * PASO
      const sola = max(0, t - SE_ABREN) * PASO
      const x = -41 + dx + juntas + sola * cos(h)
      const zz = z + sola * sin(h)
      o.b.visible = t < AGUJERO
      o.b.position.set(x, altura(x, zz) + (o.torreta ? 0 : sin(t * 9 + dx) * 0.02), zz)
      o.b.rotation.y = -h * suave(clamp((t - SE_ABREN + 0.5) / 1.4))
      if (o.torreta) o.torreta.rotation.y = sin(t * 0.7 + dx) * 0.5
      if (o.rodillo) o.rodillo.rotation.z = -t * 3
      if (o.brazo) o.brazo.rotation.y = sin(t * 0.9) * 0.3
      if (t < AGUJERO && floor(t * 3 + dx) !== floor((t - dt) * 3 + dx)) fx.puff(x - 1.2 * cos(h), 0.4, zz - 1.2 * sin(h), POLVO[0], 1.8, 1.4, 0.28)
    }

    // Los bichos.
    for (const p of bichos) {
      const e = p.en(t)
      p.v.g.visible = !!e
      if (!e) continue
      // El que asoma levanta tierra.
      if (!p.fuera) {
        p.fuera = true
        fx.burst(e.x, 0.3, e.z, 8, POLVO, 4, { up: 5 })
      }
      p.v.g.position.set(e.x, e.y, e.z)
      if (e.giro !== null && e.giro !== undefined) p.v.g.rotation.y = e.giro
      p.v.g.rotation.z = e.vuelca ?? 0
      Object.assign(p.b, { run: !!e.anda, bite: e.muerde ? 0.8 - ((t * 1.7 + p.b.ph) % 1) * 0.8 : 0.8 })
      if (e.anda) p.b.ph += dt * 13
      animaBicho(p.v, p.b, t, dt)
      if (e.salto) for (const g of p.v.garras) g.o.rotation.z += e.salto
    }

    // El tiempo corre: días y noches, polvo, y la duna que sube.
    const u = clamp((t - PASA_EL_TIEMPO) / (DURA - FUNDE - 0.6 - PASA_EL_TIEMPO))
    const corre = sin(u * PI)
    plato.hora(u > 0 && u < 1 ? 0.5 - 0.5 * cos(u * PI * 6) : 0, u * PI * 6)
    plato.polvo(0.14 + corre * 0.22 + max(0, 1 - Math.abs(t - GOLPE - 0.5)) * 0.2, 1 + corre * 16)
    if (corre > 0.05 && floor(t * 16) !== floor((t - dt) * 16)) {
      const k = floor(t * 16)
      fx.puff(RESTO.x - 5 + (k % 7) * 1.7, 0.5 + (k % 3) * 0.4, RESTO.z - 2 + (k % 5) * 1.1, POLVO[k % 3], 3.2, 0.7, 0.3)
    }
    const s = suave(u)
    monton.visible = s > 0
    if (s !== subida) {
      subida = s
      const p = duna.attributes.position
      bulto.forEach(([y, alto], i) => p.setY(i, y + alto * s))
      p.needsUpdate = true
      duna.computeVertexNormals()
    }

    const c = camara(t)
    plato.enfoca(c.de, c.a, c.fov)
  }

  return { dura: DURA, pinta, rotulos, negro, quita: () => quita(scene, raiz) }
}
