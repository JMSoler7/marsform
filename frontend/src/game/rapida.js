/**
 * La conquista rápida, para probar: con ella encendida, conquistar una celda o despejar un nido se
 * da por ganado sin jugar. Se enciende en el menú y se guarda en este dispositivo.
 */
import { useSyncExternalStore } from 'react'

const KEY = 'marsform_rapida'
const oyentes = new Set()

let rapida = false
try {
  rapida = localStorage.getItem(KEY) === '1'
} catch { /* sin almacenamiento, apagada */ }

export const esRapida = () => rapida

export function setRapida(on) {
  rapida = !!on
  try {
    if (rapida) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch { /* vale para esta sesión */ }
  oyentes.forEach((f) => f())
}

export const useRapida = () => useSyncExternalStore((f) => {
  oyentes.add(f)
  return () => oyentes.delete(f)
}, esRapida)
