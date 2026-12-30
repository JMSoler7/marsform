/**
 * Lo que dura más que una chispa (cine bélico, con gore): charcos, medios bichos, patas sueltas y el
 * muro salpicado; el fuego, el humo negro y el suelo chamuscado de una explosión; la escarcha y las
 * púas del hielo. Solo es dibujo: nada choca ni estorba. Cada clase es un lote instanciado con un
 * tope: al pasarlo, el más viejo se desvanece. El gore es solo de bichos.
 */
import * as THREE from 'three'
import { BICHOS } from './colores'
import { WH } from './geometria'
import { ico, tinta } from './modelos'
import { B, T, une, varios } from './piezas'

const { PI, cos, sin, min, max, floor, hypot, atan2, random: R } = Math
const rr = (a, b) => a + R() * (b - a)
const uno = (lista) => lista[floor(R() * lista.length)]

// Más apagados que los bichos vivos, para que no se confundan.
const OSCURO = '#3f5409'
const VIVO = '#728f16'
const CARNE = '#8c3418'
const TRIPA = '#a86a3c'
const NEGRO = BICHOS.menudo.negro
const RAYA = '#713d10'

/** Una mancha de borde irregular, tumbada. */
function mancha(r, picos, k) {
  const s = new THREE.Shape()
  for (let i = 0; i < picos; i++) {
    const a = (i / picos) * PI * 2
    const q = r * (1 - k * R())
    s[i ? 'lineTo' : 'moveTo'](cos(a) * q, sin(a) * q)
  }
  return new THREE.ShapeGeometry(s).rotateX(-PI / 2)
}

/** Charco de dos tonos, con carne en medio, gotas en estrella y trocitos; de radio 1. */
const charcoGeo = () => une(
  tinta(mancha(1, 26, 0.55), OSCURO),
  tinta(mancha(0.62, 18, 0.5).translate(0.1, 0.012, 0), VIVO),
  tinta(mancha(0.28, 12, 0.5).translate(-0.15, 0.024, 0.1), CARNE),
  varios(9, (k) => {
    const a = rr(0, 6.3)
    const d = rr(1, 1.9)
    return tinta(mancha(rr(0.06, 0.18), 9, 0.4).scale(1.9, 1, 0.7).rotateY(-a)
      .translate(cos(a) * d, 0.006, sin(a) * d), k % 3 ? OSCURO : VIVO)
  }),
  varios(4, (i) => B([CARNE, TRIPA, NEGRO][i % 3], rr(0.04, 0.1), rr(-1.3, 1.3), 0.05, rr(-1.2, 1.2),
    1.3, 0.8, 1, 0)),
)

/** Una pata suelta, a lo largo de +x desde el muñón. */
const pataGeo = () => une(
  T(VIVO, [0, 0.1, 0], [0.14, 0.14, 0], 0.13, 0.11, 5),
  T(NEGRO, [0.1, 0.12, 0], [0.55, 0.42, 0.1], 0.11, 0.09, 4),
  T(RAYA, [0.5, 0.39, 0.09], [0.62, 0.38, 0.13], 0.11, 0.11, 4),
  T(NEGRO, [0.55, 0.42, 0.1], [1.1, 0.06, 0.45], 0.09, 0.01, 4),
)

/** La salpicadura del muro: la mancha y sus chorretones, que de pie caen hacia +z. */
const salpiconGeo = () => une(
  tinta(mancha(1, 20, 0.6), OSCURO),
  tinta(mancha(0.55, 14, 0.5).translate(0.1, 0.012, -0.1), VIVO),
  varios(4, (k) => {
    const largo = rr(0.5, 1.2)
    return tinta(new THREE.PlaneGeometry(0.13, largo).rotateX(-PI / 2)
      .translate((k - 1.5) * 0.36, 0.006, 0.4 + largo / 2), k % 2 ? VIVO : OSCURO)
  }),
)

const patasDe = (x, z, a) => pataGeo().scale(0.85, 0.85, 0.85).rotateY(-a).translate(x, 0, z)

