/** PROTOTIPO, para tirar: el tirador y la muralla, dentro de una partida. Ver `game/muralla/murallaPrototipo.js`. */
import { crearPartida } from './game/muralla/simulacion'
import { crearEscena } from './game/muralla/escena'
import { montaMuralla, VARIANTES } from './game/muralla/murallaPrototipo'
import { juegaPaso } from '../scripts/muralla-ia.mjs'

const q = new URLSearchParams(location.search)
const variante = q.get('variante') ?? 'A'
let vista = q.get('vista') ?? 'partida'
const ORDEN = ['0', ...Object.keys(VARIANTES)]
const hab = (key, nombre, o) => ({ key, nombre, ...o })
const comun = { vida: 100, recarga: 6, velocidad: 8, construir: 0.045, dano: 0, disparo: 0 }
const automatas = [
  { ...comun, id: 1, chasis: 'raso', dano: 42, disparo: 6, cadencia: 7, habilidad: hab('canonazo', 'Cañonazo') },
  { ...comun, id: 2, chasis: 'cryo', habilidad: hab('congelar', 'Congelar') },
  { ...comun, id: 3, chasis: 'rodillo', dano: 30, habilidad: hab('embestir', 'Embestir') },
]
const semilla = 7
const caso = () => ({
  semilla, alturas: [0.42, 0.22, 0, 0, 0, 0.22, 0.42], automatas,
  dificultad: { ritmo: 1, tope: 50, horda: 400, vida_bichos: 1.2, velocidad_bichos: 1.05, gigantes: 1, duracion_maxima: 600, duracion_minima: 6 },
})
const lienzo = document.querySelector('canvas')
let J = null
let E = null
function empieza() {
  E?.cierra()
  const nuevo = lienzo.cloneNode()
  document.querySelector('canvas').replaceWith(nuevo)
  J = crearPartida(caso())
  E = crearEscena(nuevo, J, { semilla, prototipo: variante === '0' ? undefined : (o) => montaMuralla(variante, o) })
  pon(vista)
  nuevo.onpointermove = (e) => {
    const p = E.apunta(e.clientX, e.clientY)
    if (p && E.proto) {
      if (E.proto.E.auto) Object.assign(E.proto.E, { auto: false, dispara: false })
      Object.assign(E.proto.E, p)
    }
  }
  nuevo.onpointerdown = (e) => { nuevo.onpointermove(e); if (E.proto) E.proto.E.dispara = true }
}
addEventListener('pointerup', () => { if (E.proto && !E.proto.E.auto) E.proto.E.dispara = false })
// La cámara del juego y dos para mirar de cerca.
const CAMARAS = { partida: [4, 31, 28, 4, 0, 1.2], cerca: [-7.6, 7.4, 8.4, -10.9, 4.2, 0], detras: [-20.5, 9.6, 3.4, 0, 0.5, 0] }
function pon(v) {
  vista = v
  const c = CAMARAS[v]
  E.CP.set(...c.slice(0, 3))
  E.CL.set(...c.slice(3))
  for (const b of document.querySelectorAll('[data-vista]')) b.setAttribute('aria-pressed', String(b.dataset.vista === v))
}
const pasa = (n) => { location.search = new URLSearchParams({ variante: ORDEN[(ORDEN.indexOf(variante) + n + ORDEN.length) % ORDEN.length], vista }) }
document.getElementById('antes').onclick = () => pasa(-1)
document.getElementById('despues').onclick = () => pasa(1)
document.getElementById('cual').textContent = variante === '0' ? '0 · Lo de ahora' : `${variante} · ${VARIANTES[variante].nombre}`
for (const b of document.querySelectorAll('[data-vista]')) b.onclick = () => pon(b.dataset.vista)
addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') pasa(-1); if (e.key === 'ArrowRight') pasa(1) })

function avanza(dt) {
  juegaPaso(J)
  J.paso(dt)
}
empieza()
if (q.has('t')) {
  // Para las capturas: adelanta la partida y pinta unos cuadros.
  while (J.S.t < Number(q.get('t')) && !J.S.end) { avanza(1 / 30); J.sucesos.length = 0 }
  for (let i = 0; i < 26; i++) { avanza(1 / 30); E.pinta(1 / 30, 0.01); J.sucesos.length = 0 }
  document.body.dataset.listo = '1'
} else {
  let antes = performance.now()
  const bucle = (ahora) => {
    const real = Math.min(0.1, (ahora - antes) / 1000)
    antes = ahora
    for (let r = real; r > 0; r -= 1 / 30) avanza(Math.min(r, 1 / 30))
    E.pinta(real, real)
    J.sucesos.length = 0
    document.getElementById('datos').textContent = E.proto
      ? `PROTOTIPO · tus bajas: ${E.proto.E.bajas} · ${E.proto.E.bloqueo > 0 ? '¡ARMA CALIENTE!' : `calor ${Math.round(E.proto.E.calor * 100)} %`}` : 'PROTOTIPO'
    if (J.S.end > 5) empieza()
    requestAnimationFrame(bucle)
  }
  requestAnimationFrame(bucle)
}
// Para probarlo desde fuera.
globalThis.proto = () => ({ J, E, avanza })
