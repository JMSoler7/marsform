import { useState } from 'react'
import AmountTags from './AmountTags'
import Glyph from './Glyph'
import LevelTable, { nearLevels } from './LevelTable'
import Automata from './Automata'
import Yacimiento from './Yacimiento'
import ResourceIcon from './ResourceIcon'
import ReserveFix from './ReserveFix'
import NieblaPanel from './NieblaPanel'
import CeldaMuralla from './CeldaMuralla'
import { inFog, knownCells } from '../game/niebla'
import { FAMILIES } from '../game/families'
import { liveMoney, livePassive } from '../game/economy'
import {
  canAfford, formatAmount, missingText, perHour, resourceMeta, walletOf,
} from '../game/resources'
import { formatLeft, liveLeft, liveProgress } from '../game/clock'
import { cellKey } from '../game/city'
import { GREEN_STAGE } from '../game/terraform'
import { producerOf } from '../game/catalogue'
import { yacimiento } from '../game/terrain'
import { slotsAt } from '../game/ladder'
import { useTicker } from '../hooks/useTicker'

export default function ParcelPanel({
  selected, parcel, player, config, busy, briefing,
  // Las escaleras de niveles, por la tabla del edificio elegido. Van aparte del catálogo
  // porque el catálogo esconde los talleres. Ver `LevelTable` y `views.list_ladders`.
  ladders,
  onUpgrade, onShowBuildings,
  colony,
  // Entrar a jugar la conquista de la celda (`Muralla`).
  onConquer, onSquad,
  onAttach, onMejora, onSendExpedition,
  // Con el catálogo a la vista, el solar no ofrece «Ver edificios».
  catalogueOpen,
  // Del caudal que falta, o del precio que no cabe en el almacén, al catálogo. Ver `ReserveFix`.
  onShowSources,
  // Del precio que no se puede pagar, a la entrada del saqueo.
  onLoot,
  // El catálogo: dice qué plano produce cada caudal.
  blueprints,
}) {
  useTicker(500)

  const origin = config?.origin
  // El monedero: las monedas y las reservas. Va como diccionario porque quien mira un precio no
  // tiene por qué saber cuáles se pueden pagar.
  const balances = { ...walletOf(player), money: liveMoney(player) }

  if (origin && selected.x === origin.x && selected.y === origin.y) {
    return (
      <OriginPanel origin={origin} config={config} player={player} onLoot={onLoot} />
    )
  }

  if (inFog(knownCells(player), selected.x, selected.y)) {
    return <NieblaPanel selected={selected} player={player} />
  }

  // Tuya o libre: no hay tercer caso. El mapa no devuelve celdas de otras colonias — este juego es
  // de un jugador — así que `isMine` e `isFree` son lo mismo dicho al revés.
  const isMine = parcel?.owner === player.username
  const isFree = !parcel?.owner
  const hasBuilding = isMine && parcel?.level >= 1
  // Una obra en marcha (el Puerto) manda sobre todo lo demás: mientras dura, solo se espera.
  const working = isMine && !!parcel?.building
  const deposit = (
    <Yacimiento cell={selected} config={config} seed={player?.map_seed} soloIcono={isFree} />
  )

  // El suelo libre se lleva el panel entero.
  if (isFree) {
    // La `key` por celda vuelve a plegar la escuadra al elegir otra.
    return onConquer && (
      <CeldaMuralla
        key={cellKey(selected.x, selected.y)}
        briefing={briefing} parcel={parcel} player={player} busy={busy}
        yacimiento={deposit}
        onConquer={() => onConquer(selected)}
        onSquad={(chasis) => onSquad?.(selected, chasis)}
        onLoot={onLoot}
      />
    )
  }

  // Sin coordenadas en una celda tuya: está resaltada en el mapa, así que escribir (x, y) otra
  // vez solo ocupa la línea que podría llevar el edificio.
  return (
    <>
      {/* Con edificio u obra, el yacimiento no flota encima de la ficha. */}
      {!hasBuilding && !working && deposit}

      {working && (
        <WorkPanel parcel={parcel} />
      )}

      {!working && isMine && parcel?.level < 1 && !catalogueOpen && (
        <button
          type="button"
          className="btn btn-go btn-block"
          onClick={onShowBuildings}
          data-coach="show-buildings"
        >
          <Glyph name="build" size={13} />
          Ver edificios
        </button>
      )}

      {hasBuilding && (
        <BuildingPanel
          key={`${parcel.x},${parcel.y}`}
          parcel={parcel} player={player} balances={balances} config={config}
          busy={busy} onUpgrade={onUpgrade}
          colony={colony} market={config?.market} onAttach={onAttach} onMejora={onMejora}
          onSendExpedition={onSendExpedition}
          onShowSources={onShowSources}
          onLoot={onLoot}
          blueprints={blueprints}
          ladder={ladders?.[parcel.blueprint] ?? null}
        />
      )}
    </>
  )
}