/** Los dos medios bichos, abiertos por donde se han partido. Miran a +x y miden unas dos unidades. */
const mediosGeo = () => [
  // La parte de atrás: el caparazón, la carne y las tripas que se le salen.
  une(
    B(NEGRO, 0.62, -0.45, 0.45, 0, 1.25, 0.7, 0.95, 0),
    B(RAYA, 0.4, -0.45, 0.74, 0, 1.2, 0.5, 0.35, 0),
    B(CARNE, 0.55, 0.12, 0.43, 0, 0.75, 0.9, 1, 0),
    B(TRIPA, 0.24, 0.16, 0.8, 0, 0.8, 0.5, 1, 0),
    B(TRIPA, 0.27, 0.29, 0.4, 0.06, 0.7, 0.8, 0.9, 0),
    varios(6, (i) => B(i % 2 ? CARNE : TRIPA, 0.19 - i * 0.012, 0.45 + i * 0.19, 0.24,
      sin(i * 1.7) * 0.28, 1, 0.8, 1, 0)),
    [-1, 1].map((s) => patasDe(-0.6, 0.45 * s, 1.8 * s + rr(-0.4, 0.4))),
  ),
  // La de delante: la cabeza, las guadañas y el corte.
  une(
    B(NEGRO, 0.45, 0, 0.45, 0, 1, 0.75, 0.95, 0),
    T(NEGRO, [0.1, 0.55, 0], [1.35, 0.25, 0], 0.42, 0.1, 6),
    T(RAYA, [0.2, 0.75, 0], [0.95, 0.55, 0], 0.17, 0.02, 4),
    B(CARNE, 0.5, -0.38, 0.43, 0, 0.75, 0.9, 1, 0),
    B(TRIPA, 0.2, -0.38, 0.78, 0, 0.9, 0.5, 1, 0),
    B(TRIPA, 0.2, -0.55, 0.3, 0.05, 1, 0.7, 0.9, 0),
    [-1, 1].map((s) => [
      T(NEGRO, [0.2, 0.4, 0.3 * s], [0.7, 0.35, 0.85 * s], 0.12, 0.1, 4),
      T(NEGRO, [0.7, 0.35, 0.85 * s], [1.6, 0.08, 0.6 * s], 0.11, 0.01, 4),
      patasDe(-0.1, 0.3 * s, 1.9 * s),
    ]),
  ),
]

/** El material con la transparencia de cada instancia (`alfa`): es con lo que se desvanecen. */
function conAlfa(m) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = `attribute float alfa;\nvarying float vAlfa;\n${s.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlfa = alfa;')}`
    s.fragmentShader = `varying float vAlfa;\n${s.fragmentShader
      .replace('#include <dithering_fragment>', 'gl_FragColor.a *= vAlfa;\n#include <dithering_fragment>')}`
  }
  return m
}
// Lambert y no físico: los charcos cubren muchos píxeles.
const humedo = (opacity) => conAlfa(new THREE.MeshLambertMaterial({
  vertexColors: true, transparent: true, opacity, depthWrite: false,
}))
const plano = (color, opacity) => conAlfa(new THREE.MeshBasicMaterial({
  color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
}))

/** Lo que tarda en desvanecerse el que sobra, en segundos. */
const DESVANECE = 1.5
const O = new THREE.Object3D()
O.rotation.order = 'YXZ'

/**
 * Un lote instanciado. `tope` es cuántos se quedan; con más, el más viejo se desvanece. Cada pieza
 * puede tener velocidad (vuela hasta posarse en `suelo`), crecer al nacer (`crece`, en segundos),
 * una duración (`dura`) y encoger al final (`mengua`, la parte de la vida en que lo hace).
 */
