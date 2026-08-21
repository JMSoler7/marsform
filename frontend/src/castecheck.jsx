// Hoja de contacto de las cinco castas. No entra en el build: solo sirve para mirarlas juntas.
import { drawAttacker } from './render/fighters'

const CASTES = ['milicia', 'corredor', 'soldado', 'bruto', 'zapador']
const ctx = document.getElementById('c').getContext('2d')

ctx.fillStyle = '#C98A5B'
ctx.fillRect(0, 0, 1120, 260)

CASTES.forEach((kind, i) => {
  const x = 112 + i * 224
  for (let row = 0; row < 2; row++) {
    drawAttacker(ctx, x, 90 + row * 110, 96, {
      kind, facing: 1, phase: row * 0.5, chilled: row === 1, ratio: 1,
    })
  }
  ctx.fillStyle = '#1C1410'
  ctx.font = '600 16px system-ui'
  ctx.textAlign = 'center'
  ctx.fillText(kind, x, 246)
})
