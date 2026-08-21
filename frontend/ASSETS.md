# Building artwork

Drop a PNG into `public/sprites/` named after the building's key and it is used
everywhere — map tiles and build cards — with no code change:

| File | Building | Produces | Accent colour |
| --- | --- | --- | --- |
| `public/sprites/solar.png` | Placa solar | ⚡ Energía | `#b39cff` |
| `public/sprites/pozo.png` | Pozo de hielo | 💧 Agua | `#48b0f7` |
| `public/sprites/huerto.png` | Huerto | 🌾 Comida | `#00d9a3` |
| `public/sprites/banco.png` | Banco | 🪙 Monedas | `#fdcb6e` |
| `public/sprites/raso.png` | Soldado raso | ⚔️ Un soldado | `#e17055` |
| `public/sprites/core.png` | Núcleo de la Colonia | — | `#b39cff` |

`raso.png` is a person rather than a building, and that is on purpose: a soldier *is* his
parcel, so his sprite is what stands on the map tile, on the build card and on the battle
board. There is no barracks art any more - a building drawn there would be a lie about what
is on the cell. It still wants the same camera and lighting as the rest.

Anything without a file keeps using the hand-drawn vector in
`src/game/sprites.js`, so a half-finished set still runs. To go back to the
vector for one building, delete its PNG.

## What the file has to be

- **512×512 PNG with a transparent background.** 256 is enough for today (the
  largest a tile ever draws is 110 px, 220 on a 2× screen), 512 leaves room.
- **Square, object centred, with a little margin.** The map insets the image by
  8% of the tile and draws it square; anything touching the edges gets clipped.
- **One object, no scenery.** No ground plane, no sky, no text, no logos, no
  frame or border. A soft contact shadow under the base is welcome — it makes the
  building sit on the tile instead of floating.
- **The same camera and light for all of them.** They are seen side by side on the
  map, so a mismatched angle is more noticeable than mediocre art.

## Prompts, if generating them

Keep this block identical across the set and only swap the subject line. That
shared prefix is what makes the set look like a set:

> Game asset sprite, single object centred on a fully transparent background,
> front three-quarter view from slightly above, consistent soft top-left light,
> flat vector illustration with clean shading and a subtle dark outline, dark
> sci-fi palette, square 512×512, no ground, no text, no border.

Subjects:

- **solar** — a Mars colony solar panel array: one tilted dark blue photovoltaic
  panel on a slim metal mast, violet `#b39cff` rim highlights.
- **pozo** — a Mars ice-extraction wellhead: a stout capped drill head on a low
  platform with pale blue ice shards around its base, cyan `#48b0f7` accents and
  a water droplet motif.
- **huerto** — a Mars hydroponic greenhouse: a glass geodesic dome with green
  seedlings visible inside, mint `#00d9a3` frame.
- **banco** — a small colonial bank: a compact classical facade with four
  columns and a pediment, warm gold `#fdcb6e` stone, a coin motif on the front.
- **raso** — a Mars colony infantry soldier, standing, seen from the front: sealed helmet
  with a dark visor, plain armoured suit, terracotta `#e17055` helmet and chest insignia.
  Full body, no weapon raised.
- **core** — a colony core habitat: a large dome with a lit beacon mast on top,
  violet `#b39cff` frame and a warm yellow beacon.

## Public asset banks

If you would rather source them than generate them, take them all from the
**same** pack for the reason above. [Kenney](https://kenney.nl/assets) (CC0, no
attribution needed) and [OpenGameArt's CC0
collection](https://opengameart.org/content/cc0-public-domain) are the safe
options. Record what came from where in this file if you do — CC0 needs no
attribution, but CC-BY does, and it is easier to note it now than to reconstruct
it later.
