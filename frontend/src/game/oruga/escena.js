/** El dibujo de la oruga y su muralla, sobre el escenario de la incursión. Lee la partida y la pinta. */
import * as THREE from 'three'
import { crearEscenario } from '../incursion/escenario'
import { COLORES } from '../muralla/colores'
import { brillo, cil, ico, malla, pon, tinta } from '../muralla/modelos'
import { B, C, luces, T, une, varios } from '../muralla/piezas'
import { crearLotes } from '../pilones/lotes'

const { PI, cos, sin, max, abs, hypot, atan2, floor, ceil } = Math
const BANDAS = ['#a9582f', '#8a4229', '#c0693c', '#7a3524', '#b5623a', '#6b2f24']
const TENIDA = ['#b07a3a', 0.35]

export function crearEscena(lienzo, J) {
  const { M, S, oruga: o } = J
  const T0 = J.canon
  // Lo que lleva barra de vida sin ser bicho.
  const bocas = [{
    uid: 'oruga', barra: true, d: { s: 2 }, hp0: o.max,
    get x() { return o.x }, get z() { return o.z }, get hp() { return o.hp }, get dead() { return o.down },
  }]
  const E = crearEscenario(lienzo, J, { bocas, crearLotes })
  const { scene, mat, fx, rr, disco, polvo } = E
  E.suelo({
    xs: T0.xs, zs: T0.zs, tenida: TENIDA, pared: T0.base,
    sombra: (x, z) => max((sin(x * 0.09) * sin(z * 0.13) + 1) * 0.14,
      J.madrigueras.reduce((a, h) => max(a, 1 - hypot(x - h.x, z - h.z) / 6), 0) * 0.7),
  })

  // ---------- las rocas y las madrigueras ----------
  malla(scene, une(T0.penas.flatMap(([x, z, r]) => varios(5, (i) => pon(tinta(ico(r * (i ? rr(0.45, 0.65) : 1), 1), BANDAS[(i + floor(abs(x))) % 6]),
    x + (i ? cos(i * 1.6) * r * 0.65 : 0), i ? rr(0.2, 0.8) : r * 0.55, z + (i ? sin(i * 1.6) * r * 0.65 : 0), 1, i ? 0.8 : 1.25, 1, rr(0, 3), rr(0, 3))))), mat.VC)
  const huecos = J.madrigueras.map((h) => {
    malla(scene, une(varios(10, (i) => pon(tinta(ico(rr(0.6, 1.2), 1), i % 2 ? '#3a1f2a' : '#4a2a22'), h.x + cos(i * 0.63) * 2.3, 0.15, h.z + sin(i * 0.63) * 2.3, 1, 0.8, 1, rr(0, 3)))), mat.VC)
    const luz = brillo('#8fb01a', 0.7)
    malla(scene, new THREE.CircleGeometry(1.9, 20).rotateX(-PI / 2).translate(h.x, 0.2, h.z), luz, false)
    return luz
  })

  // ---------- la colonia: las cúpulas, la muralla vieja y sus torres ----------
  const cupula = new THREE.MeshStandardMaterial({ color: '#6fbf5a', emissive: '#3f9a3a', emissiveIntensity: 0.7, flatShading: true })
  for (const [dz, r] of [[-18, 3], [-8, 3.8], [4, 4.6], [16, 3.4]]) {
    malla(scene, new THREE.SphereGeometry(r, 18, 9, 0, PI * 2, 0, PI / 2).translate(M.casa, 0, dz), cupula)
  }
  /** Un tramo de muro macizo de `a` a `b`, apoyado en el suelo. */
  const tramo = (a, b, alto, claro) => {
    const l = hypot(b[0] - a[0], b[1] - a[1])
    const n = max(1, Math.round(l / 1.5))
    const w = l / n
    const g = new THREE.Group()
    g.position.set((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2)
    g.rotation.y = -atan2(b[1] - a[1], b[0] - a[0])
    scene.add(g)
    malla(g, une(C(claro, l + 0.5, alto, 1.3, 0, alto / 2, 0), C('#8d877b', l + 0.5, 0.5, 1.8, 0, 0.25, 0), C('#e0a33a', l + 0.5, 0.16, 1.36, 0, alto - 0.35, 0),
      varios(n, (i) => C('#a39d90', w * 0.55, 0.55, 1.3, -l / 2 + w * (i + 0.5), alto + 0.25, 0))), mat.VC)
    return g
  }
  for (let z = -28; z < 28; z += 8) tramo([M.muralla, z], [M.muralla, z + 8], 3, '#9a948a')
  const torres = J.torres.map((t) => {
    malla(scene, une(pon(tinta(cil(1.7, 2.1, 5, 8), '#7d786f'), t.x, 2.4, t.z), pon(tinta(cil(2.1, 1.8, 0.7, 8), '#e0a33a'), t.x, 5, t.z)), mat.VC)
    const g = new THREE.Group()
    g.position.set(t.x, 5.7, t.z)
    scene.add(g)
    malla(g, une(C('#3a4148', 1.3, 0.9, 1.3, 0, 0, 0), T('#23252a', [0.4, 0.1, 0.3], [2.4, 0.1, 0.3], 0.16), T('#23252a', [0.4, 0.1, -0.3], [2.4, 0.1, -0.3], 0.16)), mat.VC)
    return g
  })

  // ---------- el muro nuevo: por dónde irá, y según sube ----------
  const huella = J.tramos.map((m) => {
    const l = hypot(m.b[0] - m.a[0], m.b[1] - m.a[1])
    const plano = new THREE.Mesh(new THREE.PlaneGeometry(l - 0.5, 1.5).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: '#7df0ff', transparent: true, opacity: 0.28, depthWrite: false, fog: false }))
    plano.position.set((m.a[0] + m.b[0]) / 2, 0.2, (m.a[1] + m.b[1]) / 2)
    plano.rotation.y = -atan2(m.b[1] - m.a[1], m.b[0] - m.a[0])
    scene.add(plano)
    return plano
  })
  const nuevos = J.tramos.map((m) => tramo(m.a, m.b, 2.7, '#cbc4b4'))

  // ---------- la oruga ----------
  const g = new THREE.Group()
  scene.add(g)
  malla(g, une(
    C('#e0a33a', 5, 1.7, 3, 0, 1.75, 0), C('#cfd6dc', 1.7, 1.3, 2.3, 1.4, 3.1, 0), C('#8f959e', 2.4, 0.9, 2.6, -1.2, 3, 0),
    varios(2, (k) => C('#3a4148', 5.8, 1.3, 1, 0, 0.7, k ? 1.75 : -1.75)),
    varios(12, (k) => C('#23252a', 0.3, 1.45, 1.08, -2.5 + (k >> 1), 0.7, k % 2 ? 1.75 : -1.75)),
    T('#8f959e', [2.6, 1.2, -1.2], [3.7, 0.4, -1.2], 0.25), T('#8f959e', [2.6, 1.2, 1.2], [3.7, 0.4, 1.2], 0.25), C('#e0a33a', 0.3, 1.2, 3.6, 3.7, 0.7, 0),
  ), mat.VC)
  malla(g, luces(C('#fff', 0.2, 0.5, 1.9, 2.3, 3.3, 0), C('#fff', 0.7, 0.25, 0.4, 3.1, 1.9, 1.2), C('#fff', 0.7, 0.25, 0.4, 3.1, 1.9, -1.2)), brillo('#fff0c0', 2.2), false)
  const baliza = malla(g, luces(B('#fff', 0.35, -1.2, 3.7, 0)), brillo('#ffb03a', 2), false)
  // Plantada, saca las patas y una torre con el haz que levanta el muro.
  const patas = malla(g, une(varios(4, (k) => T('#e0a33a', [k < 2 ? 1.6 : -1.6, 1.4, 0], [k < 2 ? 2.9 : -2.9, 0, k % 2 ? 3.6 : -3.6], 0.28, 0.4, 8)),
    T('#5a636c', [-1.2, 3.2, 0], [-1.2, 6.4, 0], 0.4, 0.28), C('#cfd6dc', 1.2, 0.8, 1.2, -1.2, 6.6, 0)), mat.VC)
  const haz = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1, 6, 1, true).rotateX(PI / 2).translate(0, 0, 0.5), brillo('#7df0ff', 3))
  scene.add(haz)
  // El camino que le queda.
  const guia = new THREE.InstancedMesh(new THREE.ConeGeometry(0.5, 1.3, 3).rotateZ(-PI / 2).scale(1, 0.1, 1), new THREE.MeshBasicMaterial({ color: '#ffb03a', transparent: true, opacity: 0.65 }), 8)
  guia.frustumCulled = false
  scene.add(guia)
  const paso = new THREE.Object3D()

  const recambios = J.recambios.map((r) => {
    const caja = new THREE.Group()
    caja.position.set(r.x, 0, r.z)
    scene.add(caja)
    malla(caja, une(C('#cfd6dc', 1.5, 1.1, 1.5, 0, 0.6, 0), C('#3a4148', 1.6, 0.25, 1.6, 0, 0.6, 0)), mat.VC)
    malla(caja, luces(C('#fff', 0.9, 0.12, 0.3, 0, 1.2, 0), C('#fff', 0.3, 0.12, 0.9, 0, 1.2, 0)), brillo('#6ff0b4', 2.4), false)
    const aro = disco('#6ff0b4', 2.6)
    aro.position.set(r.x, 0.25, r.z)
    return { caja, aro }
  })

  const ordenes = J.escolta.map((m) => disco(COLORES[m.chasis] ?? '#e2f6fc', 1.8))
  const elegido = disco('#ffb03a', 2.6)
  const propios = {
    // El tiro de las torres de la muralla vieja.
    descarga({ de, a }) { fx.traza(de, a) },
    planta({ x, z }) {
      fx.wave(x, z, 9, '#ffb03a', 0.8)
      polvo(x, z, 14, 4, '#c98a62', 3, 1.2, 0.6)
    },
    tramo({ x, z }) {
      fx.wave(x, z, 5, '#7df0ff', 0.5)
      polvo(x, z, 8, 3, '#c98a62', 2.4, 0.9, 0.5)
    },
    pulso({ x, z }) {
      fx.wave(x, z, 10, '#7df0ff', 0.5)
      fx.wave(x, z, 6, '#ffffff', 0.35)
      fx.boomLight(x, z, '#7df0ff', E.calma ? 30 : 160)
      fx.burst(x, 2, z, 40, ['#7df0ff', '#ffffff'], 13, { glow: 1, life: 0.5 })
    },
    recambio({ x, z }) { fx.wave(x, z, 5, '#6ff0b4', 0.6) },
  }

  function pinta(dt, real) {
    E.pinta(dt, real, propios, () => {
      const t = S.t
      J.madrigueras.forEach((h, i) => { huecos[i].emissiveIntensity = h.viva ? 0.7 + sin(t * 2 + i) * 0.2 : 0 })
      const viaje = S.fase === 'viaje'
      g.position.set(o.x, viaje ? abs(sin(t * 13)) * 0.06 : 0, o.z)
      g.rotation.y = -o.a
      g.rotation.z = o.down ? 0.25 : 0
      baliza.visible = t % 0.8 < 0.4
      patas.visible = !viaje
      guia.count = 0
      if (viaje) {
        for (let s = ceil((o.s + 6) / 4) * 4, i = 0; s < J.total && i < 7; s += 4, i++) {
          const p = J.en(s)
          paso.position.set(p.x, 0.22, p.z)
          paso.rotation.set(0, -p.a, 0)
          paso.updateMatrix()
          guia.setMatrixAt(guia.count++, paso.matrix)
        }
        guia.instanceMatrix.needsUpdate = true
        if (dt > 0 && Math.random() < dt * 14) polvo(o.x - cos(o.a) * 3, o.z - sin(o.a) * 3, 1, 1.4, '#c98a62', 1.8, 0.8, 0.4)
      }
      J.tramos.forEach((m, i) => {
        nuevos[i].visible = m.h > 0.02
        nuevos[i].scale.y = max(0.02, m.h)
        huella[i].visible = m.h < 1
      })
      const actual = J.tramos[floor(S.obra)]
      haz.visible = !viaje && !S.parada && !S.fin && !!actual
      if (haz.visible) {
        const x = (actual.a[0] + actual.b[0]) / 2
        const z = (actual.a[1] + actual.b[1]) / 2
        const y = actual.h * 2.7
        // La torre está atrás del cuerpo.
        haz.position.set(o.x - cos(o.a) * 1.2, 6.6, o.z - sin(o.a) * 1.2)
        haz.lookAt(x, y, z)
        haz.scale.set(1, 1, hypot(x - haz.position.x, y - 6.6, z - haz.position.z))
        if (dt > 0 && Math.random() < dt * 40) fx.burst(x + rr(-2, 2), y, z + rr(-2, 2), 2, ['#7df0ff', '#fff0c0'], 5, { glow: 1, life: 0.4 })
      }
      if (!viaje) {
        torres.forEach((v, i) => {
          const de = J.torres[i]
          let cerca = null
          let q = 21
          for (const b of J.bichos) {
            const d = hypot(b.x - de.x, b.z - de.z)
            if (d < q) { q = d; cerca = b }
          }
          if (cerca) v.rotation.y = -atan2(cerca.z - de.z, cerca.x - de.x)
        })
      }
      J.recambios.forEach((r, i) => {
        recambios[i].caja.visible = recambios[i].aro.visible = r.hay
        recambios[i].caja.rotation.y = t
      })
      J.escolta.forEach((m, i) => {
        const orden = J.ordenes[i]
        ordenes[i].visible = !!orden
        if (orden) ordenes[i].position.set(orden.x, 0.25, orden.z)
        ordenes[i].rotation.y = -t
      })
      const e = J.escolta[J.elegido]
      elegido.visible = !!e
      if (e) elegido.position.set(e.x, 0.3, e.z)
      elegido.rotation.y = t * 2
    })
  }
  return { pinta, mide: E.mide, apunta: E.apunta, cierra: E.cierra }
}
