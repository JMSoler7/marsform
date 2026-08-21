import { useEffect, useState } from 'react'
import { rasterUri, spriteUri } from '../game/sprites'

/**
 * A building asset at a given pixel size. Prefers the real image in public/sprites/
 * and falls back to the built-in vector, then to the emoji, so a missing file only
 * costs fidelity and never leaves a gap.
 */
export default function Sprite({ name, size = 32, fallback = '🏗️', style }) {
  const [src, setSrc] = useState(() => rasterUri(name))

  // A different building means starting over from its own image.
  useEffect(() => setSrc(rasterUri(name)), [name])

  if (!src) {
    return <span style={{ fontSize: size * 0.8, lineHeight: 1, ...style }}>{fallback}</span>
  }

  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      draggable={false}
      onError={() => setSrc(spriteUri(name))}
      style={{ display: 'block', objectFit: 'contain', ...style }}
    />
  )
}
