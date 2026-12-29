/**
 * El campo «Cañones»: los colores del suelo y de la roca, los cráteres con reborde, los túneles de
 * tierra escarbada y las chimeneas de roca. Dónde va cada cosa lo dice `campo.js`.
 */
import * as THREE from 'three'
import { REBORDE } from './campo'
import { azar } from './geometria'
import { ico, pon, tinta } from './modelos'
import { T, une, varios } from './piezas'

const { PI, cos, sin } = Math

export const ROCA = ['#8a4229', '#a9582f', '#63302a', '#c0693c', '#8d3f2a']

// Base, alto y sombra del suelo, junto a la colonia y en los anillos lejanos.
const CERCA = ['#8e3f24', '#d08a58', '#5d2a2c']
const LEJOS = ['#6e2a1c', '#a8552f', '#3b1a1f']
/** Los tres colores del suelo a una lejanía de 0 a 1. */
export const coloresDeSuelo = (t) => CERCA.map((c, i) => new THREE.Color(c).lerp(new THREE.Color(LEJOS[i]), t))

/** Un disco que sigue el relieve, un palmo por encima. */
function hoyo(x, z, r, color, altura) {
  const g = new THREE.RingGeometry(0.01, r, 16, 4).rotateX(-PI / 2).translate(x, 0, z)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setY(i, altura(p.getX(i), p.getZ(i)) + 0.12)
  return tinta(g, color)
}

/** Todos los cráteres y túneles, fundidos. Solo es dibujo: se anda por encima. */
export function crateresGeo(crateres, altura) {
  return une(crateres.map(({ x, z, r, tunel, dibujo }) => {
    const R = azar(dibujo)
    const rebordes = varios(13, (k) => {
      const a = (k / 13) * PI * 2
      const px = x + cos(a) * r
      const pz = z + sin(a) * r
      return tinta(pon(ico(REBORDE, 0), px, altura(px, pz) + 0.1, pz,
        1, tunel ? 0.9 + R() * 0.8 : 0.5, 1, 0, a), ROCA[[1, 0, 3][k % 3]])
    })
    if (!tunel) return [rebordes, hoyo(x, z, r * 0.85, '#6e2f20', altura)]
    const y = altura(x, z)
    return [rebordes, hoyo(x, z, r * 0.86, '#160b0c', altura), varios(5, (k) => {
      const c = cos(k * 1.3) * r
      const s = sin(k * 1.3) * r
      return T('#33292a', [x + c * 0.8, y + 0.1, z + s * 0.8], [x + c * 0.55, y + 1.4 + R(), z + s * 0.55],
        0.15, 0.02, 5)
    })]
  }))
}

/** Una chimenea de roca de estratos, de radio `r` en la base, que es con el que se choca. */
export const chimeneaGeo = (x, z, r, alto) => une(varios(4, (k) => T(k % 2 ? ROCA[3] : ROCA[4],
  [x, (k * alto) / 4, z], [x, ((k + 1) * alto) / 4, z], r * (1 - k * 0.12), r * (0.95 - k * 0.12), 7)))
