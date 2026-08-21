/**
 * El atlas de bichos: los artrópodos del mapa, dibujados una vez y reutilizados.
 *
 * ### Por qué existe
 *
 * `drawAttacker` es un artrópodo vectorial completo — patas articuladas a dos tramos, anillos
 * del abdomen, espolones, mandíbulas, ojos — y son unas cuarenta operaciones de trazado. Eso
 * está bien para las cinco figuras de un tablero de asedio y es ruinoso para el mapa: con la
 * colonia crecida hay cientos de celdas libres a la vista, y a tres bichos por celda el bucle
 * pedía decenas de miles de operaciones **por fotograma**. El movimiento no era el problema; el
 * problema era volver a dibujar el bicho entero sesenta veces por segundo.
 *
 * Así que se dibuja una vez a un lienzo fuera de pantalla y a partir de ahí el mapa solo pega
 * imágenes. Un `drawImage` cuesta un orden de magnitud menos que cuarenta trazados, y eso es lo
 * que compra el margen para que fuera de la muralla se vea de verdad infestado.
 *
 * ### Cómo está organizado
 *
 * Una hoja por **casta** y por **nivel de mip**, con las fases de la animación en columnas y
 * las variantes en filas:
 *
 * ```
 *            fase 0   fase 1   ...   fase 7
 *   fila 0 · mirando a la izquierda, con sombra de contacto
 *   fila 1 · mirando a la derecha, con sombra de contacto
 *   fila 2 · mirando a la derecha, sin sombra   ← el que trepa, que no apoya en el suelo
 * ```
 *
 * **Los mips no son un lujo.** El mismo bicho se pinta a 160 píxeles con el mapa encima de la
 * ciudad y a 20 con el mapa alejado, y `drawImage` reduciendo ocho veces de golpe deja una
 * mancha sucia. Tres niveles a mitad y cuarta parte resuelven eso, y además se construyen
 * perezosamente: quien nunca acerca el mapa al máximo no paga nunca la hoja grande.
 *
 * ### El contrato con quien lo usa
 *
 * `drawBug` recibe exactamente los mismos argumentos que `drawAttacker` — `(ctx, px, py, size,
 * opciones)` y el mismo punto de anclaje — para que cambiar de uno a otro sea cambiar el nombre
 * de la función y nada más. En particular el bicho se sigue anclando en `py`, con el apoyo en
 * `py + size * 0.2`, que es de donde sale la colisión contra la muralla en `drawProwlers`: si el
 * ancla se moviera, los bichos volverían a atravesar la piedra.
 *
 * ### Aquí solo entra el bicho completo, y es una decisión medida
 *
 * La mancha de lejos — `drawBugSpeck` — **no** está en el atlas, aunque parezca la candidata
 * obvia. Son ocho trazados, y un `drawImage` con reducción cuesta más que eso: medido, el atlas
 * salía dieciocho veces **peor** que dibujarla a mano. Un atlas no es gratis, es un cambio de un
 * coste por otro, y solo gana cuando lo que sustituye es caro. Con el artrópodo completo, que son
 * cuarenta trazados, gana por nueve a uno.
 */

import { CASTES, drawAttacker } from './fighters'

/** Fases de la animación de patas. Ocho: por debajo de seis el tijereteo se ve a saltos. */
const PHASES = 8

/**
 * Las tres variantes por casta, en filas. El orden importa porque `drawBug` lo indexa.
 *
 * La tercera existe por la sombra de contacto: `drawAttacker` no la pinta cuando el bicho va
 * girado, porque uno encaramado a un muro no apoya en el suelo. Sin esta fila, los trepadores
 * arrastrarían una elipse de sombra girada con ellos.
 */
const ROWS = [
  { facing: -1, shadow: true },
  { facing: 1, shadow: true },
  { facing: 1, shadow: false },
]

/** Fracciones del tamaño de referencia a las que se guarda cada hoja. */
const MIPS = [1, 0.5, 0.25]

/**
 * El nivel de detalle que se prerenderiza, y la caja que ocupa.
 *
 * La caja se calcula, no se mide: `w` y `h` van en múltiplos de la unidad interna del dibujo y
 * el ancla dice dónde cae dentro de ella el punto que se le pasa a la función. Están sacados de
 * la geometría de `fighters.js` con margen — el morro llega a 2,6 unidades, los espolones a 3,4
 * hacia arriba — porque un sprite que se sale de su celda del atlas aparece recortado, y eso se
 * ve como un bicho al que le falta media pata.
 */
