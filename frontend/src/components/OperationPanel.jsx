import { useState } from 'react'
import AutomatonArt from './AutomatonArt'
import CrewButtons, { Dots, clockText } from './Fleet'
import Glyph from './Glyph'
import RoleBadge from './RoleBadge'
import { formatLeft } from '../game/clock'
import { convoy } from '../game/convoy'
import {
  leftWith, liveLeft, livePhase, liveProgress, onSite, phaseTimes, slotsFree, tradeChassis,
  tradeName, withOne,
} from '../game/operations'

/**
 * **Una obra por espera que ya estaba abierta.** La conquista se juega (`docs/diseno.md` §18) y ya
 * no se abren obras nuevas; esto queda para que las partidas antiguas puedan terminar o abandonar
 * las suyas.
 *
 * El progreso no se lee, se ve: `PhasePlan`, con un candado donde la celda pide una máquina concreta
 * y un aviso donde cae un contratiempo.
 */
export default function OperationPanel({
  selected, operation, player, config, busy,
  onAssign, onCrew, onAbandon,
  // Para que «Falta …» lleve a donde está enterrada la máquina. Ver `buriedCell`.
  colony, soldierTypes, onShowSoldier,
}) {
  const machines = player?.soldiers ?? []
  // Los oficios que la colonia sabe hacer, que es lo que decide si un candado es un recado o una
  // pared. Un requisito de un chasis que no has encontrado todavía no es lo mismo que uno que
  // tienes en casa sin mandar, y el panel tiene que distinguirlos.
  const owned = new Set(machines.map((soldier) => soldier.role))
  // A dónde lleva un aviso de oficios que faltan, o `null` si no lleva a ningún sitio.
  const goTo = (roles) => {
    const cell = buriedCell(
      roles.filter((role) => !owned.has(role)), { config, player, colony, soldierTypes },
    )
    return cell && onShowSoldier ? () => onShowSoldier(cell.x, cell.y) : null
  }

  const done = liveProgress(operation)
  const total = Number(operation.total ?? 0)
  const phase = livePhase(operation)
  const left = liveLeft(operation)
  const here = new Set((operation.machines ?? []).map((machine) => machine.role))
  // Los roles que le faltan a la fase de ahora, siempre como lista.
  const stuck = operation.blocked ?? []
  /*
    * Los oficios que esta celda **todavía** pide: es el filtro de la brigada.
    *
    * Las fases cumplidas no cuentan. Al acabar el enfriado, la Nevera vuelve a casa sola
    * (`Operation.release_done`) y su fila se quedaba en la lista con el `+` vivo — invitando a
    * mandarla otra vez a hacer algo que ya está hecho, donde rendiría cero. Una fase cumplida no
    * pide nada, así que su oficio desaparece de la brigada igual que su candado se apaga en el plan.
    */
  const asked = new Set((operation.phases ?? [])
    .filter((phase) => liveProgress(operation) < Number(phase.to ?? 0))
    .flatMap((phase) => phase.needs ?? []))
  /*
   * **Y en qué fase trabaja cada oficio**, con su número: es lo que deja casar la brigada con el
   * plan de arriba sin leer nada. Las dos listas en el mismo orden y con el mismo número delante —
   * la chapa del oficio ya era la misma— así que «¿este autómata para qué fase es?» se contesta
   * emparejando dos filas a la misma altura.
   *
   * El número es el de la fase en el plan (1..N), no la posición en la lista corta: si el enfriado
   * ya está hecho y su fila se ha ido, el Trípode sigue siendo el de la fase 3 y el plan sigue
   * enseñándola como la 3.
   */
  const trades = new Map()
  ;(operation.phases ?? []).forEach((phase, index) => {
    (phase.needs ?? []).forEach((role) => {
      if (!trades.has(role)) trades.set(role, { step: index + 1, name: phase.name })
    })
  })
  // Y si la obra **todavía no tiene brigada**, no está parada: está sin empezar. Ver el bloque de
  // los avisos.
  const empty = (operation.machines ?? []).length === 0

  return (
    <>
      <div className="card">
        <div className="card-head">
          <div className="card-frame" style={{ borderColor: '#D9A94A66' }}>
            <Glyph name="build" size={22} />
          </div>
          <div style={{ minWidth: 0 }}>
            <p className="card-title">
              {phase ? phase.name : 'Obra'}
              {/*
                Si la celda es de un barrido, se dice: lo que el jugador tiene delante no es una obra
                de una celda, es **una de las N** de un área que se está trabajando entera. Sin esto,
                la brigada de este panel parece toda la brigada del barrido.
              */}
              {operation.batch && (
                <span className="card-tag">
                  barrido · {sweepSize(player, operation.batch)} celdas
                </span>
              )}
            </p>
            <p className="card-sub" style={{ color: '#D9A94A' }}>
              {/* «Parada» es una obra que tenía brigada y no avanza. Una que todavía no la ha
                  tenido está **sin empezar**, que no es lo mismo ni para el jugador ni para lo que
                  hay que hacer a continuación. */}
              {operation.waiting
                ? 'hecha · esperando a que la ciudad llegue'
                : left == null
                  ? (empty ? 'sin empezar' : 'parada')
                  : `queda ${formatLeft(left)}`}
            </p>
          </div>
        </div>

        <Progress
          key={`${operation.x},${operation.y}`}
          operation={operation} config={config} owned={owned} here={here}
          done={done} total={total} now={phase?.key}
        />
      </div>

      <Brigade
        operation={operation} busy={busy} config={config}
        operations={player?.operations ?? []}
        onAssign={(target, soldier, options) => onAssign?.(soldier, options)}
        // El número de fase solo casa con algo si hay plan que enseñar.
        trades={(operation.phases ?? []).length > 1 ? trades : null} onCrew={onCrew}
        // **Solo las que tienen fase donde pelear en esta celda.** Una máquina fuera de su fase
        // rinde cero (ver `operations.machine_yield`), así que listar las seis de la colonia en
        // cualquier obra era ofrecer cinco jugadas que no hacen nada. La lista corta **es** la
        // explicación: lo que sale aquí es lo que esta celda pide.
        machines={machines
          .filter((soldier) => asked.has(soldier.role))
          .sort((a, b) => (trades.get(a.role)?.step ?? 99) - (trades.get(b.role)?.step ?? 99))}
      />

      {/*
        **El aviso va debajo de la brigada, y es por el ratón.** Arriba, al desaparecer con la primera
        máquina mandada, la brigada subía y el `+` se iba de debajo del cursor. Abajo, lo que cambia al
        asignar queda **después** de los botones.

        Es uno como máximo, y `blocked` es una **lista**: vacía también es `true` en JavaScript. El del
        contratiempo calla mientras la obra está parada, que los dos hablan de la misma máquina.

        Sin máquinas dentro va en ámbar —te toca a ti—; en rojo, solo si la obra tiene brigada y aun
        así no avanza o hay un contratiempo sin cubrir.
      */}
      {stuck.length > 0 ? (
        <Lacking
          roles={stuck} onGo={goTo(stuck)} soft={empty} style={{ margin: '10px 0 0' }}
        />
      ) : operation.setback && !operation.setback.covered && (
        <Lacking
          roles={[operation.setback.needs]} onGo={goTo([operation.setback.needs])}
          style={{ margin: '10px 0 0' }}
          title={`${operation.setback.name}. ${operation.setback.note}`}
        />
      )}

      <button
        type="button"
        className="btn btn-block"
        disabled={busy}
        onClick={() => onAbandon?.(selected)}
        title="El trabajo hecho se queda en la celda, y desde ahí se cura poco a poco"
      >
        Abandonar
      </button>
    </>
  )
}

