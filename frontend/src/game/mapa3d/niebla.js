/**
 * La niebla: dos capas de polvo que tapan lo que no se conoce, movidas por el viento.
 *
 * Qué tapan sale de una máscara con cuatro puntos por casilla. Se lee en el punto del **suelo** que
 * queda detrás de la capa y no en la capa misma: si no, vista de lado, la niebla de una casilla
 * taparía la de al lado.
 */
import * as THREE from 'three'
import { OPENING_SECONDS } from '../../render/fog'
import { cellKey } from '../city'
import { clamp } from '../muralla/geometria'
import { CS } from './vista'

/** Puntos de la máscara por casilla. */
const SUB = 4
const MARGEN = 4
/** Lo que tarda la apertura en pasar de un anillo al siguiente, en partes de `OPENING_SECONDS`. */
const OLA = 0.22

const VERTICES = `
  varying vec3 p;
  void main() {
    p = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`
/**
 * `mapa` lleva cuatro cosas por punto: lo que tapa (r), el sector señalado (g), el rescoldo de lo que
 * se intuye (b) y los sectores a los que ya se puede entrar (a). `nubes`, la altura de la nube y su
 * pendiente, para darle el sol de lado.
 */
const PUNTOS = `
  uniform sampler2D mapa;
  uniform sampler2D nubes;
  uniform vec2 desde;
  uniform float ancho;
  uniform float t;
  uniform float fuerza;
  uniform float corre;
  uniform float senal;
  uniform vec3 tinte;
  varying vec3 p;
  void main() {
    vec3 r = p - cameraPosition;
    vec2 suelo = cameraPosition.xz + r.xz * (cameraPosition.y / -r.y);
    vec2 u = (suelo - desde) / ancho;
    if (u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0) discard;
    vec2 q = p.xz + corre * 17.0;
    vec3 a1 = texture2D(nubes, q * 0.017 + vec2(t * 0.0032, t * 0.0014)).rgb;
    // La segunda, girada y empujada por la primera: así no se ve que la nube se repite.
    vec2 g = vec2(q.x * 0.8 - q.y * 0.6, q.x * 0.6 + q.y * 0.8);
    vec3 a2 = texture2D(nubes, g * 0.046 + a1.r * 0.16 + vec2(-t * 0.005, t * 0.0036)).rgb;
    float alto = a1.r * 0.7 + a2.r * 0.3;
    vec2 cuesta = (a1.gb - 0.5) * 1.15 + (a2.gb - 0.5) * 0.5;
    // El borde se deshace: se lee la mascara un poco movida y repartida, para que no salga la rejilla.
    vec2 baila = (a2.gb - 0.5) * 3.2 + (a1.gb - 0.5) * 3.2;
    vec2 v = u + baila / ancho;
    float d = 1.15 / ancho;
    vec4 m = (texture2D(mapa, v) * 2.0 + texture2D(mapa, v + vec2(d, 0.0)) + texture2D(mapa, v - vec2(d, 0.0))
      + texture2D(mapa, v + vec2(0.0, d)) + texture2D(mapa, v - vec2(0.0, d))) / 6.0;
    if (m.r < 0.01) discard;
    // El sector, casi sin mover: tiene que caer donde se pulsa.
    vec2 w = u + baila * 0.3 / ancho;
    float s = (texture2D(mapa, w).g * 2.0 + texture2D(mapa, w + vec2(d, 0.0)).g + texture2D(mapa, w - vec2(d, 0.0)).g
      + texture2D(mapa, w + vec2(0.0, d)).g + texture2D(mapa, w - vec2(0.0, d)).g) / 6.0;
    float tapa = smoothstep(0.3, 0.7, m.r + (alto - 0.5) * 0.7 * m.r);
    float sol = clamp(0.42 + dot(cuesta, vec2(0.85, 0.5)) * 1.9, 0.0, 1.0);
    vec3 c = mix(vec3(0.035, 0.016, 0.02), vec3(0.17, 0.07, 0.045), smoothstep(0.25, 0.7, alto));
    c = mix(c, vec3(0.52, 0.25, 0.13), sol * smoothstep(0.35, 0.8, alto) * 0.75);
    // Adonde ya se puede entrar, la niebla clarea.
    c *= 0.72 + m.a * 0.5;
    // El sector señalado: se tiñe entero y se le enciende el borde.
    float dentro = smoothstep(0.35, 0.65, s) * senal;
    float filo = (1.0 - smoothstep(0.0, 0.4, abs(s - 0.5))) * senal;
    c = mix(c, tinte * (0.04 + alto * 0.22 + sol * 0.3), dentro * 0.7);
    c += tinte * filo * 0.42;
    // Un rescoldo que respira debajo del polvo.
    c += vec3(1.0, 0.24, 0.04) * m.b * m.b * (0.6 + 0.3 * sin(t * 1.7 + suelo.x * 0.1)) * (0.12 + (1.0 - alto) * 0.9);
    gl_FragColor = vec4(c, tapa * mix(1.0, 0.45 + alto, step(fuerza, 0.9)) * fuerza);
  }`

