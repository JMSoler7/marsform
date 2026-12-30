/**
 * El suelo del planeta entero, en baldosas para que la cámara solo pinte las que ve.
 *
 * Fuera del muro, el desierto de la batalla con sus manchas de terreno. Dentro, el mismo desierto
 * pisado y con calles; el verde solo sale en las casillas que ya han madurado (`etapas`), que es
 * terraformar. Pasado el borde del sector, el terreno se despeña.
 */
import * as THREE from 'three'
import { P } from '../../render/palette'
import { biomeOfCell } from '../../render/terrain'
import { cellKey } from '../city'
import { clamp } from '../muralla/geometria'
import { coloresDeSuelo } from '../muralla/canones'
import { malla } from '../muralla/modelos'
import { fbm, ruido } from './ruido'
import { CS } from './vista'

const { floor, max, abs, min } = Math
/** Casillas por baldosa, y vértices por casilla. */
const BALDOSA = 8
const PASO = 6
/** Cuántas casillas de despeñadero se dibujan alrededor del sector. */
export const ORLA = 7
/** Lo que cae el terreno pasado el borde. */
export const HONDO = 7

const [TIERRA, CLARA, SOMBRA] = coloresDeSuelo(0.2)
const PISADA = new THREE.Color('#b98462')
const CALLE = new THREE.Color('#7d5f52')
const HUMEDA = new THREE.Color('#6b4030')
const ABISMO = new THREE.Color('#3a1f1c')
const VERDES = [new THREE.Color('#3f7a3c'), new THREE.Color('#9cc25a')]
const TERRENOS = {
  dune: [new THREE.Color(P.dune), 0.3],
  basalt: [new THREE.Color(P.basalt), 0.45],
  ice: [new THREE.Color(P.ice), 0.4],
  oxide: [new THREE.Color(P.oxide), 0.35],
}

const relieve = (x, z) => (fbm(x * 0.22 + 9, z * 0.22 + 4) - 0.45) * 0.55

