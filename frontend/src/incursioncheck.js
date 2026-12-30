/**
 * Un cañón de incursión quieto, para mirarlo:
 *
 *   incursioncheck.html?forma=anillo          la primera semilla con esa forma (`corta`: la primera)
 *   &semilla=12  &nivel=4  &pista=hielo|deposito|gigante
 *   &arriba                                   entero, desde arriba; si no, a la altura de juego
 *   &en=0.5                                   por dónde del camino se está, de la salida (0) al nido (1)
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
if (pide.has('arriba')) escena.entera()
else for (let n = 0; n < 40; n++) escena.pinta(1 / 30, 0)
document.title = 'listo'
