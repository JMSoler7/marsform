/**
 * El mapa del sector en 3D, con las mismas piezas que la batalla.
 *
 * Aquí solo se pinta. La cámara, el ratón y qué se puede hacer en cada casilla los lleva
 * `MapCanvas`, que en cada fotograma pasa lo que hay (`s`, el mismo objeto que lee el mapa en 2D).
 * Lo que se señala o se elige va en el lienzo de encima (`marcas.js`).
 *
 * Todo sale por lotes y solo lo que se ve: lo quieto se vuelve a montar cuando cambia la colonia o
 * cuando la cámara llega a otras casillas (`monta`), y cada fotograma mueve solo los bichos.
 */
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { CHASIS_DE } from '../../render/automata'
import { WORKSHOP_ROLE, tierOf } from '../../render/buildings'
import { ALTURAS, ESCALA_TRAMOS, GIROS } from '../../render/medidas'
import { planHunt } from '../../render/swarm'
import { h01 } from '../../render/terrain'
import { cellKey } from '../city'
import { liveProgress } from '../clock'
import { talleresPerdidos } from '../convoy'
import { FAMILIES } from '../families'
import { bossTier } from '../holdings'
import { enZona, inFog } from '../niebla'
import { cacheKey, cellDefence, hasChest, inWorld, isBossCell, yacimiento } from '../terrain'
import { clamp, lerp, tramos } from '../muralla/geometria'
import { moldesDeBicho } from '../muralla/bichos'
import { LUCES, ponLuz } from '../muralla/luz'
import { crearLotes } from '../pilones/lotes'
import { crearAlmacen } from './lotes'
import { crearNiebla } from './niebla'
import { crearPiezas, ESC } from './piezas'
import { alBorde, crearSuelo, HONDO, ORLA } from './suelo'
import { CS, FOV, MY, MZ, casillasVistas } from './vista'

const { PI, sin, cos, atan2, min, max, round, hypot, floor, abs } = Math
const LADOS = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const TRAMOS = tramos()
/** Bichos sueltos a la vez, como mucho. */
const TOPE_BICHOS = 140
/** El radio que se dibuja si la partida no trae el tamaño del sector. */
const RADIO = 30

const medio = (n) => (n + 0.5) * CS

