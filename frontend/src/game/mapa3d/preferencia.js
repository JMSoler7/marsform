/**
 * Si el mapa del sector se ve en 3D. De serie, sí; se apaga en Ayuda → Pruebas, por si una máquina no
 * puede con él. Se guarda en este dispositivo: es de la pantalla y no de la partida.
 */
import { useSyncExternalStore } from 'react'

const KEY = 'marsform_mapa2d'
const oyentes = new Set()

let en3d = true
try {
  en3d = localStorage.getItem(KEY) !== '1'
} catch { /* sin almacenamiento, el de serie */ }

export function setMapa3d(on) {
  en3d = !!on
  try {
    if (en3d) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, '1')
  } catch { /* vale para esta sesión */ }
  oyentes.forEach((f) => f())
}

export const useMapa3d = () => useSyncExternalStore((f) => {
  oyentes.add(f)
  return () => oyentes.delete(f)
}, () => en3d)
