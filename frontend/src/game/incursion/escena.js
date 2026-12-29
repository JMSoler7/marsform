/**
 * El dibujo de la incursión. Los bichos, los efectos, los restos y los autómatas son los de «La
 * muralla» (`../muralla/`): aquí solo está lo propio, el cañón, el nido, los túneles y la pista de la
 * zona (hielo, vetas o huellas).
 */
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { cuerpoAutomata } from '../muralla/automatas'
import { crearBarras } from '../muralla/barras'
import { animaBicho, cuerpoBicho, moldesDeBicho, visteBicho } from '../muralla/bichos'
import { COLORES } from '../muralla/colores'
import { crearEfectos } from '../muralla/efectos'
import { azar } from '../muralla/geometria'
import { brillo, ico, malla, materiales, pon, tinta } from '../muralla/modelos'
import { B, C, luces, T, une, varios } from '../muralla/piezas'
import { crearRestos } from '../muralla/restos'
import { CARGA } from './simulacion'

const { PI, cos, sin, min, max, abs, hypot, floor } = Math
const BANDAS = ['#a9582f', '#8a4229', '#c0693c', '#7a3524', '#b5623a', '#6b2f24']
// Con hielo o con vetas, las paredes cambian de color en una de cada dos franjas.
const TENIDAS = { hielo: ['#a9dcea', 0.75], deposito: ['#e0a63a', 0.6] }
// Un solo píxel inválido, y el resplandor lo extiende en un recuadro negro: se limpian antes.
const LIMPIA = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `
    varying vec2 u;
    void main() {
      u = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    varying vec2 u;
    void main() {
      vec4 c = texture2D(tDiffuse, u);
      bvec3 bien = bvec3(c.r >= 0.0 && c.r < 1e4, c.g >= 0.0 && c.g < 1e4, c.b >= 0.0 && c.b < 1e4);
      gl_FragColor = all(bien) ? c : vec4(0.0, 0.0, 0.0, 1.0);
    }`,
}

