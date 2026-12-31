/**
 * Los cuerpos de la reina de la guarida. Los tres miran a +x, miden lo mismo y se animan igual:
 * patas, golpe de las armas al avisar, y los élitros, que se abren cuando está aturdida y dejan
 * los sacos al aire.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const { sin, cos, min, max, PI, random } = Math
const V = (x, y, z) => new THREE.Vector3(x, y, z)

/** Ruido pintado: manchas de dos tonos para la quitina, y el mismo grano como relieve. */
function textura(base, manchas, poros) {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')
  g.fillStyle = base
  g.fillRect(0, 0, 256, 256)
  for (const [color, n, r] of [[manchas, 260, 14], [poros, 1400, 2.4]]) {
    g.fillStyle = color
    for (let i = 0; i < n; i++) {
      g.globalAlpha = 0.15 + random() * 0.45
      g.beginPath()
      g.arc(random() * 256, random() * 256, 1 + random() * r, 0, PI * 2)
      g.fill()
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

const quitina = (base, manchas, poros, mas) => {
  const map = textura(base, manchas, poros)
  return new THREE.MeshPhysicalMaterial({
    map, bumpMap: map, bumpScale: 2.4, roughness: 0.42, metalness: 0.1,
    clearcoat: 0.7, clearcoatRoughness: 0.3, ...mas,
  })
}

/** Una masa blanda u ósea: una esfera estirada y abollada. */
function bulbo(x, y, z, rx, ry, rz, bollo = 0.06, pliegues = 0) {
  const g = new THREE.SphereGeometry(1, 40, 28)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const v = V(p.getX(i), p.getY(i), p.getZ(i))
    const k = 1 + bollo * sin(v.x * 7 + v.y * 5) * sin(v.z * 6 - v.y * 4) - pliegues * max(0, sin(v.x * 16)) ** 6
    p.setXYZ(i, v.x * rx * k + x, v.y * ry * k + y, v.z * rz * k + z)
  }
  g.computeVertexNormals()
  return g
}

/** Un trozo de pata o de brazo: un cono truncado de `a` a `b`. */
function tramo(a, b, ra, rb) {
  const d = b.clone().sub(a)
  const g = new THREE.CylinderGeometry(rb, ra, d.length(), 14, 4, false)
  g.translate(0, d.length() / 2, 0)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()))
  g.translate(a.x, a.y, a.z)
  return g
}

/** Una cadena de tramos con sus articulaciones, y púas en las que se le pidan. */
function miembro(puntos, radios, puas = 0) {
  const out = []
  for (let i = 0; i < puntos.length - 1; i++) {
    const [a, b] = [puntos[i], puntos[i + 1]]
    out.push(tramo(a, b, radios[i], radios[i + 1] * 0.85))
    out.push(bulbo(a.x, a.y, a.z, radios[i] * 1.18, radios[i] * 1.18, radios[i] * 1.18, 0.03))
    for (let k = 1; k <= puas; k++) {
      const q = a.clone().lerp(b, k / (puas + 1))
      const r = radios[i] + (radios[i + 1] - radios[i]) * (k / (puas + 1))
      out.push(tramo(q, q.clone().add(V(0.12, r + 0.45, 0)), r * 0.35, 0.02))
    }
  }
  return out
}

/** Una curva que se afila: cuernos, colmillos, guadañas. */
function garfio(a, c, b, r) {
  const curva = new THREE.QuadraticBezierCurve3(a, c, b)
  const out = []
  for (let i = 0; i < 9; i++) {
    out.push(tramo(curva.getPoint(i / 9), curva.getPoint((i + 1) / 9), r * (1 - i / 9.2), r * (1 - (i + 1) / 9.2) + 0.01))
  }
  return out
}

function junta(padre, geos, mat, sombra = true) {
  const m = new THREE.Mesh(mergeGeometries(geos.flat(Infinity).map((g) => (g.index ? g.toNonIndexed() : g))), mat)
  m.castShadow = sombra
  m.receiveShadow = true
  padre.add(m)
  return m
}

const grupo = (padre, x = 0, y = 0, z = 0) => {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  padre.add(g)
  return g
}

/**
 * El armazón que comparten: el grupo, los materiales y la animación. `monta` pone la carne y
 * apunta en `piezas` lo que se mueve.
 */
