/**
 * El dibujo de «La muralla avanza» en three.js. Lee la partida (`simulacion.js`) y la pinta; no
 * decide nada. Este módulo y lo que importa van en un trozo aparte del build, con three.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { ALCANCE, angulo, azar, CAMARA, cerca, clamp, dentro, lerp, P, PUESTO, WH } from './geometria'
import {
  barreraGeo, brillo, caja, cil, ico, malla, materiales, pon, tapaLuz, textura, tinta,
} from './modelos'
import { cuerpoAutomata } from './automatas'
import { crearBarras } from './barras'
import { campo, luzDe } from './campo'
import { chimeneaGeo, coloresDeSuelo, crateresGeo, ROCA } from './canones'
import { crearCierre, dibujaColonia } from './invernaderos'
import { dibujaAmbiente, LUCES, ponLuz } from './luz'
import { AZUL, coronaGeo, GROSOR, muroEntero, posteGeo, torreGeo, tramoGeo } from './muralla'
import { une } from './piezas'
import { ASOMA } from './simulacion'
import { BOCA, cuerpoTirador } from './tirador'
import { animaBicho, cuerpoBicho, moldesDeBicho, sombraBicho, visteBicho } from './bichos'
import { piedras } from './piedras'
import { crearRestos } from './restos'
import { COLORES } from './colores'
import { crearEfectos } from './efectos'
import { SONIDOS } from './sonido'

const { sin, cos, min, max, abs, hypot, atan2, floor, sqrt, PI, random: R } = Math
const rr = (a, b) => a + R() * (b - a)

/**
 * Monta la escena en `lienzo` para una partida. Devuelve `pinta(dt, dtReal)`, `apunta(x, y)` (de
 * pantalla a suelo, y adonde va el arma) y `cierra()`.
 *
 * `toma` es para sacar una imagen fija (`scripts/entrada.mjs`): otra cámara (`desde`, `a`, `fov`),
 * lo que cambie de la luz de noche (`luz`) y sin las marcas de juego. La partida no la usa.
 */