/**
 * El aviso «Falta …». Si alguno de esos chasis no lo tiene la colonia, es un botón que lleva el mapa
 * a donde está enterrado; si solo están ocupados, es texto.
 */
function Lacking({ roles, onGo, soft = false, style, title }) {
  const className = `alarm${soft ? ' is-soft' : ''}`
  const text = <strong>Falta {listOf(roles.map(tradeChassis))}</strong>
  if (!onGo) return <p className={className} style={style} title={title}>{text}</p>
  return (
    <button
      type="button" className={`${className} is-link`} style={style} title={title} onClick={onGo}
    >
      {text}
      <span aria-hidden="true">›</span>
    </button>
  )
}

/** La celda de la máquina enterrada más cercana que sepa alguno de estos oficios, o `null`. */
function buriedCell(roles, { config, player, colony, soldierTypes }) {
  if (roles.length === 0) return null
  const keys = new Set((soldierTypes ?? [])
    .filter((type) => roles.includes(type.role))
    .map((type) => type.key))
  // `convoy` ya viene de lo más cerca a lo más lejos.
  return convoy({ config, player, parcels: colony, origin: config?.origin })
    .find((one) => keys.has(one.key)) ?? null
}

/**
 * Cuánto lleva la obra: una barra, o el plan de fases si tiene más de una. Lo perdido en
 * contratiempos solo sale al tocarla.
 */