function reina(scene, colores, monta) {
  const g = new THREE.Group()
  g.visible = false
  // A la medida de lo que las reglas le dan de cuerpo.
  g.scale.setScalar(0.85)
  scene.add(g)
  const piel = quitina(...colores.piel)
  const coraza = quitina(...colores.coraza, { side: THREE.DoubleSide })
  const hueso = quitina(...colores.hueso, { roughness: 0.3 })
  const ojos = new THREE.MeshStandardMaterial({ color: '#000', emissive: colores.ojos, emissiveIntensity: 2.6 })
  const saco = new THREE.MeshStandardMaterial({ color: '#1a2604', emissive: colores.saco, emissiveIntensity: 0.9, roughness: 0.25 })
  const velo = new THREE.MeshPhysicalMaterial({ color: colores.saco, transparent: true, opacity: 0.34, roughness: 0.08, clearcoat: 1, depthWrite: false })
  const cuerpo = grupo(g)
  const piezas = { patas: [], armas: [], elitros: [], bocas: [], colas: [] }

  const api = {
    cuerpo, piezas, piel, coraza, hueso, ojos, saco,
    /** Los sacos de huevos: la yema que brilla dentro de una bolsa transparente. */
    sacos(padre, lista) {
      junta(padre, lista.map(([x, y, z, r]) => bulbo(x, y, z, r * 0.62, r * 0.7, r * 0.62, 0.14)), saco, false)
      junta(padre, lista.map(([x, y, z, r]) => bulbo(x, y, z, r, r * 1.08, r, 0.05)), velo, false)
    },
    /** Dos medias cúpulas unidas por el lomo: cerradas tapan, abiertas se levantan. */
    elitros(x, y, rx, ry, rz) {
      for (const lado of [1, -1]) {
        const h = grupo(cuerpo, x, y + ry * 0.55, 0)
        const geo = new THREE.SphereGeometry(1, 28, 14, lado > 0 ? 0 : PI, PI, 0, PI * 0.52)
        geo.scale(rx, ry, rz)
        geo.translate(0, -ry * 0.55, 0)
        junta(h, [geo], coraza)
        // El reborde, que marca dónde se abre.
        junta(h, miembro([V(rx * 0.7, ry * 0.17, lado * 0.06), V(0, ry * 0.47, lado * 0.06), V(-rx * 0.7, ry * 0.17, lado * 0.06)], [0.12, 0.17, 0.08]), hueso)
        piezas.elitros.push({ h, lado })
      }
    },
    /** Una pata de tres tramos, desde la cadera. */
    pata(x, y, z, lado, adelante, alcance, fase, grosor = 0.42) {
      const p = grupo(g, x, y, z * lado)
      junta(p, miembro([
        V(0, 0, 0), V(adelante * 0.5, 2.1, lado * alcance * 0.55),
        V(adelante * 0.85, -y + 1.9, lado * alcance * 0.9), V(adelante * 1.1, -y + 0.05, lado * alcance),
      ], [grosor * 1.25, grosor, grosor * 0.6, 0.05], 2), piel)
      piezas.patas.push({ p, fase, y })
    },
  }
  monta(api)

  let caida = 0
  let paso = 0
  let abre = 0
  let alza = 0
  return {
    g,
    pinta(b, dt, t, { amaga = false, abierta = false } = {}) {
      g.visible = !!b
      if (!b) return
      if (!b.dead) {
        g.position.set(b.x, 0, b.z)
        g.rotation.y = -b.a
        caida = 0
      } else caida = min(1, caida + dt * 0.7)
      g.rotation.x = caida * 0.45
      g.position.y = -caida * 1.6
      paso += dt * (b.carga > 0 ? 17 : b.run ? 7 : 0)
      const suave = 1 - Math.exp(-dt * 9)
      abre += ((abierta || b.dead ? 1 : 0) - abre) * suave
      alza += ((amaga ? 1 : b.wind > 0 ? 0.6 : 0) - alza) * suave
      for (const { p, fase, y } of piezas.patas) {
        const s = sin(paso + fase * PI)
        p.rotation.y = b.dead ? 0 : s * 0.2
        p.position.y = y + (b.dead ? 0 : max(0, s) * 0.3)
      }
      for (const { h, lado } of piezas.elitros) {
        h.rotation.x = -lado * abre * 1.15
        h.rotation.y = lado * abre * 0.25
      }
      piezas.armas.forEach(({ p, lado }, i) => {
        p.rotation.z = alza * 0.75 + (b.dead ? -0.3 : sin(t * 1.7 + i * 2) * 0.05)
        p.rotation.y = -lado * alza * 0.25
      })
      piezas.bocas.forEach(({ p, lado }) => { p.rotation.y = lado * (0.05 + (sin(t * 5) + 1) * 0.1 + alza * 0.3) })
      piezas.colas.forEach(({ p, i }) => { p.rotation.z = sin(t * 1.6 - i * 0.5) * 0.05 + alza * 0.1 * (i ? 1 : 0.4) })
      // Aturdida se desploma y tiembla.
      cuerpo.position.y = b.dead ? 0 : sin(t * 2.2) * 0.13 - abre * 0.7
      cuerpo.rotation.x = abre && !b.dead ? sin(t * 23) * 0.02 * abre : 0
      cuerpo.scale.setScalar(1 + (b.dead ? 0 : sin(t * 2.2) * 0.008))
      saco.emissiveIntensity = b.dead ? 0.1 : 0.8 + sin(t * 4) * 0.35 + abre * 1.6
      piel.emissive.set('#ff5030')
      piel.emissiveIntensity = b.golpe > 0 ? 0.1 * (abierta ? 3 : 1) : 0
      ojos.emissiveIntensity = b.dead ? 0 : abierta ? 0.5 : 2.6
    },
  }
}

