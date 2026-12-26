import { useRef } from 'react'
import BuildingCard from './BuildingCard'
import Glyph from './Glyph'
import { byFamily } from '../game/catalogue'
import { FAMILIES } from '../game/families'

/**
 * El catálogo de construcción: todo en una lista, agrupado por familia, y sólo fichas.
 *
 * La cabecera de cada familia es su icono y su color, sin palabras (diseño §17.4).
 */
export default function BuildingsPanel({
  blueprints, wallet, headroom, target, busy, crewsFree, armed, goals, pointed, onBuild, onArm,
}) {
  // Mientras hay una ficha señalada, el orden se queda como estaba al señalarla: si cambiara (entra
  // dinero, acaba una obra), la ficha se iría de la vista.
  const held = useRef(null)

  if (blueprints.length === 0) return <p className="note">Cargando…</p>

  let groups = byFamily(blueprints, { wallet, headroom, crewsFree, goals })
  if (!pointed) {
    held.current = null
  } else {
    if (held.current?.at !== pointed.at) {
      held.current = {
        at: pointed.at, keys: groups.flatMap((group) => group.cards.map((card) => card.key)),
      }
    }
    const { keys } = held.current
    groups = groups.map((group) => ({
      ...group, cards: [...group.cards].sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key)),
    }))
  }

  return groups.map(({ familia, cards }) => {
    const family = FAMILIES[familia]
    return (
      <section key={familia} className="family" aria-label={family.name}>
        <div className="family-head" style={{ color: family.color }} title={family.name}>
          <Glyph name={family.glyph} size={15} />
        </div>
        <div className="grid-2">
          {cards.map((blueprint) => (
            <BuildingCard
              key={blueprint.key}
              blueprint={blueprint}
              goals={goals}
              wallet={wallet}
              headroom={headroom}
              target={target}
              busy={busy}
              armed={armed === blueprint.key}
              crewsFree={crewsFree}
              pointedAt={pointed?.key === blueprint.key ? pointed.at : null}
              onBuild={onBuild}
              onArm={onArm}
            />
          ))}
        </div>
      </section>
    )
  })
}