/** La obra en marcha: cuánto queda. */
function WorkPanel({ parcel }) {
  const left = liveLeft(parcel)
  const done = liveProgress(parcel)
  const raising = parcel.level < 1

  return (
    <div className="card">
      <div className="card-head">
        <div style={{ minWidth: 0 }}>
          <p className="card-title">
            <FamilyMark familia={parcel.familia} />
            {parcel.blueprint_name}
          </p>
          {!raising && (
            <p className="card-sub" style={{ color: '#D9A94A' }}>→ {parcel.building.to}</p>
          )}
        </div>
      </div>

      <div className="track">
        <div className="track-fill" style={{ background: '#D9A94A', width: `${done * 100}%` }} />
      </div>
      <Stat icon="clock" label="Listo en" color="#D9A94A">{formatLeft(left)}</Stat>
    </div>
  )
}

function BuildingPanel({
  parcel, player, colony, market, balances, busy, onUpgrade, config,
  onAttach, onMejora, ladder, onSendExpedition, onShowSources, onLoot,
  blueprints,
}) {
  // El taller de un autómata no produce ningún recurso: lo que hay en la parcela es una
  // máquina, y el nivel del taller es su serie.
  const isPost = parcel.blueprint_kind === 'soldier'
  const soldier = parcel.soldier ?? null
  const output = isPost
    ? { color: '#E0684C', label: 'Autómata' }
    : resourceMeta(parcel.resource)
  // Si la celda es verde, y cuánto más rinde en ella lo que se produce. Las dos cosas del servidor.
  const green = player?.etapas?.[cellKey(parcel.x, parcel.y)] === GREEN_STAGE
  const bonus = Number(player?.planeta?.rendimiento_en_verde ?? 1) - 1
  // Lo que valdría el nivel+1. Al lado de cada cifra de ahora y no en un bloque aparte,
  // porque una mejora es un trato - más producción por más consumo - y la única forma de
  // juzgarlo es contra lo que el edificio hace hoy.
  const next = parcel.next_level ?? null
  // Lo que se junta solo entre partidas, si este edificio es de los que juntan.
  const pasivo = (parcel.resource === 'money' && 'monedas')
    || (parcel.blueprint === 'perforadora' && 'material')
  // La barra de una perforadora, del color de lo que saca de su celda.
  const veta = pasivo === 'material' && yacimiento(parcel.x, parcel.y, config, player?.map_seed)
  // Lleno, la ficha ya ofrece el saqueo: no se repite bajo el precio.
  const lleno = !!pasivo && !!livePassive(player, pasivo)?.lleno
  // Con un solo nivel (nivel 1 y sin precio de subida) el «Nivel 1» promete una subida que no hay.
  const showLevel = isPost || parcel.level > 1 || !!parcel.next_upgrade_cost
  const lacking = upgradeShortfall(parcel.upkeep, next?.upkeep, player?.headroom)
  const payable = canAfford(balances, parcel.next_upgrade_cost)
  const upgradable = payable && lacking.length === 0
  const upgradeLabel = `${isPost ? 'Ascender a serie' : 'Subir a nivel'} ${parcel.level + 1}`
  // Todo lo que frena la subida, para `title` y `aria-label`: en pantalla no van frases.
  const missing = [
    !payable && missingText(parcel.next_upgrade_cost, balances),
    ...lacking.map(({ key, amount }) => (
      `${formatAmount(amount)}/h de ${resourceMeta(key).label.toLowerCase()}`
    )),
  ].filter(Boolean).join(', ')
  const upgradeHint = [
    upgradeLabel,
    missing && `Te faltan: ${missing}`,
  ].filter(Boolean).join('. ')
  /*
   * **De qué taller es esta cochera**, y a qué otros podría pasar.
   *
   * El dueño lo dice el servidor (`Parcel.attached_to`) y no se deduce aquí: la cochera es parte de
   * **un** taller, y hasta que eso fue un dato este panel contaba los talleres que tenía pegados y
   * decía «da una plaza a X y a Y» — que era verdad, y era el fallo: una compra daba dos plazas.
   *
   * Los vecinos sí se cuentan aquí, porque son solo los candidatos de un botón: los talleres que la
   * tocan y que no son ya su dueño. Si el servidor no está de acuerdo, lo dice al pulsar.
   */
  const [open, setOpen] = useState(false)
  // La tabla de niveles, plegada: la abre el «Nivel 1 ›» de la cabecera.
  const [levelsOpen, setLevelsOpen] = useState(false)
  const hasTable = nearLevels(ladder, parcel.level).length > 1
  const levelName = `${isPost ? 'Serie' : 'Nivel'} ${parcel.level}`
  const host = parcel.blueprint === 'cochera' ? (parcel.attached_to ?? null) : null
  // La máquina del taller de esta cochera: dice qué mejoras le sirven.
  const machine = host
    ? (player?.soldiers ?? []).find((one) => one.x === host.x && one.y === host.y) ?? null
    : null
  const elsewhere = parcel.blueprint === 'cochera'
    ? workshopsTouching(parcel, colony).filter((shop) => shop.x !== host?.x || shop.y !== host?.y)
    : []

  // Sin notas que abrir no hay «?»: en una placa o un banco sin celda verde no queda ninguna.
  const hasDetail = green
    || parcel.blueprint === 'cochera'
    || (parcel.blueprint === 'puerto' && !!player?.expedicion
      && !player.expedicion.alcanzado && player.expedicion.segundos == null)

  return (
    <div className="card">
      <div className="card-head">
        <div style={{ minWidth: 0, flex: 1 }}>
          <p className="card-title">
            <FamilyMark familia={parcel.familia} />
            {parcel.blueprint_name}
          </p>
          {/* En un taller el nivel es su **serie**, que es lo que decide lo que pega la máquina. */}
          {(showLevel || green) && (
            <p className="card-sub" style={{ color: output.color }}>
              {showLevel && (hasTable ? (
                <button
                  type="button"
                  className="ladder-toggle"
                  aria-expanded={levelsOpen}
                  onClick={() => setLevelsOpen((was) => !was)}
                >
                  {levelName}
                  <Glyph name="chevron" size={10} />
                </button>
              ) : levelName)}
              {green && (
                <span className="green-mark" role="img" aria-label="Celda verde" title="Celda verde">
                  <Glyph name="sprout" size={13} />
                </span>
              )}
            </p>
          )}
        </div>
        {hasDetail && <DetailToggle open={open} onToggle={() => setOpen((was) => !was)} />}
      </div>

      {/* Lo único que no puede esperar a que lo toquen: que no está haciendo su trabajo. */}
      {parcel.blueprint === 'cochera' && !host && <p className="alarm">Sin taller</p>}
      {host && (
        <MejoraPicker
          parcel={parcel} player={player} colony={colony} busy={busy} onPick={onMejora}
        />
      )}

      {parcel.blueprint === 'cochera' && elsewhere.length > 0 && onAttach && (
        <p className="note">
          {elsewhere.map((shop) => (
            <button
              key={`${shop.x},${shop.y}`}
              type="button"
              className="btn btn-sm"
              disabled={busy}
              title={host ? 'Pasarla a este taller' : 'Adherirla a este taller'}
              onClick={() => onAttach({ x: parcel.x, y: parcel.y }, { x: shop.x, y: shop.y })}
            >
              → {shop.name}
            </button>
          ))}
        </p>
      )}

      {parcel.blueprint === 'puerto' && player?.expedicion && (
        <ExpeditionSection
          player={player} balances={balances} busy={busy} onSend={onSendExpedition} open={open}
        />
      )}

      {/* Lo que da y lo que gasta, en una fila y por hora, como los indicadores de arriba. */}
      {!isPost && <Flows parcel={parcel} next={next} color={output.color} />}

      {/* Solo lo que falta para sostener el nivel siguiente, y cuánto por hora. */}
      {lacking.length > 0 && (
        <p className="stat-lack">
          {lacking.map(({ key, amount }) => {
            const meta = resourceMeta(key)
            const text = `Faltan ${formatAmount(amount)}/h de ${meta.label.toLowerCase()}`
            const source = producerOf(blueprints, key)
            const content = (
              <>
                <ResourceIcon resource={key} size={14} />
                {formatAmount(amount)}/h
              </>
            )
            // Con quien lo produce en el catálogo, un toque lleva a su ficha.
            return source ? (
              <button
                key={key}
                type="button"
                className="tag is-short"
                aria-label={text}
                title={text}
                onClick={() => onShowSources?.(source.key)}
              >
                {content}
              </button>
            ) : (
              <span key={key} className="tag is-short" role="img" aria-label={text} title={text}>
                {content}
              </span>
            )
          })}
        </p>
      )}

      {/* El saqueo, pegado al botón de subir. */}
      {pasivo === 'monedas' && (
        <Passive
          player={player} kind="monedas" label="Todos los bancos"
          color={resourceMeta('money').color} onLoot={onLoot}
        />
      )}
      {pasivo === 'material' && (
        <Passive
          player={player} kind="material" label="Todas las perforadoras" unit=" t"
          color={veta ? resourceMeta(veta).color : FAMILIES.extraccion.color} onLoot={onLoot}
        />
      )}

      {/* En un taller, lo que se gana al subir va pegado al botón. */}
      {isPost && (soldier?.mejoras?.length ?? 0) > 0 && (
        <ul className="mejoras-taller" aria-label="Mejoras">
          {soldier.mejoras.map((one) => (
            <li key={one.key}>
              <b>{one.nombre} {one.nivel}</b>
              <span>{one.efecto}</span>
            </li>
          ))}
        </ul>
      )}
      {isPost && <SoldierStats soldier={soldier} next={next} ladder={ladder} />}

      {/* Subir: la flecha, el nivel al que se llega y su precio, en rojo si no llega. */}
      {parcel.next_upgrade_cost && (
        <button
          type="button"
          className={`btn btn-block${
            !parcel.building && upgradable ? ' btn-go' : ''}`}
          disabled={busy || !upgradable}
          onClick={onUpgrade}
          data-coach="upgrade"
          aria-label={upgradeHint}
          title={upgradeHint}
        >
          <Glyph name="upgrade" size={13} />
          {parcel.level + 1}
          <AmountTags amounts={parcel.next_upgrade_cost} wallet={balances} />
        </button>
      )}
      {/* Con la obra en marcha no es el precio lo que frena; sin caudal, el saqueo no lo arregla. */}
      {!parcel.building && (
        <ReserveFix
          cost={parcel.next_upgrade_cost} wallet={balances} reservas={player?.reservas}
          onShowSources={onShowSources}
          onLoot={lacking.length === 0 && !lleno ? onLoot : undefined}
        />
      )}

      {open && (
        <>
          {green && (
            <p className="note">
              <strong>Celda verde.</strong>{' '}
              {parcel.produce_algo
                ? `Produce un ${bonus.toLocaleString('es-ES', { style: 'percent' })} más`
                  // En el nivel máximo no hay tabla de la que avisar.
                  + `${parcel.next_upgrade_cost ? '; la tabla no lo cuenta' : ''}.`
                : 'Este edificio no gana nada con ella.'}
            </p>
          )}
          {parcel.blueprint === 'cochera' && (
            <p className="note">
              {host
                ? `Es del ${host.name ?? 'taller'} y se muda con él.`
                : 'Múdala a una casilla pegada a un taller.'}
            </p>
          )}
        </>
      )}

      {levelsOpen && <LevelTable
        rows={ladder}
        level={parcel.level}
        wallet={balances}
        isPost={isPost}
        soldier={soldier}
        resource={parcel.resource}
        // La cochera: sus niveles se leen en lo que da la mejora que lleva puesta.
        efectos={parcel.blueprint === 'cochera'
          ? machine?.mejoras_posibles?.find((one) => one.key === parcel.mejora)?.efectos ?? []
          : null}
      />}
    </div>
  )
}

