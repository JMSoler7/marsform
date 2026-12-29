/** PROTOTIPO. El dibujo de las conquistas a pie, sobre el escenario de la incursión. */
import * as THREE from 'three'
import { crearEscenario } from '../incursion/escenario'
import { COLORES } from '../muralla/colores'
import { brillo, cil, ico, malla, pon, tinta } from '../muralla/modelos'
import { B, C, luces, T, une, varios } from '../muralla/piezas'
import { crearLotes } from './lotes'
import { PILON } from './simulacion'

const { PI, cos, sin, min, max, abs, hypot, atan2, floor, ceil } = Math
const BANDAS = ['#a9582f', '#8a4229', '#c0693c', '#7a3524', '#b5623a', '#6b2f24']
const TENIDA = { nido: ['#5d7a2c', 0.4], gemelos: ['#5c2c5c', 0.5], oruga: ['#b07a3a', 0.35] }

export function crearEscena(lienzo, J) {
  const { M, S, modo } = J
  const T0 = J.canon
  // Lo que lleva barra de vida sin ser bicho.
  const barra = (o, uid, s, fuera) => ({
    uid, barra: true, d: { s }, get x() { return o.x }, get z() { return o.z }, get hp() { return o.hp }, hp0: o.max,
    get dead() { return fuera() }, get estallidos() { return o.estallidos },
  })
  const bocas = [
    ...(modo.pilones ?? []).map((p) => barra(p, `p${p.i}`, 2, () => p.down)),
    ...(modo.oruga ? [barra(modo.oruga, 'oruga', 2, () => modo.oruga.down)] : []),
  ]
  const E = crearEscenario(lienzo, J, { bocas, crearLotes: /lotes=0/.test(location.search) ? undefined : crearLotes })
  const { scene, mat, fx, rr, disco, polvo } = E
  const junto = (x, z, l, r) => l.reduce((a, o) => max(a, 1 - hypot(x - o.x, z - o.z) / r), 0)
  E.suelo({
    xs: T0.xs, zs: T0.zs, tenida: TENIDA[J.sitio], pared: T0.base,
    sombra: (x, z) => max((sin(x * 0.09) * sin(z * 0.13) + 1) * 0.14, junto(x, z, modo.nidos ?? [], 14), junto(x, z, modo.madrigueras ?? [], 6) * 0.7),
  })

  // ---------- rocas y nidos ----------
  malla(scene, une(T0.penas.flatMap(([x, z, r]) => varios(5, (i) => pon(tinta(ico(r * (i ? rr(0.45, 0.65) : 1), 1), BANDAS[(i + floor(abs(x))) % 6]),
    x + (i ? cos(i * 1.6) * r * 0.65 : 0), i ? rr(0.2, 0.8) : r * 0.55, z + (i ? sin(i * 1.6) * r * 0.65 : 0), 1, i ? 0.8 : 1.25, 1, rr(0, 3), rr(0, 3))))), mat.VC)
  const nidos = (modo.nidos ?? []).map((o) => {
    const g = new THREE.Group()
    g.position.set(o.x, 0, o.z)
    scene.add(g)
    const q = o.r * 0.85
    malla(g, une(varios(14, (i) => pon(tinta(ico(i ? rr(1.2, 2.1) : o.r * 0.9, 1), ['#3a1f2a', '#4a2a22', '#2a1520'][i % 3]),
      i ? cos(i * 0.48) * q : 0, i ? 0.4 : 0.6, i ? sin(i * 0.48) * q : 0, 1, i ? 0.8 : 0.7, 1, rr(0, 3), rr(0, 3)))), mat.VC)
    const luz = brillo('#8fd01a', 0.8)
    malla(g, une(varios(9, (i) => tinta(pon(ico(0.62, 1), cos(i * 0.7) * q * 0.75, o.r * 0.55 + (i % 3) * 0.4, sin(i * 0.7) * q * 0.75), '#fff'))), luz, false)
    return { g, luz }
  })
  const huecos = (modo.madrigueras ?? []).map((o) => {
    malla(scene, une(varios(10, (i) => pon(tinta(ico(rr(0.6, 1.2), 1), i % 2 ? '#3a1f2a' : '#4a2a22'), o.x + cos(i * 0.63) * 2.3, 0.15, o.z + sin(i * 0.63) * 2.3, 1, 0.8, 1, rr(0, 3)))), mat.VC)
    const luz = brillo('#8fb01a', 0.7)
    malla(scene, new THREE.CircleGeometry(1.9, 20).rotateX(-PI / 2).translate(o.x, 0.2, o.z), luz, false)
    return luz
  })

  // ---------- la colonia, detrás ----------
  const cupula = new THREE.MeshStandardMaterial({ color: '#6fbf5a', emissive: '#3f9a3a', emissiveIntensity: 0.7, flatShading: true })
  const zc = modo.oruga ? 0 : M.salida[1]
  for (const [dz, r] of modo.oruga ? [[-18, 3], [-8, 3.8], [4, 4.6], [16, 3.4]] : [[-9, 3.4], [0, 4.6], [9, 3.2]]) {
    malla(scene, new THREE.SphereGeometry(r, 18, 9, 0, PI * 2, 0, PI / 2).translate(M.casa, modo.oruga ? 0 : 1.5, zc + dz), cupula)
  }

  const anillo = (r, color, orden = 4) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.55, r, 96, 1, PI / 2, -PI * 2).rotateX(-PI / 2),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }))
    m.renderOrder = orden
    scene.add(m)
    return m
  }

  // ---------- pilones y muros de luz ----------
  const pilones = (modo.pilones ?? []).map((p) => {
    const g = new THREE.Group()
    g.position.set(p.x, 0, p.z)
    scene.add(g)
    malla(g, une(pon(tinta(cil(1.5, 1.9, 0.7, 8), '#5a636c'), 0, 0.3, 0), pon(tinta(cil(0.45, 0.8, 4.2, 8), '#cfd6dc'), 0, 2.6, 0),
      varios(3, (i) => C('#e0a33a', 0.3, 1.8, 0.3, cos(i * 2.09) * 1.05, 1.1, sin(i * 2.09) * 1.05, 0, 0, 0))), mat.VC)
    const luz = brillo('#7df0ff', 0.1)
    malla(g, une(tinta(pon(ico(0.75, 1), 0, 5.1, 0), '#fff'), ...[1.7, 2.6, 3.5].map((y) => tinta(pon(cil(0.82, 0.82, 0.22, 10), 0, y, 0), '#fff'))), luz, false)
    const fondo = anillo(PILON.cerca, '#2a0f14', 3)
    fondo.material.opacity = 0.55
    const lleno = anillo(PILON.cerca, '#ffe03a')
    fondo.position.set(p.x, 0.3, p.z)
    lleno.position.set(p.x, 0.3, p.z)
    return { luz, fondo, lleno }
  })
  const muros = (modo.muros ?? []).map((m) => {
    const l = hypot(m.b[0] - m.a[0], m.b[1] - m.a[1])
    const g = new THREE.Group()
    g.position.set((m.a[0] + m.b[0]) / 2, 0, (m.a[1] + m.b[1]) / 2)
    g.rotation.y = -atan2(m.b[1] - m.a[1], m.b[0] - m.a[0])
    scene.add(g)
    malla(g, new THREE.BoxGeometry(l, 3, 0.14).translate(0, 1.5, 0), new THREE.MeshBasicMaterial({ color: '#4fd8f0', transparent: true, opacity: 0.2, depthWrite: false, fog: false }), false)
    malla(g, une([0.9, 3].map((y) => C('#fff', l, 0.12, 0.2, 0, y, 0))), brillo('#7df0ff', 0.95), false)
    malla(g, une(varios(ceil(l / 2), (i) => C(i % 2 ? '#b9b3a6' : '#a39d90', 1.9, 0.8, 1, -l / 2 + 1 + i * 2, 0.35, 0))), mat.VC)
    g.visible = false
    return g
  })
  const presa = modo.nidos && J.D.reglas.jefe ? anillo(3.4, '#ff3018') : null

  // ---------- la oruga, la muralla vieja y la nueva ----------
  let oruga = null
  if (modo.oruga) {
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
    const torres = modo.torres.map((o) => {
      malla(scene, une(pon(tinta(cil(1.7, 2.1, 5, 8), '#7d786f'), o.x, 2.4, o.z), pon(tinta(cil(2.1, 1.8, 0.7, 8), '#e0a33a'), o.x, 5, o.z)), mat.VC)
      const g = new THREE.Group()
      g.position.set(o.x, 5.7, o.z)
      scene.add(g)
      malla(g, une(C('#3a4148', 1.3, 0.9, 1.3, 0, 0, 0), T('#23252a', [0.4, 0.1, 0.3], [2.4, 0.1, 0.3], 0.16), T('#23252a', [0.4, 0.1, -0.3], [2.4, 0.1, -0.3], 0.16)), mat.VC)
      return g
    })
    // Por dónde irá el muro nuevo, y el muro según sube.
    const huella = modo.tramos.map((o) => {
      const l = hypot(o.b[0] - o.a[0], o.b[1] - o.a[1])
      const m = new THREE.Mesh(new THREE.PlaneGeometry(l - 0.5, 1.5).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: '#7df0ff', transparent: true, opacity: 0.28, depthWrite: false, fog: false }))
      m.position.set((o.a[0] + o.b[0]) / 2, 0.2, (o.a[1] + o.b[1]) / 2)
      m.rotation.y = -atan2(o.b[1] - o.a[1], o.b[0] - o.a[0])
      scene.add(m)
      return m
    })
    const nuevos = modo.tramos.map((o) => tramo(o.a, o.b, 2.7, '#cbc4b4'))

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
    const guia = new THREE.InstancedMesh(new THREE.ConeGeometry(0.5, 1.3, 3).rotateZ(-PI / 2).scale(1, 0.1, 1), new THREE.MeshBasicMaterial({ color: '#ffb03a', transparent: true, opacity: 0.65 }), 8)
    guia.frustumCulled = false
    scene.add(guia)
    oruga = { g, baliza, patas, haz, guia, O: new THREE.Object3D(), huella, nuevos, torres }
  }
  const recambios = (modo.recambios ?? []).map((o) => {
    const g = new THREE.Group()
    g.position.set(o.x, 0, o.z)
    scene.add(g)
    malla(g, une(C('#cfd6dc', 1.5, 1.1, 1.5, 0, 0.6, 0), C('#3a4148', 1.6, 0.25, 1.6, 0, 0.6, 0)), mat.VC)
    malla(g, luces(C('#fff', 0.9, 0.12, 0.3, 0, 1.2, 0), C('#fff', 0.3, 0.12, 0.9, 0, 1.2, 0)), brillo('#6ff0b4', 2.4), false)
    const aro = disco('#6ff0b4', 2.6)
    aro.position.set(o.x, 0.25, o.z)
    return { g, aro }
  })

  const ordenes = J.escolta.map((m) => disco(COLORES[m.chasis] ?? '#e2f6fc', 1.8))
  const elegido = disco('#ffb03a', 2.6)
  const piedras = (x, z, n) => {
    fx.burst(x, 1.2, z, n, BANDAS, 12, { up: 10, life: 0.9, s: 1.6 })
    polvo(x, z, 10, 2.4, '#c98a62', 3, 1.1, 0.6)
  }
  const propios = {
    descarga({ de, a, bala }) {
      fx.traza(de, a)
      if (!bala) fx.burst(a[0], a[1], a[2], 5, ['#7df0ff', '#ffffff'], 6, { glow: 1, life: 0.3 })
    },
    encendido({ x, z }) {
      fx.wave(x, z, 11, '#7df0ff', 0.8)
      fx.boomLight(x, z, '#7df0ff', E.calma ? 30 : 180)
      fx.burst(x, 4, z, 30, ['#7df0ff', '#ffffff'], 9, { glow: 1, up: 6, life: 0.8 })
    },
    apagado({ x, z }) {
      fx.wave(x, z, 9, '#ff3018', 0.7)
      fx.burst(x, 3, z, 30, ['#ff6a20', '#8f959e', '#23252a'], 9)
    },
    cerrado({ x, z }) {
      fx.wave(x, z, 14, '#7df0ff', 1)
      piedras(x, z, 50)
    },
    derrumbado({ x, z }) { piedras(x, z, 70) },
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
      modo.nidos?.forEach((o, i) => {
        nidos[i].luz.emissiveIntensity = o.cerrado ? 0 : o.despierto ? (o.oleada ? 1.3 + sin(t * 7 + i) * 0.4 : 0.4) : 0.3
        nidos[i].g.scale.y = o.cerrado ? 0.45 : 1
      })
      modo.madrigueras?.forEach((o, i) => { huecos[i].emissiveIntensity = o.viva ? 0.7 + sin(t * 2 + i) * 0.2 : 0 })
      modo.pilones?.forEach((p, i) => {
        const v = pilones[i]
        const mal = !p.down && p.calma < 0.6 && t % 0.3 < 0.15
        v.luz.emissiveIntensity = p.down ? 0.1 + p.carga * 1.6 : 1.5 + sin(t * 4 + i) * 0.2
        v.luz.color.set(p.down ? '#2a3640' : '#7df0ff')
        v.luz.emissive.set(mal ? '#ff3018' : p.down ? '#ffb03a' : '#7df0ff')
        v.fondo.visible = p.down
        v.lleno.visible = p.down && p.carga > 0
        v.lleno.geometry.setDrawRange(0, 6 * floor(96 * p.carga))
      })
      modo.muros?.forEach((m, i) => {
        muros[i].visible = m.h > 0.02
        muros[i].scale.y = max(0.02, m.h)
      })
      if (presa) {
        const b = S.jefe
        presa.visible = !!b && !b.dead && !!b.va
        if (presa.visible) {
          presa.position.set(b.va.x, 0.32, b.va.z)
          presa.material.opacity = 0.4 + abs(sin(t * 6)) * 0.5
        }
      }
      if (oruga) {
        const o = modo.oruga
        const viaje = S.fase === 'viaje'
        const construye = !viaje && !S.parada && !S.fin
        oruga.g.position.set(o.x, viaje ? abs(sin(t * 13)) * 0.06 : 0, o.z)
        oruga.g.rotation.y = -o.a
        oruga.g.rotation.z = o.down ? 0.25 : 0
        oruga.baliza.visible = t % 0.8 < 0.4
        oruga.patas.visible = !viaje
        oruga.guia.count = 0
        if (viaje) {
          for (let s = ceil((o.s + 6) / 4) * 4, i = 0; s < modo.total && i < 7; s += 4, i++) {
            const p = modo.en(s)
            oruga.O.position.set(p.x, 0.22, p.z)
            oruga.O.rotation.set(0, -p.a, 0)
            oruga.O.updateMatrix()
            oruga.guia.setMatrixAt(oruga.guia.count++, oruga.O.matrix)
          }
          oruga.guia.instanceMatrix.needsUpdate = true
          if (dt > 0 && Math.random() < dt * 14) polvo(o.x - cos(o.a) * 3, o.z - sin(o.a) * 3, 1, 1.4, '#c98a62', 1.8, 0.8, 0.4)
        }
        modo.tramos.forEach((m, i) => {
          oruga.nuevos[i].visible = m.h > 0.02
          oruga.nuevos[i].scale.y = max(0.02, m.h)
          oruga.huella[i].visible = m.h < 1
        })
        const actual = modo.tramos[floor(S.obra)]
        oruga.haz.visible = construye && !!actual
        if (oruga.haz.visible) {
          const x = (actual.a[0] + actual.b[0]) / 2
          const z = (actual.a[1] + actual.b[1]) / 2
          const y = actual.h * 2.7
          // La torre está atrás del cuerpo.
          oruga.haz.position.set(o.x - cos(o.a) * 1.2, 6.6, o.z - sin(o.a) * 1.2)
          oruga.haz.lookAt(x, y, z)
          oruga.haz.scale.set(1, 1, hypot(x - oruga.haz.position.x, y - 6.6, z - oruga.haz.position.z))
          if (dt > 0 && Math.random() < dt * 40) fx.burst(x + rr(-2, 2), y, z + rr(-2, 2), 2, ['#7df0ff', '#fff0c0'], 5, { glow: 1, life: 0.4 })
        }
        const cerca = (p) => { let m = null; for (const b of J.bichos) if (hypot(b.x - p.x, b.z - p.z) < 21 && (!m || hypot(b.x - p.x, b.z - p.z) < hypot(m.x - p.x, m.z - p.z))) m = b; return m }
        if (!viaje) oruga.torres.forEach((v, i) => { const b = cerca(modo.torres[i]); if (b) v.rotation.y = -atan2(b.z - modo.torres[i].z, b.x - modo.torres[i].x) })
      }
      modo.recambios?.forEach((o, i) => {
        recambios[i].g.visible = recambios[i].aro.visible = o.hay
        recambios[i].g.rotation.y = t
      })
      J.escolta.forEach((m, i) => {
        const o = J.ordenes[i]
        ordenes[i].visible = !!o
        if (o) ordenes[i].position.set(o.x, 0.25, o.z)
        ordenes[i].rotation.y = -t
      })
      const e = J.escolta[S.elegido]
      elegido.visible = !!e
      if (e) elegido.position.set(e.x, 0.3, e.z)
      elegido.rotation.y = t * 2
    })
  }
  return { pinta, mide: E.mide, apunta: E.apunta, cierra: E.cierra, info: E.ren.info }
}
