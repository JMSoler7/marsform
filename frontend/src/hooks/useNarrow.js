import { useEffect, useState } from 'react'

/** El ancho a partir del cual la pantalla es «de móvil». El mismo que el `@media` de `index.css`. */
const QUERY = '(max-width: 700px)'

/** Si la pantalla es estrecha. Sigue al navegador si se gira o se redimensiona. */
export function useNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia(QUERY).matches)
  useEffect(() => {
    const media = window.matchMedia(QUERY)
    const update = () => setNarrow(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return narrow
}