export function crearSuelo(scene, { radio, origin }) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
  const x0 = origin.x - radio - ORLA
  const y0 = origin.y - radio - ORLA
  const lado = radio * 2 + 1 + ORLA * 2
  /** Cuánto se ha salido del sector un punto, en casillas; el borde va mellado, siempre hacia fuera. */
  const fuera = (x, z) => {
    const d = max(origin.x - radio - x / CS, x / CS - origin.x - radio - 1,
      origin.y - radio - z / CS, z / CS - origin.y - radio - 1)
    return d <= 0 ? 0 : clamp((d - ruido(x * 0.35, z * 0.35) * 0.9) / 0.5)
  }
  const cota = (x, z) => relieve(x, z) - fuera(x, z) * (HONDO + ruido(x * 0.3, z * 0.3) * 2)

  const baldosas = []
  for (let bx = 0; bx < lado; bx += BALDOSA) {
    for (let by = 0; by < lado; by += BALDOSA) {
      const w = min(BALDOSA, lado - bx)
      const h = min(BALDOSA, lado - by)
      const g = new THREE.PlaneGeometry(w * CS, h * CS, w * PASO, h * PASO).rotateX(-Math.PI / 2)
        .translate((x0 + bx + w / 2) * CS, 0, (y0 + by + h / 2) * CS)
      const p = g.attributes.position
      const n = p.count
      // Lo que no cambia nunca: el color, la cota y la inclinación del desierto.
      const color = new Float32Array(n * 3)
      const alto = new Float32Array(n)
      const normal = new Float32Array(n * 3)
      const grano = new Float32Array(n)
      const K = new THREE.Color()
      const V = new THREE.Vector3()
      for (let k = 0; k < n; k++) {
        const x = p.getX(k)
        const z = p.getZ(k)
        const m = fbm(x * 0.2 + 9, z * 0.2 + 4)
        grano[k] = m
        alto[k] = cota(x, z)
        V.set(cota(x - 0.4, z) - cota(x + 0.4, z), 0.8, cota(x, z - 0.4) - cota(x, z + 0.4)).normalize().toArray(normal, k * 3)
        K.copy(TIERRA).lerp(CLARA, clamp(m * 1.3 - 0.1)).lerp(SOMBRA, clamp((fbm(x * 0.6, z * 0.6) - 0.6) * 2.4))
        // Las manchas de terreno, con el borde deshecho.
        const q = TERRENOS[biomeOfCell(
          floor(x / CS + (ruido(x * 0.3, z * 0.3) - 0.5) * 2.4),
          floor(z / CS + (ruido(x * 0.3 + 40, z * 0.3) - 0.5) * 2.4), origin)]
        if (q) K.lerp(q[0], q[1] * (0.6 + m * 0.6))
        K.lerp(ABISMO, fuera(x, z) * 0.85)
        K.toArray(color, k * 3)
      }
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(color), 3))
      const o = malla(scene, g, mat)
      o.castShadow = false
      baldosas.push({ g, p, color, alto, normal, grano, x: x0 + bx, y: y0 + by, w, h, nueva: true })
    }
  }

  // La etapa de cada casilla del recinto con la que se pintó la última vez.
  let antes = new Map()

  /** Vuelve a pintar las baldosas donde ha cambiado el recinto o la etapa de alguna casilla. */
  function pon(recinto, etapas) {
    const ahora = new Map([...recinto].map((key) => [key, Number(etapas?.[key] ?? 0)]))
    const tocadas = []
    ahora.forEach((e, key) => { if (antes.get(key) !== e) tocadas.push(key) })
    antes.forEach((e, key) => { if (!ahora.has(key)) tocadas.push(key) })
    antes = ahora
    const celdas = tocadas.map((key) => key.split(',').map(Number))
    for (const b of baldosas) {
      // Una casilla mancha también el borde de la de al lado.
      const suya = celdas.some(([x, y]) => x >= b.x - 1 && x <= b.x + b.w && y >= b.y - 1 && y <= b.y + b.h)
      if (b.nueva || suya) pinta(b, ahora)
      b.nueva = false
    }
  }

  const K = new THREE.Color()
  const V = new THREE.Color()
  function pinta(b, dentro) {
    const c = b.g.attributes.color
    const nn = b.g.attributes.normal
    for (let k = 0; k < b.p.count; k++) {
      const x = b.p.getX(k) / CS
      const z = b.p.getZ(k) / CS
      const i = floor(x + 1e-4)
      const j = floor(z + 1e-4)
      const e = dentro.get(cellKey(i, j))
      // En la raya entre dos casillas, el vértice es del recinto si lo es cualquiera de las dos.
      const raya = e === undefined && [[-1, 0], [0, -1], [-1, -1]].some(([dx, dy]) => (
        (!dx || x - i < 0.01) && (!dy || z - j < 0.01) && dentro.has(cellKey(i + dx, j + dy))))
      K.fromArray(b.color, k * 3)
      if (e === undefined && !raya) {
        b.p.setY(k, b.alto[k])
        nn.setXYZ(k, b.normal[k * 3], b.normal[k * 3 + 1], b.normal[k * 3 + 2])
        c.setXYZ(k, K.r, K.g, K.b)
        continue
      }
      b.p.setY(k, 0)
      nn.setXYZ(k, 0, 1, 0)
      const u = x - i
      const v = z - j
      const borde = min(u, 1 - u, v, 1 - v)
      K.lerp(PISADA, 0.42)
      if (borde < 0.06) K.lerp(CALLE, 0.5)
      const etapa = suave(dentro, x, z, e ?? 0)
      const m = b.grano[k]
      if (etapa > 1) K.lerp(HUMEDA, 0.4 * clamp(etapa - 1))
      if (etapa > 2) {
        V.copy(VERDES[0]).lerp(VERDES[1], m)
        K.lerp(V, clamp((m - 0.95 + (etapa - 2) * 0.48) * 5) * (borde < 0.06 ? 0.6 : 0.95))
      }
      c.setXYZ(k, K.r, K.g, K.b)
    }
    b.p.needsUpdate = c.needsUpdate = nn.needsUpdate = true
    b.g.computeBoundingSphere()
  }

  /** La etapa en un punto, mezclada con la de las casillas vecinas para que no se vea la rejilla. */
  function suave(dentro, x, z, suya) {
    const i = floor(x - 0.5)
    const j = floor(z - 0.5)
    const u = x - 0.5 - i
    const v = z - 0.5 - j
    const de = (a, b) => dentro.get(cellKey(a, b)) ?? suya
    return (de(i, j) * (1 - u) + de(i + 1, j) * u) * (1 - v)
      + (de(i, j + 1) * (1 - u) + de(i + 1, j + 1) * u) * v
  }

  return {
    pon,
    altura: (x, z) => (antes.has(cellKey(floor(x / CS), floor(z / CS))) ? 0 : cota(x, z)),
    cierra() {
      baldosas.forEach(({ g }) => g.dispose())
      mat.dispose()
    },
  }
}

/** Cuántas casillas hay hasta el borde del sector: para plantar las mesas del horizonte. */
export const alBorde = (x, y, radio, origin) => max(abs(x - origin.x), abs(y - origin.y)) - radio
