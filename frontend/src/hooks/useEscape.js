import { useEffect, useRef } from 'react'

/**
 * **Escape, en una pila.**
 *
 * > «La tecla escape debería funcionar en muchos contextos. Por ejemplo, si estoy en el mapa,
 * > debería quitarme la selección de celda y contraer el menú.»
 *
 * Escape solo significa una cosa —«deshaz lo último que abrí»— y por eso no puede resolverlo cada
 * pantalla por su cuenta: si el mapa, el diálogo del barrido y el mapamundi escuchan la tecla cada
 * uno a su aire, una pulsación los cierra los tres. Lo que hace falta es un orden, y el orden ya
 * existe: **el último que se abrió es el primero que se cierra**.
 *
 * Así que quien quiera atender Escape se apunta aquí mientras está vivo, y la tecla llama **solo al
 * último apuntado**. Como los diálogos se montan después del mapa, salen encima de él sin que nadie
 * tenga que declarar prioridades — que es la clase de número que se queda desfasado en cuanto
 * aparece una pantalla nueva.
 *
 * `active` es lo que apunta y desapunta: un componente que está montado pero cerrado no tiene nada
 * que deshacer y no debe robarle la tecla a la capa de debajo. Y el manejador se guarda en una
 * referencia, no en la pila, para que volver a dibujar no reordene nada: la pila cambia cuando algo
 * se abre o se cierra, no cuando React repinta.
 */
const stack = []

function onKey(event) {
  if (event.key !== 'Escape') return
  const top = stack[stack.length - 1]
  if (!top) return
  // Y se para aquí: con un `input` enfocado dentro de un diálogo, el navegador ya tiene su propio
  // Escape (vaciar el campo), pero quien lo abrió es quien manda.
  event.preventDefault()
  top.run()
}

if (typeof window !== 'undefined') window.addEventListener('keydown', onKey)

export function useEscape(handler, active = true) {
  const held = useRef(handler)
  held.current = handler

  useEffect(() => {
    if (!active) return undefined
    const entry = { run: () => held.current?.() }
    stack.push(entry)
    return () => {
      const at = stack.indexOf(entry)
      if (at >= 0) stack.splice(at, 1)
    }
  }, [active])
}