/** A · La matriarca: una termita colosal, casi toda vientre. */
const matriarca = (scene) => reina(scene, {
  piel: ['#9a5a43', '#4a1f1c', '#d8a27a'], coraza: ['#3d1a12', '#1a0806', '#8a4a22'],
  hueso: ['#d9bf90', '#8a6534', '#f5e8c8'], ojos: '#ffb020', saco: '#b6ff1f',
}, ({ cuerpo, piezas, piel, coraza, hueso, ojos, sacos, elitros, pata }) => {
  junta(cuerpo, [
    bulbo(-2.8, 2.7, 0, 2.3, 2, 2.3, 0.05, 0.07), bulbo(-5.3, 2.6, 0, 2.7, 2.3, 2.7, 0.06, 0.09),
    bulbo(-7.9, 2.2, 0, 2.2, 1.9, 2.2, 0.07, 0.09), bulbo(-9.8, 1.6, 0, 1.3, 1.2, 1.3, 0.08, 0.06),
    bulbo(0, 3, 0, 1.7, 1.45, 1.6),
  ], piel)
  sacos(cuerpo, [-3, -4.4, -5.8, -7.2, -8.4].flatMap((x, i) => [1, -1].flatMap((l) => [
    [x, 2.1 + (i % 2) * 0.5, l * (2.35 - (i > 3 ? 0.6 : 0)), 0.72], [x - 0.6, 3.5, l * 1.7, 0.5],
  ])).concat([[-4.2, 4.6, 0.4, 0.6], [-6.2, 4.7, -0.5, 0.7], [-10.6, 1.5, 0, 0.7]]))
  elitros(-3.2, 3.9, 2.4, 1.6, 2.6)
  elitros(-6.6, 3.8, 2.3, 1.55, 2.8)
  junta(cuerpo, [bulbo(0, 3.7, 0, 1.75, 1.1, 1.75, 0.09)], coraza)
  const cabeza = grupo(cuerpo, 2.1, 3.1, 0)
  junta(cabeza, [bulbo(0.3, 0, 0, 1.25, 0.95, 1.1), bulbo(1.2, -0.25, 0, 0.7, 0.55, 0.8)], coraza)
  junta(cabeza, [1, -1].flatMap((l) => [
    garfio(V(-0.1, 0.6, l * 0.5), V(-0.6, 2.6, l * 1.4), V(0.9, 3.1, l * 2.1), 0.3),
    garfio(V(1.4, 0.4, l * 0.35), V(3.6, 2.2, l * 1.2), V(5, 1.2, l * 2.2), 0.09),
  ]), hueso)
  junta(cabeza, [1, -1].flatMap((l) => [0, 1, 2].map((i) => bulbo(1.35 - i * 0.28, 0.25 + i * 0.2, l * (0.55 + i * 0.22), 0.17, 0.15, 0.17, 0))), ojos, false)
  for (const lado of [1, -1]) {
    const m = grupo(cabeza, 1.3, -0.5, lado * 0.6)
    junta(m, [garfio(V(0, 0, 0), V(1.9, -0.2, lado * 1.3), V(2.5, -0.6, -lado * 0.3), 0.32)], hueso)
    piezas.bocas.push({ p: m, lado: -lado })
  }
  ;[[0.9, 0.9], [-0.9, 0], [-2.8, -1]].forEach(([x, adelante], i) => {
    for (const lado of [1, -1]) pata(x, 2.6, 1.5, lado, adelante, 3.9, (i + (lado > 0 ? 0 : 1)) % 2)
  })
})

