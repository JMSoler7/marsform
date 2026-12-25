import BuildingCard from './BuildingCard'
import { GROUP_NOTE, inGroup } from '../game/catalogue'

/**
 * El catálogo de construcción: **una sección a la vez**, y sólo fichas.
 *
 * Sin párrafo de instrucciones. Lo que había explicaba el arrastre, y eso lo enseña mejor el propio
 * mapa: al pasar una ficha por encima de una casilla, **se ilumina en verde si cabe y en rojo si
 * no**. Más el tooltip de cada ficha para quien lo busque.
 *
 * La única línea de texto que queda es qué contesta esta sección (ver `catalogue.GROUP_NOTE`), y
 * dura lo que se tarda en leerla una vez.
 *
 * Aquí decía que al abrir la pestaña las parcelas donde cabe algo salían marcadas con una rejilla de
 * agrimensor. Se ha ido: con doscientas celdas, media pantalla se llenaba de elipses para decir lo
 * que ya se sabe. La respuesta se da **sobre la casilla que señalas**, que es donde se pregunta.
 */
export default function BuildingsPanel({
  blueprints, group, wallet, headroom, target, busy, crewsFree, armed, goals, pointed,
  onBuild, onArm, onBlocked,
}) {
  if (blueprints.length === 0) return <p className="note">Cargando…</p>

  const cards = inGroup(blueprints, group)

  return (
    <>
      <p className="note cat-note">{GROUP_NOTE[group]}</p>
      {cards.length === 0 ? (
        // Pasa de verdad: la sección de piezas está vacía hasta que se desentierra el primer chasis,
        // porque el catálogo solo trae lo que ya se sabe construir. Ver `views.list_blueprints`.
        <p className="note">
          Nada todavía. Lo que va aquí se desentierra por el mapa: busca las máquinas enterradas.
        </p>
      ) : (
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
              onBlocked={onBlocked}
            />
          ))}
        </div>
      )}
    </>
  )
}
