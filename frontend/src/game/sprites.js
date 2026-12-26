/**
 * Artwork for the colony's infrastructure.
 *
 * Real images come first: anything dropped into `public/sprites/<key>.png` is used
 * automatically, on the map and in the build cards, with no code change. The
 * hand-drawn SVG below is the fallback for whatever has no image yet, so the game is
 * never left with holes while the art is being produced. See frontend/ASSETS.md for
 * the size and style the images should follow.
 */

const SOLAR = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <ellipse cx="32" cy="56" rx="17" ry="3.5" fill="#000" opacity=".3"/>
  <rect x="30" y="36" width="4" height="19" rx="1.5" fill="#5b6788"/>
  <path d="M6 36 L24 13 L58 13 L40 36 Z" fill="#1d3a6b"/>
  <path d="M24 13 L58 13 L50 23 L16 23 Z" fill="#fff" opacity=".14"/>
  <path d="M15 30 h34 M24 36 L42 13 M32 36 L50 13" stroke="#4a7bc4" stroke-width="1.2" fill="none"/>
  <path d="M6 36 L24 13 L58 13 L40 36 Z" fill="none" stroke="#b39cff" stroke-width="1.8"/>
</svg>`

const ISOTOPE = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <ellipse cx="32" cy="56" rx="17" ry="3.5" fill="#000" opacity=".3"/>
  <path d="M22 46 L17 55 M42 46 L47 55 M32 46 v8" stroke="#39445a" stroke-width="3.5" fill="none"/>
  <rect x="23" y="8" width="18" height="40" rx="8" fill="#5b6788" stroke="#b39cff" stroke-width="1.6"/>
  <rect x="15" y="23" width="34" height="4" rx="1.5" fill="#39445a" stroke="#b39cff" stroke-width="1"/>
  <rect x="12" y="31" width="40" height="4" rx="1.5" fill="#39445a" stroke="#b39cff" stroke-width="1"/>
  <rect x="9" y="39" width="46" height="4" rx="1.5" fill="#39445a" stroke="#b39cff" stroke-width="1"/>
  <circle cx="32" cy="16" r="3.8" fill="#e07a3c" stroke="#1d2534" stroke-width="1.4"/>
</svg>`

const WELL = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <ellipse cx="32" cy="56" rx="19" ry="3.5" fill="#000" opacity=".3"/>
  <path d="M8 52 L15 38 L22 52 Z" fill="#7fb3dd" opacity=".8"/>
  <path d="M42 52 L49 40 L56 52 Z" fill="#7fb3dd" opacity=".55"/>
  <rect x="6" y="48" width="52" height="7" rx="2.5" fill="#1f3a56" stroke="#a8cfe8" stroke-width="1.4"/>
  <rect x="25" y="12" width="14" height="24" rx="3" fill="#3d5f85" stroke="#a8cfe8" stroke-width="1.6"/>
  <rect x="21" y="8" width="22" height="6" rx="2.5" fill="#5b83ab" stroke="#a8cfe8" stroke-width="1.4"/>
  <path d="M32 30 c4.2 6.4 6.6 9.4 6.6 12.4 a6.6 6.6 0 0 1-13.2 0 C25.4 39.4 27.8 36.4 32 30 Z" fill="#48b0f7" stroke="#12324d" stroke-width="1.4"/>
  <path d="M29 40 a3.4 3.4 0 0 0 2 3.8" stroke="#fff" stroke-width="1.5" fill="none" opacity=".9"/>
</svg>`

const GREENHOUSE = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <ellipse cx="32" cy="56" rx="20" ry="3.5" fill="#000" opacity=".3"/>
  <path d="M7 52 a25 25 0 0 1 50 0 Z" fill="#0d3b33"/>
  <path d="M7 52 a25 25 0 0 1 50 0 Z" fill="#fff" opacity=".07"/>
  <path d="M32 27 v25 M18 31 v21 M46 31 v21 M11 42 h42" stroke="#4fd8b0" stroke-width="1" opacity=".55" fill="none"/>
  <path d="M24 52 v-9" stroke="#00d9a3" stroke-width="2"/>
  <path d="M24 45 c-5 0-7-4-7-4 4-1.5 7 1 7 4 Z" fill="#00d9a3"/>
  <path d="M24 48 c5 0 7-4 7-4 -4-1.5-7 1-7 4 Z" fill="#3ff0c0"/>
  <path d="M40 52 v-7" stroke="#00d9a3" stroke-width="2"/>
  <path d="M40 47 c4 0 6-3 6-3 -3.4-1.2-6 .8-6 3 Z" fill="#3ff0c0"/>
  <path d="M7 52 a25 25 0 0 1 50 0" fill="none" stroke="#00d9a3" stroke-width="1.8"/>
  <rect x="5" y="51" width="54" height="4" rx="1.5" fill="#0a2b26" stroke="#00d9a3" stroke-width="1.2"/>
</svg>`

