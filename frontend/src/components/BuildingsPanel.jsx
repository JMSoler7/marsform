import BuildingCard from './BuildingCard'

/**
 * El catálogo de construcción: sólo fichas.
 *
 * Sin párrafo de instrucciones. Lo que había explicaba el arrastre, y eso lo enseña mejor el
 * propio mapa - al abrir esta pestaña las parcelas donde cabe algo salen marcadas con la
 * rejilla de agrimensor - más el tooltip de cada ficha para quien lo busque.
 */
export default function BuildingsPanel({
  blueprints, wallet, headroom, target, busy, crewsFree, onBuild,
}) {
  if (blueprints.length === 0) return <p className="note">Cargando…</p>

  return (
    <div className="grid-2">
      {blueprints.map((blueprint) => (
        <BuildingCard
          key={blueprint.key}
          blueprint={blueprint}
          wallet={wallet}
          headroom={headroom}
          target={target}
          busy={busy}
          crewsFree={crewsFree}
          onBuild={onBuild}
        />
      ))}
    </div>
  )
}
