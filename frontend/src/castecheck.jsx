// Hoja de contacto de las castas. No entra en el build: solo sirve para mirarlas juntas.
//
// Una fila por cuerpo. De cada casta: de cerca, con frío —el otro estado que cambia el color— y
// al tamaño al que sale en una obra, pegada desde el atlas como en el juego. Esa última es la
// prueba de verdad: si dos se parecen ahí, el dibujo está mal elegido.
import { drawBug } from './render/atlas'
import { drawAttacker } from './render/fighters'

const ROWS = [
  ['Marte', ['milicia', 'corredor', 'soldado', 'bruto', 'zapador', 'reina', 'velado', 'acorazado', 'nodriza']],
  ['Ceniza', ['escarchado', 'patinador', 'picahielo', 'tempano', 'barrenero', 'matriarca', 'espejado']],
]
const CELL = 156
const ROW = 340
const canvas = document.getElementById('c')
const ctx = canvas.getContext('2d')

// El suelo de Marte arriba y el gris de una luna helada abajo.
const GROUND = ['#C98A5B', '#A7A9AD']

ROWS.forEach(([body, castes], row) => {
  const top = row * ROW
  ctx.fillStyle = GROUND[row]
  ctx.fillRect(0, top, canvas.width, ROW)
  ctx.fillStyle = '#1C1410'
  ctx.font = '600 18px system-ui'
  ctx.textAlign = 'left'
  ctx.fillText(body, 12, top + 24)
  ctx.textAlign = 'center'
  ctx.font = '600 14px system-ui'
  castes.forEach((kind, i) => {
    const x = CELL / 2 + i * CELL
    for (let step = 0; step < 2; step++) {
      drawAttacker(ctx, x, top + 116 + step * 120, 72, {
        kind, facing: 1, phase: step * 0.5, chilled: step === 1, bar: false,
      })
    }
    // 25 px: un bicho dentro del cerco de una obra (`render/worksite.js`, celda de 96).
    drawBug(ctx, x, top + 290, 25, { kind, facing: 1 })
    ctx.fillStyle = '#1C1410'
    ctx.fillText(kind, x, top + 326)
  })
})

// La marca de «ya he pintado», que es lo que esperan las capturas (`scripts/capturas.mjs`).
document.documentElement.dataset.listo = '1'
