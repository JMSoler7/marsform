import { useEffect, useState } from 'react'
import Glyph from './Glyph'
import { total } from '../game/tutorial'

/**
 * El tutorial de la primera conquista: **un foco y una tarjeta**.
 *
 * ### Lo que se aprendió de las versiones anteriores
 *
 * Una fue una tarjeta discreta abajo a la izquierda, del color de la chapa del HUD, señalando la
 * celda con un marco en el mapa. No se veía: sobre un desierto naranja con doscientos bichos encima,
 * un rectángulo marrón con letra pequeña es paisaje. Un tutorial que hay que buscar no es un
 * tutorial.
 *
 * La siguiente ya apagaba la pantalla, pero **soltaba el foco** a mitad de tour: los pasos de la
 * cadena solo señalaban. Y con la pantalla viva, señalar es una sugerencia.
 *
 * Ahora **cada paso apaga el resto de la pantalla, de principio a fin**. Una máscara oscura con un
 * agujero encima de lo único que hay que pulsar, y todo lo demás deja de aceptar clics: no se puede
 * hacer la cosa equivocada, así que no hace falta explicar cuál es la correcta. La tarjeta va pegada
 * al agujero, con borde ámbar y fondo casi negro — contra la máscara, es lo único iluminado.
 *
 * ### Cómo se hace el agujero
 *
 * Con **cuatro rectángulos**, no con un recorte: arriba, abajo, izquierda y derecha de lo que se
 * quiere dejar libre. Un solo panel con una sombra enorme se ve igual pero no bloquea nada — o
 * bloquea también el agujero, que es peor. Cuatro rectángulos que capturan el ratón dejan el hueco
 * de verdad vivo, y son cuatro divs.
 *
 * El agujero se mide **cada fotograma**, y hace falta: en el mapa sigue a la celda cuando se
 * arrastra o se hace zoom, y en el panel se mueve cuando la consola reflota. Es una lectura de
 * `getBoundingClientRect` por fotograma mientras el tutorial está activo, y nada cuando no.
 *
 * ### La salida de emergencia
 *
 * Si el objetivo no está en la pantalla —la consola cerrada, la celda fuera de vista— **no se
 * bloquea nada**: sale la tarjeta sola. Bloquear la pantalla apuntando a un sitio que no existe es
 * la única forma de que esto deje a alguien encerrado, y no puede pasar.
 */