/** El color del sector señalado: se puede entrar, o todavía no colinda con nada descubierto. */
const A_TIRO = new THREE.Color('#58d8e8')
const LEJOS = new THREE.Color('#8a7f92')

/** Una nube que encaja consigo misma por los cuatro lados: su altura y su pendiente en x y en z. */
function pintaNubes() {
  const N = 256
  const azar = (i, j, k) => {
    const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453
    return s - Math.floor(s)
  }
  const alto = new Float32Array(N * N)
  let peso = 0
  for (let o = 0, k = 4, f = 0.5; o < 5; o++, k *= 2, f *= 0.52) {
    peso += f
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const u = (x / N) * k
        const v = (y / N) * k
        const i = Math.floor(u)
        const j = Math.floor(v)
        const a = (u - i) ** 2 * (3 - 2 * (u - i))
        const b = (v - j) ** 2 * (3 - 2 * (v - j))
        const n = (p, q) => azar((i + p) % k, (j + q) % k, o)
        const w = (n(0, 0) * (1 - a) + n(1, 0) * a) * (1 - b) + (n(0, 1) * (1 - a) + n(1, 1) * a) * b
        // Doblado, el ruido hace bultos redondos con surcos, como una nube.
        alto[y * N + x] += (o ? 1 - Math.abs(w * 2 - 1) : w) * f
      }
    }
  }
  const datos = new Uint8Array(N * N * 4)
  const en = (x, y) => alto[((y + N) % N) * N + ((x + N) % N)] / peso
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const k = (y * N + x) * 4
      datos[k] = 255 * clamp(en(x, y) * 1.5 - 0.3)
      datos[k + 1] = 255 * clamp(0.5 + (en(x - 2, y) - en(x + 2, y)) * 2.6)
      datos[k + 2] = 255 * clamp(0.5 + (en(x, y - 2) - en(x, y + 2)) * 2.6)
      datos[k + 3] = 255
    }
  }
  const o = new THREE.DataTexture(datos, N, N)
  o.wrapS = o.wrapT = THREE.RepeatWrapping
  o.magFilter = THREE.LinearFilter
  o.minFilter = THREE.LinearMipmapLinearFilter
  o.generateMipmaps = true
  o.needsUpdate = true
  return o
}