const BANK = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <ellipse cx="32" cy="56" rx="20" ry="3.5" fill="#000" opacity=".3"/>
  <path d="M32 8 L58 23 L6 23 Z" fill="#b98f36"/>
  <path d="M32 8 L58 23 L46 23 Z" fill="#000" opacity=".15"/>
  <rect x="7" y="23" width="50" height="4.5" rx="1" fill="#e0be62"/>
  <rect x="12" y="28" width="6" height="19" fill="#e0be62"/>
  <rect x="23" y="28" width="6" height="19" fill="#e0be62"/>
  <rect x="35" y="28" width="6" height="19" fill="#e0be62"/>
  <rect x="46" y="28" width="6" height="19" fill="#e0be62"/>
  <rect x="12" y="28" width="2" height="19" fill="#fff" opacity=".25"/>
  <rect x="23" y="28" width="2" height="19" fill="#fff" opacity=".25"/>
  <rect x="35" y="28" width="2" height="19" fill="#fff" opacity=".25"/>
  <rect x="46" y="28" width="2" height="19" fill="#fff" opacity=".25"/>
  <rect x="5" y="47" width="54" height="6" rx="1.5" fill="#b98f36"/>
  <circle cx="32" cy="37" r="8.5" fill="#fdcb6e" stroke="#7a5c14" stroke-width="1.6"/>
  <circle cx="32" cy="37" r="4.5" fill="none" stroke="#7a5c14" stroke-width="1.4"/>
</svg>`

const CORE = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <ellipse cx="32" cy="56" rx="20" ry="3.5" fill="#000" opacity=".3"/>
  <circle cx="32" cy="9" r="9" fill="#ffd94a" opacity=".22"/>
  <rect x="30.5" y="9" width="3" height="16" fill="#8f7bd8"/>
  <circle cx="32" cy="9" r="3.6" fill="#ffd94a"/>
  <path d="M9 52 a23 23 0 0 1 46 0 Z" fill="#3a2f66"/>
  <path d="M9 52 a23 23 0 0 1 23-23 v23 Z" fill="#fff" opacity=".07"/>
  <path d="M32 29 v23 M20 34 v18 M44 34 v18 M12 43 h40" stroke="#b39cff" stroke-width="1" opacity=".5" fill="none"/>
  <path d="M9 52 a23 23 0 0 1 46 0" fill="none" stroke="#b39cff" stroke-width="1.8"/>
  <rect x="7" y="51" width="50" height="4" rx="1.5" fill="#2a2050" stroke="#b39cff" stroke-width="1.2"/>
</svg>`

// What stands on a soldier's parcel is the soldier. There is no barracks art any more,
// deliberately: a building drawn on that tile would be a lie about what is there, and the
// player has to read a map of characters, not of fortifications.
const SOLDIER = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <ellipse cx="32" cy="58" rx="14" ry="2.8" fill="#000" opacity=".3"/>
  <rect x="24" y="45" width="7" height="13" rx="2.6" fill="#39445a"/>
  <rect x="33" y="45" width="7" height="13" rx="2.6" fill="#39445a"/>
  <rect x="13" y="32" width="7" height="15" rx="3.4" fill="#465667"/>
  <rect x="44" y="32" width="7" height="15" rx="3.4" fill="#465667"/>
  <path d="M20 32 q12-4 24 0 l1.5 15 q-13.5 3.5-27 0 Z" fill="#5a6b7d"/>
  <path d="M20 32 q6-2 12-2.4 v18.4 q-7-.3-13.5-1.4 Z" fill="#fff" opacity=".06"/>
  <path d="M32 35 l3.2 5.5 -3.2 5.5 -3.2-5.5 Z" fill="#e17055"/>
  <circle cx="32" cy="20" r="10.5" fill="#1d2534"/>
  <path d="M21.5 20 a10.5 10.5 0 0 1 21 0 v1.5 h-21 Z" fill="#e17055"/>
  <rect x="22.5" y="19.5" width="19" height="6.5" rx="2.6" fill="#0f1520"/>
  <rect x="25" y="21.5" width="7.5" height="2" rx="1" fill="#8fb8d8" opacity=".75"/>
  <circle cx="32" cy="20" r="10.5" fill="none" stroke="#ffb8a3" stroke-width="1.2" opacity=".6"/>
</svg>`

// Keyed by blueprint key, and 'raso' is both the building and the soldier type - which is
// the point: one key, one sprite, whether it is being drawn on a map tile, on a build card
// or on a battle board.
// El pozo y el huerto ya no existen —se fueron con el agua y la comida— así que sus siluetas ya
// no se mapean a ninguna clave. Los dibujos se quedan aquí abajo sin usar a propósito: son las dos
// únicas piezas de arte vectorial del juego y el día que haga falta un edificio de agua vuelven.
export const SPRITES = {
  solar: SOLAR,
  pila: ISOTOPE,
  banco: BANK,
  raso: SOLDIER,
  core: CORE,
}

const dataUris = {}
const images = {}

/** Where a real image for this building would live, if there is one. */
export function rasterUri(name) {
  return `${import.meta.env.BASE_URL}sprites/${name}.png`
}

/** The built-in vector fallback, inlined so it needs no request. */
export function spriteUri(name) {
  if (!SPRITES[name]) return null
  if (!dataUris[name]) {
    dataUris[name] = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(SPRITES[name].trim())}`
  }
  return dataUris[name]
}

/** The decoded bitmap for canvas drawing, or null until it has loaded. */
export function spriteImage(name) {
  const image = images[name]
  return image && image.complete && image.naturalWidth > 0 ? image : null
}

/** Try the real image, and quietly fall back to the vector when there is none. */
function load(name) {
  return new Promise((resolve) => {
    const raster = new Image()
    raster.onload = () => {
      images[name] = raster
      resolve()
    }
    raster.onerror = () => {
      const vector = new Image()
      vector.onload = vector.onerror = resolve
      vector.src = spriteUri(name)
      images[name] = vector
    }
    raster.src = rasterUri(name)
  })
}

/**
 * Decode everything up front and resolve once it is all usable, so the map repaints
 * rather than showing a hole on the first frame.
 */
export const spritesReady = Promise.all(Object.keys(SPRITES).map(load))