/**
 * Producción a la izquierda y consumo a la derecha, «ahora → después»: el «/h» y el icono, una vez.
 */
function Flows({ parcel, next, color }) {
  const upkeep = parcel.upkeep ?? {}
  const consumes = Object.keys(upkeep).length > 0
  if (!parcel.resource && !consumes) return null
  // Un nivel siguiente sin consumo conocido no se compara.
  const then = next && Object.keys(next.upkeep ?? {}).length > 0 ? next.upkeep : null
  const hourly = (value) => formatAmount(perHour(value))

  return (
    <div className="flows">
      {parcel.resource && (
        <Stat label="Produce" color={color}>
          +{hourly(parcel.rate)}{next
            ? <span className="stat-next">→ +{hourly(next.rate)}/h</span>
            : '/h'}
        </Stat>
      )}
      {consumes && (
        <Stat label="Consume">
          {Object.entries(upkeep).map(([key, rate]) => {
            const meta = resourceMeta(key)
            return (
              <span key={key} className="tag" style={{ '--res': meta.color }} title={meta.label}>
                −{hourly(rate)}{then
                  ? <span className="stat-next">→ −{hourly(then[key])}/h</span>
                  : '/h'}
                <ResourceIcon resource={key} size={14} />
              </span>
            )
          })}
        </Stat>
      )}
    </div>
  )
}

