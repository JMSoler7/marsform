import { useEffect, useState } from 'react'

/** Lo que hay que aguantar el dedo, y lo que se puede mover sin que deje de contar. */
const ESPERA_MS = 500
const TEMBLOR = 10
const DURA_MS = 4000

/**
 * Lo que con ratón dice el `title`, con el dedo: **toque largo**.
 *
 * Vale para cualquier elemento con `title`, así que ningún botón tiene que saber nada. El clic que
 * sigue a un toque largo se traga: preguntar qué es un botón no es pulsarlo. El mapa no entra: allí
 * el toque largo muda edificios.
 */
export default function Pista() {
  const [text, setText] = useState(null)

  useEffect(() => {
    let timer = 0
    let from = null
    let shown = false
    const cancel = () => clearTimeout(timer)
    const down = (e) => {
      cancel()
      shown = false
      setText(null)
      if (e.pointerType === 'mouse') return
      const title = e.target.closest?.('[title]')?.getAttribute('title')
      if (!title) return
      from = { x: e.clientX, y: e.clientY }
      timer = setTimeout(() => {
        shown = true
        setText(title)
      }, ESPERA_MS)
    }
    const move = (e) => {
      if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > TEMBLOR) cancel()
    }
    const click = (e) => {
      if (!shown) return
      shown = false
      e.preventDefault()
      e.stopPropagation()
    }
    const menu = (e) => { if (shown) e.preventDefault() }
    const events = [
      ['pointerdown', down], ['pointermove', move], ['pointerup', cancel],
      ['pointercancel', cancel], ['click', click], ['contextmenu', menu],
    ]
    events.forEach(([name, fn]) => document.addEventListener(name, fn, true))
    return () => {
      cancel()
      events.forEach(([name, fn]) => document.removeEventListener(name, fn, true))
    }
  }, [])

  useEffect(() => {
    if (!text) return undefined
    const timer = setTimeout(() => setText(null), DURA_MS)
    return () => clearTimeout(timer)
  }, [text])

  return text && <p className="plate pista" role="status">{text}</p>
}
