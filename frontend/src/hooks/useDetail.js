import { useEffect, useSyncExternalStore } from 'react'
import { useEscape } from './useEscape'

/**
 * **Un solo detalle abierto** entre los paneles del HUD (la barra de arriba, el planeta y la gente):
 * abrir uno cierra el anterior, y Escape cierra el que haya.
 */
let current = null
const listeners = new Set()

function show(next) {
  current = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const read = () => current

/** Cierra el detalle que esté abierto, sea de quien sea. */
export function closeDetail() {
  if (current) show(null)
}

/**
 * El detalle de un panel. `owner` es el nombre del panel; `open`, la clave de lo que tiene abierto o
 * `null`; `toggle(key)` lo abre o lo cierra; `other` dice si el abierto es de otro panel.
 */
export function useDetail(owner) {
  const detail = useSyncExternalStore(subscribe, read, read)
  const open = detail?.owner === owner ? detail.key : null
  const toggle = (key) => show(open === key ? null : { owner, key })

  useEscape(closeDetail, open != null)
  // Un panel que se desmonta se lleva el suyo: al volver sale cerrado.
  useEffect(() => () => {
    if (current?.owner === owner) show(null)
  }, [owner])

  return { open, toggle, other: detail != null && open == null }
}
