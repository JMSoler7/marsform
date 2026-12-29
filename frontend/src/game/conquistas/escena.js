/** PROTOTIPO. El dibujo de las tres conquistas a pie, sobre el escenario de la incursión. */
import * as THREE from 'three'
import { crearEscenario } from '../incursion/escenario'
import { cuerpoBicho, moldesDeBicho, visteBicho, animaBicho } from '../muralla/bichos'
import { COLORES } from '../muralla/colores'
import { brillo, cil, ico, malla, pon, tinta } from '../muralla/modelos'
import { B, C, luces, T, une, varios } from '../muralla/piezas'
import { JEFE, PILON } from './simulacion'

const { PI, cos, sin, min, max, abs, hypot, atan2, floor, ceil } = Math
const BANDAS = ['#a9582f', '#8a4229', '#c0693c', '#7a3524', '#b5623a', '#6b2f24']
const TENIDA = { mesetas: ['#e0a63a', 0.35], crater: ['#5d7a2c', 0.4], oruga: ['#8a4a6a', 0.35], caza: ['#4a2c5c', 0.5] }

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
    ...(modo.derrumbes ?? []).map((o) => barra(o, `d${o.i}`, 1.6, () => o.roto || !o.cerca)),
  ]
  const E = crearEscenario(lienzo, J, { bocas })
  const { scene, mat, fx, rr, disco, polvo } = E
  E.suelo({
    xs: T0.xs, zs: T0.zs, tenida: TENIDA[J.sitio], pared: T0.base, abismo: M.abismo,
    sombra: (x, z) => (M.nido ? max(0, 1 - hypot(x, z) / 13) : (sin(x * 0.09) * sin(z * 0.13) + 1) * 0.18),
  })

  // ---------- rocas ----------
  const rocas = new Map()
  const roca = (p) => {
    const [x, z, r] = p
    const g = new THREE.Group()
    malla(g, une(varios(5, (i) => pon(tinta(ico(r * (i ? rr(0.45, 0.65) : 1), 1), BANDAS[(i + floor(abs(x))) % 6]),
      i ? cos(i * 1.6) * r * 0.65 : 0, i ? rr(0.2, 0.8) : r * 0.55, i ? sin(i * 1.6) * r * 0.65 : 0, 1, i ? 0.8 : 1.25, 1, rr(0, 3), rr(0, 3)))), mat.VC)
    g.position.set(x, 0, z)
    scene.add(g)
    rocas.set(p, g)
  }
  for (const p of T0.penas) if (!M.nido || p[0] || p[1]) roca(p)
  if (M.nido) {
    malla(scene, une(varios(14, (i) => pon(tinta(ico(i ? rr(1.2, 2.2) : 4.2, 1), ['#3a1f2a', '#4a2a22', '#2a1520'][i % 3]),
      i ? cos(i * 0.48) * 3.9 : 0, i ? 0.5 : 1, i ? sin(i * 0.48) * 3.9 : 0, 1, i ? 0.9 : 0.8, 1, rr(0, 3), rr(0, 3)))), mat.VC)
    malla(scene, une(varios(9, (i) => pon(tinta(ico(0.7, 1), '#fff'), cos(i * 0.7) * 3.4, 2.6 + (i % 3) * 0.5, sin(i * 0.7) * 3.4))), brillo('#8fd01a', 0.8), false)
  }
  for (const [x, z] of M.nidos ?? []) if (!M.nido) {
    malla(scene, une(varios(9, (i) => pon(tinta(ico(rr(0.7, 1.4), 1), i % 2 ? '#3a1f2a' : '#4a2a22'), x + cos(i * 0.7) * 2.6, 0.2, z + sin(i * 0.7) * 2.6, 1, 0.9, 1, rr(0, 3)))), mat.VC)
    malla(scene, new THREE.CircleGeometry(2.3, 20).rotateX(-PI / 2).translate(x, 0.16, z), brillo('#6f9a10', 0.7), false)
  }

  // ---------- puentes ----------
  if (M.abismo) {
    const tablas = []
    for (const [ax, az, bx, bz, w] of T0.pasos) {
      const l = hypot(bx - ax, bz - az)
      const a = atan2(bz - az, bx - ax)
      for (let s = 0; s < l; s += 1.15) {
        const [x, z] = [ax + cos(a) * s, az + sin(a) * s]
        const d = T0.base(x, z).d
        if (d < -1) continue
        tablas.push(C('#8f959e', 1, 0.3, w * 2, x, -0.02, z, 0, -a), C('#5a636c', 1.15, 0.5, 0.3, x - sin(a) * w, 0.2, z + cos(a) * w, 0, -a),
          C('#5a636c', 1.15, 0.5, 0.3, x + sin(a) * w, 0.2, z - cos(a) * w, 0, -a))
        if (floor(s / 1.15) % 4 === 0) tablas.push(C('#e0a33a', 0.3, 0.9, 0.35, x - sin(a) * w, 0.4, z + cos(a) * w, 0, -a), C('#e0a33a', 0.3, 0.9, 0.35, x + sin(a) * w, 0.4, z - cos(a) * w, 0, -a))
      }
    }
    malla(scene, une(tablas), mat.VC)
  }

  // ---------- la colonia, detrás ----------
  if (!M.abismo) for (const [dz, r] of [[-9, 3.4], [0, 4.6], [9, 3.2]]) {
    malla(scene, new THREE.SphereGeometry(r, 18, 9, 0, PI * 2, 0, PI / 2).translate(M.casa, 1.5, M.salida[1] + dz),
      new THREE.MeshStandardMaterial({ color: '#6fbf5a', emissive: '#3f9a3a', emissiveIntensity: 0.7, flatShading: true }))
  }

  const anillo = (r, color, orden = 4) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.55, r, 96, 1, PI / 2, -PI * 2).rotateX(-PI / 2),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }))
    m.renderOrder = orden
    scene.add(m)
    return m
  }

  // ---------- pilones y muro ----------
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
    const alto = 3
    malla(g, new THREE.BoxGeometry(l, alto, 0.14).translate(0, alto / 2, 0), new THREE.MeshBasicMaterial({ color: '#4fd8f0', transparent: true, opacity: 0.3, depthWrite: false, fog: false }), false)
    malla(g, une([0.35, 1.7, alto].map((y) => C('#fff', l, 0.12, 0.2, 0, y, 0))), brillo('#7df0ff', 2.6), false)
    if (M.muro === 'piedra') malla(g, une(varios(ceil(l / 2), (i) => C(i % 2 ? '#b9b3a6' : '#a39d90', 1.9, 0.8, 1, -l / 2 + 1 + i * 2, 0.35, 0))), mat.VC)
    g.visible = false
    return g
  })

  // ---------- la oruga ----------
  let oruga = null
  if (modo.oruga) {
    const g = new THREE.Group()
    scene.add(g)
    malla(g, une(
      C('#e0a33a', 5, 1.7, 3, 0, 1.75, 0), C('#cfd6dc', 1.7, 1.3, 2.3, 1.4, 3.1, 0), C('#8f959e', 2.4, 0.9, 2.6, -1.2, 3, 0),
      varios(2, (k) => C('#3a4148', 5.8, 1.3, 1, 0, 0.7, k ? 1.75 : -1.75)),
      varios(12, (k) => C('#23252a', 0.3, 1.45, 1.08, -2.5 + (k >> 1), 0.7, k % 2 ? 1.75 : -1.75)),
      T('#5a636c', [-1.5, 3.4, 0], [-4, 3.2, 0], 0.35), C('#5a636c', 0.9, 2.2, 2, -4, 1.9, 0),
      T('#8f959e', [2.6, 1.2, -1.2], [3.7, 0.4, -1.2], 0.25), T('#8f959e', [2.6, 1.2, 1.2], [3.7, 0.4, 1.2], 0.25), C('#e0a33a', 0.3, 1.2, 3.6, 3.7, 0.7, 0),
    ), mat.VC)
    malla(g, luces(C('#fff', 0.2, 0.5, 1.9, 2.3, 3.3, 0), C('#fff', 0.7, 0.25, 0.4, 3.1, 1.9, 1.2), C('#fff', 0.7, 0.25, 0.4, 3.1, 1.9, -1.2)), brillo('#fff0c0', 2.6), false)
    const baliza = malla(g, luces(B('#fff', 0.3, -1.2, 3.7, 0)), brillo('#ffb03a', 2), false)
    const n = ceil(modo.total / 1.5)
    const bloque = une(C('#b9b3a6', 1.52, 2.3, 1.1, 0, 1.15, 0), C('#8d877b', 1.52, 0.4, 1.4, 0, 0.2, 0), C('#e0a33a', 1.52, 0.16, 1.14, 0, 2.1, 0), C('#a39d90', 0.7, 0.5, 1.1, 0, 2.5, 0))
    const muro = new THREE.InstancedMesh(bloque, mat.VC, n)
    muro.castShadow = muro.receiveShadow = true
    muro.frustumCulled = false
    const O = new THREE.Object3D()
    for (let i = 0; i < n; i++) {
      const p = modo.en(i * 1.5)
      O.position.set(p.x, 0, p.z)
      O.rotation.y = -p.a
      O.updateMatrix()
      muro.setMatrixAt(i, O.matrix)
    }
    scene.add(muro)
    // Por dónde irá.
    const guia = new THREE.InstancedMesh(new THREE.ConeGeometry(0.5, 1.3, 3).rotateZ(-PI / 2).scale(1, 0.1, 1), new THREE.MeshBasicMaterial({ color: '#ffb03a', transparent: true, opacity: 0.65 }), ceil(modo.total / 4))
    guia.frustumCulled = false
    scene.add(guia)
    const cerca = anillo(14, '#7df0ff', 3)
    oruga = { g, muro, guia, O, cerca, baliza }
  }
  const escombros = (modo.derrumbes ?? []).map((o) => {
    const g = new THREE.Group()
    g.position.set(o.x, 0, o.z)
    scene.add(g)
    malla(g, une(varios(13, (i) => pon(tinta(ico(i ? rr(0.8, 1.5) : 2.2, 0), BANDAS[i % 6]), i ? cos(i * 0.52) * 2.3 : 0, i ? 0.5 : 1.1, i ? sin(i * 0.52) * 2.3 : 0, 1, 1, 1, rr(0, 3), rr(0, 3)))), mat.VC)
    const aro = disco('#ffb03a', 4.4)
    aro.position.set(o.x, 0.25, o.z)
    return { g, aro }
  })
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

  // ---------- el jefe ----------
  let jefe = null
  if (modo.jefe) {
    const molde = moldesDeBicho()
    const v = cuerpoBicho(2, 3.3, molde)
    scene.add(v.g)
    const tripa = malla(v.t, tinta(pon(ico(0.62, 1), -0.1, 0.38, 0, 1.3, 0.5, 0.9), '#fff'), brillo('#ff8a1a', 1.7), false)
    const nudos = modo.patas.map(() => {
      const m = malla(scene, ico(1.15, 1), brillo('#ffb03a', 1.6))
      const aro = disco('#ffb03a', 1.9)
      return { m, aro }
    })
    const via = new THREE.Mesh(new THREE.PlaneGeometry(1, JEFE.r * 1.7).rotateX(-PI / 2).translate(0.5, 0, 0),
      new THREE.MeshBasicMaterial({ color: '#ff3018', transparent: true, opacity: 0.4, depthWrite: false, fog: false, toneMapped: false }))
    scene.add(via)
    jefe = { v, molde, tripa, nudos, via, pisa: anillo(JEFE.pisa, '#ff3018'), b: { run: true, wind: 0, stun: 0, bite: 0.8, ph: 0, sp: 1 } }
  }

  const ordenes = J.escolta.map((m) => disco(COLORES[m.chasis] ?? '#e2f6fc', 1.8))
  const elegido = disco('#ffb03a', 2.6)

  const piedras = (x, z, n) => {
    fx.burst(x, 1.2, z, n, BANDAS, 12, { up: 10, life: 0.9, s: 1.6 })
    polvo(x, z, 10, 2.4, '#c98a62', 3, 1.1, 0.6)
  }
  const propios = {
    encendido({ x, z }) {
      fx.wave(x, z, 11, '#7df0ff', 0.8)
      fx.boomLight(x, z, '#7df0ff', E.calma ? 30 : 180)
      fx.burst(x, 4, z, 30, ['#7df0ff', '#ffffff'], 9, { glow: 1, up: 6, life: 0.8 })
    },
    descarga({ de, a }) {
      fx.traza(de, a)
      fx.burst(a[0], a[1], a[2], 5, ['#7df0ff', '#ffffff'], 6, { glow: 1, life: 0.3 })
    },
    apagado({ x, z }) {
      fx.wave(x, z, 9, '#ff3018', 0.7)
      fx.burst(x, 3, z, 30, ['#ff6a20', '#8f959e', '#23252a'], 9)
    },
    despejado({ x, z }) { piedras(x, z, 46) },
    derrumbado({ x, z }) { piedras(x, z, 60) },
    cae({ x, z }) { piedras(x, z, 30) },
    recambio({ x, z }) { fx.wave(x, z, 5, '#6ff0b4', 0.6) },
    pata({ x, z }) { fx.burst(x, 1.4, z, 44, ['#a9d11c', '#5d7a0c', '#c2481f'], 9, { up: 8, life: 0.9, s: 1.6 }) },
    aturdido({ x, z }) { fx.wave(x, z, 9, '#ffb03a', 0.7) },
    rebota({ x, z }) { if (Math.random() < 0.3) fx.burst(x + rr(-2, 2), 3.4, z + rr(-2, 2), 2, ['#ffffff', '#8f959e'], 6, { glow: 1, life: 0.2 }) },
    pisoton({ x, z }) {
      fx.wave(x, z, modo.jefe ? JEFE.pisa : 6, '#ff5a30', 0.45)
      fx.burst(x, 0.3, z, 30, ['#7a3a28', '#4a231d'], 11, { up: 8 })
    },
  }

  function pinta(dt, real) {
    E.pinta(dt, real, propios, () => {
      const t = S.t
      for (const p of T0.penas) if (!rocas.has(p) && (p[0] || p[1])) roca(p)
      for (const [p, g] of rocas) if (!T0.penas.includes(p)) { scene.remove(g); rocas.delete(p) }
      modo.pilones?.forEach((p, i) => {
        const v = pilones[i]
        v.luz.emissiveIntensity = p.down ? 0.15 + p.carga * 1.5 : 2.4 + sin(t * 4 + i) * 0.3
        v.luz.color.set(p.down ? '#30404a' : '#7df0ff')
        v.fondo.visible = p.down
        v.lleno.visible = p.down && p.carga > 0
        v.lleno.geometry.setDrawRange(0, 6 * floor(96 * p.carga))
      })
      modo.muros?.forEach((m, i) => {
        muros[i].visible = m.h > 0.02
        muros[i].scale.y = max(0.02, m.h)
      })
      if (oruga) {
        const o = modo.oruga
        oruga.g.position.set(o.x, o.anda ? abs(sin(t * 13)) * 0.06 : 0, o.z)
        oruga.g.rotation.y = -o.a
        oruga.baliza.visible = t % 0.8 < 0.4
        oruga.muro.count = max(0, floor((o.s - 4) / 1.5))
        oruga.guia.count = 0
        for (let s = ceil((o.s + 6) / 4) * 4, i = 0; s < modo.total && i < 7; s += 4, i++) {
          const p = modo.en(s)
          oruga.O.position.set(p.x, 0.22, p.z)
          oruga.O.rotation.set(0, -p.a, 0)
          oruga.O.updateMatrix()
          oruga.guia.setMatrixAt(oruga.guia.count++, oruga.O.matrix)
        }
        oruga.guia.instanceMatrix.needsUpdate = true
        oruga.cerca.position.set(o.x, 0.26, o.z)
        oruga.cerca.material.opacity = S.parada === 'sola' ? 0.9 : 0.16
        oruga.cerca.material.color.set(S.parada === 'sola' ? '#ff3018' : '#7df0ff')
        if (dt > 0 && o.anda && Math.random() < dt * 14) polvo(o.x - cos(o.a) * 3, o.z - sin(o.a) * 3, 1, 1.4, '#c98a62', 1.8, 0.8, 0.4)
        if (o.down) oruga.g.rotation.z = 0.25
      }
      modo.derrumbes?.forEach((o, i) => {
        escombros[i].g.visible = !o.roto
        escombros[i].g.scale.y = 0.55 + (max(0, o.hp) / o.max) * 0.45
        escombros[i].aro.visible = !o.roto && o.cerca
        escombros[i].aro.rotation.y = t
      })
      modo.recambios?.forEach((o, i) => {
        recambios[i].g.visible = recambios[i].aro.visible = o.hay
        recambios[i].g.rotation.y = t
      })
      if (jefe) {
        const j = modo.jefe
        const { v, b } = jefe
        v.g.visible = j.estado !== 'muerto'
        const tumbado = j.estado === 'aturdido'
        jefe.vuelco = (jefe.vuelco ?? 0) + ((tumbado ? 1 : 0) - (jefe.vuelco ?? 0)) * min(1, dt * 9)
        visteBicho(v, j.golpe > 0 ? jefe.molde.herido : jefe.molde.normal, jefe.molde)
        Object.assign(b, { run: j.anda, wind: j.estado === 'pisa' ? max(0.01, j.q) : j.estado === 'apunta' ? 0.4 : 0, ph: b.ph + dt * (j.estado === 'embiste' ? 16 : j.anda ? 6 : tumbado ? 9 : 1.5) })
        if (tumbado) b.run = true
        animaBicho(v, b, tumbado ? 0 : t, dt)
        v.g.position.set(j.x, j.estado === 'sale' ? -max(0, j.q) * 3 : jefe.vuelco * 3.6, j.z)
        v.g.rotation.set(0, -j.a, 0)
        // Panza arriba, con la tripa encendida.
        v.g.rotateX(jefe.vuelco * PI * 0.86)
        jefe.tripa.visible = jefe.vuelco > 0.3
        modo.patas.forEach((p, i) => {
          const n = jefe.nudos[i]
          n.m.visible = n.aro.visible = !p.rota && !tumbado && v.g.visible && j.estado !== 'sale'
          n.m.position.set(p.x, 1.1 + (j.anda ? abs(sin(t * 7 + i * 1.6)) * 0.5 : 0), p.z)
          n.m.scale.setScalar(p.golpe > 0 ? 1.25 : 0.7 + 0.3 * (p.hp / p.max))
          n.m.material.emissiveIntensity = p.golpe > 0 ? 6 : 1.6
          n.aro.position.set(p.x, 0.25, p.z)
        })
        jefe.via.visible = j.estado === 'apunta' || j.estado === 'embiste'
        jefe.via.position.set(j.x, 0.3, j.z)
        jefe.via.rotation.y = -j.dir
        jefe.via.scale.x = j.estado === 'embiste' ? max(1, j.q * 25) : 42
        jefe.via.material.opacity = j.estado === 'apunta' ? 0.25 + abs(sin(t * 12)) * 0.25 : 0.25
        jefe.pisa.visible = j.estado === 'pisa'
        jefe.pisa.position.set(j.x, 0.3, j.z)
        jefe.pisa.scale.setScalar(1)
      }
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
  return { pinta, mide: E.mide, apunta: E.apunta, cierra: E.cierra }
}