function Progress({ operation, config, owned, here, done, total, now }) {
  const [open, setOpen] = useState(false)
  const lost = Number(operation.lost ?? 0)
  const toggle = lost > 0 ? () => setOpen((was) => !was) : undefined
  const several = (operation.phases ?? []).length > 1

  return (
    <>
      {several ? (
        <div onClick={toggle}>
          <PhasePlan
            phases={operation.phases} setbacks={operation.setbacks} owned={owned} here={here}
            done={done} total={total} now={now} times={phaseTimes(operation, config)}
          />
        </div>
      ) : (
        <button
          type="button"
          className="work-bar"
          aria-label="Avance de la obra"
          aria-expanded={lost > 0 ? open : undefined}
          onClick={toggle}
        >
          <span className="phase-bar">
            <span
              className="phase-bar-fill"
              style={{ width: `${total > 0 ? Math.min(100, (done / total) * 100) : 0}%` }}
            />
          </span>
        </button>
      )}
      {open && lost > 0 && total > 0 && (
        <p className="card-sub">
          Perdido: {Math.max(0.01, lost / total).toLocaleString('es-ES', {
            style: 'percent', maximumFractionDigits: 0,
          })}
        </p>
      )}
    </>
  )
}

/**
 * **El plan de una obra en marcha.**
 *
 * Una fila por fase, y cada fila dice cuatro cosas sin una frase:
 *
 * 1. **El oficio**, con la misma chapa que el mapa le pone a cada taller. Es la máquina que rinde
 *    el doble ahí, así que la columna de chapas *es* la composición que la celda quiere.
 * 2. **Cuánto pesa la fase**, en el ancho de su barra. La limpieza es casi la mitad de la obra y
 *    eso se ve antes de leer ningún número.
 * 3. **Lo que la celda exige**, con un candado. Rojo si no tienes ese chasis, ámbar si lo tienes y
 *    no está aquí, verde si está: los tres estados que hay, y cada uno lleva a algo distinto.
 * 4. **Dónde cae un contratiempo**, con un aviso en su fase: el oficio que lo cubre, salvo que el
 *    candado ya lo diga; entonces, su nombre. Apagado cuando ya ha pasado.
 */
