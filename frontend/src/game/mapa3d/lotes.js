/**
 * Lo quieto del mapa, por lotes. En cada montaje se empieza, se ponen todas las cosas que se ven y se
 * acaba: cada pieza se pinta de una vez, haya una o doscientas.
 */
import * as THREE from 'three'

const EULER = new THREE.Euler()
const GIRO = new THREE.Quaternion()
const SITIO = new THREE.Vector3()
const ESCALA = new THREE.Vector3()
const MATRIZ = new THREE.Matrix4()
const COLOR = new THREE.Color()

export function crearAlmacen(scene, pieza) {
  const lotes = new Map()

  function lote(clave) {
    if (!lotes.has(clave)) lotes.set(clave, { n: 0, sitios: [], colores: null, mallas: [], cabe: 0 })
    return lotes.get(clave)
  }

  /** `giro`, alrededor de la vertical; `rx` y `rz`, para lo que está volcado; `s`, número o `[x, y, z]`. */
  function pon(clave, x, y, z, { giro = 0, rx = 0, rz = 0, s = 1, color = null } = {}) {
    const l = lote(clave)
    if (Array.isArray(s)) ESCALA.set(...s)
    else ESCALA.setScalar(s)
    MATRIZ.compose(SITIO.set(x, y, z), GIRO.setFromEuler(EULER.set(rx, giro, rz, 'YXZ')), ESCALA)
    MATRIZ.toArray(l.sitios, l.n * 16)
    if (color) {
      l.colores ??= []
      COLOR.set(color).toArray(l.colores, l.n * 3)
    }
    l.n++
  }

  function acaba() {
    lotes.forEach((l, clave) => {
      if (l.n > l.cabe) {
        l.mallas.forEach((o) => { scene.remove(o); o.dispose() })
        l.cabe = Math.max(8, 2 ** Math.ceil(Math.log2(l.n)))
        l.mallas = (pieza(clave) ?? []).map(({ g, m, sombra }) => {
          const o = new THREE.InstancedMesh(g, m, l.cabe)
          o.castShadow = o.receiveShadow = sombra
          // Solo se ponen las que se ven.
          o.frustumCulled = false
          scene.add(o)
          return o
        })
      }
      l.mallas.forEach((o) => {
        o.count = l.n
        o.visible = l.n > 0
        if (!l.n) return
        o.instanceMatrix.array.set(l.sitios.slice(0, l.n * 16))
        o.instanceMatrix.needsUpdate = true
        if (l.colores) {
          o.instanceColor ??= new THREE.InstancedBufferAttribute(new Float32Array(l.cabe * 3), 3)
          o.instanceColor.array.set(l.colores.slice(0, l.n * 3))
          o.instanceColor.needsUpdate = true
        }
      })
    })
  }

  return {
    empieza() { lotes.forEach((l) => { l.n = 0 }) },
    pon,
    acaba,
    cierra() { lotes.forEach((l) => l.mallas.forEach((o) => { scene.remove(o); o.dispose() })) },
  }
}