/**
 * La mejora que da una cochera a los autómatas de su taller: un botón por cada una que les sirve,
 * con lo que daría a su nivel. Las que ya lleva otra cochera del taller salen apagadas.
 */
function MejoraPicker({ parcel, player, colony, busy, onPick }) {
  const host = parcel.attached_to
  const machine = (player?.soldiers ?? []).find((one) => one.x === host?.x && one.y === host?.y)
  if (!machine?.mejoras_posibles) return null
  const taken = new Set()
  colony?.forEach((other) => {
    if (other.mejora && other.attached_to?.x === host.x && other.attached_to?.y === host.y
      && (other.x !== parcel.x || other.y !== parcel.y)) taken.add(other.mejora)
  })
  const step = Math.max(0, Number(parcel.level ?? 0) - 1)

  return (
    <>
      {!parcel.mejora && <p className="alarm">Elige mejora</p>}
      <div className="mejoras" role="group" aria-label="Mejora" data-testid="mejoras">
        {machine.mejoras_posibles.map((one) => (
          <button
            key={one.key}
            type="button"
            className={`btn btn-sm mejora${parcel.mejora === one.key ? ' is-on' : ''}`}
            aria-pressed={parcel.mejora === one.key}
            disabled={busy || taken.has(one.key)}
            title={taken.has(one.key) ? 'Ya la tiene este taller' : undefined}
            onClick={() => parcel.mejora !== one.key
              && onPick?.({ x: parcel.x, y: parcel.y }, one.key)}
          >
            <b>{one.nombre}</b>
            <span>{one.efectos[step]}</span>
          </button>
        ))}
      </div>
    </>
  )
}

