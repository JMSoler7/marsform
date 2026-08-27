// Hoja de contacto del autómata: cuatro filas, una por pieza. Ver `robotcheck.html`.
import { drawRobot } from './render/robot'

const PARTS = [
  ['head', 'Cabeza'],
  ['armour', 'Coraza'],
  ['hands', 'Manos'],
  ['legs', 'Piernas'],
]
const LEVELS = [1, 3, 5, 7, 10]

const canvas = document.getElementById('c')
const ctx = canvas.getContext('2d')
const dpr = Math.min(2, window.devicePixelRatio || 1)
canvas.width = 1180 * dpr
canvas.height = 1120 * dpr
canvas.style.width = '1180px'
canvas.style.height = '1120px'
ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

ctx.fillStyle = '#C9A578'
ctx.fillRect(0, 0, 1180, 1120)

PARTS.forEach(([part, label], row) => {
  const y = 150 + row * 200
  ctx.fillStyle = '#1C1410'
  ctx.font = '600 15px system-ui'
  ctx.textAlign = 'left'
  ctx.fillText(label, 24, y - 130)
  LEVELS.forEach((level, i) => {
    const x = 190 + i * 200
    // Todo a uno menos la pieza de la fila: así lo que cambia de una casilla a la siguiente es
    // exactamente una cosa, que es lo que hace que la hoja sirva para decidir.
    const parts = { head: 1, armour: 1, hands: 1, legs: 1, [part]: level }
    drawRobot(ctx, { x, y, u: 3.1, parts, facing: 1, phase: 0, moving: false })
    ctx.fillStyle = 'rgba(28,20,16,.7)'
    ctx.font = '600 13px ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.fillText(`${level}`, x, y + 26)
  })
})

// Y una fila de estados: andando, golpeando y tocado, con todo al 7 — es donde se ve si la
// animación aguanta.
const y = 1050
ctx.fillStyle = '#1C1410'
ctx.font = '600 15px system-ui'
ctx.textAlign = 'left'
ctx.fillText('Estados · todo al 7', 24, y - 130)
const full = { head: 7, armour: 7, hands: 7, legs: 7 }
;[
  { phase: 0, moving: false, label: 'quieto' },
  { phase: 1.2, moving: true, label: 'andando' },
  { phase: 2.4, moving: true, swing: 0.6, label: 'golpeando' },
  { phase: 0, moving: false, hurt: 0.8, label: 'tocado' },
  { phase: 0, moving: false, facing: -1, label: 'de espaldas' },
].forEach((state, i) => {
  const x = 190 + i * 200
  drawRobot(ctx, { x, y, u: 3.1, parts: full, facing: state.facing ?? 1, ...state })
  ctx.fillStyle = 'rgba(28,20,16,.7)'
  ctx.font = '600 13px ui-monospace, monospace'
  ctx.textAlign = 'center'
  ctx.fillText(state.label, x, y + 26)
})