/** B · La segadora: tronco erguido y dos guadañas, como una mantis. */
const segadora = (scene) => reina(scene, {
  piel: ['#26321f', '#0c1209', '#62743a'], coraza: ['#4a0f14', '#1c0407', '#a3302a'],
  hueso: ['#cfc7a4', '#5d6b3c', '#f0ecd2'], ojos: '#ff2a18', saco: '#ffd21f',
}, ({ cuerpo, piezas, piel, coraza, hueso, ojos, sacos, elitros, pata }) => {
  junta(cuerpo, [
    bulbo(-2.6, 2.9, 0, 2, 1.4, 1.6, 0.04, 0.08), bulbo(-4.9, 3, 0, 2.4, 1.6, 1.9, 0.05, 0.1),
    bulbo(-7.3, 3.3, 0, 1.8, 1.2, 1.4, 0.07, 0.1), bulbo(-8.9, 3.8, 0, 0.9, 0.7, 0.8),
    ...miembro([V(-1, 2.9, 0), V(0.4, 3.8, 0), V(1.2, 5.3, 0), V(1.9, 6.6, 0)], [1.3, 1, 0.75, 0.55]),
  ], piel)
  junta(cuerpo, [
    bulbo(0.5, 4.3, 0, 1.05, 1.5, 1.25, 0.08), bulbo(1.35, 5.7, 0, 0.7, 1, 0.85, 0.08),
    garfio(V(-1.4, 4, 0), V(-2.2, 6.4, 0), V(-0.8, 7.6, 0), 0.4),
  ], coraza)
  sacos(cuerpo, [-3, -4.4, -5.8, -7.1].flatMap((x, i) => [1, -1].map((l) => [x, 2.2 + i * 0.12, l * (1.45 + (i === 1 ? 0.3 : 0)), 0.62]))
    .concat([[-4, 4.4, 0.3, 0.55], [-5.6, 4.6, -0.3, 0.65]]))
  elitros(-4.7, 3.7, 3.7, 1.35, 2.15)
  const cabeza = grupo(cuerpo, 2.3, 7, 0)
  junta(cabeza, [bulbo(0.2, 0, 0, 0.8, 0.65, 1.15, 0.03), bulbo(0.8, -0.45, 0, 0.55, 0.55, 0.5)], piel)
  junta(cabeza, [1, -1].flatMap((l) => [
    garfio(V(-0.3, 0.3, l * 0.3), V(-1.8, 1.9, l * 0.7), V(-3, 1.6, l * 1.3), 0.3),
    garfio(V(-0.1, 0.4, l * 0.7), V(-0.4, 2.2, l * 1.4), V(0.6, 2.6, l * 2), 0.2),
    garfio(V(1, -0.8, l * 0.3), V(2, -1.5, l * 0.7), V(1.7, -2.1, l * 0.05), 0.2),
  ]), hueso)
  junta(cabeza, [1, -1].map((l) => bulbo(0.45, 0.15, l * 0.95, 0.45, 0.4, 0.45, 0)), ojos, false)
  for (const lado of [1, -1]) {
    const brazo = grupo(cuerpo, 1.1, 5.2, lado * 0.8)
    junta(brazo, miembro([V(0, 0, 0), V(0.9, -1.3, lado * 1.6), V(2.6, 0.9, lado * 1.9)], [0.55, 0.45, 0.36], 3), piel)
    junta(brazo, [
      garfio(V(2.6, 0.9, lado * 1.9), V(6.2, 0.6, lado * 1.9), V(5.6, -3.4, lado * 0.7), 0.42),
      [1, 2, 3, 4].map((k) => tramo(V(2.8 + k * 0.62, 0.65 - k * k * 0.12, lado * 1.85), V(2.5 + k * 0.62, -0.1 - k * k * 0.16, lado * 1.75), 0.13, 0.01)),
    ], hueso)
    piezas.armas.push({ p: brazo, lado })
  }
  ;[[-1.2, 1.4], [-3, -1.4]].forEach(([x, adelante], i) => {
    for (const lado of [1, -1]) pata(x, 2.8, 1, lado, adelante, 4.2, (i + (lado > 0 ? 0 : 1)) % 2, 0.36)
  })
})