/** El icono de la familia, en su color, delante del nombre (diseño §17.4). */
function FamilyMark({ familia }) {
  const family = FAMILIES[familia]
  if (!family) return null
  return (
    <span className="family-mark" role="img" aria-label={family.name} style={{ color: family.color }}>
      <Glyph name={family.glyph} size={14} />
    </span>
  )
}

/** El «?» que abre las notas de una ficha. */
function DetailToggle({ open, onToggle }) {
  return (
    <button
      type="button"
      className="detail-toggle"
      aria-label="Detalle"
      aria-expanded={open}
      onClick={onToggle}
    >
      <Glyph name="help" size={14} />
    </button>
  )
}

/** Una cifra de la ficha; el rótulo no se pinta. Sin icono, el rótulo nombra la fila entera. */
function Stat({ icon, label, color, children }) {
  return (
    <div className="stat" {...(!icon && { role: 'group', 'aria-label': label, title: label })}>
      {icon && (
        <span className="stat-label" role="img" aria-label={label} title={label}>
          <Glyph name={icon} size={13} />
        </span>
      )}
      <span className="stat-value" style={{ color }}>{children}</span>
    </div>
  )
}

/** La expedición del Puerto: la carga y el botón, la cuenta atrás y, al final, el destino. */
function ExpeditionSection({ player, balances, busy, onSend, open }) {
  const trip = player.expedicion

  if (trip.alcanzado) {
    return (
      <p className="note">
        <strong>{trip.nombre} alcanzada.</strong> La expedición ha llegado; todavía no se puede
        fundar allí una colonia.
      </p>
    )
  }

  if (trip.segundos != null) {
    const since = player._syncedAt ? (Date.now() - player._syncedAt) / 1000 : 0
    return (
      <div className="stat">
        <span className="stat-label">La expedición llega a {trip.nombre} en</span>
        <span className="stat-value">{formatLeft(trip.segundos - since)}</span>
      </div>
    )
  }

  const affordable = canAfford(balances, trip.carga)
  return (
    <>
      {open && (
        <p className="note">
          Primera expedición a {trip.nombre}: tarda {trip.horas} h y la carga se paga al salir.
        </p>
      )}
      <button
        type="button"
        className={`btn btn-block${affordable ? ' btn-go' : ''}`}
        disabled={busy || !affordable}
        onClick={onSend}
        title={affordable ? undefined : `Te faltan: ${missingText(trip.carga, balances)}`}
      >
        Expedición
        <AmountTags amounts={trip.carga} wallet={balances} />
      </button>
    </>
  )
}

