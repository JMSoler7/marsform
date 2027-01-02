/**
 * Cómo se ven las bombonas (#992): un depósito rojo de pie con franjas blancas y un piloto que
 * parpadea, que no se confunde con las piedras. Al estallar desaparece y deja la bola de fuego.
 */
import * as THREE from 'three'
import { brillo, caja, cil, ico, malla, pon, tinta } from './modelos'
import { une } from './piezas'
import { SONIDOS } from './sonido'

const { sin, random: R, PI } = Math
const rr = (a, b) => a + R() * (b - a)
const FUEGO = ['#fff6c0', '#ffb43a', '#ff6a1e']

const cuerpoGeo = () => une([
  tinta(pon(cil(0.9, 1, 0.2, 10), 0, 0.1, 0), '#2b2d33'),
  tinta(pon(cil(0.62, 0.62, 1.25, 14), 0, 0.82, 0), '#e8231a'),
  tinta(pon(ico(0.62, 2), 0, 1.44, 0, 1, 0.55, 1), '#e8231a'),
  ...[0.55, 1.15].map((y) => tinta(pon(cil(0.65, 0.65, 0.17, 14), 0, y, 0), '#f6f1e6')),
  tinta(pon(cil(0.16, 0.2, 0.3, 8), 0, 1.86, 0), '#8b909b'),
  tinta(pon(caja(0.52, 0.09, 0.12, 0.03), 0, 2.03, 0), '#8b909b'),
])

export function crearBombonas({ scene, J, fx, mat, calma }) {
  const geo = cuerpoGeo()
  const piloto = brillo('#ffd23a', 2.4)
  const vistas = J.bombonas.map((o) => {
    const g = new THREE.Group()
    g.position.set(o.x, 0, o.z)
    malla(g, geo, mat.METAL)
    malla(g, pon(ico(0.15, 1), 0, 2.2, 0), piloto, false)
    scene.add(g)
    return { o, g }
  })

  return {
    pinta() {
      for (const { o, g } of vistas) g.visible = !o.estallada
      piloto.emissiveIntensity = calma ? 2.4 : 1.6 + sin(J.S.t * 5) * 1.4
    },
    cuenta(e) {
      if (e.tipo !== 'bombona') return
      SONIDOS.bombona()
      fx.boomLight(e.x, e.z, '#ff9a40', calma ? 80 : 600)
      fx.wave(e.x, e.z, e.r, '#ffb050', 0.6)
      // La bola de fuego, los trozos de chapa y el humo.
      fx.burst(e.x, 1.2, e.z, 80, FUEGO, 14, { glow: 1, life: 0.8, s: 1.8 })
      fx.burst(e.x, 1, e.z, 40, ['#e8231a', '#f6f1e6', '#2b2d33'], 11, { up: 15, g: 28, s: 1.2 })
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * PI * 2
        fx.puff(e.x + Math.cos(a) * rr(0.5, 3), rr(0.8, 2.5), e.z + sin(a) * rr(0.5, 3),
          i % 2 ? '#ff8a2a' : '#3a2a2c', 3.4, rr(0.8, 1.4), 0.75)
      }
    },
  }
}