export default function Coach({ step, mapRect, onAck, onDismiss }) {
  const [box, setBox] = useState(null)

  /*
   * **Puede haber más de un objetivo.** El paso de construir ilumina dos cosas a la vez —la ficha
   * del catálogo y la celda donde va— porque se pulsa una y después la otra. Con un solo agujero,
   * la celda quedaría debajo de la máscara y no se podría pulsar.
   */
  useEffect(() => {
    if (!step) {
      setBox(null)
      return undefined
    }
    const wanted = step.targets ?? [step.target]
    let raf = 0
    const measure = () => {
      const next = wanted
        .map((target) => (target === 'map' ? mapRect?.current ?? null : rectOf(target)))
        .filter(Boolean)
      setBox((prev) => (sameAll(prev, next) ? prev : next))
      raf = requestAnimationFrame(measure)
    }
    raf = requestAnimationFrame(measure)
    return () => cancelAnimationFrame(raf)
    // `mapRect` es una referencia estable: el mapa escribe dentro de ella sin repintar nada.
  }, [step, mapRect])

  if (!step) return null

  const pad = 8
  const holes = (box ?? []).filter(onScreen).map((one) => ({
    left: one.x - pad, top: one.y - pad, width: one.w + pad * 2, height: one.h + pad * 2,
  }))
  const hole = holes[0] ?? null
  const card = cardSpot(hole, holes)
  /*
   * **Apagar la pantalla solo en los pasos duros.**
   *
   * Los de la primera conquista lo son: es un modelo nuevo, y no dejar pulsar nada más es lo que
   * quita la posibilidad de perderse. Los ocho de la cadena y los tres del final no: el jugador ya
   * sabe conquistar y construir, y encerrarlo para que dé el mismo clic que acaba de dar dos veces
   * es tratarlo como si no. Ahí el aro señala y la partida sigue viva — se puede mirar otra celda,
   * abrir la ayuda o hacer las cosas en otro orden.
   */
  // **El foco no se suelta hasta que el tour acaba.** Mientras haya un objetivo iluminado, lo demás
  // no acepta clics: es lo que hace que no se pueda hacer la cosa equivocada. Y si el objetivo no
  // está a la vista, no se bloquea nada — encerrar a alguien apuntando a un sitio que no existe es
  // la única forma de que esto haga daño.
  const blocks = holes.length > 0

  return (
    <div className="coach" aria-live="polite">
      {/* La máscara, en bandas. Captura el ratón: es lo que hace que en un paso del tutorial no se
          pueda pulsar la cosa equivocada, y por eso no hace falta explicar cuál es la correcta. */}
      {blocks && maskRects(holes).map((rect) => (
        <div
          className="coach-mask"
          key={`${rect.left}:${rect.top}:${rect.width}:${rect.height}`}
          style={rect}
        />
      ))}
      {holes.map((one) => (
        <div className="coach-ring" key={`${one.left}:${one.top}`} style={one} />
      ))}

      <div className="coach-card plate" style={card}>
        <div className="coach-head">
          <span className="coach-count">paso {(step.goal ?? 0) + 1} de {step.of ?? total()}</span>
          <button
            type="button"
            className="coach-close"
            onClick={onDismiss}
            title="No enseñar más el tutorial"
          >
            ✕
          </button>
        </div>
        <p className="coach-title">{step.title}</p>
        {step.text && <p className="coach-text">{step.text}</p>}
        {/*
          Botón solo en los pasos que **explican**; los que piden algo se cierran haciendo la cosa.
          Aquí había además una línea de «pulsa lo señalado» en los que no llevan botón, y se ha
          ido: con la pantalla apagada y una sola cosa iluminada, decirlo era relleno — y el texto
          del paso ya acaba en la instrucción.
        */}
        {step.ack ? (
          <button type="button" className="btn btn-go btn-block" onClick={() => onAck(step.ack)}>
            <Glyph name="chevron" size={12} />
            Entendido
          </button>
        ) : !hole && (
          <p className="coach-hint">
            <Glyph name="chevron" size={11} />
            Sigue jugando para continuar
          </p>
        )}
      </div>
    </div>
  )
}

function rectOf(selector) {
  if (!selector) return null
  const node = document.querySelector(selector)
  if (!node) return null
  reveal(node)
  const box = node.getBoundingClientRect()
  if (box.width <= 0 || box.height <= 0) return null
  return { x: box.left, y: box.top, w: box.width, h: box.height }
}

/** Una ficha del catálogo que ha quedado fuera de la lista se trae a la vista antes de iluminarla. */
function reveal(node) {
  const list = node.closest('.console-body')
  if (!list || list === node) return
  const box = node.getBoundingClientRect()
  const view = list.getBoundingClientRect()
  if (box.top < view.top) list.scrollTop -= view.top - box.top + 8
  else if (box.bottom > view.bottom) list.scrollTop += Math.min(box.bottom - view.bottom, box.top - view.top) + 8
}

/**
 * La máscara con N agujeros, como una lista de rectángulos.
 *
 * Cuatro rectángulos alrededor de un agujero es fácil; con dos agujeros hay que cortar la pantalla
 * en **bandas** por los bordes de arriba y abajo de cada uno, y dentro de cada banda tapar los
 * huecos entre los agujeros que la cruzan. Sale una lista corta y exacta, y sigue siendo divs — que
 * es lo que hace que la máscara **bloquee** de verdad. Un recorte con `box-shadow` se ve igual y no
 * bloquea nada.
 */