function lote(scene, geo, mat, tope, orden = 0) {
  const n = Math.ceil(tope * 1.4)
  const malla = new THREE.InstancedMesh(geo, mat, n)
  const alfa = new THREE.InstancedBufferAttribute(new Float32Array(n), 1)
  geo.setAttribute('alfa', alfa)
  malla.frustumCulled = false
  malla.renderOrder = orden
  malla.count = 0
  malla.visible = false
  scene.add(malla)
  const vivas = [] // de la más vieja a la más nueva
  const huecos = Array.from({ length: n }, (_, i) => n - 1 - i)
  const K = new THREE.Color()
  let toca = false

  function escribe(p) {
    let k = 1
    if (p.crece) k = min(1, p.edad / p.crece)
    if (p.dura && p.mengua) k *= max(0, min(1, (p.dura - p.edad) / (p.dura * p.mengua)))
    O.position.set(p.x, p.y, p.z)
    O.rotation.set(p.rx, p.ry, p.rz)
    O.scale.set(p.sx * k, p.sy * k, p.sz * k)
    O.updateMatrix()
    malla.setMatrixAt(p.i, O.matrix)
    alfa.array[p.i] = p.alfa
    toca = true
  }

  function quita(j) {
    const [p] = vivas.splice(j, 1)
    p.fuera = true
    O.scale.setScalar(0)
    O.updateMatrix()
    malla.setMatrixAt(p.i, O.matrix)
    huecos.push(p.i)
    toca = true
  }

  function pon(datos, color) {
    if (!huecos.length) quita(0)
    const p = {
      i: huecos.pop(), x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: datos.sx ?? 1,
      sz: datos.sx ?? 1, edad: 0, alfa: 1, ...datos,
    }
    vivas.push(p)
    malla.count = max(malla.count, p.i + 1)
    if (color) {
      malla.setColorAt(p.i, K.copy(color))
      malla.instanceColor.needsUpdate = true
    }
    escribe(p)
    let sobran = vivas.filter((q) => !q.sobra).length - tope
    for (let j = 0; sobran > 0; j++) {
      if (!vivas[j].sobra) {
        vivas[j].sobra = true
        sobran--
      }
    }
    return p
  }

  function avanza(dt) {
    for (let j = vivas.length - 1; j >= 0; j--) {
      const p = vivas[j]
      p.edad += dt
      let mueve = (p.crece && p.edad - dt < p.crece) || (p.dura && p.mengua)
      if (p.sobra) {
        p.alfa -= dt / DESVANECE
        mueve = true
      }
      if (p.v) {
        const v = p.v
        p.x += v.x * dt
        p.y += v.y * dt
        p.z += v.z * dt
        v.y -= v.g * dt
        p.ry += v.giro * dt
        p.rz += v.giro * 0.7 * dt
        if (v.g > 0 && p.y <= v.suelo && v.y < 0) {
          p.y = v.suelo
          p.rz = 0
          p.v = null
        }
        mueve = true
      }
      if (p.alfa <= 0 || (p.dura && p.edad >= p.dura)) quita(j)
      else if (mueve) escribe(p)
    }
    malla.visible = vivas.length > 0
    if (toca) {
      malla.instanceMatrix.needsUpdate = true
      alfa.needsUpdate = true
      toca = false
    }
  }

  return { pon, avanza, escribe, quita: (p) => { const j = vivas.indexOf(p); if (j >= 0) quita(j) } }
}

/**
 * `altura(x, z)` es la del suelo. Devuelve lo que se puede dejar y `avanza(dt, segs)`, que mueve lo
 * que vuela y se lleva lo que caduca.
 */
