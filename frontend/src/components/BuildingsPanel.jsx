import { useEffect, useRef, useState } from 'react'
import BuildingCard from './BuildingCard'
import Glyph from './Glyph'
import { buildState, byFamily, defaultFamily, hasBuildable } from '../game/catalogue'
import { FAMILIES } from '../game/families'

/**
 * El catálogo de construcción: una pestaña por familia y, en cada una, sólo sus fichas.
 *
 * La pestaña es el icono y el color de la familia, sin palabras (diseño §17.4), y sale apagada si
 * ahora no hay en ella nada que levantar. La que está a la vista no se mueve sola mientras se juega:
 * solo cambia al señalar una ficha (`pointed`), cuando el tutorial pide una (`coached`) o, si en ella
 * no hay nada que levantar, al abrir el catálogo o elegir un solar.
 */
export default function BuildingsPanel({
  blueprints, wallet, headroom, target, busy, crewsFree, armed, goals, pointed, onBuild, onArm,
  coached, collapsed, loaded, reservas, onShowSources,
}) {
  // Mientras hay una ficha señalada, el orden se queda como estaba al señalarla: si cambiara (entra
  // dinero, acaba una obra), la ficha se iría de la vista.
  const held = useRef(null)
  const [view, setView] = useState({ familia: null, door: null, pointedAt: null, coached: null })

  if (blueprints.length === 0) return <p className="note">Cargando…</p>

  const colony = { wallet, headroom, crewsFree, goals }
  let groups = byFamily(blueprints, colony, [pointed?.key, coached])

  // Por dónde se ha entrado: el catálogo cerrado, abierto o abierto sobre un solar.
  const door = collapsed ? 'closed' : target ? `${target.x},${target.y}` : 'open'
  const familyOf = (key) => blueprints.find((blueprint) => blueprint.key === key)?.familia
  let { familia } = view
  const entered = door !== view.door && door !== 'closed' && (!!target || view.door === 'closed')
  if (entered && groups.some((group) => hasBuildable(group, colony))
    && !hasBuildable(groups.find((group) => group.familia === familia), colony)) {
    familia = null
  }
  if (pointed && pointed.at !== view.pointedAt) familia = familyOf(pointed.key) ?? familia
  if (coached && coached !== view.coached) familia = familyOf(coached) ?? familia
  if (!groups.some((group) => group.familia === familia)) familia = defaultFamily(groups, colony)

  // Sin la colonia cargada no se sabe qué se puede pagar: no se fija nada todavía.
  const next = {
    familia, door, pointedAt: pointed?.at ?? null, coached: coached ?? null,
  }
  if (loaded && Object.keys(next).some((key) => next[key] !== view[key])) setView(next)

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

  const shown = groups.find((group) => group.familia === familia)
  if (!shown) return null

  return (
    <>
      <div className="family-tabs" role="tablist">
        {groups.map((group) => {
          const family = FAMILIES[group.familia]
          const active = group === shown
          return (
            <button
              key={group.familia}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={family.name}
              title={family.name}
              data-familia={group.familia}
              className={`family-tab${active ? ' is-active' : ''}`
                + `${hasBuildable(group, colony) ? '' : ' is-idle'}`}
              style={{ color: family.color }}
              onClick={() => setView({ ...next, familia: group.familia })}
            >
              <Glyph name={family.glyph} size={17} />
            </button>
          )
        })}
      </div>
      <div
        role="tabpanel"
        aria-label={FAMILIES[familia].name}
        className={`grid-2 family-grid${shown.cards.length > 6 ? ' is-long' : ''}`}
      >
        {shown.cards.map((blueprint) => (
          <BuildingCard
            key={blueprint.key}
            blueprint={blueprint}
            goals={goals}
            wallet={wallet}
            reservas={reservas}
            onShowSources={onShowSources}
            blueprints={blueprints}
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
    </>
  )
}

/**
 * **La bandeja del escritorio**: sin pestañas. En una fila, lo que se puede levantar ahora, ordenado
 * por familia; lo demás, tras un botón con candado y número, que lo despliega encima. La fila de las
 * bloqueadas se abre sola si se señala una o el tutorial la pide.
 */
export function BuildingsTray({
  blueprints, wallet, headroom, target, busy, crewsFree, armed, goals, pointed, onBuild, onArm,
  coached, loaded, reservas, onShowSources, error,
}) {
  const [unfolded, setUnfolded] = useState(false)
  // La ficha con el detalle abierto: solo una, que flota sobre las demás.
  const [detail, setDetail] = useState(null)

  const colony = { wallet, headroom, crewsFree, goals }
  const cards = byFamily(blueprints, colony, [pointed?.key, coached]).flatMap((group) => group.cards)
  // La que está en la mano no se esconde aunque ya no llegue: hay que ver cuál es.
  const open = (card) => card.key === armed || buildState(card, colony).can
  const ready = cards.filter(open)
  const locked = cards.filter((card) => !open(card))

  const isLocked = (key) => locked.some((card) => card.key === key)
  const askedPoint = loaded && isLocked(pointed?.key) ? pointed.at : null
  const askedCoach = loaded && isLocked(coached) ? coached : null
  useEffect(() => {
    if (askedPoint || askedCoach) setUnfolded(true)
  }, [askedPoint, askedCoach])

  const card = (blueprint) => (
    <BuildingCard
      key={blueprint.key}
      mini
      blueprint={blueprint}
      goals={goals}
      wallet={wallet}
      reservas={reservas}
      onShowSources={onShowSources}
      blueprints={blueprints}
      headroom={headroom}
      target={target}
      busy={busy}
      armed={armed === blueprint.key}
      crewsFree={crewsFree}
      pointedAt={pointed?.key === blueprint.key ? pointed.at : null}
      detail={detail === blueprint.key}
      onDetail={(show) => setDetail(show ? blueprint.key : null)}
      onBuild={onBuild}
      onArm={onArm}
    />
  )

  return (
    <div className="bandeja">
      {error && <p className="console-error">{error}</p>}
      <div className="plate bandeja-caja" role="group" aria-label="Construir">
        {blueprints.length === 0 && <p className="note">Cargando…</p>}
        {unfolded && locked.length > 0 && (
          <div className="bandeja-fila is-bloqueadas">{locked.map(card)}</div>
        )}
        <div className="bandeja-fila">
          {ready.map(card)}
          {locked.length > 0 && (
            <button
              type="button"
              className={`bandeja-candado${unfolded ? ' is-on' : ''}`}
              aria-expanded={unfolded}
              aria-label={`Bloqueadas: ${locked.length}`}
              title="Bloqueadas"
              onClick={() => { setUnfolded((was) => !was); setDetail(null) }}
            >
              <Glyph name="lock" size={20} />
              <b>{locked.length}</b>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