function maskRects(holes) {
  const w = window.innerWidth
  const h = window.innerHeight
  if (holes.length === 0) return [{ left: 0, top: 0, width: w, height: h }]
  const cuts = [...new Set([0, h, ...holes.flatMap((one) => [one.top, one.top + one.height])])]
    .filter((y) => y >= 0 && y <= h)
    .sort((a, b) => a - b)
  const rects = []
  for (let i = 0; i < cuts.length - 1; i++) {
    const top = cuts[i]
    const bottom = cuts[i + 1]
    if (bottom - top < 0.5) continue
    const spans = holes
      .filter((one) => one.top < bottom && one.top + one.height > top)
      .map((one) => [one.left, one.left + one.width])
      .sort((a, b) => a[0] - b[0])
    let x = 0
    spans.forEach(([from, to]) => {
      if (from > x) rects.push({ left: x, top, width: from - x, height: bottom - top })
      x = Math.max(x, to)
    })
    if (x < w) rects.push({ left: x, top, width: w - x, height: bottom - top })
  }
  return rects
}

/** Si dos listas de medidas son la misma a efectos de dibujo. */
function sameAll(before, after) {
  if (!before || before.length !== after.length) return false
  return before.every((one, index) => same(one, after[index]))
}

/** Si dos medidas son la misma a efectos de dibujo. Medio píxel no mueve un recorte. */
function same(a, b) {
  if (a === b) return true
  if (!a || !b) return false
  return Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5
    && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5
}

function onScreen(box) {
  return box.x + box.w > 0 && box.y + box.h > 0
    && box.x < window.innerWidth && box.y < window.innerHeight
}

/**
 * Dónde va la tarjeta: **debajo del agujero si cabe, y encima si no**.
 *
 * Nunca encima del agujero, que es lo único que el jugador tiene que poder ver y pulsar. Y sin
 * objetivo, centrada abajo, que es donde no tapa ni la barra de recursos ni la consola.
 */
function cardSpot(hole, holes) {
  const width = 290
  const gap = 14
  // La barra de abajo (escritorio) no se tapa: la pantalla acaba, para la tarjeta, donde empieza ella.
  const bar = document.querySelector('.barra')?.getBoundingClientRect()
  const floor = bar ? bar.top : window.innerHeight
  if (!hole) {
    const bottom = bar ? window.innerHeight - floor + gap : 90
    return { left: '50%', bottom, transform: 'translateX(-50%)', width }
  }
  const left = Math.max(12, Math.min(
    window.innerWidth - width - 12,
    hole.left + hole.width / 2 - width / 2,
  ))
  // Un agujero muy alto —la consola entera— no deja sitio ni arriba ni
  // abajo sin taparlo. Ahí la tarjeta se va **al lado**, que es donde no estorba.
  if (hole.height > window.innerHeight * 0.5) {
    const room = hole.left - gap - 12
    const side = room >= width
      ? hole.left - width - gap
      : Math.min(window.innerWidth - width - 12, hole.left + hole.width + gap)
    return { left: Math.max(12, side), top: Math.max(12, hole.top + 24), width }
  }
  const below = hole.top + hole.height + gap
  // 170 es lo que mide la tarjeta más alta. Con menos sitio que eso, se pone arriba.
  if (below + 170 < floor) {
    // Sin pisar otro agujero (la ficha del nido, a la derecha): se corre a su izquierda.
    const other = holes.slice(1).find((one) => one.left < left + width && one.left + one.width > left
      && one.top < below + 170 && one.top + one.height > below)
    return { left: other ? Math.max(12, other.left - width - gap) : left, top: below, width }
  }
  // Encima, y por encima también de los otros agujeros que pisaría: con la ficha en la bandeja, la
  // celda donde hay que soltarla queda justo arriba.
  const top = Math.min(...holes
    .filter((one) => one.left < left + width && one.left + one.width > left)
    .map((one) => one.top))
  return { left, top: Math.max(12, top - 170 - gap), width }
}