function PhasePlan({ phases, setbacks, owned, here, done, total, now, times }) {
  const rows = phases ?? []
  if (rows.length === 0) return null
  const clocks = new Map((times ?? []).map((entry) => [entry.key, entry]))
  // La fase más gorda manda el ancho: es la referencia contra la que se leen las otras tres.
  const widest = Math.max(...rows.map((phase) => (
    Number(phase.to ?? 0) - Number(phase.from ?? 0) || Number(phase.share ?? 0) * total
  )), 1)
  return (
    <div className="phase-plan">
      {rows.map((phase, index) => {
        // **Los requisitos son una lista**: una fase forzada por un rasgo podría pedir dos cosas.
        const locks = [].concat(phase.needs ?? [])
        const from = Number(phase.from ?? 0)
        const to = Number(phase.to ?? 0)
        const span = Math.max(0, to - from) || Number(phase.share ?? 0) * total
        const filled = span > 0 ? Math.max(0, Math.min(span, done - from)) : 0
        const mine = (setbacks ?? []).filter((setback) => setback.phase === phase.key)
        const weight = widest > 0 ? span / widest : 1
        return (
          <div className={`phase-line${phase.key === now ? ' is-now' : ''}`} key={phase.key}>
            <span className="phase-step">{index + 1}</span>
            <RoleBadge role={phase.role} size={20} />
            <span className="phase-body">
              <span className="phase-head">
                <span className="phase-name" title={phase.note || undefined}>{phase.name}</span>
                {locks.map((role) => (
                  <Lock
                    key={role}
                    role={role}
                    owned={owned}
                    here={here}
                    settled={to > 0 && done >= to}
                  />
                ))}
                {mine.map((setback) => (
                  <span
                    key={setback.key}
                    className={`phase-pip${setback.done ? ' is-done' : ''}`}
                    title={`${setback.name}: ${setback.note} Lo cubre: ${tradeName(setback.needs)}.`}
                  >
                    <Glyph name="warn" size={9} />
                    {/* Si el candado ya dice ese oficio, repetirlo parece un error. */}
                    {locks.includes(setback.needs) ? setback.name : tradeName(setback.needs)}
                  </span>
                ))}
                <PhaseClock entry={clocks.get(phase.key)} role={phase.role} />
              </span>
              {/*
                **El ancho de la barra es el peso de la fase**, escalado a la mayor: así se ve que la
                limpieza es casi la mitad del trabajo y que la prospección se pasa en un rato.
              */}
              <span className="phase-bar" style={{ width: `${Math.round(weight * 100)}%` }}>
                <span
                  className="phase-bar-fill"
                  style={{ width: `${span > 0 ? (filled / span) * 100 : 0}%` }}
                />
              </span>
            </span>
          </div>
        )
      })}
    </div>
  )
}

/**
 * **El reloj de una fase**: lo que le queda con la brigada que hay puesta.
 *
 * Tres estados y tres respuestas distintas, que es lo que justifica que sea una chapa y no una
 * cifra: un tiempo (espera o manda más), un visto (esa fase ya no es asunto tuyo) y un guion ámbar
 * (**sin máquina de ese oficio**: esta fase no va a empezar nunca por sí sola). El tercero es el que
 * hacía falta y no existía — una obra puede estar avanzando la fase 1 y tener la 3 sin nadie, y el
 * único reloj que había decía «queda un rato» sin decir que ese rato es infinito.
 */
function PhaseClock({ entry, role }) {
  if (!entry) return null
  if (entry.done) {
    return (
      <span className="phase-clock is-done" title="Fase cumplida">
        <Glyph name="check" size={9} />
      </span>
    )
  }
  if (entry.seconds == null) {
    return (
      <span
        className="phase-clock is-stuck"
        title={`Sin ${tradeName(role)} en esta obra: esta fase no avanzará`}
      >
        —
      </span>
    )
  }
  return (
    <span className="phase-clock" title="Lo que le queda a esta fase con lo que hay puesto">
      {formatLeft(entry.seconds)}
    </span>
  )
}

/** Cuántas celdas tiene el barrido de esta obra. Ver `views.sweep_operations`. */
function sweepSize(player, batch) {
  return (player?.operations ?? []).filter((operation) => operation.batch === batch).length
}

/**
 * El candado de una fase: qué pide, y en qué estado estás respecto a eso.
 *
 * Tres colores y ninguna frase, porque las tres respuestas llevan a tres acciones distintas:
 * buscar el chasis por el mapa, mandarlo a esta obra, o nada.
 */