/** C · La acorazada: baja y ancha, con pinzas y una cola que se arquea sobre el lomo. */
const acorazada = (scene) => reina(scene, {
  piel: ['#2b2430', '#0d0a12', '#6a5a70'], coraza: ['#17131c', '#060509', '#5b3a24'],
  hueso: ['#c98a3c', '#6e3a14', '#f2c680'], ojos: '#ff6a10', saco: '#3dffb0',
}, ({ cuerpo, piezas, piel, coraza, hueso, ojos, sacos, elitros, pata, saco }) => {
  junta(cuerpo, [
    bulbo(0.2, 2.2, 0, 2.4, 1.2, 2.5), bulbo(-2.4, 2.3, 0, 2.2, 1.3, 2.9, 0.05, 0.07),
    bulbo(-4.8, 2.2, 0, 2, 1.2, 2.4, 0.06, 0.08),
  ], piel)
  junta(cuerpo, [
    bulbo(0.6, 3, 0, 2.1, 0.95, 2.45, 0.1),
    [1, -1].flatMap((l) => [-0.4, -2.4, -4.4].map((x) => garfio(V(x, 2.6, l * 2.5), V(x - 0.2, 3.2, l * 3.7), V(x - 1.5, 2.6, l * 4.1), 0.45))),
  ], coraza)
  sacos(cuerpo, [-2, -3.4, -4.8].flatMap((x) => [1, -1].map((l) => [x, 3.1, l * 0.95, 0.8]))
    .concat([[-2.7, 3.5, 0, 0.6], [-4.1, 3.4, 0, 0.6], [-5.7, 2.7, 0, 0.7]]))
  elitros(-2.5, 3.2, 2, 1.35, 2.85)
  elitros(-4.9, 3, 1.8, 1.25, 2.3)
  // La cola: cada eslabón cuelga del anterior, así se mueve entera.
  let anterior = grupo(cuerpo, -6.2, 2.3, 0)
  ;[[-1.3, 0.9, 1], [-0.7, 1.6, 0.88], [0.4, 1.7, 0.78], [1.5, 1.2, 0.68], [1.8, 0.2, 0.6]].forEach(([dx, dy, r], i) => {
    junta(anterior, [tramo(V(0, 0, 0), V(dx, dy, 0), r, r * 0.8)], piel)
    junta(anterior, [bulbo(dx * 0.5, dy * 0.5, 0, r * 1.15, r * 1.05, r * 1.2, 0.08)], coraza)
    piezas.colas.push({ p: anterior, i })
    anterior = grupo(anterior, dx, dy, 0)
  })
  junta(anterior, [bulbo(0.4, -0.2, 0, 0.9, 0.75, 0.75)], saco, false)
  junta(anterior, [garfio(V(1.1, -0.3, 0), V(2.6, -0.6, 0), V(2.4, -2.2, 0), 0.45)], hueso)
  const cabeza = grupo(cuerpo, 2.6, 2.3, 0)
  junta(cabeza, [bulbo(0, 0, 0, 1, 0.8, 1.3)], coraza)
  junta(cabeza, [1, -1].flatMap((l) => [0, 1].map((i) => bulbo(0.85 - i * 0.3, 0.45 + i * 0.12, l * (0.35 + i * 0.4), 0.18, 0.16, 0.18, 0))), ojos, false)
  for (const lado of [1, -1]) {
    const m = grupo(cabeza, 0.8, -0.3, lado * 0.45)
    junta(m, [garfio(V(0, 0, 0), V(1.4, 0, lado * 0.8), V(1.7, -0.5, -lado * 0.2), 0.28)], hueso)
    piezas.bocas.push({ p: m, lado: -lado })
    const brazo = grupo(cuerpo, 1.6, 2.4, lado * 1.8)
    junta(brazo, miembro([V(0, 0, 0), V(1.2, 0.9, lado * 2.2), V(3.3, 0.2, lado * 2)], [0.6, 0.55, 0.45], 1), piel)
    junta(brazo, [bulbo(4.3, 0.2, lado * 1.9, 1.35, 0.75, 0.9, 0.08)], coraza)
    junta(brazo, [
      garfio(V(5, 0.3, lado * 2.3), V(7, 0.6, lado * 2.5), V(7.2, 0.1, lado * 1.2), 0.42),
      garfio(V(5, 0, lado * 1.4), V(6.4, -0.1, lado * 0.6), V(7, 0, lado * 1.1), 0.3),
    ], hueso)
    piezas.armas.push({ p: brazo, lado })
  }
  ;[[0.4, 0.9], [-1.5, 0.2], [-3.2, -0.7], [-4.8, -1.6]].forEach(([x, adelante], i) => {
    for (const lado of [1, -1]) pata(x, 2.2, 1.9, lado, adelante, 3.6, (i + (lado > 0 ? 0 : 1)) % 2, 0.34)
  })
})

export const REINAS = [
  { clave: 'matriarca', nombre: 'A · La matriarca', crea: matriarca },
  { clave: 'segadora', nombre: 'B · La segadora', crea: segadora },
  { clave: 'acorazada', nombre: 'C · La acorazada', crea: acorazada },
]
