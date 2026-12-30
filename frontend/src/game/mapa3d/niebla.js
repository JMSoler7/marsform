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
const PUNTOS = `
  uniform sampler2D mapa;
  uniform vec2 desde;
  uniform float ancho;
  uniform float t;
  uniform float fuerza;
  uniform float corre;
  varying vec3 p;
  float h(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
  float n(vec2 q) {
    vec2 i = floor(q);
    vec2 f = fract(q);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
  }
  float nube(vec2 q) { return n(q) * 0.55 + n(q * 2.1 + 3.0) * 0.3 + n(q * 4.3 + 9.0) * 0.15; }
  void main() {
    vec3 r = p - cameraPosition;
    vec2 suelo = cameraPosition.xz + r.xz * (cameraPosition.y / -r.y);
    vec2 u = (suelo - desde) / ancho;
    if (u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0) discard;
    float k = nube(suelo * 0.16 + corre + vec2(t * 0.035, t * 0.02));
    float fino = nube(suelo * 0.5 - corre + vec2(-t * 0.05, t * 0.03));
    // El borde se deshace: se lee la mascara un poco movida y repartida, para que no salga la rejilla.
    vec2 baila = vec2(nube(suelo * 0.33 + 5.0 + t * 0.02), nube(suelo * 0.33 + 31.0 - t * 0.02)) - 0.5;
    u += baila * 4.6 / ancho;
    float d = 1.15 / ancho;
    float hay = (texture2D(mapa, u).r * 2.0 + texture2D(mapa, u + vec2(d, 0.0)).r + texture2D(mapa, u - vec2(d, 0.0)).r
      + texture2D(mapa, u + vec2(0.0, d)).r + texture2D(mapa, u - vec2(0.0, d)).r) / 6.0;
    if (hay < 0.01) discard;
    float a = smoothstep(0.28, 0.72, hay + (fino - 0.5) * 0.35 * hay);
    vec3 c = mix(vec3(0.03, 0.016, 0.015), vec3(0.2, 0.095, 0.062), k * 0.85 + fino * 0.45);
    gl_FragColor = vec4(c, a * fuerza);
  }`

export function crearNiebla(scene, { radio, origin }) {
  const lado = radio * 2 + 1 + MARGEN * 2
  const x0 = origin.x - radio - MARGEN
  const y0 = origin.y - radio - MARGEN
  const n = lado * SUB
  const datos = new Uint8Array(n * n)
  const mapa = new THREE.DataTexture(datos, n, n, THREE.RedFormat)
  mapa.magFilter = mapa.minFilter = THREE.LinearFilter
  mapa.unpackAlignment = 1
  const ancho = lado * CS
  const capas = [[2.2, 0.98, 0], [3.4, 0.6, 7.3]].map(([y, fuerza, corre]) => {
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, vertexShader: VERTICES, fragmentShader: PUNTOS,
      uniforms: {
        mapa: { value: mapa }, desde: { value: new THREE.Vector2(x0 * CS, y0 * CS) }, ancho: { value: ancho },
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

  /** Pone los puntos de la casilla (x, y), con `margen` puntos más por lado (arriba, el doble). */
  function mancha(x, y, valor, margen = 0) {
    const a = (x - x0) * SUB
    const b = (y - y0) * SUB
    for (let j = b - margen * 2; j < b + SUB + margen; j++) {
      for (let i = a - margen; i < a + SUB + margen; i++) {
        if (i >= 0 && j >= 0 && i < n && j < n) datos[j * n + i] = valor
      }
    }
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
    // Y cada nido a tiro asoma por un claro.
    ;(s.player?.niebla?.nidos ?? []).forEach(({ x, y }) => mancha(x, y, 0))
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
    pinta(reloj) { for (const o of capas) o.material.uniforms.t.value = reloj },
    cierra() {
      capas.forEach((o) => { o.geometry.dispose(); o.material.dispose() })
      mapa.dispose()
    },
  }
}