/**
 * Los talleres que tocan esta casilla: los dueños posibles de una cochera.
 *
 * Adyacencia de rey —diagonales incluidas— que es la misma que usa el servidor en
 * `views._touching_workshops`. Aquí solo llena los botones de «pasarla a»: de quién **es** la
 * cochera no se deduce, lo dice el servidor. Esa distinción es el arreglo: cuando esto contestaba
 * «a quién sirve» mirando los vecinos, una cochera entre dos talleres decía que servía a los dos.
 */
function workshopsTouching(garage, colony) {
  const out = []
  colony?.forEach((other) => {
    if (other.blueprint_kind !== 'soldier' || (other.level ?? 0) < 1) return
    if (Math.max(Math.abs(other.x - garage.x), Math.abs(other.y - garage.y)) !== 1) return
    out.push({ x: other.x, y: other.y, name: other.blueprint_name ?? other.blueprint })
  })
  return out
}

/**
 * Lo que falta por hora para sostener el nivel siguiente. La misma regla que el servidor
 * (`economia.can_support`): cuenta la diferencia de consumo, y solo estorba lo que deja el margen
 * en rojo y peor que antes. El consumo llega por segundo; el margen, por hora.
 */
function upgradeShortfall(now, then, headroom) {
  return Object.entries(then ?? {}).flatMap(([key, rate]) => {
    const extra = perHour(rate) - perHour(now?.[key])
    const after = Number(headroom?.[key] ?? 0) - extra
    // Hacia arriba, para no decir que faltan 0; la décima quita el ruido de los decimales.
    const amount = Math.ceil(Math.round(Math.min(extra, -after) * 10) / 10)
    return amount > 0 ? [{ key, amount }] : []
  })
}