export function crearEscena(lienzo, J, { semilla, anillo, toma }) {
  const calma = matchMedia('(prefers-reduced-motion: reduce)').matches
  const ren = new THREE.WebGLRenderer({
    canvas: lienzo, antialias: true, powerPreference: 'high-performance',
  })
  ren.setPixelRatio(min(devicePixelRatio, 1.5))
  ren.shadowMap.enabled = true
  ren.shadowMap.type = THREE.PCFShadowMap
  ren.toneMapping = THREE.ACESFilmicToneMapping
  const scene = new THREE.Scene()
  const cam = new THREE.PerspectiveCamera(CAMARA.fov, 1, 1, 200)
  const CP = new THREE.Vector3(...(toma?.desde ?? CAMARA.desde))
  const CL = new THREE.Vector3(...(toma?.a ?? CAMARA.a))
  const hemi = new THREE.HemisphereLight()
  scene.add(hemi)
  const sol = new THREE.DirectionalLight()
  sol.castShadow = true
  sol.shadow.mapSize.set(2048, 2048)
  Object.assign(sol.shadow.camera, { left: -34, right: 34, top: 28, bottom: -28, near: 1, far: 90 })
  sol.shadow.bias = -0.0006
  sol.shadow.normalBias = 0.04
  scene.add(sol)
  const luz = toma ? { ...LUCES.noche, ...toma.luz } : LUCES[luzDe(semilla, anillo)]
  ponLuz(luz, { scene, ren, hemi, sol })
  const comp = new EffectComposer(ren)
  comp.addPass(new RenderPass(scene, cam))
  // Un solo píxel inválido (NaN o infinito), y el resplandor lo extiende en un recuadro negro: se
  // limpian antes. Un NaN no cumple ninguna comparación.
  comp.addPass(new ShaderPass({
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
  }))
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.34, 0.5, 0.92)
  comp.addPass(bloom)
  comp.addPass(new OutputPass())

  // Lo que hay por encima del juego mientras se juega: la barra.
  const barra = lienzo.offsetTop
  function mide() {
    const w = lienzo.clientWidth || innerWidth
    const h = lienzo.clientHeight || innerHeight
    // Sin barra, el lienzo crece hacia arriba: se ve más por ahí y lo demás no se mueve.
    const arriba = barra - lienzo.offsetTop
    const juego = h - arriba
    ren.setSize(w, h, false)
    comp.setPixelRatio(ren.getPixelRatio())
    comp.setSize(w, h)
    cam.aspect = w / juego
    cam.fov = toma?.fov ?? angulo(w / juego, juego)
    if (arriba) cam.setViewOffset(w, juego, 0, -arriba, w, h)
    else cam.clearViewOffset()
    cam.updateProjectionMatrix()
    // La horda que espera se queda más allá de lo que se ve.
    J.encuadra(w / juego, cam.fov)
  }
  addEventListener('resize', mide)
  mide()

  const mat = materiales()
  const fx = crearEfectos(scene)
  // En una imagen fija no hay marcas de juego.
  const barrasGigantes = toma ? null : crearBarras(lienzo, { calma })
  // El decorado sale de la semilla: la misma celda se ve siempre igual.
  const S0 = azar(semilla ^ 0x5eed)
  const sr = (a, b) => a + S0() * (b - a)

  // ---------- el suelo ----------
  const hash = (x, z) => {
    const s = sin(x * 127.1 + z * 311.7) * 43758.5453
    return s - floor(s)
  }
  const ruido = (x, z) => {
    const i = floor(x)
    const j = floor(z)
    const u = x - i
    const v = z - j
    const a = u * u * (3 - 2 * u)
    const b = v * v * (3 - 2 * v)
    return lerp(lerp(hash(i, j), hash(i + 1, j), a), lerp(hash(i, j + 1), hash(i + 1, j + 1), a), b)
  }
  const fbm = (x, z) => ruido(x, z) * 0.55 + ruido(x * 2.1, z * 2.1) * 0.3 + ruido(x * 4.3, z * 4.3) * 0.15
  /** La altura del suelo. */
  function altura(x, z) {
    if (x < -12) return 0
    const d = max(0, hypot((x - 2) / 25, z / 16) - 1)
    const n = fbm(x * 0.16 + 9, z * 0.16 + 4)
    return (n - 0.45) * 0.35 * (dentro(x, z) ? 0.3 : 1) + d * d * 3.2 * (fbm(x * 0.09, z * 0.09) + 0.1)
  }
  // Lo que queda en el suelo y en el muro: el gore y las huellas de explosiones y hielo.
  const restos = crearRestos(scene, altura)
  // Cráteres, túneles y chimeneas: más cuanto más lejos está la celda.
  const canones = campo(semilla, anillo)
  const [tierra, clara, sombra] = coloresDeSuelo(canones.t)
  const K = new THREE.Color()
  const GG = new THREE.PlaneGeometry(130, 90, 190, 130).rotateX(-PI / 2).translate(14, 0, -6)
  const gp = GG.attributes.position
  const gc = new Float32Array(gp.count * 3)
  const base = []
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i)
    const z = gp.getZ(i)
    const n = fbm(x * 0.16 + 9, z * 0.16 + 4)
    const en = dentro(x, z)
    gp.setY(i, altura(x, z))
    const rojo = K.copy(tierra).lerp(clara, clamp(n * 1.3 - 0.1))
      .lerp(sombra, clamp((fbm(x * 0.5, z * 0.5) - 0.6) * 2.4)).clone()
    const verde = new THREE.Color('#3f7a3c').lerp(new THREE.Color('#9cc25a'), n)
    ;(x < -12.2 ? verde : rojo).toArray(gc, i * 3)
    base.push({ rojo, verde, en, d: hypot(x + 12, z * 0.6) })
  }
  GG.setAttribute('color', new THREE.BufferAttribute(gc, 3))
  GG.computeVertexNormals()
  malla(scene, GG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })).castShadow = false
  function reverdece(r) {
    for (let i = 0; i < base.length; i++) {
      const b = base[i]
      if (b.en) K.copy(b.rojo).lerp(b.verde, clamp((r - b.d) / 3)).toArray(gc, i * 3)
    }
    GG.attributes.color.needsUpdate = true
  }

  malla(scene, crateresGeo(canones.crateres, altura), mat.VC)

  // ---------- rocas y mesas ----------
  {
    const g = []
    // Las rocas salen de `piedras.js`, que es con lo que se choca.
    for (const { i, x, z, s, o, sy, sz, giro, r } of piedras(semilla)) {
      if (canones.chimeneas.has(i)) {
        g.push(chimeneaGeo(x, z, r, canones.chimeneas.get(i)))
        continue
      }
      const q = ico(1, 1)
      const v = q.attributes.position
      for (let j = 0; j < v.count; j++) {
        const X = v.getX(j)
        const Y = v.getY(j)
        const Z = v.getZ(j)
        const k = 0.62 + 0.6 * ruido(X * 1.7 + o, Z * 1.7 + Y * 2.3 + o)
        v.setXYZ(j, X * k, Y * k, Z * k)
      }
      g.push(tinta(pon(q, x, s * 0.15, z, s * 1.2, s * sy, s * sz, ...giro),
        ROCA[i % ROCA.length]))
    }
    for (const [x, z, r, h] of [[34, -26, 7, 11], [46, -14, 8, 14], [20, -34, 9, 10], [2, -36, 7, 7], [45, 8, 6, 8]]) {
      let y = 0
      for (let k = 0; k < 4; k++) {
        const hh = h / 4
        g.push(tinta(pon(cil(r * (0.93 - k * 0.13), r * (1 - k * 0.13), hh, 9), x, y + hh / 2, z,
          1, 1, 1, 0, k * 0.5), k % 2 ? ROCA[3] : ROCA[4]))
        y += hh
      }
    }
    malla(scene, mergeGeometries(g), mat.VC)
  }

  dibujaColonia(scene, mat)
  dibujaAmbiente(scene, luz)

  // ---------- los muros ----------
  // Cada tramo se ve según su estado. Las geometrías se hacen cuando hacen falta y se guardan: el
  // muro sube por décimas.
  const hechas = new Map()
  const guardada = (clave, haz) => {
    if (!hechas.has(clave)) hechas.set(clave, haz())
    return hechas.get(clave)
  }
  const matLuz = brillo(AZUL, 1.3)
  const vacia = new THREE.BufferGeometry()
  const muros = J.segs.map((s) => {
    const g = new THREE.Group()
    g.position.set(s.mx, 0, s.mz)
    g.rotation.y = s.giro
    scene.add(g)
    // La cara buena (+z) mira siempre a la cámara: en los tramos de abajo es la de fuera.
    const cara = new THREE.Group()
    cara.rotation.y = cos(s.giro) < -0.5 ? PI : 0
    cara.scale.z = GROSOR
    g.add(cara)
    const largo = s.len - 0.5
    const cuerpo = malla(cara, vacia, mat.METAL)
    const luz = malla(cara, vacia, matLuz, false)
    const corona = malla(cara, coronaGeo(largo), tapaLuz('#4fd8ca'), false)
    const linea = malla(g, mergeGeometries(Array.from({ length: floor(s.len / 0.9) },
      (_, k) => pon(caja(0.5, 0.05, 0.22, 0.02), -s.len / 2 + 0.6 + k * 0.9, 0.1, 0))),
    brillo('#ffb347', 1.6), false)
    // `herida` es lo que le han quitado y no se ha vuelto a levantar; `tumbado`, por un gigante.
    return { largo, cuerpo, luz, corona, linea, h: s.h, herida: 0, roido: false, tumbado: false }
  })

  function estadoDe(m, s) {
    m.herida = max(0, m.herida + m.h - s.h)
    m.h = s.h
    if (s.lock) m.herida = 0
    if (m.herida < 0.01) m.roido = m.tumbado = false
    else if (m.herida > 0.04) m.roido = true
    if (s.lock) return 'cerrado'
    if (m.tumbado) return 'roto'
    return m.roido ? 'roido' : 'medias'
  }

  function pintaTramo(m, s) {
    const estado = estadoDe(m, s)
    const cerrado = estado === 'cerrado'
    // Sin cerrar, como mucho nueve décimas: entero solo se ve el que ya no se salta.
    const nivel = cerrado ? 10 : s.h < ASOMA ? 0 : min(9, Math.round(s.h * 10))
    const clave = `${estado}:${nivel}:${m.largo.toFixed(2)}`
    if (clave !== m.clave) {
      m.clave = clave
      const geo = guardada(clave, () => (cerrado
        ? muroEntero(m.largo)
        : { cuerpo: tramoGeo(estado, m.largo, (nivel / 10) * WH) }))
      m.cuerpo.geometry = geo.cuerpo ?? vacia
      m.luz.geometry = geo.luz ?? vacia
      m.cuerpo.visible = !!geo.cuerpo
      m.luz.visible = m.corona.visible = cerrado
      m.linea.visible = !cerrado
      // Con muro encima, la marca del suelo se aparta hacia dentro.
      m.linea.position.z = nivel ? 1.1 : 0
    }
  }

  const postes = new THREE.InstancedMesh(posteGeo(), mat.METAL, P.length)
  postes.castShadow = postes.receiveShadow = true
  postes.frustumCulled = false
  scene.add(postes)
  const alturaPoste = P.map(() => 0)
  const marco = new THREE.Matrix4()
  const ponePoste = (i) => postes.setMatrixAt(i, marco.makeTranslation(P[i][0], alturaPoste[i], P[i][1]))
  P.forEach((_, i) => ponePoste(i))

  // ---------- la muralla de la colonia ----------
  const enLaColonia = (g, z) => g.clone().rotateY(PI / 2).translate(-12, 0, z)
  const tapaColonia = tapaLuz(AZUL)
  const muralla = (padre, tramosDe) => {
    const piezas = tramosDe.map(([z0, z1]) => {
      const { cuerpo, luz } = muroEntero(z1 - z0)
      const z = (z0 + z1) / 2
      return [enLaColonia(cuerpo, z), enLaColonia(luz, z), enLaColonia(coronaGeo(z1 - z0), z)]
    })
    const [cuerpo, luz, corona] = [0, 1, 2].map((k) => une(piezas.map((p) => p[k])))
    malla(padre, cuerpo, mat.METAL)
    malla(padre, luz, matLuz, false)
    malla(padre, corona, tapaColonia, false)
  }
  muralla(scene, [[-40, -9], [9, 34]])
  // El tramo de la muralla que se baja cuando la celda se cierra.
  const porton = new THREE.Group()
  scene.add(porton)
  muralla(porton, [[-8.5, 8.5]])
  {
    const torre = torreGeo()
    const zs = [-9, 9, -20, 21]
    for (const [g, m, sombra] of [[torre.cuerpo, mat.METAL, true], [torre.luz, matLuz, false]]) {
      const t = new THREE.InstancedMesh(g, m, zs.length)
      t.castShadow = t.receiveShadow = sombra
      zs.forEach((z, i) => t.setMatrixAt(i, marco.makeTranslation(-12, 0, z)))
      t.computeBoundingSphere()
      scene.add(t)
    }
  }

  // ---------- el verde que brota al cerrar ----------
  const cierre = crearCierre(scene)
  const plantas = []
  {
    const g = mergeGeometries([
      tinta(pon(cil(0.09, 0.14, 0.9, 5), 0, 0.45, 0), '#5a3a28'),
      ...[0, 1, 2].map((k) => tinta(pon(ico(0.62, 1), sr(-0.2, 0.2), 1 + k * 0.42, sr(-0.2, 0.2), 1 - k * 0.2),
        ['#3f8040', '#5a9c46', '#7fb84e'][k])),
    ])
    while (plantas.length < 34) {
      const x = sr(-11, 11)
      const z = sr(-9.5, 9.5)
      if (!dentro(x, z) || J.segs.some((s) => cerca(s, x, z)[2] < 1.4)) continue
      const m = malla(scene, g, mat.VC)
      m.position.set(x, 0, z)
      m.scale.setScalar(0)
      m.userData = { s: sr(0.5, 1.2), d: hypot(x + 12, z * 0.6) }
      plantas.push(m)
    }
  }

  // ---------- los autómatas ----------
  const bots = J.bots.map((b, i) => {
    const color = COLORES[b.chasis] ?? '#efe8dc'
    const g = new THREE.Group()
    // Los dos cuerpos, hechos de entrada: caer o levantarse solo cambia cuál se ve.
    const sano = cuerpoAutomata(b.chasis, mat, b.nivel, false, b.mejoras)
    const roto = cuerpoAutomata(b.chasis, mat, b.nivel, true, b.mejoras)
    roto.b.visible = false
    g.add(sano.b, roto.b)
    const halo = fx.discoPlano(fx.aro, true)
    halo.visible = true
    halo.material.color.set(color)
    g.add(halo)
    const chapa = new THREE.Sprite(new THREE.SpriteMaterial({
      map: textura((x) => {
        x.fillStyle = color
        x.beginPath()
        x.arc(64, 64, 54, 0, 7)
        x.fill()
        x.fillStyle = '#1b0d14'
        x.font = "400 80px 'Share Tech Mono', monospace"
        x.textAlign = 'center'
        x.textBaseline = 'middle'
        x.fillText(i + 1, 64, 70)
      }),
      depthTest: false, toneMapped: false,
    }))
    chapa.scale.setScalar(0.95)
    chapa.position.set(0, 3.2, 0)
    chapa.renderOrder = 5
    g.add(chapa)
    scene.add(g)
    // El señuelo: el aro dice hasta dónde atrae; el de dentro se cierra sobre quien atrae.
    const [alcance, tiron] = [0, 1].map(() => {
      const aro = fx.discoPlano(fx.aro, true)
      aro.material.color.set(color)
      return aro
    })
    return { sano, roto, g, halo, chapa, color, alcance, tiron }
  })

  // ---------- el tirador ----------
  const tirador = J.tirador ? cuerpoTirador(PUESTO.y, mat) : null
  let retroceso = 0
  let fogonazo = 0
  let luzBoca = null
  if (tirador) {
    tirador.g.position.set(PUESTO.x, 0, PUESTO.z)
    scene.add(tirador.g)
    luzBoca = new THREE.PointLight('#ffc060', 0, 12, 1.6)
    scene.add(luzBoca)
  }
  /** La punta del cañón, hacia donde apunta ahora. */
  const boca = () => {
    const a = J.tirador.a
    return [PUESTO.x + cos(a) * BOCA.largo, PUESTO.y + BOCA.alto, PUESTO.z + sin(a) * BOCA.largo]
  }
  function pintaTirador(dt) {
    if (!tirador) return
    tirador.gira.rotation.y = -J.tirador.a
    fogonazo = max(0, fogonazo - dt)
    retroceso = max(0, retroceso - dt * 9)
    // Con menos movimiento pedido, ni retroceso ni destello de luz.
    tirador.arma.position.x = calma ? 0 : -retroceso * 0.22
    tirador.boca.visible = fogonazo > 0
    if (fogonazo > 0) tirador.boca.rotation.x = R() * PI
    luzBoca.intensity = fogonazo > 0 && !calma ? 60 : 0
    luzBoca.position.fromArray(boca())
    // Humea mientras está bloqueada.
    if (dt > 0 && J.tirador.bloqueada && R() < dt * 16) {
      const [x, y, z] = boca()
      fx.puff(x, y, z, '#e8dcd4', 0.9, 0.9, 0.5)
    }
  }

  // ---------- bichos y proyectiles ----------
  const molde = moldesDeBicho(luz.bichos)
  const vivos = new Map()
  const libres = [[], [], [], [], [], []]
  const balas = new Map()
  const barreras = new Map()
  const avisos = Array.from({ length: 4 }, () => fx.discoPlano(fx.aro, true))
  // El aro en el suelo del escupidor que carga, y las gotas de ácido en el aire.
  const cargas = Array.from({ length: 4 }, () => fx.discoPlano(fx.aro, true))
  const acido = brillo('#d24cff', 3)
  const gotaGeo = ico(0.55, 1)
  const gotas = new Map()

  function pintaGotas(dt) {
    const hay = new Set()
    for (const g of J.gotas) {
      hay.add(g.uid)
      let m = gotas.get(g.uid)
      if (!m) {
        m = malla(scene, gotaGeo, acido, false)
        gotas.set(g.uid, m)
      }
      const t = min(1, g.t)
      m.position.set(lerp(g.x, PUESTO.x, t), lerp(2, PUESTO.y + 1, t) + sin(t * PI) * 6,
        lerp(g.z, PUESTO.z, t))
      if (dt > 0) {
        fx.burst(m.position.x, m.position.y, m.position.z, 1, ['#d24cff', '#f0b0ff'], 0.6,
          { glow: 1, life: 0.35, g: 2, up: 0.4 })
      }
    }
    for (const [uid, m] of gotas) {
      if (hay.has(uid)) continue
      scene.remove(m)
      gotas.delete(uid)
    }
  }

  function pintaBichos(dt) {
    const hay = new Set()
    let aviso = 0
    let carga = 0
    for (const b of J.bugs) {
      hay.add(b.uid)
      // Reventado: ya no hay bicho, solo lo que sale despedido.
      if (b.dead) {
        hay.delete(b.uid)
        restos.sigue(b)
        continue
      }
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
      v.g.position.set(b.x, b.y, b.z)
      const m = b.fz > 0 ? molde.hielo
        : b.hurt > 0 ? molde.herido : molde.moldes[b.k].mat ?? molde.normal
      visteBicho(v, m, molde)
      v.g.scale.setScalar(b.d.s)
      sombraBicho(v, b.y)
      if (b.carga > 0 && carga < cargas.length) {
        const t = cargas[carga++]
        t.visible = true
        t.position.set(b.x, 0.35, b.z)
        t.scale.setScalar(2.8 - b.carga * 1.4)
        t.material.color.set('#d24cff')
        t.material.opacity = 0.5 + b.carga * 0.5
      }
      if (b.fly) {
        v.t.rotation.set(b.rx, 0, b.rz)
        continue
      }
      v.g.rotation.y = -b.dir
      if (b.fz <= 0) animaBicho(v, b, J.S.t, dt)
      // Saltando: el morro arriba al subir y abajo al caer.
      if (b.salta) v.t.rotation.z = cos(b.salta.t * PI) * 0.55
      if (b.k === 2 && b.wind > 0 && aviso < avisos.length) {
        const t = avisos[aviso++]
        t.visible = true
        t.position.set(b.sx, 0.4, b.sz)
        t.scale.setScalar(4 * (1.05 - b.wind * 0.15))
        t.material.color.set('#ff3018')
      }
    }
    for (let i = aviso; i < avisos.length; i++) avisos[i].visible = false
    for (let i = carga; i < cargas.length; i++) cargas[i].visible = false
    for (const [uid, v] of vivos) {
      if (hay.has(uid)) continue
      scene.remove(v.g)
      libres[v.k].push(v)
      vivos.delete(uid)
    }

    const enVuelo = new Set()
    for (const s of J.shells) {
      enVuelo.add(s.uid)
      let m = balas.get(s.uid)
      if (!m) {
        m = malla(scene, ico(s.hielo ? 0.36 : 0.3, 1), s.hielo ? molde.hielo : brillo('#ffb050', 4))
        balas.set(s.uid, m)
      }
      m.position.set(s.cx, s.cy, s.cz)
      if (dt > 0) {
        fx.burst(s.cx, s.cy, s.cz, 1, s.hielo ? ['#cdf4ff'] : ['#ffb050'], 0.6,
          { glow: 1, life: 0.35, g: 2, up: 0.5 })
      }
    }
    for (const [uid, m] of balas) {
      if (enVuelo.has(uid)) continue
      scene.remove(m)
      m.geometry.dispose()
      balas.delete(uid)
    }
  }

  function pintaBarreras() {
    const hay = new Set()
    for (const o of J.barreras) {
      hay.add(o.uid)
      let v = barreras.get(o.uid)
      if (!v) {
        v = { m: malla(scene, barreraGeo(o.len), mat.METAL), nace: J.S.t }
        v.m.position.set(o.x, 0, o.z)
        v.m.rotation.y = -atan2(o.dz, o.dx)
        barreras.set(o.uid, v)
      }
      // Brota al plantarla y tiembla cuando le queda poco.
      v.m.scale.y = clamp((J.S.t - v.nace) / 0.15, 0.05, 1)
      v.m.position.y = o.queda < 1.2 ? abs(sin(J.S.t * 22)) * 0.14 : 0
    }
    for (const [uid, v] of barreras) {
      if (hay.has(uid)) continue
      scene.remove(v.m)
      v.m.geometry.dispose()
      barreras.delete(uid)
    }
  }

  /** Polvo a todo lo largo de una barrera. */
  function polvareda(x, z, dx, dz, len) {
    for (let t = -0.5; t <= 0.5; t += 0.2) {
      fx.puff(x + dx * len * t, 0.5, z + dz * len * t, '#c98a62', 2, 0.7, 0.55)
      fx.burst(x + dx * len * t, 0.4, z + dz * len * t, 4, ['#8b8f98', '#a8512f'], 6)
    }
  }

  let temblor = 0

  /** Lo que ha pasado desde el último fotograma, en luz y sonido. */
  function cuenta(e) {
    const seg = e.seg != null ? J.segs[e.seg] : null
    switch (e.tipo) {
      case 'tiro':
        fx.bala(boca(), e.a, e.dio)
        fogonazo = 0.05
        retroceso = 1
        SONIDOS.ametralladora()
        if (e.dio) SONIDOS.impacto()
        break
      case 'recalentada': SONIDOS.recalentada(); break
      case 'armalista': SONIDOS.armalista(); break
      case 'disparo':
        fx.traza(e.de, e.a)
        SONIDOS.rafaga()
        break
      case 'lanza':
        fx.burst(e.x, 1.6, e.z, 8, [bots[e.bot].color, '#fff'], 4, { glow: 1, life: 0.3 })
        SONIDOS.disparo()
        break
      case 'estallido':
        SONIDOS.estallido()
        restos.explota(e.x, e.z, e.r)
        fx.boomLight(e.x, e.z, '#ff9a40', 500)
        // La tierra que levanta, y las chispas.
        fx.burst(e.x, 0.4, e.z, 44, ['#7a3a28', '#4a231d', '#a8512f'], 8, { up: 14, s: 1.7, g: 28 })
        fx.burst(e.x, 0.8, e.z, 18, ['#ffd27a', '#ff8a3a'], 11, { glow: 1, life: 0.5 })
        for (let i = 0; i < 4; i++) fx.puff(e.x + rr(-2, 2), 0.5, e.z + rr(-2, 2), '#8a4a34', 2.6, 0.8, 0.5)
        break
      case 'hielo':
        SONIDOS.hielo()
        restos.hiela(e.x, e.z)
        fx.boomLight(e.x, e.z, '#70d0ff', 420)
        fx.burst(e.x, 0.5, e.z, 30, ['#dff7ff', '#8fdcff'], 9, { s: 0.9 })
        for (let i = 0; i < 3; i++) fx.puff(e.x + rr(-2, 2), 0.7, e.z + rr(-2, 2), '#dff4ff', 2.6, 0.9, 0.4)
        break
      case 'astillas':
        fx.burst(e.x, e.y, e.z, e.grande ? 22 : 9, ['#dff7ff', '#8fdcff', '#ffffff'], 7,
          { dx: e.dx * 5, dz: e.dz * 5 })
        break
      case 'muerte': {
        // Sin dirección (un golpe de lleno, una caída), a cualquier lado.
        const q = hypot(e.dx || 0, e.dz || 0)
        const a = q ? atan2(e.dz, e.dx) : R() * PI * 2
        const dx = cos(a)
        const dz = sin(a)
        const gigante = e.k === 2
        restos.revienta({ ...e, dx, dz, entero: !e.hielo }, J.segs)
        if (e.hielo) {
          fx.burst(e.x, e.y, e.z, gigante ? 120 : 18, ['#e8faff', '#8fdcff', '#bfeeff'], 9, { s: e.s * 1.8 })
          SONIDOS.romper()
        } else {
          // Gotas verdes y rojizas, y trozos, en la dirección del disparo.
          fx.burst(e.x, e.y, e.z, gigante ? 150 : 14, ['#a9d11c', '#5d7a0c', '#c2481f'], gigante ? 9 : 4,
            { gota: true, dx: dx * 6, dz: dz * 6, up: gigante ? 13 : 7, life: 0.9, s: min(2, 0.6 + e.s), g: 24 })
          fx.burst(e.x, e.y, e.z, gigante ? 60 : 4, ['#c2481f', '#241d1f', '#e8a05a'], gigante ? 8 : 3,
            { dx: dx * 5, dz: dz * 5, up: gigante ? 12 : 6, life: 0.8, s: min(2.2, 0.5 + e.s) })
          SONIDOS.baja()
        }
        if (gigante) {
          SONIDOS.estallido()
          fx.boomLight(e.x, e.z, '#ffb060', 900)
        }
        break
      }
      case 'oleada': SONIDOS.oleada(); break
      case 'revienta':
        SONIDOS.revienta()
        fx.wave(e.x, e.z, e.r, '#8dff3a', 0.45)
        fx.boomLight(e.x, e.z, '#8dff3a', 350)
        fx.burst(e.x, 1, e.z, 40, ['#8dff3a', '#e8ff70', '#3fae12'], 10, { glow: 1, life: 0.55 })
        break
      case 'hincha': SONIDOS.hincha(); break
      case 'escupe':
        SONIDOS.escupe()
        fx.burst(e.x, 2, e.z, 10, ['#d24cff', '#f0b0ff'], 5, { glow: 1, life: 0.4 })
        break
      case 'acido':
        SONIDOS.acido()
        fx.burst(PUESTO.x, PUESTO.y + 1, PUESTO.z, 24, ['#d24cff', '#f0b0ff'], 6, { glow: 1, life: 0.6 })
        break
      case 'embiste': SONIDOS.embestida(); break
      case 'choque': SONIDOS.romper(); break
      case 'aplasta': SONIDOS.aplasta(); break
      case 'mordisco': SONIDOS.mordisco(); break
      case 'rugido': case 'gigante': SONIDOS.rugido(); break
      case 'caido': SONIDOS.caida(); break
      case 'herido':
        fx.burst(e.x, 1.4, e.z, 5, ['#ffd27a', '#fff'], 5, { glow: 1, life: 0.35 })
        break
      case 'barrera': {
        const o = J.barreras[J.barreras.length - 1]
        SONIDOS.barrera()
        if (o) polvareda(o.x, o.z, o.dx, o.dz, o.len)
        fx.wave(e.x, e.z, 5, bots[e.bot].color)
        break
      }
      case 'barreracae':
        SONIDOS.barreracae()
        polvareda(e.x, e.z, e.barrera.dx, e.barrera.dz, e.barrera.len)
        break
      case 'senuelo':
        SONIDOS.senuelo()
        fx.wave(J.bots[e.bot].x, J.bots[e.bot].z, J.bots[e.bot].radio, bots[e.bot].color, 0.6)
        break
      case 'enpie':
        fx.wave(J.bots[e.bot].x, J.bots[e.bot].z, 4, bots[e.bot].color)
        break
      case 'material':
        fx.material(e.de, e.a)
        break
      case 'remache':
        SONIDOS.metal()
        for (let t = 0; t <= 1; t += 0.12) {
          fx.burst(lerp(seg.a[0], seg.b[0], t), seg.h * WH, lerp(seg.a[1], seg.b[1], t), 4,
            ['#ffd27a', '#fff'], 5, { glow: 1, life: 0.6 })
        }
        break
      case 'cerrado':
        SONIDOS.metal()
        fx.wave(seg.mx, seg.mz, seg.len, '#7ff0e0', 0.6)
        break
      case 'tramoroto':
        muros[e.seg].tumbado = true
        fx.burst(seg.mx, 1.5, seg.mz, 16, ['#b3a596', '#8c7f73'], 8)
        break
      case 'roe':
        fx.burst(e.x, 1.2, e.z, 2, ['#b3a596', '#8c7f73'], 3)
        break
      case 'pisoton':
        SONIDOS.estallido()
        fx.wave(e.x, e.z, 8, '#ff7a40')
        fx.burst(e.x, 0.4, e.z, 40, ['#7a3a28', '#a8512f'], 11)
        for (let i = 0; i < 6; i++) fx.puff(e.x + rr(-2, 2), 0.6, e.z + rr(-2, 2), '#b0744f', 3.4, 1, 0.6)
        break
      case 'aterriza':
        fx.puff(e.x, 0.4, e.z, '#c98a62', 1.8, 0.6, 0.45)
        break
      case 'ganada':
        SONIDOS.victoria()
        fx.wave(0, 0, 40, '#7ff0e0', 1.6)
        break
      default:
    }
  }

  // ---------- puntería ----------
  const miraR = fx.discoPlano(fx.aro, true)
  const miraL = malla(scene, new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2).translate(0.5, 0, 0),
    new THREE.MeshBasicMaterial({
      color: '#ffc53d', transparent: true, opacity: 0.28, depthWrite: false,
      blending: THREE.AdditiveBlending,
    }), false)
  // Hasta dónde llega el Cañonazo: un aro fino alrededor de quien lo lanza.
  const miraA = malla(scene,
    new THREE.RingGeometry(ALCANCE.canonazo - 0.18, ALCANCE.canonazo, 160).rotateX(-PI / 2),
    new THREE.MeshBasicMaterial({
      color: '#ffc53d', transparent: true, opacity: 0.45, depthWrite: false,
      blending: THREE.AdditiveBlending,
    }), false)
  function mira() {
    const b = J.bots[J.mando.sel]
    const ok = b && b.habilidad && !J.S.end && !b.down && b.c <= 0
    const bola = ok && (b.habilidad === 'canonazo' || b.habilidad === 'congelar')
    miraR.visible = !!bola
    miraL.visible = !!ok && (b.habilidad === 'embestir' || b.habilidad === 'barrera')
    miraA.visible = !!ok && b.habilidad === 'canonazo'
    if (!ok) return
    miraA.position.set(b.x, 0.28, b.z)
    const dx = J.mando.x - b.x
    const dz = J.mando.z - b.z
    const q = hypot(dx, dz) || 1
    const hielo = b.habilidad === 'congelar'
    const L = min(q, hielo ? ALCANCE.congelar : ALCANCE.canonazo)
    miraR.position.set(b.x + (dx / q) * L, 0.3, b.z + (dz / q) * L)
    miraR.scale.setScalar((hielo ? 4 : 3.3) * b.area)
    miraR.material.color.set(bots[b.i].color)
    miraR.material.opacity = 0.6
    if (b.habilidad === 'barrera') {
      // Dónde quedará, atravesada.
      const a = atan2(dz, dx)
      const lejos = min(hypot(dx, dz), 12)
      miraL.position.set(
        b.x + cos(a) * lejos + sin(a) * b.largo / 2, 0.3, b.z + sin(a) * lejos - cos(a) * b.largo / 2)
      miraL.rotation.y = -a - PI / 2
      miraL.scale.set(b.largo, 1, b.ancho)
      return
    }
    miraL.position.set(b.x, 0.3, b.z)
    miraL.rotation.y = -atan2(dz, dx)
    miraL.scale.set(12.2, 1, 2.8 * b.area)
  }

  /** Lo que se mueve en un autómata en pie. */
  function anima(o, b, i, dt) {
    o.b.rotation.y = -b.a
    o.b.position.y = b.mv ? abs(sin(J.S.t * 17 + i)) * 0.09 : sin(J.S.t * 2.4 + i) * 0.025
    o.b.rotation.z = lerp(o.b.rotation.z, -b.mv * 0.07 + b.kick * 0.12, 0.3)
    if (o.torreta) o.torreta.rotation.y = b.a - (b.aim ?? b.a)
    if (o.rodillo) o.rodillo.rotation.z -= (b.mv * 14 + (b.dash > 0 ? 20 : 0)) * dt
    if (o.brazo) {
      o.brazo.rotation.z = b.wk ? -0.15 + sin(J.S.t * 19) * 0.16 : b.stun > 0 ? -0.5 : 0.1
      o.punta.scale.setScalar(b.wk ? 1 + R() : 0.8)
    }
  }

  function pintaAutomatas(dt) {
    J.bots.forEach((b, i) => {
      const v = bots[i]
      const sel = i === J.mando.sel
      v.g.position.set(b.x, b.y, b.z)
      v.sano.b.visible = !b.down
      v.roto.b.visible = b.down
      if (b.down) v.roto.b.rotation.y = -b.a
      else anima(v.sano, b, i, dt)
      v.halo.material.opacity = sel ? 0.95 : 0.22
      v.halo.scale.setScalar(sel ? 1.85 + sin(J.S.t * 5) * 0.08 : 1.5)
      v.halo.rotation.y = J.S.t * 0.7
      v.halo.position.y = 0.22 - b.y
      const atrae = b.senuelo > 0 && !J.S.end
      v.alcance.visible = v.tiron.visible = atrae
      v.chapa.scale.setScalar(atrae ? 1.45 + sin(J.S.t * 12) * 0.2 : 0.95)
      if (atrae) {
        // La textura del aro no llega al borde del disco.
        const r = b.radio / 0.89
        v.alcance.position.set(b.x, 0.25, b.z)
        v.alcance.scale.setScalar(r)
        v.alcance.rotation.y = J.S.t * 0.5
        const k = (J.S.t * 1.4) % 1
        v.tiron.position.set(b.x, 0.3, b.z)
        v.tiron.scale.setScalar(r * (1 - k * 0.8))
        v.tiron.material.opacity = 0.2 + k * 0.5
      }
      // Lo continuo: polvo, humo, chispas de obra y de reparación.
      if (dt <= 0) return
      if (b.down && R() < dt * 8) fx.puff(b.x, 1.3, b.z, '#2a2028', 1.4, 1, 0.6)
      if (b.down && b.reparan && R() < 0.3) fx.burst(b.x, 1, b.z, 1, ['#fff', '#ffd27a'], 3, { glow: 1, life: 0.4 })
      if (b.mv > 0.5 && R() < dt * 14) fx.puff(b.x - cos(b.a), 0.25, b.z - sin(b.a), '#c98a62', 1.1, 0.6, 0.32)
      if (b.dash > 0) fx.puff(b.x - b.dx, 0.5, b.z - b.dz, '#c98a62', 2, 0.7, 0.5)
    })
  }

  function pintaMuros(dt) {
    J.segs.forEach((s, i) => {
      const m = muros[i]
      pintaTramo(m, s)
      // El tramo que atrae una Remachadora late.
      const atrae = !s.lock && J.bots.some((b) => b.imanQueda > 0 && b.iman === i)
      m.corona.material.emissiveIntensity = 0.9 + s.flash * 6
      m.linea.material.emissiveIntensity = 1.1 + sin(J.S.t * 6) * 0.6 + s.flash * 6
        + (atrae ? 2.5 + sin(J.S.t * 14) * 2 : 0)
    })
    P.forEach((_, i) => {
      const h = i === 0 || i === P.length - 1 ? 1 : max(J.segs[i - 1].h, J.segs[i].h)
      alturaPoste[i] = lerp(alturaPoste[i], (h - 1) * (WH + 0.7), min(1, dt * 8))
      ponePoste(i)
    })
    postes.instanceMatrix.needsUpdate = true
    if (J.S.end && J.S.ganada) {
      reverdece(J.S.end * 9)
      cierre(J.S.end)
      porton.position.y = -min(WH + 0.7, J.S.end * 1.6)
      for (const p of plantas) {
        const t = clamp((J.S.end * 9 - p.userData.d - 2) / 5)
        p.scale.setScalar(p.userData.s * (t < 1 ? 1.2 * sin(t * PI * 0.6) * 0.97 : 1.1))
      }
    }
  }
  reverdece(-9)

  // ---------- calidad que se adapta ----------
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
      sol.shadow.mapSize.set(1024, 1024)
      sol.shadow.map?.dispose()
      sol.shadow.map = null
      ren.setPixelRatio(0.75)
      mide()
    }
  }

  const rayo = new THREE.Raycaster()
  const v2 = new THREE.Vector2()
  const suelo = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const punto = new THREE.Vector3()
  // El arma apunta a la altura de un cuerpo, no al suelo: se dispara a lo que se ve.
  const cuerpos = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.7)
  const enCuerpos = new THREE.Vector3()
  const arriba = new THREE.Vector3(0, 1, 0)
  const enAlto = new THREE.Plane()
  const punto2 = new THREE.Vector3()

  return {
    /** Vuelve a medir el lienzo y lo pinta: cambiar de tamaño lo borra. */
    mide() {
      mide()
      comp.render()
      barrasGigantes?.pinta(cam, J.bugs, 0, (b) => dentro(b.x, b.z))
    },
    /** El punto del suelo que hay bajo un punto de la pantalla y, en `tiro`, adonde va el arma. */
    apunta(clientX, clientY) {
      const r = lienzo.getBoundingClientRect()
      v2.set(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2)
      rayo.setFromCamera(v2, cam)
      if (!rayo.ray.intersectPlane(suelo, punto) || !rayo.ray.intersectPlane(cuerpos, enCuerpos)) {
        return null
      }
      // Adonde va el arma: a la altura de un cuerpo y, en `alto`, a la de los que vuelan.
      const tiro = { x: enCuerpos.x, z: enCuerpos.z }
      const vuela = J.castas.find((c) => c.vuela)
      if (vuela && rayo.ray.intersectPlane(enAlto.set(arriba, -(vuela.altura + 0.4)), punto2)) {
        tiro.alto = { x: punto2.x, z: punto2.z }
      }
      return { x: punto.x, z: punto.z, tiro }
    },
    /** El camino contrario: en qué punto de la pantalla se ve un punto de la escena. */
    enPantalla(x, y, z) {
      const r = lienzo.getBoundingClientRect()
      const q = new THREE.Vector3(x, y, z).project(cam)
      return { x: r.left + ((q.x + 1) / 2) * r.width, y: r.top + ((1 - q.y) / 2) * r.height }
    },
    /** Un fotograma. `dt` es el tiempo de juego; `real`, el que ha pasado de verdad. */
    pinta(dt, real) {
      for (const e of J.sucesos) cuenta(e)
      pintaAutomatas(dt)
      pintaTirador(dt)
      pintaBichos(dt)
      pintaBarreras()
      pintaGotas(dt)
      pintaMuros(dt)
      restos.avanza(dt, J.segs)
      fx.avanza(dt)
      mira()
      temblor = max(temblor, J.S.temblor)
      J.S.temblor = 0
      temblor = max(0, temblor - real * 2.2)
      const k = calma ? 0 : temblor * temblor * 0.35
      cam.position.set(CP.x + rr(-k, k), CP.y + rr(-k, k), CP.z + rr(-k, k))
      cam.lookAt(CL.x + rr(-k, k) * 0.5, toma?.a[1] ?? 0, CL.z)
      if (toma) {
        miraR.visible = miraL.visible = miraA.visible = false
        for (const v of bots) v.chapa.visible = v.halo.visible = false
      }
      calidad(real)
      comp.render()
      barrasGigantes?.pinta(cam, J.bugs, dt, (b) => dentro(b.x, b.z))
    },
    cierra() {
      removeEventListener('resize', mide)
      barrasGigantes?.cierra()
      gotaGeo.dispose()
      acido.dispose()
      for (const geo of hechas.values()) {
        geo.cuerpo?.dispose()
        geo.luz?.dispose()
      }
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
