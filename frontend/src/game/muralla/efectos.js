/** Partículas, humo, ondas, fogonazos y trazas. */
import * as THREE from 'three'
import { textura } from './modelos'

const { PI, cos, sin, min, max, floor, random: R, hypot, atan2, asin, exp } = Math
const rr = (a, b) => a + R() * (b - a)

export function crearEfectos(scene) {
  const K = new THREE.Color()
  const PN = 900
  const GNP = 500
  const pg = new THREE.InstancedMesh(
    new THREE.TetrahedronGeometry(0.2),
    new THREE.MeshStandardMaterial({ roughness: 0.4, flatShading: true }), PN)
  const gg = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.1), new THREE.MeshBasicMaterial({ toneMapped: false }), GNP)
  pg.frustumCulled = gg.frustumCulled = false
  pg.castShadow = true
  scene.add(pg, gg)
  // Las gotas van estiradas hacia donde vuelan y se quedan donde caen.
  const GON = 700
  const og = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.13).scale(0.7, 0.7, 2),
    new THREE.MeshStandardMaterial({ roughness: 0.3, flatShading: true }), GON)
  og.frustumCulled = false
  scene.add(og)
  const DELANTE = new THREE.Vector3(0, 0, 1)
  const hacia = new THREE.Vector3()
  const O = new THREE.Object3D()
  O.scale.setScalar(0)
  O.updateMatrix()
  const ps = []
  const gs = []
  const os = []
  for (let i = 0; i < GON; i++) {
    os.push({ t: 0 })
    og.setMatrixAt(i, O.matrix)
    og.setColorAt(i, K.set('#fff'))
  }
  for (let i = 0; i < PN; i++) {
    ps.push({ t: 0 })
    pg.setMatrixAt(i, O.matrix)
    pg.setColorAt(i, K.set('#fff'))
  }
  for (let i = 0; i < GNP; i++) {
    gs.push({ t: 0 })
    gg.setMatrixAt(i, O.matrix)
    gg.setColorAt(i, K)
  }
  let pi = 0
  let gi = 0
  let oi = 0

  function burst(x, y, z, n, cols, v = 6, o = {}) {
    const luz = o.glow
    for (let k = 0; k < n; k++) {
      let id
      if (luz) id = gi = (gi + 1) % GNP
      else if (o.gota) id = oi = (oi + 1) % GON
      else id = pi = (pi + 1) % PN
      const p = (luz ? gs : o.gota ? os : ps)[id]
      const a = R() * PI * 2
      const s = v * rr(0.3, 1)
      Object.assign(p, {
        x, y, z, vx: cos(a) * s + (o.dx || 0), vy: rr(0.3, 1) * (o.up ?? v),
        vz: sin(a) * s + (o.dz || 0), t: rr(0.5, 1) * (o.life || 1), m: o.life || 1,
        s: rr(0.6, 1.5) * (o.s || 1), g: o.g ?? 18, r: R() * 6,
      })
      const I = luz ? gg : o.gota ? og : pg
      I.setColorAt(id, K.set(cols[floor(R() * cols.length)]).multiplyScalar(luz ? 2.2 : 1))
      I.instanceColor.needsUpdate = true
    }
  }

  function partes(dt) {
    for (const [L, I] of [[ps, pg], [gs, gg], [os, og]]) {
      for (let i = 0; i < L.length; i++) {
        const p = L[i]
        if (p.t <= 0) continue
        p.t -= dt
        p.vy -= p.g * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.z += p.vz * dt
        if (I === og) {
          if (p.y < 0.08) p.t = 0
          O.quaternion.setFromUnitVectors(DELANTE, hacia.set(p.vx, p.vy, p.vz).normalize())
        } else if (p.y < 0.08 && p.g > 0) {
          p.y = 0.08
          p.vy *= -0.35
          p.vx *= 0.6
          p.vz *= 0.6
        }
        O.position.set(p.x, p.y, p.z)
        if (I !== og) O.rotation.set(p.r + p.t * 7, p.r, p.t * 5)
        O.scale.setScalar(p.t > 0 ? p.s * min(1, (p.t / p.m) * 2.2) : 0)
        O.updateMatrix()
        I.setMatrixAt(i, O.matrix)
      }
      I.instanceMatrix.needsUpdate = true
    }
  }

  // Humo y polvo: discos blandos.
  const blando = textura((x) => {
    const g = x.createRadialGradient(64, 64, 4, 64, 64, 62)
    g.addColorStop(0, '#fff')
    g.addColorStop(0.5, '#ffffff70')
    g.addColorStop(1, '#fff0')
    x.fillStyle = g
    x.fillRect(0, 0, 128, 128)
  })
  const aro = textura((x) => {
    x.strokeStyle = '#fff'
    x.lineWidth = 7
    x.setLineDash([22, 12])
    x.beginPath()
    x.arc(64, 64, 57, 0, 7)
    x.stroke()
    x.setLineDash([])
    x.fillStyle = '#ffffff20'
    x.beginPath()
    x.arc(64, 64, 54, 0, 7)
    x.fill()
  })
  const humo = Array.from({ length: 70 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: blando, transparent: true, depthWrite: false, opacity: 0,
    }))
    s.visible = false
    scene.add(s)
    return { s, t: 0 }
  })
  let si = 0
  function puff(x, y, z, c, r = 1.6, life = 0.8, op = 0.5) {
    const p = humo[si = (si + 1) % 70]
    Object.assign(p, { t: life, m: life, r, op, vx: rr(-1, 1), vy: rr(0.4, 1.4), vz: rr(-1, 1) })
    p.s.position.set(x, y, z)
    p.s.material.color.set(c)
    p.s.visible = true
  }

  function discoPlano(map, suma) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2).rotateX(-PI / 2),
      new THREE.MeshBasicMaterial({
        map, transparent: true, depthWrite: false,
        blending: suma ? THREE.AdditiveBlending : THREE.NormalBlending,
      }))
    m.visible = false
    m.renderOrder = 2
    scene.add(m)
    return m
  }
  const ondas = Array.from({ length: 12 }, () => ({ m: discoPlano(blando, true), t: 0 }))
  let wi = 0
  function wave(x, z, r, c, life = 0.45) {
    const w = ondas[wi = (wi + 1) % 12]
    Object.assign(w, { t: life, l: life, r })
    w.m.position.set(x, 0.35, z)
    w.m.material.color.set(c)
    w.m.visible = true
  }

  const fogonazo = new THREE.PointLight('#ffb060', 0, 22, 1.6)
  scene.add(fogonazo)
  function boomLight(x, z, c, k) {
    fogonazo.position.set(x, 3, z)
    fogonazo.color.set(c)
    fogonazo.intensity = k
  }

  // Bastantes para varios cañones disparando en ráfaga.
  const trazas = Array.from({ length: 32 }, () => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.05, 0.05),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(3, 2, 0.9), transparent: true, toneMapped: false,
      }))
    m.visible = false
    scene.add(m)
    return { m, t: 0 }
  })
  let ti = 0
  function traza([x, y, z], [X, Y, Z]) {
    const r = trazas[ti = (ti + 1) % trazas.length]
    r.t = 0.09
    r.m.visible = true
    r.m.position.set((x + X) / 2, (y + Y) / 2, (z + Z) / 2)
    r.m.scale.x = hypot(X - x, Y - y, Z - z)
    r.m.rotation.set(0, -atan2(Z - z, X - x), asin(max(-1, min(1, (Y - y) / r.m.scale.x))))
    burst(X, Y, Z, 2, ['#ffe08a'], 3, { glow: 1, life: 0.2 })
  }

  // Las balas del tirador: un trazo corto que viaja; al llegar, chispas si da y polvo si falla.
  const geoBala = new THREE.BoxGeometry(1, 0.07, 0.07)
  const matBala = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.2, 1), toneMapped: false })
  const balas = Array.from({ length: 16 }, () => {
    const m = new THREE.Mesh(geoBala, matBala)
    m.visible = false
    scene.add(m)
    return { m, t: 0, de: new THREE.Vector3(), a: new THREE.Vector3(), dir: new THREE.Vector3() }
  })
  const EJE_X = new THREE.Vector3(1, 0, 0)
  let bi = 0
  function bala(de, a, dio) {
    const b = balas[bi = (bi + 1) % balas.length]
    b.de.fromArray(de)
    b.a.fromArray(a)
    b.largo = b.dir.subVectors(b.a, b.de).length()
    b.dir.normalize()
    b.m.quaternion.setFromUnitVectors(EJE_X, b.dir)
    b.m.scale.x = 0.01
    b.m.position.copy(b.de)
    b.t = 0
    b.dura = b.largo / 220
    b.dio = dio
    b.viva = true
  }
  // El material de una baja: un cascote encendido que va en arco hasta el tramo que sube.
  const geoCascote = new THREE.BoxGeometry(0.42, 0.42, 0.42)
  const matCascote = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.5, 0.4), toneMapped: false })
  const cascotes = Array.from({ length: 48 }, () => {
    const m = new THREE.Mesh(geoCascote, matCascote)
    m.visible = false
    scene.add(m)
    return { m, t: 1, dura: 0 }
  })
  let ci = 0
  function material(de, [x, y, z]) {
    const c = cascotes[ci = (ci + 1) % cascotes.length]
    Object.assign(c, { de, a: [x + rr(-1, 1), y, z + rr(-1, 1)], t: 0, dura: rr(0.35, 0.5), viva: true })
  }

  function impacto([x, y, z], dio) {
    if (dio) burst(x, y, z, 5, ['#ffe08a', '#b9d63a'], 5, { glow: 1, life: 0.25 })
    else {
      puff(x, 0.3, z, '#d89a70', 1.3, 0.5, 0.6)
      burst(x, 0.2, z, 4, ['#a8512f', '#ffd27a'], 5)
    }
  }

  function avanza(dt) {
    partes(dt)
    for (const b of balas) {
      if (!b.viva) continue
      b.t += dt
      if (b.t >= b.dura) {
        b.viva = b.m.visible = false
        impacto(b.a.toArray(), b.dio)
        continue
      }
      const hasta = (b.t / b.dura) * b.largo
      const largo = max(0.2, min(4.5, hasta))
      b.m.visible = true
      b.m.scale.x = largo
      b.m.position.copy(b.de).addScaledVector(b.dir, max(0, hasta - largo / 2))
    }
    for (const c of cascotes) {
      if (!c.viva) continue
      c.t += dt
      const k = min(1, c.t / c.dura)
      if (k >= 1) {
        c.viva = c.m.visible = false
        burst(...c.a, 3, ['#ffd27a', '#fff2c8'], 3, { glow: 1, life: 0.3 })
        continue
      }
      c.m.visible = true
      c.m.position.set(
        c.de[0] + (c.a[0] - c.de[0]) * k,
        c.de[1] + (c.a[1] - c.de[1]) * k + sin(k * PI) * 3,
        c.de[2] + (c.a[2] - c.de[2]) * k)
      c.m.rotation.set(c.t * 9, c.t * 7, 0)
    }
    for (const p of humo) {
      if (p.t <= 0) continue
      p.t -= dt
      const k = 1 - p.t / p.m
      p.s.position.x += p.vx * dt
      p.s.position.y += p.vy * dt
      p.s.position.z += p.vz * dt
      p.s.scale.setScalar(p.r * (0.5 + k * 1.1))
      p.s.material.opacity = p.op * (1 - k)
      if (p.t <= 0) p.s.visible = false
    }
    for (const w of ondas) {
      if (w.t <= 0) continue
      w.t -= dt
      const k = 1 - w.t / w.l
      w.m.scale.setScalar(w.r * (0.3 + 0.7 * k))
      w.m.material.opacity = (1 - k) * 0.9
      if (w.t <= 0) w.m.visible = false
    }
    for (const r of trazas) {
      if (r.t <= 0) continue
      r.t -= dt
      if (r.t <= 0) r.m.visible = false
    }
    fogonazo.intensity *= exp(-dt * 9)
  }

  return { burst, puff, wave, boomLight, traza, bala, material, discoPlano, aro, avanza }
}
