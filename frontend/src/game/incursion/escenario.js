/**
 * Lo que comparten el dibujo de la incursión y el del saqueo: la cámara, las luces, el suelo que
 * sube en paredes, los autómatas, los bichos, los obuses y los efectos (los de «La muralla»,
 * `../muralla/`). Cada escena pone encima lo suyo y llama a `pinta`.
 */
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { cuerpoAutomata } from '../muralla/automatas'
import { cuerpoInfante } from '../muralla/tirador'
import { crearBarras } from '../muralla/barras'
import { animaBicho, cuerpoBicho, duermeBicho, moldesDeBicho, QUIETO, visteBicho } from '../muralla/bichos'
import { COLORES } from '../muralla/colores'
import { crearEfectos } from '../muralla/efectos'
import { azar } from '../muralla/geometria'
import { ALZA } from './peloton'
import { brillo, ico, malla, materiales, pon, tinta } from '../muralla/modelos'
import { T, une, varios } from '../muralla/piezas'
import { crearRestos } from '../muralla/restos'

const { PI, cos, sin, min, max, abs, hypot, floor } = Math
const BANDAS = ['#a9582f', '#8a4229', '#c0693c', '#7a3524', '#b5623a', '#6b2f24']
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

/**
 * `entrado` dice de qué bicho (o boca) se enseña la barra de vida; `bocas`, lo que la lleva sin ser
 * bicho.
 */