export function crearNiebla(scene, { radio, origin }) {
  const lado = radio * 2 + 1 + MARGEN * 2
  const x0 = origin.x - radio - MARGEN
  const y0 = origin.y - radio - MARGEN
  const n = lado * SUB
  const datos = new Uint8Array(n * n * 4)
  const mapa = new THREE.DataTexture(datos, n, n)
  mapa.magFilter = mapa.minFilter = THREE.LinearFilter
  const nubes = pintaNubes()
  const tinte = A_TIRO.clone()
  const ancho = lado * CS
  const capas = [[2.2, 1, 0], [3.4, 0.6, 7.3]].map(([y, fuerza, corre]) => {
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, vertexShader: VERTICES, fragmentShader: PUNTOS,
      uniforms: {
        mapa: { value: mapa }, nubes: { value: nubes }, senal: { value: 0 }, tinte: { value: tinte }, desde: { value: new THREE.Vector2(x0 * CS, y0 * CS) }, ancho: { value: ancho },
        t: { value: 0 }, fuerza: { value: fuerza }, corre: { value: corre },
      },
    })
    const o = new THREE.Mesh(new THREE.PlaneGeometry(ancho * 1.4, ancho * 1.4).rotateX(-Math.PI / 2)
      .translate((origin.x + 0.5) * CS, y, (origin.y + 0.5) * CS), material)
    o.renderOrder = 5
    o.frustumCulled = false
    scene.add(o)
    return o
  })

  /** Pone los puntos de la casilla (x, y), con `margen` puntos más por lado (arriba, el doble), en el
   *  canal `que` de la máscara: 0 lo que tapa, 1 el señalado, 2 el rescoldo, 3 a tiro. */
  function mancha(x, y, valor, margen = 0, que = 0) {
    const a = (x - x0) * SUB
    const b = (y - y0) * SUB
    for (let j = b - margen * 2; j < b + SUB + margen; j++) {
      for (let i = a - margen; i < a + SUB + margen; i++) {
        if (i >= 0 && j >= 0 && i < n && j < n) datos[(j * n + i) * 4 + que] = valor
      }
    }
  }

  /** Una brasa redonda con centro en (x, y). */
  function rescoldo(x, y) {
    const a = (x - x0) * SUB
    const b = (y - y0) * SUB
    const R = SUB * 0.95
    for (let j = Math.floor(b - R); j <= b + R; j++) {
      for (let i = Math.floor(a - R); i <= a + R; i++) {
        if (i < 0 || j < 0 || i >= n || j >= n) continue
        const k = (j * n + i) * 4 + 2
        datos[k] = Math.max(datos[k], 255 * clamp(1.15 - Math.hypot(i + 0.5 - a, j + 0.5 - b) / R))
      }
    }
  }

  // El sector señalado y cuándo se empezó a señalar.
  let sector = null
  let desdeCuando = 0
  function ponSenal() {
    for (let k = 1; k < datos.length; k += 4) datos[k] = 0
    sector?.celdas.forEach(([x, y]) => mancha(x, y, 255, 0, 1))
    if (sector) tinte.copy(sector.nido ? A_TIRO : LEJOS)
    mapa.needsUpdate = true
  }
  /** Enciende un sector (`sectorAt`), o ninguno. */
  function senala(otro, reloj) {
    if (otro !== sector) {
      sector = otro
      desdeCuando = reloj
      ponSenal()
    }
    const k = sector ? clamp((reloj - desdeCuando) / 0.18) : 0
    for (const o of capas) o.material.uniforms.senal.value = k * (sector?.nido ? 1 : 0.6)
  }

  let abriendo = null
  function pon(s) {
    datos.fill(0)
    const visto = s.known ?? s.seen
    for (let x = origin.x - radio; x <= origin.x + radio; x++) {
      for (let y = origin.y - radio; y <= origin.y + radio; y++) {
        const key = cellKey(x, y)
        if (visto.has(key) || s.isOrigin(x, y)) continue
        mancha(x, y, !s.known && s.seenWide.has(key) ? 120 : 255)
      }
    }
    // El muro no se tapa: la niebla de al lado se aparta un poco.
    s.enclosed.forEach((key) => {
      const [x, y] = key.split(',').map(Number)
      mancha(x, y, 0, 1)
    })
    const { nidos = [], pistas = [] } = s.player?.niebla ?? {}
    nidos.forEach(({ x, y, celdas }) => {
      celdas.forEach(([a, b]) => mancha(a, b, 255, 0, 3))
      // El nido asoma por un claro.
      if (!visto.has(cellKey(x, y))) mancha(x, y, 0)
    })
    pistas.filter((p) => p.brillo).forEach(({ x, y }) => rescoldo(x + 0.5, y + 0.5))
    ponSenal()
    mapa.needsUpdate = true
  }

  /** La niebla que se está abriendo: `{ cells, from, at }` o `null` (ver `MapCanvas`). */
  function abre(apertura, reloj) {
    if (!apertura && !abriendo) return
    const calma = matchMedia('(prefers-reduced-motion: reduce)').matches
    ;(apertura ?? abriendo).cells.forEach(([x, y]) => {
      const lejos = apertura?.from && !calma
        ? Math.round(Math.hypot(x - apertura.from.x, y - apertura.from.y)) : 0
      const t = apertura ? clamp((reloj - apertura.at) / OPENING_SECONDS - lejos * OLA) : 1
      mancha(x, y, Math.round(255 * (1 - t) ** 1.5))
    })
    abriendo = apertura
    mapa.needsUpdate = true
  }

  return {
    pon,
    abre,
    senala,
    pinta(reloj) { for (const o of capas) o.material.uniforms.t.value = reloj },
    cierra() {
      capas.forEach((o) => { o.geometry.dispose(); o.material.dispose() })
      mapa.dispose()
      nubes.dispose()
    },
  }
}
