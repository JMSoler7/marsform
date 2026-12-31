/**
 * Un cañón de incursión quieto, para mirarlo:
 *
 *   incursioncheck.html?forma=anillo          la primera semilla con esa forma (`corta`: la primera)
 *   &semilla=12  &nivel=4  &pista=hielo|deposito|gigante
 *   &arriba                                   entero, desde arriba; si no, a la altura de juego
 *   &en=0.5                                   por dónde del camino se está, de la salida (0) al nido (1)
 *   &entra=3                                  el final: huyendo, junto a la puerta, y tantos segundos después
 *   &estalla=3                                la carga recién puesta, y tantos segundos después
 */
import { crearEscena } from './game/incursion/escena'
import { formaDe } from './game/incursion/mapa'
import { crearIncursion } from './game/incursion/simulacion'

const pide = new URLSearchParams(window.location.search)
const forma = pide.get('forma') ?? 'pasillo'
let semilla = Number(pide.get('semilla') ?? 1)
if (forma !== 'corta') while (formaDe(semilla) !== forma) semilla++

const J = crearIncursion({
  semilla, nivel: Number(pide.get('nivel') ?? 1), tuneles: 4, sellados: [], primera: forma === 'corta',
  pista: pide.get('pista'),
  automatas: ['raso', 'cryo', 'remachadora'].map((chasis, id) => (
    { id, chasis, nombre: chasis, nivel: 1, vida: 100, recarga: 6, velocidad: 8 })),
})
const { camino, nodos } = J.canon
const ruta = [...camino].reverse().map((i) => nodos[i])
const t = Number(pide.get('en') ?? 0.4) * (ruta.length - 1)
const i = Math.min(ruta.length - 2, Math.floor(t))
const [x, z] = [0, 1].map((k) => ruta[i][k] + (ruta[i + 1][k] - ruta[i][k]) * (t - i))
Object.assign(J.yo, { x, z })
J.escolta.forEach((m, n) => Object.assign(m, { x: x - 3, z: z + (n ? 2.5 : -2.5) }))
Object.assign(J.mando, { ax: ruta[i + 1][0], az: ruta[i + 1][1] })

if (pide.has('alerta')) J.S.alerta = true
if (pide.has('rota')) { J.S.alerta = true; J.coraza.hp = 0; J.coraza.sellado = true }
if (pide.has('herida')) { J.S.alerta = true; J.coraza.hp = J.coraza.max * 0.3 }
const escena = crearEscena(document.querySelector('canvas'), J, { estilo: pide.get('estilo') ?? undefined })
// Jugar unos segundos de verdad, sin tocar los mandos.
function corre(segundos) {
  for (let n = 0; n < segundos * 30; n++) {
    J.paso(1 / 30)
    escena.pinta(1 / 30, 0)
    J.sucesos.length = 0
  }
}
if (pide.has('entra')) {
  J.S.fase = 'huida'
  if (pide.has('tarde')) J.S.cuenta = 0.5
  Object.assign(J.yo, { x: J.canon.puerta[0] + 6, z: 1 })
  J.escolta.forEach((m, n) => Object.assign(m, { x: J.yo.x + 3, z: n ? 3 : -3 }))
  for (let n = 0; n < 14; n++) J.bicho(n % 2, J.yo.x + 12 + n, (n % 5) - 2)
  Object.assign(J.mando, { x: pide.has('tarde') ? 0 : -1, z: 0, ax: J.yo.x - 10, az: 0 })
  corre(Number(pide.get('entra')))
}
if (pide.has('estalla')) {
  Object.assign(J.S, { alerta: true, fase: 'carga', carga: 0.99 })
  Object.assign(J.coraza, { hp: 0, sellado: true })
  corre(Number(pide.get('estalla')))
}
if (pide.has('arriba')) escena.entera()
else for (let n = 0; n < 40; n++) escena.pinta(1 / 30, 0)
document.title = 'listo'