export function crearMapa3d(lienzo, { alPerder } = {}) {
  const calma = matchMedia('(prefers-reduced-motion: reduce)').matches
  const ren = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: 'high-performance' })
  ren.setPixelRatio(min(devicePixelRatio, 1.5))
  ren.shadowMap.enabled = true
  ren.shadowMap.type = THREE.PCFShadowMap
  ren.toneMapping = THREE.ACESFilmicToneMapping
  ren.info.autoReset = false
  const scene = new THREE.Scene()
  const cam = new THREE.PerspectiveCamera(FOV, 1, 1, 600)
  const hemi = new THREE.HemisphereLight()
  const sol = new THREE.DirectionalLight()
  sol.castShadow = true
  sol.shadow.mapSize.set(2048, 2048)
  sol.shadow.bias = -0.0006
  sol.shadow.normalBias = 0.05
  scene.add(hemi, sol, sol.target)
  ponLuz(LUCES.dia, { scene, ren, hemi, sol })
  const DIR_SOL = new THREE.Vector3(...LUCES.dia.sol[2]).normalize()
  const comp = new EffectComposer(ren)
  comp.addPass(new RenderPass(scene, cam))
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.28, 0.5, 0.92)
  comp.addPass(bloom)
  comp.addPass(new OutputPass())

  const perder = (e) => { e.preventDefault(); alPerder?.() }
  lienzo.addEventListener('webglcontextlost', perder)

  let ancho = 0
  let alto = 0
  function mide(w, h) {
    if (w === ancho && h === alto) return
    ancho = w
    alto = h
    ren.setSize(w, h, false)
    comp.setPixelRatio(ren.getPixelRatio())
    comp.setSize(w, h)
    cam.aspect = w / h
    cam.updateProjectionMatrix()
  }

  const piezas = crearPiezas()
  const quieto = crearAlmacen(scene, piezas.pieza)
  const vivo = crearAlmacen(scene, piezas.pieza)
  const enjambre = crearLotes(scene, moldesDeBicho())

  // ---------- el planeta: se hace de nuevo si cambia de tamaño ----------
  let planeta = null
  function elPlaneta(s) {
    const radio = Number(s.config?.world?.radius) || RADIO
    const clave = `${radio}|${s.origin.x},${s.origin.y}`
    if (planeta?.clave === clave) return
    planeta?.suelo.cierra()
    planeta?.niebla.cierra()
    scene.children.filter((o) => o.userData.planeta).forEach((o) => scene.remove(o))
    const antes = new Set(scene.children)
    planeta = {
      clave, radio, suelo: crearSuelo(scene, { radio, origin: s.origin }),
      niebla: crearNiebla(scene, { radio, origin: s.origin }), fijo: new Map(), semilla: null,
    }
    scene.children.forEach((o) => { if (!antes.has(o)) o.userData.planeta = true })
  }

  /** Lo que hay en una casilla y no cambia en toda la partida, calculado una vez. */
  function fijo(s, x, y) {
    const semilla = s.player?.map_seed
    if (planeta.semilla !== semilla || planeta.config !== s.config) {
      planeta.fijo.clear()
      planeta.semilla = semilla
      planeta.config = s.config
    }
    const key = cellKey(x, y)
    let f = planeta.fijo.get(key)
    if (!f) {
      f = {
        jefe: isBossCell(x, y, s.config, s.origin),
        fuerza: bossTier(cellDefence(x, y, s.config, s.origin)),
        cache: cacheKey(x, y, s.config, semilla),
        cofre: hasChest(x, y, s.config, semilla),
        veta: yacimiento(x, y, s.config, semilla),
      }
      planeta.fijo.set(key, f)
    }
    return f
  }

  // ---------- montar lo quieto ----------
  let bichos = []
  // Las máquinas de los talleres, de ronda por las celdas de dentro del muro.
  let maquinas = []
  // Por dónde pisa en cada celda: por el medio si está vacía y, si hay algo construido, por la
  // esquina de la puerta.
  const PARADA = [0.8, 0.84]
  const PASO_RONDA = 0.55

  /** La ronda de la máquina del taller de (x, y): de celda en celda, siempre por dentro. */
  function ronda(s, x, y) {
    const celdas = [[x, y]]
    let antes = null
    for (let k = 0; k < 14; k++) {
      const [a, b] = celdas.at(-1)
      const cabe = LADOS.map(([i, j]) => [a + i, b + j])
        .filter(([i, j]) => s.mine?.inside(i, j) && !(antes && antes[0] === i && antes[1] === j))
      if (!cabe.length) break
      antes = [a, b]
      celdas.push(cabe[floor(h01(x * 7 + k, y * 13 + a + b * 3, 77) * cabe.length) % cabe.length])
    }
    const puntos = celdas.map(([a, b]) => {
      const dentro = s.parcels.get(cellKey(a, b))
      const lleno = s.isOrigin(a, b) || dentro?.blueprint || dentro?.extractor || dentro?.modulo
      const [i, j] = lleno ? PARADA : [0.4 + h01(a, b, 79) * 0.2, 0.4 + h01(a, b, 80) * 0.2]
      return [(a + i) * CS, (b + j) * CS]
    })
    const largos = [0]
    for (let i = 1; i < puntos.length; i++) {
      largos.push(largos[i - 1] + hypot(puntos[i][0] - puntos[i - 1][0], puntos[i][1] - puntos[i - 1][1]))
    }
    return { puntos, largos, desfase: h01(x, y, 78) * 40 }
  }

  /** Cada máquina, por donde va de su ronda: de ida y de vuelta, sin prisa. */
  function mueveMaquinas(t) {
    for (const m of maquinas) {
      const total = m.largos.at(-1)
      if (!total) {
        vivo.pon(m.clave, m.puntos[0][0], 0, m.puntos[0][1], { s: 0.42, giro: -0.6 })
        continue
      }
      const u = (t * PASO_RONDA * CS * 0.25 + m.desfase) % (total * 2)
      const vuelve = u > total
      const d = vuelve ? total * 2 - u : u
      let i = 1
      while (i < m.largos.length - 1 && m.largos[i] < d) i++
      const [x0, z0] = m.puntos[i - 1]
      const [x1, z1] = m.puntos[i]
      const k = (d - m.largos[i - 1]) / (m.largos[i] - m.largos[i - 1])
      vivo.pon(m.clave, lerp(x0, x1, k), abs(sin(t * 7 + m.desfase)) * 0.035, lerp(z0, z1, k), {
        s: 0.42, giro: -atan2(z1 - z0, x1 - x0) + (vuelve ? PI : 0),
      })
    }
  }
  let montado = null

  function muralla(s, ve) {
    const esquinas = new Map()
    const punta = (x, y, lado) => esquinas.set(`${x},${y}`, (esquinas.get(`${x},${y}`) ?? 0) | lado)
    s.mine?.cells.forEach(({ x, y }) => {
      if (!ve(x, y)) return
      for (const [a, b] of LADOS) {
        if (s.mine.inside(x + a, y + b)) continue
        quieto.pon('muro', medio(x) + (a * CS) / 2, 0, medio(y) + (b * CS) / 2, { giro: atan2(a, b), s: ESC })
        const ex = x + 0.5 + a / 2
        const ey = y + 0.5 + b / 2
        for (const k of [-0.5, 0.5]) punta(ex + k * Math.abs(b), ey + k * Math.abs(a), a ? 1 : 2)
      }
    })
    // Una torre o un poste donde el muro dobla.
    esquinas.forEach((lados, key) => {
      if (lados !== 3) return
      const [x, y] = key.split(',').map(Number)
      const torre = h01(x, y, 61) < 0.34
      quieto.pon(torre ? 'torre' : 'poste', x * CS, 0, y * CS, { s: torre ? ESC * 0.8 : ESC })
    })
  }

  /**
   * Un módulo (§24): sobre una base que crece con su nivel, con sus luces en el borde de delante, y
   * unido por una pasarela a su taller.
   */
  function modulo(s, x, y, { key, soldier, nivel }) {
    const cx = medio(x)
    const cz = medio(y)
    // Por encima de la pasarela, para que esta nunca tape las luces.
    const alto = 0.55 + (nivel - 1) * 0.1
    const taller = (s.player?.soldiers ?? []).find((one) => one.id === soldier)
    if (taller) {
      const dx = medio(taller.x) - cx
      const dz = medio(taller.y) - cz
      quieto.pon('pasarela', cx + dx / 2, 0, cz + dz / 2, { giro: atan2(dx, dz), s: [1, 1, hypot(dx, dz)] })
    }
    quieto.pon('zocalo', cx, 0, cz, { s: [1, alto, 1] })
    quieto.pon(`modulo:${key}`, cx, alto, cz, { s: 0.85 + (nivel - 1) * 0.025 })
    quieto.pon(`nivel:${min(10, nivel)}`, cx, alto, cz + 1.36, { s: 0.72 })
  }

  /** Lo que quedó en pie de una conquista perdida: los siete tramos, abiertos hacia la colonia. */
  function medioMuro(s, { x, y, muralla: alturas }) {
    const lado = max(0, [[-1, 0], [0, -1], [1, 0], [0, 1]].findIndex(([a, b]) => s.mine?.inside(x + a, y + b)))
    const c = cos(GIROS[lado])
    const n = sin(GIROS[lado])
    const vuelta = (a, b) => [a * c - b * n, a * n + b * c]
    TRAMOS.forEach((t, i) => {
      const h = alturas[i] ?? 0
      if (h < 0.05) return
      const nivel = h >= 0.99 ? ALTURAS.length - 1 : h < 0.375 ? 0 : h < 0.625 ? 1 : 2
      const [mx, mz] = vuelta(t.mx, t.mz)
      const [dx, dz] = vuelta(t.dx, t.dz)
      const giro = atan2(-dz, dx) + (dx * mz - dz * mx < 0 ? PI : 0)
      quieto.pon(`tramo:${i}:${nivel}`, medio(x) + mx * ESCALA_TRAMOS * CS, 0, medio(y) + mz * ESCALA_TRAMOS * CS, { giro, s: 0.4 })
    })
  }

  function edificio(s, parcel) {
    const { x, y, blueprint: clase } = parcel
    const huella = Number(parcel.footprint ?? 1)
    const cx = (x + huella / 2) * CS
    const cz = (y + huella / 2) * CS
    const familia = FAMILIES[parcel.familia]
    const obra = parcel.building
    const tramo = obra ? 1 : tierOf(clase, parcel.level)
    if (familia) {
      quieto.pon('peana', cx, 0, cz, {
        s: [huella, 0.05 + tramo * 0.05, huella], color: familia.color,
      })
    }
    if (obra) {
      // La obra crece del suelo, con la grúa al lado.
      const hecho = clamp(liveProgress(parcel))
      quieto.pon('solar', cx, 0, cz, { s: huella })
      quieto.pon('edificio:grua', cx + CS * 0.3 * huella, 0, cz - CS * 0.25 * huella, { s: 0.55 * huella, giro: 0.6 })
      if (hecho > 0.02) quieto.pon(`edificio:${clase}`, cx, 0, cz, { s: [0.85 * huella, 0.85 * huella * hecho, 0.85 * huella] })
      return
    }
    const s0 = (0.84 + min(parcel.level, 4) * 0.025) * huella
    quieto.pon(`edificio:${clase}`, cx, 0, cz, { s: s0 })
    if (WORKSHOP_ROLE[clase]) {
      // Su máquina no se queda en la puerta: hace la ronda por dentro del muro (`mueveMaquinas`).
      maquinas.push({ clave: `automata:${clase}:${min(3, parcel.level)}`, ...ronda(s, x, y) })
    }
    if (clase === 'cochera' && parcel.attached_to) {
      const hx = medio(parcel.attached_to.x)
      const hz = medio(parcel.attached_to.y)
      quieto.pon('rampa', (cx + hx) / 2, 0, (cz + hz) / 2, { giro: atan2(hx - cx, hz - cz), s: [1, 1, hypot(hx - cx, hz - cz) * 0.6] })
    }
  }

  /** Una celda libre que se conoce: lo que la guarda, lo que esconde y el paisaje. */
  function suelta(s, x, y, parcel, pocos) {
    const f = fijo(s, x, y)
    const cx = medio(x)
    const cz = medio(y)
    const alto = planeta.suelo.altura(cx, cz)
    const rol = WORKSHOP_ROLE[f.cache]
    const cache = f.cache
    if (parcel?.muralla) medioMuro(s, parcel)
    if (f.jefe || cache) {
      // Con algo enterrado, la guarida queda detrás y la máquina a sus pies.
      const [a, b] = cache ? [0.24 * CS, -0.2 * CS] : [0, 0]
      quieto.pon('guarida', cx + a, alto, cz + b, { s: 0.6 + f.fuerza * 0.1, giro: h01(x, y, 5) * 6 })
    }
    if (cache) {
      quieto.pon(rol ? `roto:${cache}` : `edificio:${cache}`, cx - 0.5, alto - (rol ? 0.12 : 0.4), cz + 0.6, {
        s: rol ? 0.62 : 0.62, giro: 0.7, rx: 0.16, rz: rol ? 0.22 : 0.2,
      })
      quieto.pon('duna', cx - 1.1, alto - 0.05, cz + 0.9, { giro: 0.4 })
    }
    if (f.cofre) quieto.pon('cofre', cx + 0.3, alto - 0.08, cz + 0.4, { s: 1.15, giro: 0.5, rz: 0.14 })
    if (f.veta) quieto.pon(f.veta, cx - CS * 0.3, alto, cz + CS * 0.3, { s: 1.25, giro: h01(x, y, 8) * 3 })
    const lleno = f.jefe || cache || f.cofre || parcel?.muralla
    if (!lleno && h01(x, y, 21) < 0.1) quieto.pon('crater', cx, alto + 0.03, cz, { s: 0.9 + h01(x, y, 22) * 0.5, giro: h01(x, y, 23) * 6 })
    for (let k = 0; k < 3; k++) {
      if (h01(x, y, 30 + k) > (lleno ? 0.15 : 0.34)) continue
      const px = cx + (h01(x, y, 40 + k) - 0.5) * CS * 0.9
      const pz = cz + (h01(x, y, 50 + k) - 0.5) * CS * 0.9
      const r = 0.2 + h01(x, y, 60 + k) ** 2 * 0.6
      quieto.pon(`roca${(k + x + y * 3 + 400) % 4}`, px, planeta.suelo.altura(px, pz) + r * 0.1, pz, {
        s: [r * 1.2, r * 0.8, r], giro: h01(x, y, 70 + k) * 6,
      })
    }

    // Los bichos: en la frontera, que es donde se va a pelear, y en las guaridas.
    let ax = 0
    let ay = 0
    for (const [a, b] of LADOS) {
      if (s.enclosed.has(cellKey(x + a, y + b))) { ax -= a; ay -= b }
    }
    const frontera = ax !== 0 || ay !== 0
    if (!frontera && !(f.jefe || cache)) return
    // Encajonada entre dos muros, no caben dando vueltas.
    const caben = LADOS.filter(([a, b]) => s.enclosed.has(cellKey(x + a, y + b))).length
    const cuantos = caben > 2 ? 0 : f.jefe || cache ? 3 : pocos ? 1 + (h01(x, y, 9) > 0.6) : 2 + (h01(x, y, 9) > 0.5)
    for (let k = 0; k < cuantos; k++) {
      const gordo = h01(x, y, 80 + k) < (f.jefe || cache ? 0.5 : 0.2)
      bichos.push({
        cx: cx + ax * 0.55 + (h01(x, y, 90 + k) - 0.5) * 1.1, cz: cz + ay * 0.55 + (h01(x, y, 100 + k) - 0.5) * 1.1,
        r: 0.4 + h01(x, y, 110 + k) * 0.6, a0: h01(x, y, 120 + k) * 6.3, alto,
        w: (h01(x, y, 130 + k) < 0.5 ? -1 : 1) * (0.25 + h01(x, y, 140 + k) * 0.25),
        b: { k: gordo ? 1 : 0, d: { s: gordo ? 0.27 : 0.19 }, ph: h01(x, y, 150 + k) * 6, run: 1, sp: 0.55, stun: 0, bite: 1, wind: 0 },
      })
    }
  }

  function monta(s, r) {
    const ve = (x, y) => x >= r.startX && x <= r.endX && y >= r.startY && y <= r.endY
    quieto.empieza()
    bichos = []
    maquinas = []
    const pocos = (r.endX - r.startX) * (r.endY - r.startY) > 420
    const { radio } = planeta
    muralla(s, ve)
    for (let x = r.startX; x <= r.endX; x++) {
      for (let y = r.startY; y <= r.endY; y++) {
        const fuera = alBorde(x, y, radio, s.origin)
        if (fuera > 0) {
          // Las mesas que asoman del despeñadero, alrededor del sector.
          if (fuera >= 2 && fuera <= ORLA && h01(x, y, 200) < 0.09) {
            const w = 1 + h01(x, y, 201)
            quieto.pon('mesa', medio(x), -HONDO - 1, medio(y), { s: [CS * w, HONDO + h01(x, y, 202) * 5, CS * w], giro: h01(x, y, 203) * 6 })
          }
          continue
        }
        if (s.isOrigin(x, y)) {
          quieto.pon('nucleo', medio(x), 0, medio(y))
          continue
        }
        const key = cellKey(x, y)
        const parcel = s.parcels.get(key)
        if (!s.isVisible(x, y)) continue
        if (!s.enclosed.has(key)) {
          if (!parcel?.owner) suelta(s, x, y, parcel, pocos)
          continue
        }
        // El patio de un edificio grande no lleva nada: se dibuja entero desde su casilla.
        if (parcel?.blueprint && !parcel.covered && (parcel.building || parcel.level >= 1)) edificio(s, parcel)
        else if (parcel?.extractor) quieto.pon(`extractor:${parcel.extractor}`, medio(x), 0, medio(y), { s: 1 })
        else if (parcel?.modulo) modulo(s, x, y, parcel.modulo)
      }
    }
    ;(s.player?.niebla?.nidos ?? []).forEach(({ x, y }) => {
      if (!ve(x, y)) return
      quieto.pon('nido', medio(x), planeta.suelo.altura(medio(x), medio(y)), medio(y), { s: 0.95 })
    })
    quieto.acaba()
    if (bichos.length > TOPE_BICHOS) {
      // Los más cercanos al centro de la pantalla.
      const mx = ((r.startX + r.endX) / 2) * CS
      const mz = ((r.startY + r.endY) / 2) * CS
      bichos.sort((a, b) => hypot(a.cx - mx, a.cz - mz) - hypot(b.cx - mx, b.cz - mz)).length = TOPE_BICHOS
    }
    meta(s)
  }

  // Los talleres por encontrar, a través de la niebla: **solo se intuye que hay algo** (#831). Un
  // resplandor tenue, el mismo para todos: qué máquina guarda no se sabe hasta despejar la zona.
  // Varios discos, uno dentro de otro, cada vez más claros hacia el centro. Con el nido de su zona
  // elegido se encienden y laten: van encima del polvo (`renderOrder`) y así también del azul.
  const sombra = new THREE.MeshBasicMaterial({ color: '#ffb44a', transparent: true, opacity: 0.055, depthTest: false, depthWrite: false, fog: false })
  const encendida = sombra.clone()
  encendida.color.set('#ffc23c')
  const manchas = [0.95, 0.8, 0.65, 0.5, 0.36, 0.22, 0.1].map((r) => new THREE.CircleGeometry(CS * r, 28).rotateX(-Math.PI / 2))
  let siluetas = { clave: '', g: null }
  function meta(s) {
    // Lo despejado, como lo entiende la niebla (`niebla.js`): sin sectores, lo que se alcanza a ver.
    const tapados = talleresPerdidos(s.config, s.player).filter((m) => inFog(s.known ?? s.seen, m.x, m.y))
    const clave = tapados.map((m) => `${m.x},${m.y}`).join('|')
    if (siluetas.clave === clave) return
    if (siluetas.g) scene.remove(siluetas.g)
    siluetas = { clave, g: null }
    if (!clave) return
    const todas = new THREE.Group()
    for (const m of tapados) {
      const una = new THREE.Group()
      una.position.set(medio(m.x), 0.6, medio(m.y))
      una.userData = { x: m.x, y: m.y }
      manchas.forEach((geo, i) => {
        const o = new THREE.Mesh(geo, sombra)
        o.renderOrder = 6
        o.position.y = i * 0.01
        una.add(o)
      })
      todas.add(una)
    }
    scene.add(todas)
    siluetas.g = todas
  }

  /** Enciende y hace latir los resplandores de la zona del nido elegido; los demás, tenues. */
  function enciende(nido, reloj) {
    const late = calma ? 0.5 : 0.5 + 0.5 * sin(reloj * 4)
    encendida.opacity = 0.2 + late * 0.2
    siluetas.g?.children.forEach((una) => {
      const si = enZona(nido, una.userData.x, una.userData.y)
      una.children.forEach((o) => { o.material = si ? encendida : sombra })
      una.scale.setScalar(si ? 1 + late * 0.2 : 1)
    })
  }

  // ---------- el edificio que se está mudando, como un fantasma en su destino ----------
  const fantasma = new THREE.MeshStandardMaterial({ color: '#fff', vertexColors: true, transparent: true, opacity: 0.6 })
  const fantasmas = new THREE.Group()
  scene.add(fantasmas)
  let sitio = ''
  function ponFantasmas(cells) {
    const clave = cells.map((c) => `${c.kind},${c.x},${c.y}`).join('|')
    if (clave === sitio) return
    sitio = clave
    fantasmas.clear()
    cells.forEach(({ kind, x, y }) => {
      const cuerpo = piezas.pieza(kind.includes(':') ? kind : `edificio:${kind}`)?.find((p) => p.g.attributes.color)
      if (!cuerpo) return
      const o = new THREE.Mesh(cuerpo.g, fantasma)
      o.position.set(medio(x), 0.1, medio(y))
      o.scale.setScalar(0.87)
      fantasmas.add(o)
    })
  }

  // ---------- calidad que se adapta, como en la batalla ----------
  let lentos = 0
  let escalon = 0
  let ultimo = 0
  function calidad() {
    const ahora = performance.now()
    const real = (ahora - ultimo) / 1000
    ultimo = ahora
    if (real > 0.03 && real < 1.5) lentos += real > 0.1 ? 10 : 1
    else lentos = max(0, lentos - 1)
    if (lentos <= 70 || escalon >= 3) return
    lentos = 0
    escalon++
    if (escalon === 1) ren.setPixelRatio(1)
    if (escalon === 2) {
      bloom.enabled = false
      sol.shadow.mapSize.set(1024, 1024)
      sol.shadow.map?.dispose()
      sol.shadow.map = null
    }
    if (escalon === 3) ren.setPixelRatio(0.75)
    const [w, h] = [ancho, alto]
    ancho = 0
    mide(w, h)
  }

  function mueveBichos(s, reloj, r) {
    enjambre.empieza()
    const t = calma ? 0 : reloj
    for (const o of bichos) {
      const a = o.a0 + o.w * t
      o.b.x = o.cx + cos(a) * o.r
      o.b.z = o.cz + sin(a) * o.r
      o.b.a = a + (o.w > 0 ? PI / 2 : -PI / 2)
      o.b.ph = o.a0 + t * 9
      enjambre.pon(o.b, t)
    }
    vivo.empieza()
    mueveMaquinas(t)
    if (!calma) caceria(s, reloj, r)
    vivo.acaba()
    enjambre.acaba()
  }

  /** De vez en cuando uno se lanza contra el muro y el taller más cercano lo mata. */
  function caceria(s, reloj, r) {
    const caza = planHunt({
      guards: s.guards.filter(({ x, y }) => x >= r.startX && x <= r.endX && y >= r.startY && y <= r.endY),
      posts: s.ramparts,
      isFree: (x, y) => !s.enclosed.has(cellKey(x, y)) && !s.isOrigin(x, y)
        && s.isVisible(x, y) && inWorld(x, y, s.config, s.origin),
      tile: CS,
      clock: reloj,
    })
    caza.raiders.forEach(({ px, py, kind, phase, hacia }) => {
      const k = kind === 'soldado' ? 1 : 0
      enjambre.pon({ x: px, z: py, a: atan2(hacia.y, hacia.x), k, d: { s: k ? 0.29 : 0.22 }, ph: phase * 6.28 + reloj * 8, run: 1, sp: 1, stun: 0, bite: 1, wind: 0 }, reloj)
    })
    caza.shots.forEach((d) => {
      if (d.burst) {
        for (let i = 0; i < 6; i++) {
          const a = d.angle + (h01(i, round(d.seed * 100), 3) - 0.5) * 2
          const lejos = d.t * (0.6 + h01(i, round(d.seed * 100), 4) * 1.2)
          vivo.pon('gota', d.burst[0] + cos(a) * lejos, 0.35 + sin(d.t * PI) * 0.8, d.burst[1] + sin(a) * lejos, { s: 1.2 * (1 - d.t) + 0.2 })
        }
        return
      }
      const [x0, z0] = d.from
      const [x1, z1] = d.to
      const largo = hypot(x1 - x0, z1 - z0)
      vivo.pon('trazo', lerp(x0, x1, d.t), lerp(1.9, 0.5, d.t), lerp(z0, z1, d.t), {
        giro: -atan2(z1 - z0, x1 - x0), rz: -atan2(1.4, largo), s: [1.1, 1, 1],
      })
    })
  }

  let visto = {}
  let hayObras = false
  return {
    /**
     * Un fotograma. `c`, la cámara de `MapCanvas`; `lente`, sus cuentas (`vista.js`); `apertura`, la
     * niebla que se abre; `mudanza`, las casillas donde caería lo levantado.
     */
    pinta(s, c, lente, reloj, { apertura = null, mudanza = [] } = {}) {
      const { w, h } = s.size
      if (!w || !h) return
      calidad()
      mide(w, h)
      elPlaneta(s)

      const lejos = lente.lejos * CS
      const x = c.x * CS
      const z = c.y * CS
      cam.position.set(x, MY * lejos, z + MZ * lejos)
      cam.lookAt(x, 0, z)
      scene.fog.near = lejos * 1.5
      scene.fog.far = lejos * 4

      const r = casillasVistas(lente, w, h, c.x, c.y)
      const nuevo = visto.planeta !== planeta || visto.mine !== s.mine || visto.player !== s.player
      if (nuevo) planeta.suelo.pon(s.enclosed)
      if (nuevo || visto.known !== s.known || visto.seen !== s.seen) planeta.niebla.pon(s)
      planeta.niebla.abre(apertura, reloj)
      planeta.niebla.senala(s.sector ?? null, reloj)
      // Se monta con dos casillas de más, para no repetirlo en cada paso de la cámara.
      const cabe = montado && r.startX >= montado.startX && r.endX <= montado.endX
        && r.startY >= montado.startY && r.endY <= montado.endY
        && montado.endX - montado.startX <= r.endX - r.startX + 8
      if (visto.parcels !== s.parcels) hayObras = [...s.parcels.values()].some((p) => p.building)
      const obras = hayObras ? Math.floor(reloj) : 0
      if (nuevo || !cabe || visto.parcels !== s.parcels || visto.known !== s.known || visto.seen !== s.seen
        || visto.obras !== obras) {
        montado = { startX: r.startX - 2, endX: r.endX + 2, startY: r.startY - 2, endY: r.endY + 2 }
        monta(s, montado)
      }
      visto = { planeta, mine: s.mine, player: s.player, known: s.known, seen: s.seen, parcels: s.parcels, obras }

      // La sombra cubre lo que se ve.
      const lado = CS * (max(w, h * 1.4) / 2 / lente.aPantalla(0, 0).k + 2)
      Object.assign(sol.shadow.camera, { left: -lado, right: lado, top: lado, bottom: -lado, near: 1, far: lado * 4 })
      sol.shadow.camera.updateProjectionMatrix()
      sol.target.position.set(x, 0, z - lado * 0.15)
      sol.position.copy(sol.target.position).addScaledVector(DIR_SOL, lado * 2)

      piezas.late(calma ? 0 : reloj)
      planeta.niebla.pinta(calma ? 0 : reloj)
      enciende(s.nido, reloj)
      ponFantasmas(mudanza)
      mueveBichos(s, reloj, r)
      ren.info.reset()
      comp.render()
    },
    info: () => ({ llamadas: ren.info.render.calls, triangulos: ren.info.render.triangles, bichos: bichos.length, calidad: escalon }),
    cierra() {
      lienzo.removeEventListener('webglcontextlost', perder)
      quieto.cierra()
      vivo.cierra()
      planeta?.suelo.cierra()
      planeta?.niebla.cierra()
      piezas.cierra()
      comp.dispose()
      ren.dispose()
    },
  }
}