export function crearRestos(scene, altura) {
  const opaco = conAlfa(new THREE.MeshLambertMaterial({
    color: '#b9aca6', vertexColors: true, flatShading: true, transparent: true,
  }))
  const charcos = [0, 1].map(() => lote(scene, charcoGeo(), humedo(0.92), 55, 1))
  const medios = mediosGeo().map((g) => lote(scene, g, opaco, 28))
  const patas = lote(scene, pataGeo(), opaco, 130)
  const salpicones = lote(scene, salpiconGeo(), humedo(0.95), 45, 1)

  const chamusca = lote(scene, mancha(1, 22, 0.3), plano('#1c1012', 0.62), 8, 1)
  const escarcha = lote(scene, mancha(1, 26, 0.35), plano('#e4f6ff', 0.55), 6, 1)
  const puas = lote(scene, new THREE.ConeGeometry(0.2, 1, 5).translate(0, 0.5, 0),
    conAlfa(new THREE.MeshStandardMaterial({
      color: '#bfeaff', emissive: '#2d8fc4', emissiveIntensity: 0.3, roughness: 0.15, flatShading: true,
    })), 90)
  const terrones = lote(scene, ico(1, 0),
    conAlfa(new THREE.MeshStandardMaterial({ color: '#a9dcf8', emissive: '#1c5c86', emissiveIntensity: 0.4, roughness: 0.25, flatShading: true })), 40)
  const humo = lote(scene, ico(1, 1),
    conAlfa(new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true })), 60)
  const fuego = lote(scene, ico(1, 1), conAlfa(new THREE.MeshBasicMaterial()), 90)

  const todos = [...charcos, ...medios, patas, salpicones, chamusca, escarcha, puas, terrones, humo, fuego]
  // Los medios bichos que aún van por los aires, por el `uid` del bicho.
  const volando = new Map()
  // Lo que hay en el muro: si el tramo baja de ahí, se va con él.
  let enMuro = []

  const suelo = (x, z) => altura(x, z) + 0.09
  const ponSuelo = (l, x, z, datos) => l.pon({ x, z, y: suelo(x, z), ...datos })

  function charco(x, z, r, a) {
    ponSuelo(uno(charcos), x, z, { sx: r, sz: r * rr(0.7, 1), sy: 1, ry: -a, crece: 0.25 })
  }

  /** Una pata que sale despedida de (x, y, z) y se queda donde cae. */
  function pata(x, y, z, s, dx, dz, fuerza) {
    const a = rr(0, 6.3)
    patas.pon({
      x, y, z, sx: s, ry: rr(0, 6.3),
      v: {
        x: cos(a) * fuerza * 0.6 + dx * fuerza, y: rr(3, 7), z: sin(a) * fuerza * 0.6 + dz * fuerza,
        g: 24, giro: rr(-14, 14), suelo: suelo(x, z) - 0.04,
      },
    })
  }

  /** El tramo pegado al bicho, si hay muro donde pegarse, se salpica: en la cara y por arriba. */
  function salpica(x, z, s, segs) {
    for (const t of segs) {
      const alto = t.h * WH
      if (alto < 0.6) continue
      const k = max(0.08, min(0.92, ((x - t.a[0]) * t.dx + (z - t.a[1]) * t.dz) / t.len))
      const px = t.a[0] + t.dx * t.len * k
      const pz = t.a[1] + t.dz * t.len * k
      if (hypot(x - px, z - pz) > 0.9 + s * 1.2) continue
      const lado = (x - px) * -t.dz + (z - pz) * t.dx < 0 ? -1 : 1
      const nx = -t.dz * lado
      const nz = t.dx * lado
      const r = min(1.5, 0.35 + s * 0.55)
      const y = min(alto * 0.55, 1.3)
      // De pie, mirando hacia el bicho, con los chorretones hacia abajo.
      enMuro.push({ t, alto: t.h, l: salpicones, p: salpicones.pon({
        x: px + nx * 0.55, y, z: pz + nz * 0.55, ry: atan2(nx, nz), rx: PI / 2,
        sx: r * 0.8, sy: 1, sz: min(r, y) * 0.7,
      }) })
      enMuro.push({ t, alto: t.h, l: salpicones, p: salpicones.pon({
        x: px + nx * 0.1, y: alto + 0.18, z: pz + nz * 0.1, ry: atan2(t.dx, t.dz) + PI / 2,
        sx: r * 0.7, sy: 1, sz: r * 0.35,
      }) })
      return
    }
  }

  /**
   * Un bicho que revienta en (x, z): casta `k`, tamaño `s` y hacia dónde iba el tiro. El medio
   * cuerpo sigue al bicho (`sigue`) mientras vuele; `entero` en falso, se ha hecho añicos.
   */
  function revienta({ uid, x, z, k, s, dx, dz, entero }, segs) {
    const gigante = k === 2
    const a = atan2(dz, dx)
    const r = gigante ? 3.6 : 0.45 + s * 0.85
    charco(x + dx * r * 0.4, z + dz * r * 0.4, r, a)
    for (let i = 0; i < (gigante ? 6 : 0); i++) charco(x + rr(-4, 4), z + rr(-4, 4), rr(1.2, 2.4), rr(0, 6.3))
    for (let i = 0; i < (gigante ? 22 : s > 0.6 ? 3 : 2); i++) {
      pata(x + rr(-0.5, 0.5) * s, 0.6 + s, z + rr(-0.5, 0.5) * s, gigante ? rr(1.5, 2.4) : s * rr(1.2, 1.7),
        dx, dz, rr(2, gigante ? 9 : 6))
    }
    if (entero) {
      const talla = gigante ? 2.2 : 0.2 + s * 0.8
      for (let i = 0; i < (gigante ? 4 : 1); i++) {
        const lejos = gigante ? rr(1.2, 3) : 0
        const hacia = rr(0, 6.3)
        const l = medios[(floor(R() * 2) + i) % 2]
        const X = x + cos(hacia) * lejos
        const Z = z + sin(hacia) * lejos
        const p = l.pon({
          x: X, z: Z, y: suelo(X, Z) - 0.06, ry: rr(0, 6.3), sx: talla * rr(0.85, 1.1),
          sy: talla * 0.55, sz: talla, rz: 0,
        })
        if (!i && !gigante) volando.set(uid, { l, p })
      }
    }
    for (let i = 0; i < (gigante ? 3 : 1); i++) salpica(x + rr(-1, 1) * i, z + rr(-1, 1) * i, s, segs)
  }

  /** El medio cuerpo va con el bicho muerto `b` mientras la partida lo tenga por los aires. */
  function sigue(b) {
    const v = volando.get(b.uid)
    if (!v || v.p.fuera) return
    const { l, p } = v
    p.x = b.x
    p.z = b.z
    p.y = suelo(b.x, b.z) - 0.06 + b.y
    p.rz = b.fly ? b.rx : 0
    l.escribe(p)
    v.visto = true
  }

  /** Fuego, humo negro y suelo chamuscado. La tierra que salta la ponen las partículas. */
  function explota(x, z, r) {
    ponSuelo(chamusca, x, z, { sx: r * 1.1, sy: 1, ry: rr(0, 6.3), dura: 7, mengua: 0.15 })
    const K = new THREE.Color()
    for (let i = 0; i < 20; i++) {
      const centro = i < 5
      const a = rr(0, 6.3)
      const d = centro ? rr(0, 0.6) : rr(0.3, r * 0.65)
      const t = centro ? rr(0.35, 0.65) : rr(0.55, 1.05)
      fuego.pon({
        x: x + cos(a) * d, y: centro ? rr(0.8, 1.5) : rr(0.4, 1.8), z: z + sin(a) * d + (centro ? 0.5 : 0),
        sx: t, sy: t * 1.2, crece: 0.08, dura: rr(0.25, 0.55), mengua: 0.6,
        v: { x: cos(a) * d * 2, y: rr(1, 3), z: sin(a) * d * 2, g: -2, giro: 2 },
      }, centro ? K.set('#ffb040').multiplyScalar(2.2) : K.set('#ff5a10').multiplyScalar(1.4))
    }
    for (let i = 0; i < 11; i++) {
      const a = rr(0, 6.3)
      const d = rr(0, 1.5)
      const t = rr(0.55, 1.1)
      humo.pon({
        x: x + cos(a) * d, y: rr(1.2, 2.6), z: z + sin(a) * d - 0.8, sx: t, sy: t * 0.9,
        ry: rr(0, 6.3), crece: 0.3, dura: rr(0.9, 1.6), mengua: 0.55,
        v: { x: cos(a) * d, y: rr(1.2, 2.8), z: sin(a) * d, g: 0.6, giro: rr(-1, 1) },
      }, K.set(uno(['#241c1e', '#3a2c2a', '#55403a'])))
    }
  }

  /** Escarcha en el suelo, con púas hacia fuera y terrones de hielo. Dura lo que los congelados. */
  function hiela(x, z) {
    ponSuelo(escarcha, x, z, { sx: 4.4, sy: 1, ry: rr(0, 6.3), crece: 0.2, dura: 4, mengua: 0.2 })
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * PI * 2 + rr(-0.2, 0.2)
      // En el borde: dentro se tienen que ver los congelados.
      const d = rr(2.9, 4.3)
      const X = x + cos(a) * d
      const Z = z + sin(a) * d
      const alto = rr(0.5, 1.3)
      const grueso = rr(0.7, 1.1)
      puas.pon({
        x: X, z: Z, y: suelo(X, Z) - 0.1, ry: PI / 2 - a, rx: rr(0.25, 0.6),
        sx: grueso, sy: alto, sz: grueso, crece: 0.15, dura: rr(3.4, 4), mengua: 0.2,
      })
    }
    for (let i = 0; i < 9; i++) {
      const t = rr(0.45, 0.9)
      const a = rr(0, 6.3)
      const d = rr(3, 4.4)
      ponSuelo(terrones, x + cos(a) * d, z + sin(a) * d, {
        sx: t, sy: t * 0.35, sz: t * 0.85, ry: rr(0, 6.3), crece: 0.15, dura: 3.8, mengua: 0.25,
      })
    }
  }

  function avanza(dt, segs) {
    for (const [uid, v] of volando) {
      // Quien ya no está en la partida, o ha aterrizado, se queda en el suelo.
      if (v.visto && dt > 0) v.visto = false
      else if (dt > 0) {
        if (!v.p.fuera) {
          v.p.y = suelo(v.p.x, v.p.z) - 0.06
          v.p.rz = 0
          v.l.escribe(v.p)
        }
        volando.delete(uid)
      }
    }
    enMuro = enMuro.filter(({ t, alto, l, p }) => {
      if (p.fuera) return false
      if (segs[t.i].h >= alto - 0.05) return true
      l.quita(p)
      return false
    })
    for (const l of todos) l.avanza(dt)
  }

  return { revienta, sigue, explota, hiela, avanza }
}
