/** El dibujo de un nido y sus pilones, sobre el escenario de la incursión. Lee la partida y la pinta. */
import * as THREE from 'three'
import { crearEscenario } from '../incursion/escenario'
import { COLORES } from '../muralla/colores'
import { brillo, cil, ico, malla, pon, tinta } from '../muralla/modelos'
import { C, une, varios } from '../muralla/piezas'
import { crearLotes } from './lotes'
import { REINAS } from './reinas'

const { PI, cos, sin, max, abs, hypot, atan2, floor, ceil } = Math
const BANDAS = ['#a9582f', '#8a4229', '#c0693c', '#7a3524', '#b5623a', '#6b2f24']
const TENIDA = ['#5d7a2c', 0.4]
// La colonia, detrás de la salida: `[x, z, plano, escala]` de cada edificio y el llano que las sostiene.
// Quedan en el borde del primer encuadre, sin tapar a nadie.
const LLANO = [-54, -3, 12]

export function crearEscena(lienzo, J) {
  const { S, nido } = J
  const T0 = J.canon
  // Lo que lleva barra de vida sin ser bicho.
  const bocas = J.pilones.map((p) => ({
    uid: `p${p.i}`, barra: true, d: { s: 2 }, x: p.x, z: p.z, hp0: p.max,
    get hp() { return p.hp }, get dead() { return p.down },
  }))
  const E = crearEscenario(lienzo, J, { bocas, crearLotes })
  const { scene, mat, fx, rr, disco, polvo } = E
  const junto = (x, z, o, r) => max(0, 1 - hypot(x - o.x, z - o.z) / r)
  // El suelo llano llega hasta debajo de las cúpulas; solo se ve: por ahí no se anda.
  const llano = (x, z) => {
    const w = T0.base(x, z)
    const d = hypot(x - LLANO[0], z - LLANO[1]) - LLANO[2]
    return d < w.d ? { d, px: LLANO[0], pz: LLANO[1] } : w
  }
  E.suelo({
    xs: T0.xs, zs: T0.zs, tenida: TENIDA, pared: llano,
    sombra: (x, z) => max((sin(x * 0.09) * sin(z * 0.13) + 1) * 0.14, junto(x, z, nido, 14)),
  })

  // ---------- nuestra muralla, a la espalda ----------
  {
    const [alto, l] = [3, 30]
    const n = Math.round(l / 1.5)
    const g = new THREE.Group()
    g.position.set(J.M.muralla, 0, 0)
    g.rotation.y = -PI / 2
    scene.add(g)
    malla(g, une(C('#9a948a', l + 0.5, alto, 1.3, 0, alto / 2, 0), C('#8d877b', l + 0.5, 0.5, 1.8, 0, 0.25, 0), C('#e0a33a', l + 0.5, 0.16, 1.36, 0, alto - 0.35, 0),
      varios(n, (i) => C('#a39d90', (l / n) * 0.55, 0.55, 1.3, -l / 2 + (l / n) * (i + 0.5), alto + 0.25, 0))), mat.VC)
    for (const z of [-15, 15]) {
      malla(scene, une(pon(tinta(cil(1.7, 2.1, 5, 8), '#7d786f'), J.M.muralla, 2.4, z), pon(tinta(cil(2.1, 1.8, 0.7, 8), '#e0a33a'), J.M.muralla, 5, z)), mat.VC)
    }
  }

  // ---------- las rocas y el nido ----------
  malla(scene, une(T0.penas.flatMap(([x, z, r]) => varios(5, (i) => pon(tinta(ico(r * (i ? rr(0.45, 0.65) : 1), 1), BANDAS[(i + floor(abs(x))) % 6]),
    x + (i ? cos(i * 1.6) * r * 0.65 : 0), i ? rr(0.2, 0.8) : r * 0.55, z + (i ? sin(i * 1.6) * r * 0.65 : 0), 1, i ? 0.8 : 1.25, 1, rr(0, 3), rr(0, 3))))), mat.VC)
  const guarida = new THREE.Group()
  guarida.position.set(nido.x, 0, nido.z)
  scene.add(guarida)
  const q = nido.r * 0.85
  malla(guarida, une(varios(14, (i) => pon(tinta(ico(i ? rr(1.2, 2.1) : nido.r * 0.9, 1), ['#3a1f2a', '#4a2a22', '#2a1520'][i % 3]),
    i ? cos(i * 0.48) * q : 0, i ? 0.4 : 0.6, i ? sin(i * 0.48) * q : 0, 1, i ? 0.8 : 0.7, 1, rr(0, 3), rr(0, 3)))), mat.VC)
  const bocaNido = brillo('#8fd01a', 0.8)
  malla(guarida, une(varios(9, (i) => tinta(pon(ico(0.62, 1), cos(i * 0.7) * q * 0.75, nido.r * 0.55 + (i % 3) * 0.4, sin(i * 0.7) * q * 0.75), '#fff'))), bocaNido, false)

  // ---------- la colonia, detrás ----------

  const anillo = (r, color, orden = 4) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.55, r, 96, 1, PI / 2, -PI * 2).rotateX(-PI / 2),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }))
    m.renderOrder = orden
    scene.add(m)
    return m
  }

  // ---------- los pilones y los muros de luz ----------
  const pilones = J.pilones.map((p) => {
    const g = new THREE.Group()
    g.position.set(p.x, 0, p.z)
    scene.add(g)
    malla(g, une(pon(tinta(cil(1.5, 1.9, 0.7, 8), '#5a636c'), 0, 0.3, 0), pon(tinta(cil(0.45, 0.8, 4.2, 8), '#cfd6dc'), 0, 2.6, 0),
      varios(3, (i) => C('#e0a33a', 0.3, 1.8, 0.3, cos(i * 2.09) * 1.05, 1.1, sin(i * 2.09) * 1.05, 0, 0, 0))), mat.VC)
    const luz = brillo('#7df0ff', 0.1)
    malla(g, une(tinta(pon(ico(0.75, 1), 0, 5.1, 0), '#fff'), ...[1.7, 2.6, 3.5].map((y) => tinta(pon(cil(0.82, 0.82, 0.22, 10), 0, y, 0), '#fff'))), luz, false)
    const fondo = anillo(J.PILON.cerca, '#2a0f14', 3)
    fondo.material.opacity = 0.55
    const lleno = anillo(J.PILON.cerca, '#ffe03a')
    fondo.position.set(p.x, 0.3, p.z)
    lleno.position.set(p.x, 0.3, p.z)
    return { luz, fondo, lleno }
  })
  const muros = J.muros.map((m) => {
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

  const ordenes = J.escolta.map((m) => disco(COLORES[m.chasis] ?? '#e2f6fc', 1.8))
  const elegido = disco('#ffb03a', 2.6)
  // ---------- los túneles del contraataque, el ácido y la embestida de la reina ----------
  // Mientras se elige diseño, la página de pruebas dice cuál.
  const reina = REINAS[globalThis.__reina ?? 0].crea(scene)
  const bocasTunel = []
  const haceTunel = () => {
    const g = new THREE.Group()
    scene.add(g)
    malla(g, une(varios(8, (i) => pon(tinta(ico(0.8, 0), '#2a1520'), cos(i * 0.8) * 2.1, 0.2, sin(i * 0.8) * 2.1, 1, 0.7, 1, i, i))), mat.VC)
    const boca = new THREE.Mesh(new THREE.CircleGeometry(1.8, 20).rotateX(-PI / 2),
      new THREE.MeshBasicMaterial({ color: '#8fd01a', transparent: true, opacity: 0.55, depthWrite: false, fog: false }))
    boca.position.y = 0.3
    g.add(boca)
    return g
  }
  // Cada marca de ácido: el círculo entero y, dentro, lo que falta para que caiga.
  const marca = (opacidad) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(1, 32).rotateX(-PI / 2),
      new THREE.MeshBasicMaterial({ color: '#b8ff2a', transparent: true, opacity: opacidad, depthTest: false, depthWrite: false, fog: false, toneMapped: false }))
    m.renderOrder = 3
    m.visible = false
    scene.add(m)
    return m
  }
  const acido = Array.from({ length: 16 }, () => ({ fuera: marca(0.22), dentro: marca(0.45) }))
  const charcos = Array.from({ length: 16 }, () => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-PI / 2),
      new THREE.MeshBasicMaterial({ color: '#5f8c0a', transparent: true, opacity: 0.72, depthWrite: false, fog: false }))
    m.visible = false
    scene.add(m)
    return m
  })
  const amago = new THREE.Mesh(new THREE.BoxGeometry(22, 0.1, 6).translate(11, 0, 0),
    new THREE.MeshBasicMaterial({ color: '#ff3018', transparent: true, opacity: 0.35, depthWrite: false, fog: false, toneMapped: false }))
  amago.visible = false
  scene.add(amago)

  const propios = {
    descarga({ de, a }) {
      fx.traza(de, a)
      fx.burst(a[0], a[1], a[2], 5, ['#7df0ff', '#ffffff'], 6, { glow: 1, life: 0.3 })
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
      fx.burst(x, 1.2, z, 50, BANDAS, 12, { up: 10, life: 0.9, s: 1.6 })
      polvo(x, z, 10, 2.4, '#c98a62', 3, 1.1, 0.6)
    },
  }

  function pinta(dt, real) {
    E.pinta(dt, real, propios, () => {
      const t = S.t
      // Con la reina fuera, la cámara se aleja para verla entera.
      J.zoom = S.reina || S.sale > 0 ? 1.3 : 1
      reina.pinta(S.reina, dt, t, { amaga: !!S.amago, abierta: S.aturdida > 0 })
      J.agujeros.forEach((h, i) => {
        bocasTunel[i] ??= haceTunel()
        bocasTunel[i].position.set(h.x, 0, h.z)
        bocasTunel[i].visible = h.vida > 0
      })
      acido.forEach(({ fuera, dentro }, i) => {
        const e = J.escupitajos[i]
        const si = !!e && e.dura > 0
        fuera.visible = dentro.visible = si
        if (!si) return
        fuera.position.set(e.x, 0.3, e.z)
        dentro.position.set(e.x, 0.32, e.z)
        fuera.scale.setScalar(e.r)
        dentro.scale.setScalar(e.r * max(0.05, 1 - e.t / e.dura))
      })
      charcos.forEach((m, i) => {
        const c = J.charcos[i]
        m.visible = !!c
        if (!c) return
        m.position.set(c.x, 0.2 + i * 0.004, c.z)
        // Se encoge cuando le queda poco.
        m.scale.setScalar(c.r * Math.min(1, 0.4 + c.t / 5))
      })
      amago.visible = !!S.amago
      if (S.amago) {
        amago.position.set(S.reina.x, 0.45, S.reina.z)
        amago.rotation.y = -S.amago.a
        amago.scale.x = S.amago.largo / 22
      }
      bocaNido.emissiveIntensity = nido.cerrado ? 0 : nido.despierto ? (nido.oleada ? 1.3 + sin(t * 7) * 0.4 : 0.4) : 0.3
      guarida.scale.y = nido.cerrado ? 0.45 : 1
      J.pilones.forEach((p, i) => {
        const v = pilones[i]
        const mal = !p.down && p.calma < 0.6 && t % 0.3 < 0.15
        v.luz.emissiveIntensity = p.down ? 0.1 + p.carga * 1.6 : 1.5 + sin(t * 4 + i) * 0.2
        v.luz.color.set(p.down ? '#2a3640' : '#7df0ff')
        v.luz.emissive.set(mal ? '#ff3018' : p.down ? '#ffb03a' : '#7df0ff')
        v.fondo.visible = p.down
        v.lleno.visible = p.down && p.carga > 0
        v.lleno.geometry.setDrawRange(0, 6 * floor(96 * p.carga))
      })
      J.muros.forEach((m, i) => {
        muros[i].visible = m.h > 0.02
        muros[i].scale.y = max(0.02, m.h)
      })
      J.escolta.forEach((m, i) => {
        const o = J.ordenes[i]
        ordenes[i].visible = !!o
        if (o) ordenes[i].position.set(o.x, 0.25, o.z)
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