export function crearEscenario(lienzo, J, { entrado = (b) => !b.dormido, bocas = [], crearLotes } = {}) {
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
  const pintaBarras = (dt) => barras.pinta(cam, [...J.bichos, ...bocas], dt, entrado)
  const restos = crearRestos(scene, () => 0)
  const R = azar(31)
  const rr = (a, b) => a + R() * (b - a)
  // La escena lo pone para esconder los autómatas (cuando se van en la nave).
  const escenario = { sinAutomatas: false }

  // Hasta dónde llega el mapa: lo dice `suelo`.
  let limites = [[0], [0]]
  /** Puntos del pie de la pared, repartidos, con hacia dónde queda el cañón. */
  function alPie(cuantos) {
    const [xs, zs] = limites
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

  /** Cristales que salen de la pared. */
  function cristales(color, emissive, emissiveIntensity, metalness) {
    const puntas = alPie(90).map(({ x, z, a }) => varios(4, (i) => {
      const alto = rr(1.1, i ? 2.2 : 3.6)
      const [bx, bz] = [x + rr(-0.8, 0.8), z + rr(-0.8, 0.8)]
      // Salen de la pared, inclinados hacia dentro.
      return T('#fff', [bx, 0, bz], [bx + cos(a) * rr(0.2, 1.2), alto, bz + sin(a) * rr(0.2, 1.2)],
        rr(0.25, 0.45), 0.02, 5)
    }))
    malla(scene, une(puntas), new THREE.MeshStandardMaterial({
      color, emissive, emissiveIntensity, roughness: 0.2, metalness, flatShading: true,
    }), false)
  }

  /**
   * El suelo, que sube en escalones donde empieza la pared. `xs` y `zs`, hasta dónde llega el mapa;
   * `tenida`, el color de una de cada dos franjas; `sombra(x, z)`, de 0 a 1, lo oscuro del suelo.
   */
  function suelo({ xs, zs, tenida, sombra, pared = canon.pared, bandas = BANDAS, arena = ['#b07a58', '#d9ab80'] }) {
    limites = [xs, zs]
    const [x0, x1] = [Math.min(...xs) - 34, Math.max(...xs) + 34]
    const [z0, z1] = [Math.min(...zs) - 40, Math.max(...zs) + 30]
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, Math.round((x1 - x0) / 0.9),
      Math.round((z1 - z0) / 0.9)).rotateX(-PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2)
    const p = g.attributes.position
    const c = new Float32Array(p.count * 3)
    const K = new THREE.Color()
    const tinte = new THREE.Color(tenida?.[0])
    const [claro, hondo] = [new THREE.Color(arena[1]), new THREE.Color('#1c0a1a')]
    const ruido = (x, z) => sin(x * 0.31 + sin(z * 0.23) * 2) * 0.5 + sin(z * 0.37 + x * 0.11) * 0.3
      + sin((x - z) * 0.9) * 0.2
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + rr(-0.25, 0.25)
      const z = p.getZ(i) + rr(-0.25, 0.25)
      const n = ruido(x, z)
      const w = pared(x, z)
      const d = w.d + n * 0.5
      const e = max(0, d) / 2.1
      const k = floor(e)
      const f = min(1, (e - k) * 3.2)
      // La pared de delante, la que tiene el cañón detrás, más baja: no tapa.
      const delante = d <= 0 ? 0 : min(1, max(0, (w.d - pared(x, z - 1).d - 0.1) * 5))
      const alto = d <= 0 ? n * 0.1 : min(9, (k + f) * 2.1) * (1 - 0.45 * delante)
      p.setXYZ(i, x, alto, z)
      if (d <= 0.1) {
        K.set(arena[0]).lerp(claro, min(1, max(0, n * 0.6 + 0.4)))
          .lerp(hondo, min(0.8, sombra(x, z) * 1.1))
      } else {
        const banda = floor(alto / 1.05)
        K.set(bandas[banda % bandas.length])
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
      const { d } = pared(x, z)
      if (d <= -1.3 || d >= 0.4) continue
      const s = rr(0.25, 0.9)
      piedras.push(pon(tinta(ico(s, 0), bandas[i % 6]), x, s * 0.3, z, 1, 0.8, 1, rr(0, 3), rr(0, 3), 0))
    }
    if (piedras.length) malla(scene, une(piedras), mat.VC)
  }

  const disco = (color, escala) => {
    const m = fx.discoPlano(fx.aro, true)
    m.visible = true
    m.material.color.set(color)
    m.scale.setScalar(escala)
    return m
  }
  // ---------- los autómatas ----------
  const cuerpos = [J.yo, ...J.escolta].map((m) => {
    const g = new THREE.Group()
    // A pie, quien manda es el soldado y no una máquina (`peloton.js`, `personaje`).
    const persona = m.chasis === 'infante'
    const sano = persona ? cuerpoInfante(mat) : cuerpoAutomata(m.chasis, mat, m.nivel, false, m.mejoras)
    const roto = persona ? cuerpoInfante(mat, true) : cuerpoAutomata(m.chasis, mat, m.nivel, true, m.mejoras)
    g.add(sano.b, roto.b)
    if (m.yo && !persona) g.scale.setScalar(1.12)
    scene.add(g)
    const halo = disco(m.yo ? '#7df0ff' : COLORES[m.chasis] ?? '#e2f6fc', 2)
    return { g, sano, roto, halo, siluetas: [] }
  })
  /**
   * La silueta de los autómatas a través de lo que los tape: se pinta solo donde hay algo delante,
   * después de todo lo demás y antes que ellos mismos, para que no se marquen sus propias piezas.
   */
  function siluetas() {
    ;[J.yo, ...J.escolta].forEach((m, i) => {
      const material = new THREE.MeshBasicMaterial({
        color: m.yo ? '#7df0ff' : COLORES[m.chasis] ?? '#e2f6fc',
        depthFunc: THREE.GreaterDepth, depthWrite: false, fog: false,
      })
      const piezas = []
      cuerpos[i].g.traverse((o) => { if (o.isMesh) piezas.push(o) })
      for (const o of piezas) {
        o.renderOrder = 2
        const sombra = new THREE.Mesh(o.geometry, material)
        sombra.renderOrder = 1
        // Cuelga de la pieza: se mueve y se esconde con ella.
        o.add(sombra)
        cuerpos[i].siluetas.push(sombra)
      }
    })
  }
  const luzBoca = new THREE.PointLight('#ffc060', 0, 13, 1.6)
  scene.add(luzBoca)
  const marca = disco('#e2f6fc', 1.8)

  // ---------- los bichos ----------
  const molde = moldesDeBicho()
  // Con muchos a la vez, los menudos y los gordos se pintan por lotes (`../pilones/lotes.js`).
  const lotes = crearLotes?.(scene, molde)
  const vivos = new Map()
  const libres = [[], [], []]
  const aviso = disco('#ff3018', 5.6 / 0.89)
  // Solo para las capturas del cañón entero (`incursioncheck.html`).
  let todo = false
  function pintaBichos(dt) {
    const hay = new Set()
    aviso.visible = false
    lotes?.empieza()
    for (const b of J.bichos) {
      // Lo que queda lejos de la cámara no se pinta.
      if (!todo && hypot(b.x - foco.x, b.z - foco.z) > 40) continue
      // La reina tiene cuerpo propio (`pilones/reina.js`): aquí solo el aviso de su pisotón.
      if (b.reina) {
        if (b.wind > 0) {
          aviso.visible = true
          aviso.position.set(b.x, 0.35, b.z)
        }
        continue
      }
      if (lotes && b.k < 2) {
        lotes.pon(b, J.S.t)
        continue
      }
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
      visteBicho(v, b.fz > 0 ? molde.hielo : b.golpe > 0 ? molde.herido : b.dormido ? molde.dormido : molde.normal, molde)
      if (b.dormido) {
        animaBicho(v, QUIETO, 0, 0)
        duermeBicho(v, b, J.S.t)
      } else if (b.fz <= 0) {
        animaBicho(v, b, J.S.t, dt)
        if (b.alza > 0) duermeBicho(v, b, J.S.t, b.alza / ALZA)
      }
      if (b.k === 2 && b.wind > 0) {
        aviso.visible = true
        aviso.position.set(b.x, 0.35, b.z)
      }
    }
    lotes?.acaba()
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
  let lejania = 1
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
    sale({ x, z }) {
      polvo(x, z, 3, 1.5, '#9a6248', 2, 0.7, 0.55)
      fx.burst(x, 0.4, z, 5, ['#7a3a28', '#a9582f'], 5)
    },
    impulso({ x, z }) { fx.wave(x, z, 2.6, '#7df0ff', 0.3) },
    canonazo({ x, z, a }) { fx.puff(x + cos(a) * 1.6, 1.4, z + sin(a) * 1.6, '#ffd8b0', 1.8, 0.4, 0.8) },
    hielo({ x, z }) {
      restos.hiela(x, z)
      fx.wave(x, z, 5, '#7fdcff', 0.6)
      fx.burst(x, 0.6, z, 22, ['#dff4ff', '#9fe0ff'], 8, { glow: 1, life: 0.6 })
    },
    barrera({ x, z, r = 5 }) { fx.wave(x, z, r, '#ff6f8e', 0.9) },
    arregla({ x, z, r }) {
      fx.wave(x, z, r, '#c58bff', 0.6)
      fx.burst(x, 1.2, z, 20, ['#c58bff', '#ffffff'], 8, { glow: 1, life: 0.6 })
    },
    arrolla({ x, z, r }) { fx.wave(x, z, r, '#ffb050', 0.2) },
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
    orden({ x, z }) { fx.wave(x, z, 2.4, '#e2f6fc', 0.4) },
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
    // `J.zoom` aleja la cámara, poco a poco.
    lejania += ((J.zoom ?? 1) - lejania) * (1 - Math.exp(-dt * 1.6))
    cam.position.set(foco.x + rr(-t, t), 26.5 * lejania, foco.z + 21.5 * lejania + rr(-t, t))
    cam.lookAt(foco.x + rr(-t, t) * 0.5, 0, foco.z - 0.6)
    sol.target.position.set(foco.x, 0, foco.z)
    sol.position.set(foco.x - 22, 26, foco.z - 12)
  }

  function pintaAutomatas(dt) {
    const { S } = J
    ;[J.yo, ...J.escolta].forEach((m, i) => {
      const v = cuerpos[i]
      v.g.visible = v.halo.visible = !escenario.sinAutomatas
      v.sano.b.visible = !m.down
      v.roto.b.visible = m.down
      v.g.position.set(m.x, m.mv && !m.down ? abs(sin(S.t * 17 + i)) * 0.09 : 0, m.z)
      v.g.rotation.y = -m.a
      // La torreta ya mira donde el cuerpo.
      if (v.sano.rodillo) v.sano.rodillo.rotation.z -= m.mv * 14 * dt
      // El soldado anda: las piernas se alternan mientras se mueve, y se juntan al parar.
      if (v.sano.piernas) {
        v.paso = m.mv && !m.down ? (v.paso ?? 0) + dt * 11 : 0
        const abre = m.mv && !m.down ? sin(v.paso) * 0.6 : 0
        v.sano.piernas.forEach((g, k) => { g.rotation.z += ((k ? -abre : abre) - g.rotation.z) * min(1, dt * 18 + (dt <= 0 ? 1 : 0)) })
      }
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
  const plano = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.8)
  const punto = new THREE.Vector3()
  const v2 = new THREE.Vector2()

  /** Si se ven las siluetas; la primera vez, se hacen. */
  let hechas = false
  function transparenta(si) {
    if (si && !hechas) {
      siluetas()
      hechas = true
    }
    for (const c of cuerpos) for (const o of c.siluetas) o.visible = si
  }

  return Object.assign(escenario, {
    transparenta,
    scene, cam, mat, fx, rr, R, calma, disco, cristales, suelo, estallido, polvo, foco,
    /**
     * Un fotograma. `dt` es el tiempo de juego; `real`, el que ha pasado de verdad. `propios`, lo que
     * hace la escena con sus sucesos; `propio()`, lo que mueve en cada fotograma.
     */
    pinta(dt, real, propios, propio) {
      const { S } = J
      for (const e of J.sucesos) (propios[e.tipo] ?? cuenta[e.tipo])?.(e)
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
      propio()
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
    /** El mapa entero visto desde arriba, para las capturas. */
    entera(xs, zs) {
      todo = true
      scene.fog = null
      sol.castShadow = false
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
      return rayo.ray.intersectPlane(plano, punto) ? { x: punto.x, z: punto.z } : null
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
  })
}