/**
 * Lo que gana el autómata en la muralla con la siguiente serie: vida, daño y, si toca, una máquina
 * más. Las cifras son las de la escalera del servidor. En el nivel máximo no sale nada.
 */
function SoldierStats({ soldier, next, ladder }) {
  if (!soldier) {
    return (
      <p className="note">Taller sin autómata. No debería pasar: vuelve a cargar la página.</p>
    )
  }
  if (!next) return null
  const now = ladder?.find((row) => row.level === soldier.level)
  const then = ladder?.find((row) => row.level === next.level)
  const slots = slotsAt(soldier.type?.ladder, next.level)
    - slotsAt(soldier.type?.ladder, soldier.level)

  return (
    <div className="stat-gain">
      {[['Vida', 'vida'], ['Daño', 'dano']].map(([label, key]) => (
        // Un chasis sin daño (la Nevera) no tiene nada que ganar ahí.
        Number(now?.[key]) > 0 && then && (
          <span key={key}>
            {label} +{(then[key] / now[key] - 1).toLocaleString('es-ES', { style: 'percent' })}
          </span>
        )
      ))}
      {slots > 0 && <Automata count={slots} level={next.level} role={soldier.role} />}
    </div>
  )
}

/**
 * Cuánto llevan desde la última partida los bancos o las perforadoras, **entre todos**: una barra,
 * con las cifras al pasar el ratón. Lleno, en su sitio, el botón que lleva al saqueo.
 */
function Passive({ player, kind, label, color, unit = '', onLoot }) {
  const data = livePassive(player, kind)
  if (!data) return null
  if (data.lleno) {
    return (
      <button type="button" className="btn btn-sm btn-block btn-lleno" onClick={onLoot}>
        Lleno · Saqueo{'\u00a0'}›
      </button>
    )
  }
  const text = `${label} · ${formatAmount(data.lleva)} / ${formatAmount(data.tope)}${unit}`
  return (
    <div
      className="pasivo"
      role="meter"
      aria-label={text}
      aria-valuemin={0}
      aria-valuemax={data.tope}
      aria-valuenow={data.lleva}
      title={text}
    >
      <div className="track">
        <div
          className="track-fill"
          style={{ background: color, width: `${(data.lleva / data.tope) * 100 || 0}%` }}
        />
      </div>
    </div>
  )
}

function OriginPanel({ origin, config, player, onLoot }) {
  const money = resourceMeta('money')

  return (
    <>
      <div className="card-head">
        <p className="card-title" style={{ flex: 1 }}>
          <FamilyMark familia="dinero" />
          {origin.name}
        </p>
      </div>

      <Stat label="Subvención" color={money.color}>
        +{formatAmount(perHour(config?.market?.stipend_rate))}/h
      </Stat>
      {/* La subvención llena el mismo tope que los bancos. */}
      <Passive
        player={player} kind="monedas" label="Todos los bancos"
        color={money.color} onLoot={onLoot}
      />
    </>
  )
}
