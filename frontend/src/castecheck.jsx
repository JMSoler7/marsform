// Hoja de contacto de las castas. No entra en el build: solo sirve para mirarlas juntas.
//
// Ocho, en dos filas. Las cinco de siempre arriba y abajo las que se leen por algo que no es el
// tamaño: la reina descolorida y las tres con rasgo — el acechador desvaído, el acorazado
// mineralizado y la nodriza con las crías dentro. Esa fila es la prueba de verdad: si dos de esas
// cuatro se parecen a tamaño de casilla, el tell está mal elegido.
import { drawAttacker } from './render/fighters'

const ROWS = [
  ['milicia', 'corredor', 'soldado', 'bruto', 'zapador'],
  ['reina', 'velado', 'acorazado', 'nodriza'],
]
const ctx = document.getElementById('c').getContext('2d')

ctx.fillStyle = '#C98A5B'
ctx.fillRect(0, 0, 1120, 520)

ROWS.forEach((castes, row) => {
  castes.forEach((kind, i) => {
    const x = 112 + i * 224
    const y = 90 + row * 260
    // Dos posturas: normal y con frío, que es el otro estado que cambia el color del caparazón.
    for (let step = 0; step < 2; step++) {
      drawAttacker(ctx, x, y + step * 110, 96, {
        kind, facing: 1, phase: step * 0.5, chilled: step === 1, ratio: 1,
      })
    }
    ctx.fillStyle = '#1C1410'
    ctx.font = '600 16px system-ui'
    ctx.textAlign = 'center'
    ctx.fillText(kind, x, y + 156)
  })
})

// La marca de «ya he pintado», que es lo que esperan las capturas (`scripts/capturas.mjs`).
document.documentElement.dataset.listo = '1'
