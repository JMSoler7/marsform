// Hoja de contacto de los bichos del mapa. No entra en el build: solo sirve para mirarlos juntos.
//
// De cada uno: de cerca en los dos momentos del paso, al tamaño del mapa (pegado desde el atlas,
// como en el juego), la mancha de lejos y los restos. Las tres últimas son la prueba de verdad.
import { drawBug } from './render/atlas'
import { drawAttacker, drawBugSpeck, drawFallen } from './render/fighters'
import { drawHolding } from './render/holdings'

const CASTES = ['milicia', 'corredor', 'soldado']
const CELL = 300
const canvas = document.getElementById('c')
const ctx = canvas.getContext('2d')

ctx.fillStyle = '#C98A5B'
ctx.fillRect(0, 0, canvas.width, canvas.height)
ctx.textAlign = 'center'
ctx.font = '600 16px system-ui'
CASTES.forEach((kind, i) => {
  const x = CELL / 2 + i * CELL
  drawAttacker(ctx, x, 190, 200, { kind, facing: 1, phase: 0 })
  drawAttacker(ctx, x, 420, 200, { kind, facing: -1, phase: 0.5 })
  // 45 y 29 px: con la celda de 150 y la de 96.
  drawBug(ctx, x - 50, 540, 45, { kind, facing: 1 })
  drawBug(ctx, x + 50, 540, 29, { kind, facing: 1 })
  // La mancha, a 15 y 9 px.
  drawBugSpeck(ctx, x - 40, 605, 15, { kind })
  drawBugSpeck(ctx, x + 10, 605, 9, { kind })
  drawFallen(ctx, x + 70, 590, 90, i + 1)
  ctx.fillStyle = '#1C1410'
  ctx.fillText(kind, x, 665)
})

// Los nidos, del menor escalón que sale en el mapa al mayor, de la misma quitina.
;[3, 4, 5].forEach((tier, i) => {
  ctx.save()
  ctx.translate(0, 730)
  drawHolding(ctx, i, 0, CELL, tier, 1)
  ctx.restore()
})

// La marca de «ya he pintado», que es lo que esperan las capturas (`scripts/capturas.mjs`).
document.documentElement.dataset.listo = '1'