const DETAILS = {
  /** El artrópodo completo. La unidad es `s = size * 0.23 * scale` y el apoyo, `py + 0.2·size`. */
  full: {
    ref: 168,
    mips: MIPS,
    rows: ROWS,
    box(size, caste) {
      const s = size * 0.23 * caste.scale
      const ground = size * 0.2
      return { w: 5.8 * s, h: 5.2 * s, ax: 2.9 * s, ay: 4.2 * s - ground }
    },
    paint(ctx, ax, ay, size, { kind, phase, facing, shadow }) {
      drawAttacker(ctx, ax, ay, size, { kind, phase, facing, shadow, bar: false })
    },
  },
}

/** Hojas ya construidas, indexadas por `detalle|casta|mip`. */
const sheets = new Map()

function build(detailKey, kind, mip) {
  const detail = DETAILS[detailKey]
  const caste = CASTES[kind] ?? CASTES.milicia
  const size = detail.ref * mip
  const box = detail.box(size, caste)
  const cw = Math.ceil(box.w)
  const ch = Math.ceil(box.h)

  const canvas = document.createElement('canvas')
  canvas.width = cw * PHASES
  canvas.height = ch * detail.rows.length
  const ctx = canvas.getContext('2d')

  detail.rows.forEach((variant, row) => {
    for (let col = 0; col < PHASES; col++) {
      ctx.save()
      ctx.translate(col * cw, row * ch)
      // Recorte por celda: los sprites se solapan de largo con la celda vecina — las patas de
      // un tanque sobresalen del ancho nominal — y sin esto la pata de la fase 3 aparece
      // colgando en la fase 2.
      ctx.beginPath()
      ctx.rect(0, 0, cw, ch)
      ctx.clip()
      detail.paint(ctx, box.ax, box.ay, size, {
        kind, phase: col / PHASES, facing: variant.facing, shadow: variant.shadow,
      })
      ctx.restore()
    }
  })

  return { canvas, cw, ch, ax: box.ax, ay: box.ay, size }
}

/**
 * La hoja adecuada para pintar a `device` píxeles de dispositivo.
 *
 * Se coge el mip más pequeño que siga siendo igual o mayor que lo pedido, así que siempre se
 * reduce y nunca se amplía más de lo imprescindible. Por debajo del más pequeño se reduce a
 * saco, que es lo correcto: ahí el bicho mide ocho píxeles.
 */
function sheetFor(detailKey, kind, device) {
  const detail = DETAILS[detailKey]
  let pick = detail.mips[detail.mips.length - 1]
  for (let i = detail.mips.length - 1; i >= 0; i--) {
    if (detail.ref * detail.mips[i] >= device) { pick = detail.mips[i]; break }
  }
  const key = `${detailKey}|${kind}|${pick}`
  let sheet = sheets.get(key)
  if (!sheet) {
    sheet = build(detailKey, kind, pick)
    sheets.set(key, sheet)
  }
  return sheet
}

function blit(ctx, detailKey, px, py, size, options) {
  const { kind = 'milicia', phase = 0, facing = -1, angle = 0, dpr = 1 } = options
  const sheet = sheetFor(detailKey, CASTES[kind] ? kind : 'milicia', size * dpr)
  const k = size / sheet.size
  const col = Math.min(PHASES - 1, Math.floor((((phase % 1) + 1) % 1) * PHASES))
  // Un bicho girado va encaramado a un muro y no apoya: le toca la fila sin sombra.
  const row = angle ? 2 : facing >= 0 ? 1 : 0

  const dx = px - sheet.ax * k
  const dy = py - sheet.ay * k
  const dw = sheet.cw * k
  const dh = sheet.ch * k

  if (angle) {
    // El giro pivota sobre el apoyo, igual que en `drawAttacker`, para que trepar siga
    // saliendo desde los pies y no desde el centro del cuerpo.
    const ground = py + size * 0.2
    ctx.save()
    ctx.translate(px, ground)
    ctx.rotate(angle)
    ctx.translate(-px, -ground)
    ctx.drawImage(sheet.canvas, col * sheet.cw, row * sheet.ch, sheet.cw, sheet.ch, dx, dy, dw, dh)
    ctx.restore()
    return
  }
  ctx.drawImage(sheet.canvas, col * sheet.cw, row * sheet.ch, sheet.cw, sheet.ch, dx, dy, dw, dh)
}

/** Un artrópodo completo, del atlas. Mismo contrato que `drawAttacker`. */
export function drawBug(ctx, px, py, size, options = {}) {
  blit(ctx, 'full', px, py, size, options)
}

/** Cuántos píxeles de atlas hay vivos. Lo lee la superposición de rendimiento. */
export function atlasFootprint() {
  let pixels = 0
  sheets.forEach((sheet) => { pixels += sheet.canvas.width * sheet.canvas.height })
  return { sheets: sheets.size, pixels }
}
