import { useEffect, useState } from 'react'

/**
 * El móvil en horizontal: poca altura y dedo. Tiene su propia maquetación, con un carril a la
 * derecha. La misma consulta que el `@media` de `index.css`.
 */
const APAISADO = '(orientation: landscape) and (max-height: 540px) and (pointer: coarse)'

/**
 * El ancho a partir del cual la pantalla es «de móvil en vertical». Un teléfono pequeño girado
 * también es estrecho, pero es apaisado. Las mismas consultas que en `index.css`.
 */
const ESTRECHO = '(max-width: 700px) and (orientation: portrait), '
  + '(max-width: 700px) and (min-height: 541px), (max-width: 700px) and (pointer: fine)'

/** Si la consulta se cumple. Sigue al navegador si se gira o se redimensiona. */
function useMedia(query) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const update = () => setMatches(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [query])
  return matches
}

/** Si la pantalla es estrecha. */
export function useNarrow() {
  return useMedia(ESTRECHO)
}

/** Si es un móvil en horizontal. */
export function useApaisado() {
  return useMedia(APAISADO)
}
