/**
 * Los bichos menudos y gordos, pintados por lotes: una llamada por pieza y no una por
 * pieza y bicho. Un solo cuerpo hace de marioneta: se le pone la postura de cada uno y se copia.
 */
import * as THREE from 'three'
import { ALZA } from '../incursion/peloton'
import { animaBicho, cuerpoBicho, duermeBicho, QUIETO } from '../muralla/bichos'
import { M } from '../muralla/modelos'

const TOPE = 170

export function crearLotes(scene, molde) {
  const acero = M('#fff', { vertexColors: true, roughness: 0.25, metalness: 0.4, emissive: '#5f86a8', emissiveIntensity: 0.55 })
  const estados = { normal: molde.normal, herido: molde.herido, hielo: molde.hielo, dormido: molde.dormido, acero }
  const castas = [0, 1].map((k) => {
    const v = cuerpoBicho(k, 1, molde)
    const lotes = Object.fromEntries(Object.entries(estados).map(([e, m]) => [e, v.mallas.map((o, i) => {
      const l = new THREE.InstancedMesh(o.geometry, m, TOPE)
      l.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      l.frustumCulled = false
      l.castShadow = i === 0
      l.receiveShadow = true
      l.count = 0
      scene.add(l)
      return l
    })]))
    return { v, lotes }
  })
  return {
    empieza() { for (const c of castas) for (const l of Object.values(c.lotes)) for (const o of l) o.count = 0 },
    pon(b, t) {
      const { v, lotes } = castas[b.k]
      v.g.position.set(b.x, b.sale > 0 ? -b.sale * 3 : 0, b.z)
      v.g.rotation.y = -b.a
      v.g.scale.setScalar(b.d.s * (b.coraza ? 1.3 : 1))
      if (b.dormido) {
        animaBicho(v, QUIETO, 0, 0)
        duermeBicho(v, b, t)
      } else {
        animaBicho(v, b.fz > 0 ? { ...b, run: false, stun: 1 } : b, b.fz > 0 ? 0 : t, 0)
        if (b.alza > 0 && b.fz <= 0) duermeBicho(v, b, t, b.alza / ALZA)
      }
      v.g.updateMatrixWorld(true)
      const l = lotes[b.fz > 0 ? 'hielo' : b.golpe > 0 ? 'herido' : b.dormido ? 'dormido' : b.coraza ? 'acero' : 'normal']
      const n = l[0].count
      if (n >= TOPE) return
      for (let i = 0; i < l.length; i++) {
        l[i].setMatrixAt(n, v.mallas[i].matrixWorld)
        l[i].count = n + 1
      }
    },
    acaba() { for (const c of castas) for (const l of Object.values(c.lotes)) for (const o of l) { o.visible = o.count > 0; if (o.count) o.instanceMatrix.needsUpdate = true } },
  }
}