export function crearEscena(lienzo, J) {
  const canon = J.canon
  const calma = matchMedia('(prefers-reduced-motion: reduce)').matches
  const ren = new THREE.WebGLRenderer({
    canvas: lienzo, antialias: true, powerPreference: 'high-performance',
  })
  ren.setPixelRatio(min(devicePixelRatio, 1.5))
  ren.shadowMap.enabled = true
  ren.shadowMap.type = THREE.PCFShadowMap
  ren.toneMapping = THREE.ACESFilmicToneMapping
  ren.toneMappingExposure = 1.1
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#5a2a2c')
  scene.fog = new THREE.Fog('#5a2a2c', 36, 74)
  const cam = new THREE.PerspectiveCamera(38, 1, 1, 160)
  scene.add(new THREE.HemisphereLight('#ffc4a0', '#56306a', 1.5))
  const sol = new THREE.DirectionalLight('#ffb070', 3.4)
  sol.castShadow = true
  sol.shadow.mapSize.set(2048, 2048)
  Object.assign(sol.shadow.camera, { left: -32, right: 32, top: 28, bottom: -28, near: 1, far: 90 })
  sol.shadow.bias = -0.0006
  sol.shadow.normalBias = 0.05
  scene.add(sol, sol.target)
  const comp = new EffectComposer(ren)
  comp.addPass(new RenderPass(scene, cam))
  comp.addPass(new ShaderPass(LIMPIA))
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.5, 0.9)
  comp.addPass(bloom)
  comp.addPass(new OutputPass())
  function mide() {
    const w = lienzo.clientWidth || innerWidth
    const h = lienzo.clientHeight || innerHeight
    ren.setSize(w, h, false)
    comp.setPixelRatio(ren.getPixelRatio())
    comp.setSize(w, h)
    cam.aspect = w / h
    cam.fov = w / h < 1.4 ? 50 : 38
    cam.updateProjectionMatrix()
  }
  addEventListener('resize', mide)
  mide()

  const mat = materiales()
  const fx = crearEfectos(scene)
  const barras = crearBarras(lienzo, { calma })
  // Los túneles abiertos llevan la misma barra que el gigante.
  const bocas = J.tuneles.map((u) => ({
    uid: `tunel-${u.i}`, barra: true, x: u.x, z: u.z, d: { s: 1 }, hp0: u.max,
    get hp() { return u.hp },
    get dead() { return u.sellado },
    get estallidos() { return u.estallidos },
  }))
  // Aquí el gigante está metido en faena cuando despierta; el túnel, cuando lo tienes cerca.
  const entrado = (b) => (b.barra ? hypot(b.x - J.yo.x, b.z - J.yo.z) < 18 : !b.dormido)
  const pintaBarras = (dt) => barras.pinta(cam, [...J.bichos, ...bocas], dt, entrado)
  const restos = crearRestos(scene, () => 0)
  const R = azar(31)
  const rr = (a, b) => a + R() * (b - a)

  // ---------- la pista de la zona: se ve dentro ----------
  /** Puntos del pie de la pared, repartidos, con hacia dónde queda el cañón. */
  function alPie(cuantos) {
    const xs = canon.nodos.map((n) => n[0])
    const zs = canon.nodos.map((n) => n[1])
    const hechos = []
    for (let i = 0; i < 30000 && hechos.length < cuantos; i++) {
      const x = rr(Math.min(...xs) - 14, Math.max(...xs) + 14)
      const z = rr(Math.min(...zs) - 14, Math.max(...zs) + 14)
      const w = canon.pared(x, z)
      if (w.d < -0.6 || w.d > 0.3 || hechos.some((o) => hypot(o.x - x, o.z - z) < 4)) continue
      hechos.push({ x, z, a: Math.atan2(w.pz - z, w.px - x) })
    }
    return hechos
  }

  function pintaPista() {
    if (J.pista === 'hielo' || J.pista === 'deposito') {
      const hielo = J.pista === 'hielo'
      const cristales = alPie(90).map(({ x, z, a }) => varios(4, (i) => {
        const alto = rr(1.1, i ? 2.2 : 3.6)
        const [bx, bz] = [x + rr(-0.8, 0.8), z + rr(-0.8, 0.8)]
        // Salen de la pared, inclinados hacia dentro.
        return T('#fff', [bx, 0, bz], [bx + cos(a) * rr(0.2, 1.2), alto, bz + sin(a) * rr(0.2, 1.2)],
          rr(0.25, 0.45), 0.02, 5)
      }))
      malla(scene, une(cristales), new THREE.MeshStandardMaterial({
        color: hielo ? '#cdf1ff' : '#ffc24a', emissive: hielo ? '#4fb8e8' : '#ff9a10',
        emissiveIntensity: hielo ? 0.55 : 0.75, roughness: 0.2, metalness: hielo ? 0.1 : 0.5,
        flatShading: true,
      }), false)
    } else if (J.pista === 'gigante') {
      // Huellas de tres dedos, del nido hacia la salida, a un lado y a otro.
      const huellas = []
      const ruta = canon.camino.map((i) => canon.nodos[i])
      let paso = 0
      for (let i = 1; i < ruta.length; i++) {
        const [ax, az] = ruta[i - 1]
        const [bx, bz] = ruta[i]
        const largo = hypot(bx - ax, bz - az)
        const g = Math.atan2(az - bz, ax - bx)
        for (let q = 3; q < largo; q += 5.5) {
          const lado = paso++ % 2 ? 1.4 : -1.4
          const x = ax + ((bx - ax) * q) / largo - sin(g) * lado
          const z = az + ((bz - az) * q) / largo + cos(g) * lado
          const pieza = (d, giro, r, estira) => pon(
            new THREE.CircleGeometry(r, 10).rotateX(-PI / 2),
            x + cos(g + giro) * d, 0.2, z + sin(g + giro) * d, estira, 1, 1, 0, -(g + giro))
          huellas.push(pieza(0, 0, 0.95, 1.15))
          for (const giro of [-0.7, 0, 0.7]) huellas.push(pieza(1.6, giro, 0.34, 2))
        }
      }
      malla(scene, une(huellas),
        new THREE.MeshBasicMaterial({ color: '#2a0f14', transparent: true, opacity: 0.75 }), false)
    }
  }

  // ---------- el cañón: el suelo sube en escalones donde empieza la pared ----------
  {
    const xs = canon.nodos.map((n) => n[0])
    const zs = canon.nodos.map((n) => n[1])
    const [x0, x1] = [Math.min(...xs) - 34, Math.max(...xs) + 34]
    const [z0, z1] = [Math.min(...zs) - 40, Math.max(...zs) + 30]
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, Math.round((x1 - x0) / 0.9),
      Math.round((z1 - z0) / 0.9)).rotateX(-PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2)
    const p = g.attributes.position
    const c = new Float32Array(p.count * 3)
    const K = new THREE.Color()
    const tenida = TENIDAS[J.pista]
    const tinte = new THREE.Color(tenida?.[0])
    const [claro, hondo] = [new THREE.Color('#d9ab80'), new THREE.Color('#2e1428')]
    const ruido = (x, z) => sin(x * 0.31 + sin(z * 0.23) * 2) * 0.5 + sin(z * 0.37 + x * 0.11) * 0.3
      + sin((x - z) * 0.9) * 0.2
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + rr(-0.25, 0.25)
      const z = p.getZ(i) + rr(-0.25, 0.25)
      const n = ruido(x, z)
      const w = canon.pared(x, z)
      const d = w.d + n * 0.5
      const e = max(0, d) / 2.1
      const k = floor(e)
      const f = min(1, (e - k) * 3.2)
      // La pared de delante, la que tiene el cañón detrás, más baja: no tapa.
      const delante = d <= 0 ? 0 : min(1, max(0, (w.d - canon.pared(x, z - 1).d - 0.1) * 5))
      const alto = d <= 0 ? n * 0.1 : min(9, (k + f) * 2.1) * (1 - 0.45 * delante)
      p.setXYZ(i, x, alto, z)
      if (d <= 0.1) {
        const nido = max(0, 1 - hypot(x - canon.nido[0], z - canon.nido[1]) / 24)
        K.set('#b07a58').lerp(claro, min(1, max(0, n * 0.6 + 0.4))).lerp(hondo, min(0.8, nido * 1.1))
      } else {
        const banda = floor(alto / 1.05)
        K.set(BANDAS[banda % BANDAS.length])
        if (tenida && banda % 2 === 0) K.lerp(tinte, tenida[1])
        K.multiplyScalar(f < 1 ? 0.5 : 0.72)
      }
      K.toArray(c, i * 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3))
    const plana = g.toNonIndexed()
    g.dispose()
    plana.computeVertexNormals()
    malla(scene, plana,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }))
    const piedras = []
    for (let i = 0; i < 700 && piedras.length < 130; i++) {
      const x = rr(x0 + 20, x1 - 20)
      const z = rr(z0 + 20, z1 - 20)
      const { d } = canon.pared(x, z)
      if (d <= -1.3 || d >= 0.4) continue
      const s = rr(0.25, 0.9)
      piedras.push(pon(tinta(ico(s, 0), BANDAS[i % 6]), x, s * 0.3, z, 1, 0.8, 1, rr(0, 3), rr(0, 3), 0))
    }
    if (piedras.length) malla(scene, une(piedras), mat.VC)
  }
  pintaPista()
  // La salida: el portón y una baliza.
  malla(scene, une(C('#8f959e', 0.8, 5, 1.2, -5.5, 2.5, -5), C('#8f959e', 0.8, 5, 1.2, -5.5, 2.5, 5),
    C('#6c727b', 1, 1, 11, -5.5, 5.2, 0), C('#e0a33a', 1.06, 0.35, 11.05, -5.5, 4.75, 0)), mat.METAL)
  malla(scene, luces(C('#fff', 0.2, 0.3, 8.6, -4.95, 5.2, 0)), brillo('#7df0ff', 2.6), false)
  const disco = (color, escala) => {
    const m = fx.discoPlano(fx.aro, true)
    m.visible = true
    m.material.color.set(color)
    m.scale.setScalar(escala)
    return m
  }
  const baliza = disco('#7df0ff', 6)
  baliza.position.set(canon.salida[0], 0.25, canon.salida[1])

  // El nido: el núcleo, los huevos y las costillas.
  const [nx, nz] = canon.nido
  const costillas = varios(9, (i) => {
    const a = (i / 9) * PI * 2
    const en = (r, y) => [nx + cos(a) * r, y, nz + sin(a) * r]
    return i === 4 || i === 5 ? [] : [
      T('#3a1c30', en(4.2, 0), en(3.6, 3.2), 0.5, 0.36, 6),
      T('#4a2440', en(3.6, 3.2), en(1.5, 5), 0.36, 0.06, 6),
    ]
  })
  const huevos = varios(34, () => {
    const a = rr(0, 6.3)
    const q = rr(6.5, 9.5)
    return B(['#c98a5a', '#a86a48', '#d9a06a'][floor(R() * 3)], rr(0.4, 0.75), nx + cos(a) * q, 0.4,
      nz + sin(a) * q, 0.85, 1.25, 0.85, 1)
  })
  malla(scene, une(costillas, huevos), mat.METAL)
  const nucleo = malla(scene, ico(1.9, 2), new THREE.MeshStandardMaterial({
    color: '#4a1a2c', emissive: '#c8f04a', emissiveIntensity: 0.55, roughness: 0.25, flatShading: true,
  }))
  nucleo.position.set(nx, 2, nz)
  const luzNido = new THREE.PointLight('#c8f04a', 34, 24, 1.5)
  luzNido.position.set(nx, 4, nz)
  scene.add(luzNido)
  const zona = disco('#8a5a18', CARGA.cerca / 0.89)
  zona.position.set(nx, 0.3, nz)
  const bomba = new THREE.Group()
  bomba.position.set(nx - 3.1, 0, nz + 1.2)
  scene.add(bomba)
  malla(bomba, une(C('#d9a13a', 1.2, 0.8, 0.9, 0, 0.45, 0), C('#23252a', 1.25, 0.2, 0.95, 0, 0.45, 0),
    T('#4b4e57', [0.3, 0.8, 0], [0.3, 1.6, 0], 0.05, 0.03, 6)), mat.METAL)
  const piloto = malla(bomba, new THREE.SphereGeometry(0.16, 10, 8), brillo('#ff3018', 4), false)
  piloto.position.set(0.3, 1.65, 0)
  malla(scene, une(canon.grietas.map(([x, z]) => [
    T('#160b0c', [x, 0, z], [x, 0.18, z], 2.4, 2.2, 16),
    varios(12, (k) => {
      const a = (k / 12) * PI * 2
      return pon(tinta(ico(0.7, 0), ['#4a2440', '#6b2f24'][k % 2]), x + cos(a) * 2.5, 0.2,
        z + sin(a) * 2.5, 1, 0.9, 1, 0, a)
    }),
  ])), mat.VC)

  // Los túneles: abiertos y sellados.
  const tuneles = J.tuneles.map(({ x, z }) => {
    const abierto = new THREE.Group()
    const cerrado = new THREE.Group()
    scene.add(abierto, cerrado)
    malla(abierto, une(
      T('#160b0c', [x, 0.05, z], [x, 0.3, z], 1.7, 1.6, 16),
      varios(13, (k) => {
        const a = (k / 13) * PI * 2
        return pon(tinta(ico(0.68, 0), BANDAS[k % 3]), x + cos(a) * 1.95, 0.25, z + sin(a) * 1.95,
          1, 1.2, 1, 0, a)
      }),
      varios(5, (k) => T('#33292a', [x + cos(k * 1.3) * 1.5, 0.2, z + sin(k * 1.3) * 1.5],
        [x + cos(k * 1.3), 2.2, z + sin(k * 1.3)], 0.17, 0.02, 5))), mat.VC)
    const luz = malla(abierto, new THREE.CircleGeometry(1.2, 24).rotateX(-PI / 2),
      brillo('#ff5a1e', 0.9), false)
    luz.position.set(x, 0.33, z)
    malla(cerrado, une(varios(16, () => {
      const a = rr(0, 6.3)
      const q = rr(0, 2)
      return pon(tinta(ico(rr(0.5, 1), 0), ['#6b3a28', '#4a2a22', '#8a4229'][floor(R() * 3)]),
        x + cos(a) * q, 0.3, z + sin(a) * q, 1, 0.8, 1, rr(0, 3), rr(0, 3))
    })), mat.VC)
    return { abierto, cerrado, luz }
  })
  // El recambio del desvío.
  let recambio = null
  if (canon.desvio) {
    recambio = new THREE.Group()
    recambio.position.set(canon.desvio[0], 0, canon.desvio[1])
    scene.add(recambio)
    malla(recambio, une(C('#4f7f86', 1.6, 1, 1.1, 0, 0.6, 0), C('#d9a13a', 1.65, 0.22, 1.15, 0, 0.65, 0),
      C('#e8e1d4', 0.6, 0.6, 0.6, 0.1, 1.4, 0)), mat.METAL)
    malla(recambio, luces(C('#fff', 0.14, 0.5, 0.62, 0.1, 1.4, 0), C('#fff', 0.5, 0.14, 0.62, 0.1, 1.4, 0)),
      brillo('#6ff0b4', 2.5), false)
  }

  // ---------- los autómatas ----------
  const cuerpos = [J.yo, ...J.escolta].map((m) => {
    const g = new THREE.Group()
    const sano = cuerpoAutomata(m.chasis, mat, m.nivel, false, m.mejoras)
    const roto = cuerpoAutomata(m.chasis, mat, m.nivel, true, m.mejoras)
    g.add(sano.b, roto.b)
    if (m.yo) g.scale.setScalar(1.12)
    scene.add(g)
    const halo = disco(m.yo ? '#7df0ff' : COLORES[m.chasis] ?? '#e2f6fc', 2)
    return { g, sano, roto, halo }
  })
  const luzBoca = new THREE.PointLight('#ffc060', 0, 13, 1.6)
  scene.add(luzBoca)
  const marca = disco('#e2f6fc', 1.8)

  // ---------- los bichos ----------
  const molde = moldesDeBicho()
  const vivos = new Map()
  const libres = [[], [], []]
  const aviso = disco('#ff3018', 5.6 / 0.89)
  // Solo para las capturas del cañón entero (`incursioncheck.html`).
  let todo = false
  function pintaBichos(dt) {
    const hay = new Set()
    aviso.visible = false
    for (const b of J.bichos) {
      // Lo que queda lejos de la cámara no se pinta.
      if (!todo && hypot(b.x - foco.x, b.z - foco.z) > 40) continue
      hay.add(b.uid)
      let v = vivos.get(b.uid)
      if (!v) {
        v = libres[b.k].pop() ?? cuerpoBicho(b.k, b.d.s, molde)
        v.t.rotation.set(0, 0, 0)
        v.t.position.set(0, 0, 0)
        v.golpe = 0
        v.cargaba = false
        scene.add(v.g)
        vivos.set(b.uid, v)
      }
      v.g.position.set(b.x, b.sale > 0 ? -b.sale * 3 : 0, b.z)
      v.g.rotation.y = -b.a
      visteBicho(v, b.fz > 0 ? molde.hielo : b.golpe > 0 ? molde.herido : molde.normal, molde)
      if (b.dormido) {
        v.t.rotation.set(0, 0, 0)
        v.t.position.set(0, -0.25 + sin(J.S.t * 1.5 + b.ph) * 0.04, 0)
      } else if (b.fz <= 0) animaBicho(v, b, J.S.t, dt)
      if (b.k === 2 && b.wind > 0) {
        aviso.visible = true
        aviso.position.set(b.x, 0.35, b.z)
      }
    }
    for (const [uid, v] of vivos) {
      if (hay.has(uid)) continue
      scene.remove(v.g)
      libres[v.k].push(v)
      vivos.delete(uid)
    }
  }
  const obuses = Array.from({ length: 6 }, () => {
    const o = malla(scene, ico(0.34, 1), brillo('#ffb050', 4))
    o.visible = false
    return o
  })

  const foco = new THREE.Vector3(J.yo.x, 0, J.yo.z)
  // La cadena de explosiones del final: lo que lleva y cuándo fue la última.
  let final = 0
  let ultimo = 0
  function estallido(x, z, r) {
    restos.explota(x, z, r)
    fx.wave(x, z, r * 1.15, '#ff9a40', 0.4)
    fx.boomLight(x, z, '#ff9040', calma ? 40 : 260)
    fx.burst(x, 0.6, z, 26, ['#ffb050', '#ff6a20', '#fff0c0'], 12, { glow: 1, life: 0.5 })
    fx.burst(x, 0.4, z, 22, ['#7a3a28', '#4a231d'], 9, { up: 11 })
  }
  const polvo = (x, z, n, d, ...como) => {
    for (let i = 0; i < n; i++) fx.puff(x + rr(-d, d), 0.7, z + rr(-d, d), ...como)
  }
  const cuenta = {
    tiro(e) {
      const [x, , z] = e.a
      if (e.yo) {
        fx.bala(e.de, e.a, e.dio)
        luzBoca.position.fromArray(e.de)
        luzBoca.intensity = calma ? 0 : 45
      } else fx.traza(e.de, e.a)
      if (e.dio) fx.burst(x, 0.8, z, 1, ['#a9d11c'], 4, { life: 0.4, s: 0.7 })
    },
    muerte(e) {
      fx.burst(e.x, 0.8, e.z, [7, 12, 60][e.k], ['#a9d11c', '#5d7a0c', '#c2481f'], 5 + e.k * 2,
        { dx: e.dx * 9, dz: e.dz * 9, up: 6 + e.k * 2, life: 0.9, s: 1 + e.k * 0.35 })
      restos.revienta({ ...e, entero: !e.hielo }, [])
    },
    estallido({ x, z, r }) { estallido(x, z, r) },
    sellado({ x, z }) { polvo(x, z, 10, 2.5, '#a06a4a', 3, 1.4, 0.7) },
    sale({ x, z }) {
      polvo(x, z, 3, 1.5, '#9a6248', 2, 0.7, 0.55)
      fx.burst(x, 0.4, z, 5, ['#7a3a28', '#a9582f'], 5)
    },
    // Una emboscada no es un túnel: el suelo se raja, salta a pedazos y la grieta se queda.
    brota({ x, z }) {
      // Una raja larga y quebrada, con sus ramales: ni redonda ni con borde de piedras.
      const eje = rr(0, PI)
      const raja = (desde, rumbo, tramos, ancho) => {
        let [px, pz] = desde
        return varios(tramos, (k) => {
          const [qx, qz] = [px, pz]
          const a = rumbo + (k % 2 ? 0.55 : -0.55) + rr(-0.2, 0.2)
          px += cos(a) * rr(1, 1.5)
          pz += sin(a) * rr(1, 1.5)
          const g = ancho * (1 - k / tramos)
          return T('#160b0c', [qx, 0.17, qz], [px, 0.17, pz], g, max(0.03, g - ancho / tramos), 4)
        })
      }
      malla(scene, une([0, PI].map((media) => [
        raja([x, z], eje + media, 5, 0.55),
        raja([x + cos(eje + media) * 2, z + sin(eje + media) * 2], eje + media + 1.1, 2, 0.22),
      ])), mat.VC)
      fx.wave(x, z, 5.5, '#d9ab80', 0.35)
      fx.burst(x, 0.3, z, 30, ['#4a231d', '#b07a58', '#2e1428'], 7, { up: 13, s: 1.5 })
      J.S.temblor = max(J.S.temblor, 0.3)
    },
    impulso({ x, z }) { fx.wave(x, z, 2.6, '#7df0ff', 0.3) },
    canonazo({ x, z, a }) { fx.puff(x + cos(a) * 1.6, 1.4, z + sin(a) * 1.6, '#ffd8b0', 1.8, 0.4, 0.8) },
    hielo({ x, z }) {
      restos.hiela(x, z)
      fx.wave(x, z, 5, '#7fdcff', 0.6)
      fx.burst(x, 0.6, z, 22, ['#dff4ff', '#9fe0ff'], 8, { glow: 1, life: 0.6 })
    },
    barrera({ x, z }) { fx.wave(x, z, 5, '#ff6f8e', 0.6) },
    senuelo({ x, z }) { fx.wave(x, z, 10, '#8ee06a', 0.7) },
    repara({ x, z }) { fx.burst(x, 1.4, z, 2, ['#c58bff', '#ffffff'], 3, { glow: 1, life: 0.4 }) },
    pisoton({ x, z }) {
      fx.wave(x, z, 6, '#ff5a30', 0.45)
      fx.burst(x, 0.3, z, 24, ['#7a3a28', '#4a231d'], 10, { up: 8 })
    },
    caida({ x, z }) {
      fx.boomLight(x, z, '#ff6030', calma ? 40 : 120)
      fx.burst(x, 1, z, 18, ['#ffb050', '#8f959e', '#23252a'], 8)
    },
    levanta({ x, z }) { fx.wave(x, z, 3, '#6ff0b4', 0.5) },
    recambio({ x, z }) { fx.wave(x, z, 5, '#6ff0b4', 0.7) },
    orden({ x, z }) { fx.wave(x, z, 2.4, '#e2f6fc', 0.4) },
    fin({ ganada }) { if (ganada) final = 0.001 },
  }

  function mira(dt) {
    const { S, yo } = J
    // La cámara va por delante de ti, hacia donde apuntas.
    const px = yo.x + max(-6, min(6, (J.mando.ax - yo.x) * 0.24))
    const pz = yo.z + max(-4, min(4, (J.mando.az - yo.z) * 0.24))
    const k = 1 - Math.exp(-dt * 5)
    foco.x += (px - foco.x) * k
    foco.z += (pz - foco.z) * k
    const t = calma ? 0 : S.temblor * 0.8
    cam.position.set(foco.x + rr(-t, t), 26.5, foco.z + 21.5 + rr(-t, t))
    cam.lookAt(foco.x + rr(-t, t) * 0.5, 0, foco.z - 0.6)
    sol.target.position.set(foco.x, 0, foco.z)
    sol.position.set(foco.x - 22, 26, foco.z - 12)
  }

  function pintaAutomatas(dt) {
    const { S } = J
    ;[J.yo, ...J.escolta].forEach((m, i) => {
      const v = cuerpos[i]
      v.sano.b.visible = !m.down
      v.roto.b.visible = m.down
      v.g.position.set(m.x, m.mv && !m.down ? abs(sin(S.t * 17 + i)) * 0.09 : 0, m.z)
      v.g.rotation.y = -m.a
      // La torreta ya mira donde el cuerpo.
      if (v.sano.rodillo) v.sano.rodillo.rotation.z -= m.mv * 14 * dt
      v.halo.position.set(m.x, 0.2, m.z)
      v.halo.scale.setScalar(m.down ? 3.6 : m.yo ? 2.4 : 1.5)
      v.halo.material.opacity = m.down || m.yo ? 1 : 0.3
      v.halo.rotation.y = S.t
      if (dt <= 0) return
      if (m.down && Math.random() < dt * 8) fx.puff(m.x, 1.3, m.z, '#2a2028', 1.4, 1, 0.6)
      if (m.mv > 0.5 && Math.random() < dt * 12) {
        fx.puff(m.x - cos(m.a), 0.25, m.z - sin(m.a), '#c98a62', 1.1, 0.6, 0.3)
      }
      if (m.yo && m.bloqueo > 0 && Math.random() < dt * 20) {
        fx.puff(m.x + cos(m.a), 1.7, m.z + sin(m.a), '#e8dcd4', 0.9, 0.8, 0.5)
      }
    })
  }

  // ---------- calidad que se adapta, como en la muralla ----------
  let lentos = 0
  let escalon = 0
  function calidad(real) {
    // Los parones largos (la pestaña oculta) no cuentan.
    if (real > 0.03 && real < 1.5) lentos += real > 0.1 ? 10 : 1
    else lentos = max(0, lentos - 1)
    if (lentos <= 70 || escalon >= 3) return
    lentos = 0
    escalon++
    if (escalon === 1) {
      ren.setPixelRatio(1)
      mide()
    }
    if (escalon === 2) bloom.enabled = false
    if (escalon === 3) {
      sol.castShadow = false
      ren.setPixelRatio(0.75)
      mide()
    }
  }

  const rayo = new THREE.Raycaster()
  const suelo = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.8)
  const punto = new THREE.Vector3()
  const v2 = new THREE.Vector2()

  return {
    /** Un fotograma. `dt` es el tiempo de juego; `real`, el que ha pasado de verdad. */
    pinta(dt, real) {
      const { S, yo } = J
      for (const e of J.sucesos) cuenta[e.tipo]?.(e)
      if (S.fin === 'ganas' || S.fin === 'revienta') {
        // Revienta de dentro afuera, hasta el portón.
        final += dt
        if (final < 3 && final - ultimo > 0.14) {
          ultimo = final
          const q = S.fin === 'ganas' ? 12 + (1 - final / 3) * 20 : 14 * Math.random()
          estallido((S.fin === 'ganas' ? 0 : yo.x) + q, yo.z + rr(-7, 7), 6)
        }
      }
      mira(dt)
      pintaAutomatas(dt)
      luzBoca.intensity *= Math.exp(-dt * 26)
      pintaBichos(dt)
      obuses.forEach((o, i) => {
        const p = J.proyectiles[i]
        o.visible = !!p
        if (p) {
          o.position.set(p.x0 + (p.x1 - p.x0) * p.t, 1.4 + sin(p.t * PI) * 2.6 - p.t,
            p.z0 + (p.z1 - p.z0) * p.t)
        }
      })
      J.tuneles.forEach((u, i) => {
        const v = tuneles[i]
        v.abierto.visible = !u.sellado
        v.cerrado.visible = u.sellado
        v.luz.material.emissiveIntensity = 0.7 + sin(S.t * 3 + i) * 0.25
      })
      const late = calma ? 1 : 1 + sin(S.t * (S.fase === 'ida' ? 2 : 6)) * 0.05
      nucleo.scale.setScalar(late)
      nucleo.material.emissiveIntensity = 0.22 + (late - 1) * 2
      luzNido.intensity = 34 * late
      zona.visible = S.fase !== 'huida'
      zona.rotation.y = S.t * 0.6
      bomba.visible = S.fase !== 'ida'
      piloto.visible = S.fase === 'huida' ? S.cuenta % 0.5 > 0.25 : (S.carga * 13) % 1 > 0.5
      baliza.rotation.y = -S.t * 0.5
      baliza.material.opacity = S.fase === 'huida' ? 1 : 0.35
      if (recambio) {
        recambio.visible = S.recambio
        recambio.rotation.y = S.t * 0.6
      }
      marca.visible = !!J.orden
      if (J.orden) {
        marca.position.set(J.orden.x, 0.25, J.orden.z)
        marca.rotation.y = -S.t
      }
      restos.avanza(dt, [])
      fx.avanza(dt)
      calidad(real)
      comp.render()
      pintaBarras(dt)
    },
    /** El cañón entero visto desde arriba, para las capturas. */
    entera() {
      todo = true
      scene.fog = null
      sol.castShadow = false
      const xs = canon.nodos.map((n) => n[0])
      const zs = canon.nodos.map((n) => n[1])
      const x = (Math.min(...xs) + Math.max(...xs)) / 2
      const z = (Math.min(...zs) + Math.max(...zs)) / 2
      const ancho = Math.max(...xs) - Math.min(...xs) + 34
      const fondo = Math.max(...zs) - Math.min(...zs) + 34
      const lejos = max(fondo, ancho / cam.aspect) / (2 * Math.tan((cam.fov * PI) / 360))
      cam.far = lejos * 2
      cam.position.set(x, lejos, z + 0.01)
      cam.lookAt(x, 0, z)
      cam.updateProjectionMatrix()
      sol.target.position.set(x, 0, z)
      sol.position.set(x - 22, 26, z - 12)
      pintaBichos(0)
      comp.render()
    },
    /** Vuelve a medir el lienzo y lo pinta: cambiar de tamaño lo borra. */
    mide() {
      mide()
      comp.render()
      pintaBarras(0)
    },
    /** El punto del suelo que hay bajo un punto de la pantalla. */
    apunta(x, y) {
      const r = lienzo.getBoundingClientRect()
      v2.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2)
      rayo.setFromCamera(v2, cam)
      return rayo.ray.intersectPlane(suelo, punto) ? { x: punto.x, z: punto.z } : null
    },
    cierra() {
      removeEventListener('resize', mide)
      barras.cierra()
      scene.traverse((o) => {
        o.geometry?.dispose()
        for (const m of [].concat(o.material ?? [])) {
          m.map?.dispose()
          m.dispose()
        }
      })
      comp.dispose()
      ren.dispose()
    },
  }
}
