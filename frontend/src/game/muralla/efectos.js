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
  const O = new THREE.Object3D()
  O.scale.setScalar(0)
  O.updateMatrix()
  const ps = []
  const gs = []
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

  function burst(x, y, z, n, cols, v = 6, o = {}) {
    const luz = o.glow
    for (let k = 0; k < n; k++) {
      let id
      if (luz) id = gi = (gi + 1) % GNP
      else id = pi = (pi + 1) % PN
      const p = (luz ? gs : ps)[id]
      const a = R() * PI * 2
      const s = v * rr(0.3, 1)
      Object.assign(p, {
        x, y, z, vx: cos(a) * s + (o.dx || 0), vy: rr(0.3, 1) * (o.up ?? v),
        vz: sin(a) * s + (o.dz || 0), t: rr(0.5, 1) * (o.life || 1), m: o.life || 1,
        s: rr(0.6, 1.5) * (o.s || 1), g: o.g ?? 18, r: R() * 6,
      })
      const I = luz ? gg : pg
      I.setColorAt(id, K.set(cols[floor(R() * cols.length)]).multiplyScalar(luz ? 2.2 : 1))
      I.instanceColor.needsUpdate = true
    }
  }

  function partes(dt) {
    for (const [L, I] of [[ps, pg], [gs, gg]]) {
      for (let i = 0; i < L.length; i++) {
        const p = L[i]
        if (p.t <= 0) continue
        p.t -= dt
        p.vy -= p.g * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.z += p.vz * dt
        if (p.y < 0.08 && p.g > 0) {
          p.y = 0.08
          p.vy *= -0.35
          p.vx *= 0.6
          p.vz *= 0.6
        }
        O.position.set(p.x, p.y, p.z)
        O.rotation.set(p.r + p.t * 7, p.r, p.t * 5)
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
      new THREE.BoxGeometry(1, 0.09, 0.09),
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

  function avanza(dt) {
    partes(dt)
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

  return { burst, puff, wave, boomLight, traza, discoPlano, aro, avanza }
}