function Lock({ role, owned, here, settled = false }) {
  /*
   * **Una fase cumplida no pide nada.**
   *
   * Al acabar su fase, la máquina que la hizo **vuelve a casa sola** (`Operation.release_done`),
   * así que su candado pasaba de verde a ámbar — «la tienes, pero no está aquí» — y eso se lee como
   * un problema justo cuando lo que ha pasado es lo contrario: esa fase ya está hecha. Cumplida, el
   * candado se apaga y dice lo único que queda por decir de ella.
   */
  const state = settled ? 'settled'
    : here.has(role) ? 'ok' : owned.has(role) ? 'away' : 'missing'
  const label = {
    settled: `${tradeChassis(role)}: su fase ya está hecha, y volvió a casa`,
    ok: `${tradeChassis(role)}: está en la obra`,
    away: `${tradeChassis(role)}: lo tienes, pero no está aquí. Sin él esta fase no avanza`,
    missing: `Pide un ${tradeChassis(role)} y no lo tienes: está enterrado por el mapa`,
  }[state]
  return (
    <span className={`phase-lock is-${state}`} title={label}>
      {/* `stop` y no `warn`: un requisito **para** la fase, no avisa de nada. El aviso es el
          contratiempo, y con el mismo icono los dos se confundían — sobre todo cuando piden el
          mismo oficio, que pasa. */}
      <Glyph
        name={state === 'settled' ? 'chevron' : state === 'ok' ? 'target' : 'stop'}
        size={9}
      />
      {tradeName(role)}
    </span>
  )
}

/** «A», «A y B», «A, B y C». Una lista de tres con dos «y» se lee como un tartamudeo. */
function listOf(names) {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

/**
 * La brigada: quién está en el sitio. Cada botón lleva lo que le quedará a la obra al pulsarlo.
 */
function Brigade({ operation, operations, machines, config, busy, trades, onAssign, onCrew }) {
  // Sin ninguna máquina de las que pide la celda, basta con el aviso de debajo.
  if (machines.length === 0) return null
  // La primera máquina con plaza libre: es la que el tutorial señala, porque es la que hay que
  // mandar. Si no queda ninguna libre, no señala nada y su paso ya habrá pasado.
  const first = machines.find((soldier) => slotsFree(soldier) > 0)
  // Lo que «todo» mandaría: las libres de los oficios que esta obra todavía pide.
  const free = machines.reduce((sum, soldier) => sum + slotsFree(soldier), 0)
  const all = machines.reduce((list, soldier) => {
    let next = list
    for (let i = 0; i < slotsFree(soldier); i += 1) next = withOne({ machines: next }, soldier)
    return next
  }, operation.machines ?? [])
  return (
    <div className="card">
      <div className="brigade-head">
        {/*
          **Ir con todo.** Abrir una obra manda una máquina de cada oficio —lo justo para que no
          nazca muerta— y ésta es la otra decisión, la de después: toda la brigada aquí.
        */}
        <button
          type="button"
          className={`btn btn-sm${free > 0 ? ' btn-go' : ''}`}
          disabled={busy || free < 1}
          onClick={onCrew}
          title="Mandar a esta obra todas las máquinas libres que le sirvan"
        >
          <Glyph name="fast" size={11} />
          Todo{free > 0 && ` · ${clockText(leftWith(operation, config, all))}`}
        </button>
      </div>
      {machines.map((soldier) => (
        <div className="brigade-row" key={soldier.id}>
          {/* El número de su fase, el mismo que lleva esa fila en el plan de arriba: las dos
              listas van en el mismo orden, así que casarlas es mirar dos números iguales. */}
          {trades && <span className="phase-step">{trades.get(soldier.role)?.step ?? '·'}</span>}
          <AutomatonArt size={34} level={soldier.level} role={soldier.role} />
          <span className="brigade-body">
            <span className="brigade-name">
              {/*
                **La chapa del oficio, al lado del nombre.** Es la misma que encabeza su fase en el
                plan de arriba, así que la pregunta «¿esta máquina para qué fase es?» se contesta
                emparejando dos dibujos iguales en la misma pantalla — sin leer, y sin una leyenda.
              */}
              <RoleBadge role={soldier.role} size={17} />
              {soldier.type?.name ?? soldier.role}
            </span>
            <Dots soldier={soldier} here={onSite(operation, soldier.id)} />
          </span>
          <CrewButtons
            operation={operation} soldier={soldier} operations={operations} config={config}
            busy={busy} onAssign={onAssign}
            // El asidero del tutorial es **el grupo de botones** y no solo el `+`.
            coach={soldier.id === first?.id ? 'assign' : undefined}
          />
        </div>
      ))}
    </div>
  )
}
