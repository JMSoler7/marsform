import { useState } from 'react'
import AmountTags from './AmountTags'
import OperationPanel from './OperationPanel'
import Glyph from './Glyph'
import LevelTable from './LevelTable'
import BuildingArt from './BuildingArt'
import AutomatonArt from './AutomatonArt'
import { Dots } from './Fleet'
import RoleBadge from './RoleBadge'
import Yacimiento from './Yacimiento'
import ResourceIcon from './ResourceIcon'
import ReserveFix from './ReserveFix'
import ScoutPanel from './ScoutPanel'
import { inFog, knownCells } from '../game/scouting'
import { FAMILIES } from '../game/families'
import { liveHarvest, liveStipend, liveMoney, livePending } from '../game/economy'
import {
  canAfford, formatAmount, missingText, perHour, resourceMeta, walletOf,
} from '../game/resources'
import { formatLeft, liveLeft, liveProgress } from '../game/clock'
import { cellKey } from '../game/city'
import { GREEN_STAGE } from '../game/terraform'
import { operationAt, chassisCount, tradeName, workYield } from '../game/operations'
import { producerOf } from '../game/catalogue'
import { isInstant } from '../game/debug'
import { slotsAt } from '../game/ladder'
import { useTicker } from '../hooks/useTicker'

export default function ParcelPanel({
  selected, parcel, player, config, busy, briefing,
  // Las escaleras de niveles, por la tabla del edificio elegido. Van aparte del catálogo
  // porque el catálogo esconde los talleres. Ver `LevelTable` y `views.list_ladders`.
  ladders,
  onUpgrade, onCollect, onCollectAll, onClaim, onShowBuildings, onCancel, onRush,
  colony,
  aiming, onAimStart, onCease,
  onOpenWork, onAssign, onCrew, onAbandonWork,
  onAttach, onScout, onSendExpedition,
  // Con el catálogo a la vista, el solar no ofrece «Ver edificios».
  catalogueOpen,
  // Los chasis y el viaje del mapa, para el «Falta …» de la obra.
  soldierTypes, onShowSoldier,
  // Del precio en reservas, o del caudal que falta, al catálogo. Ver `ReserveFix`.
  onShowSources,
  // El catálogo: dice qué plano produce cada caudal.
  blueprints,
}) {
  useTicker(500)

  const origin = config?.origin
  // El monedero: las monedas y las reservas. Va como diccionario porque quien mira un precio no
  // tiene por qué saber cuáles se pueden pagar.
  const balances = { ...walletOf(player), money: liveMoney(player) }

  if (!selected) {
    return (
      <>
        <p className="note">Pulsa una parcela del mapa para atacarla o gestionarla.</p>
        <p className="note">
          El suelo libre está infestado y se conquista con autómatas, no con dinero. Si la
          parcela es tuya y tiene un edificio, al pulsarla se recolecta sola. La pestaña de
          ayuda explica el resto.
        </p>
      </>
    )
  }

  if (origin && selected.x === origin.x && selected.y === origin.y) {
    return (
      <OriginPanel
        origin={origin} config={config} player={player} busy={busy} onClaim={onClaim}
      />
    )
  }

  const known = knownCells(player)
  if (inFog(known, selected.x, selected.y)) {
    return (
      <ScoutPanel
        selected={selected} known={known} parcels={colony} player={player} config={config}
        busy={busy} onScout={onScout}
      />
    )
  }

  // Tuya o libre: no hay tercer caso. El mapa no devuelve celdas de otras colonias — este juego es
  // de un jugador — así que `isMine` e `isFree` son lo mismo dicho al revés.
  const isMine = parcel?.owner === player.username
  const isFree = !parcel?.owner
  const hasBuilding = isMine && parcel?.level >= 1
  // Una obra en marcha manda sobre todo lo demás: mientras dura, lo único que se puede hacer con
  // la parcela es esperar, apurar o cancelar.
  const working = isMine && !!parcel?.building
  const deposit = <Yacimiento cell={selected} config={config} seed={player?.map_seed} />

  // El suelo libre se lleva el panel entero.
  if (isFree) {
    return (
      <>
        {/* Solo el yacimiento. Vacía, la fila sigue dejando sitio a la cruz de cerrar. */}
        <div className="free-head">{deposit}</div>
        <OperationPanel
          selected={selected}
          briefing={briefing}
          operation={operationAt(player, selected.x, selected.y)}
          player={player}
          config={config}
          busy={busy}
          onOpen={(options) => onOpenWork?.(selected, options)}
          // **Las opciones viajan en un objeto, y es por esto.** Este adaptador reenviaba dos
          // argumentos posicionales, así que cuando el panel aprendió a mandar «todas las plazas»
          // con un tercero, el tercero se quedaba aquí: el botón de mandarlas todas metía una sola máquina y
          // parecía un `+` con otro nombre. Con un objeto no hay orden que respetar ni hueco donde
          // perder una opción nueva — un adaptador que reenvía a mano es justo donde pasa.
          onAssign={(soldier, options) => onAssign?.(selected, soldier, options)}
          onCrew={() => onCrew?.(selected)}
          onAbandon={onAbandonWork}
          colony={colony}
          soldierTypes={soldierTypes}
          onShowSoldier={onShowSoldier}
        />
      </>
    )
  }

  // Sin coordenadas en una celda tuya: está resaltada en el mapa, así que escribir (x, y) otra
  // vez solo ocupa la línea que podría llevar el edificio.
  return (
    <>
      {/* Con edificio u obra, el yacimiento no flota encima de la ficha. */}
      {!hasBuilding && !working && deposit}

      {working && (
        <WorkPanel
          parcel={parcel} balances={balances} busy={busy}
          onCancel={onCancel} onRush={onRush}
        />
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

      {hasBuilding && parcel.battery && (
        <BatteryPanel
          parcel={parcel} busy={busy} aiming={aiming}
          onAimStart={onAimStart} onCease={onCease}
        />
      )}

      {hasBuilding && (
        <BuildingPanel
          key={`${parcel.x},${parcel.y}`}
          parcel={parcel} player={player} balances={balances} config={config}
          busy={busy} onCollect={onCollect} onCollectAll={onCollectAll} onUpgrade={onUpgrade}
          colony={colony} market={config?.market} onAttach={onAttach}
          onSendExpedition={onSendExpedition}
          onShowSources={onShowSources}
          blueprints={blueprints}
          ladder={ladders?.[parcel.blueprint] ?? null}
        />
      )}
    </>
  )
}

/**
 * La obra: cuánto queda, y las dos únicas cosas que se pueden hacer con ella.
 *
 * La barra y la cuenta atrás son lo mismo dicho dos veces a propósito: la cifra sirve para decidir
 * si volver luego, y la barra para ver de un vistazo si esto va o si acaba de empezar.
 *
 * **Apurar cuesta caro y se dice el precio en el botón.** Es un sumidero de dinero para el juego
 * tardío, no una forma de jugar, y esconder el precio detrás de un clic sería vender.
 */
function WorkPanel({ parcel, balances, busy, onCancel, onRush }) {
  const left = liveLeft(parcel)
  const done = liveProgress(parcel)
  const raising = parcel.level < 1
  // El precio de apurar lo manda el servidor. Es el mismo dato que él va a cobrar, así que no hay
  // dos fórmulas que puedan discrepar; lo único que envejece es el precio de una obra que sigue
  // corriendo, y por eso baja solo en cada sincronización.
  const rush = Number(parcel.building?.rush ?? 0)
  const affordable = rush > 0 && Number(balances.money ?? 0) >= rush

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

      <div className="work-actions">
        <button
          type="button"
          className="btn btn-block"
          disabled={busy || !affordable}
          onClick={onRush}
        >
          <Glyph name="fast" size={13} />
          Ya
          <AmountTags amounts={{ money: rush }} wallet={balances} />
        </button>
        <button type="button" className="btn btn-block" disabled={busy} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  )
}

/**
 * La batería de sitio: a qué está disparando y cuánto lleva ablandado.
 *
 * Es el único panel del juego que manda una orden sobre **otra** celda, así que elegir objetivo no
 * puede resolverse aquí: se pasa al mapa, que es donde están las celdas. El botón enciende el modo
 * y el mapa dibuja el alcance.
 *
 * La cifra que se enseña es «cuánto de un anillo», no un porcentaje suelto. Un 12 % de defensa no
 * significa nada para nadie; «medio anillo» sí, porque anillos es la unidad en la que el jugador
 * mide lo dura que está la frontera.
 */
function BatteryPanel({ parcel, busy, aiming, onAimStart, onCease }) {
  const battery = parcel.battery
  const target = battery.target
  const ceiling = Number(battery.ceiling ?? 0.2)
  const done = Number(battery.suppression ?? 0)
  const share = ceiling > 0 ? Math.min(1, done / ceiling) : 0
  const armed = aiming && aiming.x === parcel.x && aiming.y === parcel.y

  return (
    <div className="card">
      <p className="section-title">
        <Glyph name="target" size={13} /> Puntería
      </p>

      {target ? (
        <>
          <div className="track">
            <div className="track-fill" style={{ background: '#D8A84A', width: `${share * 100}%` }} />
          </div>
          <div className="stat">
            <span className="stat-label">Ablandando</span>
            <span className="stat-value" style={{ color: '#D8A84A' }}>
              {(share).toLocaleString('es-ES', { style: 'percent' })} de un anillo
            </span>
          </div>
          <p className="note">
            Disparando a <strong>({target.x}, {target.y})</strong>. Al completarse, esa celda
            peleará como si estuviera <strong>un anillo más cerca</strong>. Cuesta{' '}
            {formatAmount(battery.ammo_per_hour)} monedas a la hora de munición, y si te quedas sin
            dinero calla.
          </p>
          <button type="button" className="btn btn-block" disabled={busy} onClick={onCease}>
            Alto el fuego
          </button>
        </>
      ) : (
        <p className="note">
          Sin objetivo. Llega a <strong>{battery.range} casillas</strong>, y cambiar de objetivo
          <strong> empieza de cero</strong>: lo que lleva ablandado no viaja.
        </p>
      )}

      <button
        type="button"
        className={`btn btn-block${armed ? '' : ' btn-go'}`}
        disabled={busy}
        onClick={() => onAimStart?.(armed ? null : { x: parcel.x, y: parcel.y,
          range: battery.range })}
      >
        <Glyph name="target" size={13} />
        {armed ? 'Cancelar' : target ? 'Cambiar de objetivo' : 'Elegir objetivo'}
      </button>
      {armed && (
        <p className="note">Pulsa en el mapa la celda libre a la que quieras apuntar.</p>
      )}
    </div>
  )
}

function BuildingPanel({
  parcel, player, colony, market, balances, busy, onCollect, onCollectAll, onUpgrade, config,
  onAttach, ladder, onSendExpedition, onShowSources, blueprints,
}) {
  // El taller de un autómata no produce ningún recurso: lo que hay en la parcela es una
  // máquina, así que no tiene silo, nada que recolectar, y el nivel del taller es su serie.
  const isPost = parcel.blueprint_kind === 'soldier'
  const soldier = parcel.soldier ?? null
  const output = isPost
    ? { color: '#E0684C', label: 'Autómata' }
    : resourceMeta(parcel.resource)
  const pending = livePending(parcel)
  const capacity = Number(parcel.capacity)
  // Solo un banco acumula. Los demás producen un caudal que se consume en el momento, así que su
  // panel no tiene silo que enseñar ni nada que recolectar.
  const banks = !isPost && capacity > 0
  // Si la celda es verde, y cuánto más rinde en ella lo que se produce. Las dos cosas del servidor.
  const green = player?.etapas?.[cellKey(parcel.x, parcel.y)] === GREEN_STAGE
  const bonus = Number(player?.planeta?.rendimiento_en_verde ?? 1) - 1
  // Lo que valdría el nivel+1. Al lado de cada cifra de ahora y no en un bloque aparte,
  // porque una mejora es un trato - más producción por más consumo - y la única forma de
  // juzgarlo es contra lo que el edificio hace hoy.
  const next = parcel.next_level ?? null
  const lacking = upgradeShortfall(parcel.upkeep, next?.upkeep, player?.headroom)
  const payable = canAfford(balances, parcel.next_upgrade_cost)
  // Cuánto falta para que quede una cuadrilla libre; `null` si ya la hay. Con la obra en marcha
  // en esta misma parcela el tiempo ya lo enseña su panel.
  const crewWait = parcel.building || (config?.debug?.tools && isInstant())
    ? null : crewLeft(player, colony)
  const upgradable = payable && lacking.length === 0 && crewWait === null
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
    crewWait !== null && `Cuadrilla libre en ${formatLeft(crewWait)}`,
    missing && `Te faltan: ${missing}`,
  ].filter(Boolean).join('. ')
  // Lo que hay esperando en toda la colonia, para el recolector. Con `liveHarvest`, que es el
  // ayudante que usaba el botón de «Recolectar todo» del HUD y que se quedó sin llamar cuando ese
  // botón se fue: cuenta los silos **y** la subvención, y extrapola desde la última sincronización
  // igual que hace cada banco con su propio contador. Si el botón dijera una cifra y los bancos
  // otra, la que estaría mal sería la del botón.
  const waiting = liveHarvest(colony ?? new Map(), player, market)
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
  const host = parcel.blueprint === 'cochera' ? (parcel.attached_to ?? null) : null
  // La máquina de este taller, o la del taller de esta cochera. La del jugador, que es la que sabe
  // cuántas hay trabajando ahora.
  const shopAt = isPost ? parcel : host
  const machine = shopAt
    ? (player?.soldiers ?? []).find((one) => one.x === shopAt.x && one.y === shopAt.y) ?? null
    : null
  const elsewhere = parcel.blueprint === 'cochera'
    ? workshopsTouching(parcel, colony).filter((shop) => shop.x !== host?.x || shop.y !== host?.y)
    : []

  const unattended = parcel.blueprint === 'huerto_exterior' && !!player?.poblacion
    && player.poblacion.huertos_atendidos < player.poblacion.huertos

  // Sin notas que abrir no hay «?»: en una placa o un banco sin celda verde no queda ninguna.
  const hasDetail = green
    || parcel.blueprint === 'cochera'
    || (parcel.blueprint === 'huerto_exterior' && !!player?.poblacion)
    || (isPost && !!soldier)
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
          <p className="card-sub" style={{ color: output.color }}>
            {isPost ? 'Serie' : 'Nivel'} {parcel.level}
            {isPost && soldier && <RoleBadge role={soldier.role} size={18} />}
            {green && (
              <span className="green-mark" role="img" aria-label="Celda verde" title="Celda verde">
                <Glyph name="sprout" size={13} />
              </span>
            )}
          </p>
        </div>
        {hasDetail && <DetailToggle open={open} onToggle={() => setOpen((was) => !was)} />}
      </div>

      {/* Lo único que no puede esperar a que lo toquen: que no está haciendo su trabajo. */}
      {parcel.blueprint === 'cochera' && !host && <p className="alarm">Sin taller</p>}
      {/* Cuántas máquinas da la cochera, y cuántas de las del taller están trabajando. */}
      {!isPost && machine && parcel.level >= 1 && (
        <p className="fleet-line">
          <AutomatonArt size={28} level={machine.level} role={machine.role} />
          +{parcel.level} {chassisCount(machine.role, parcel.level)} a la vez
        </p>
      )}
      {isPost && machine && (
        <p className="fleet-line">
          <Dots soldier={machine} />
          {chassisCount(machine.role, 2)}: {machine.out ?? 0} de {machine.slots} trabajando
        </p>
      )}
      {unattended && <p className="alarm">Sin gente</p>}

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

      {!isPost && (
        <>
          {banks && (
            <Stat icon="harvest" label="En el silo" color={output.color}>
              {formatAmount(pending)} / {formatAmount(capacity)}
              {next && <span className="stat-next">→ {formatAmount(next.capacity)}</span>}
            </Stat>
          )}
          {parcel.resource && (
            <Stat label="Produce" color={output.color}>
              +{formatAmount(perHour(parcel.rate))}/h
              {next && <span className="stat-next">→ +{formatAmount(perHour(next.rate))}/h</span>}
            </Stat>
          )}
        </>
      )}

      {/* Por hora, como los indicadores de arriba: son las mismas cifras. */}
      {!isPost && Object.keys(parcel.upkeep ?? {}).length > 0 && (
        <Stat label="Consume">
          <AmountTags amounts={parcel.upkeep} perHour sign="−" />
          {next && Object.keys(next.upkeep).length > 0 && (
            <span className="stat-next">
              → <AmountTags amounts={next.upkeep} perHour muted sign="−" />
            </span>
          )}
        </Stat>
      )}

      {banks && pending >= 1 && (
        <button type="button" className="btn btn-block btn-go" disabled={busy} onClick={onCollect}>
          <Glyph name="harvest" size={13} />
          Cobrar +{formatAmount(pending)}
        </button>
      )}

      {/*
        El recolector cobra todos los bancos de la colonia de una vez. Pulsarlo en el mapa ya cobra
        (ver `harvestsOnClick`); aquí se lee la cifra exacta antes de decidir.
      */}
      {parcel.blueprint === 'recolector' && waiting >= 1 && (
        <button
          type="button"
          className="btn btn-block btn-go"
          disabled={busy}
          onClick={onCollectAll}
          title="Cobra de golpe todos los bancos de la colonia"
        >
          <Glyph name="harvest" size={13} />
          Cobrar todo +{formatAmount(waiting)}
        </button>
      )}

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

      {/* En un taller, lo que se gana al subir va pegado al botón. */}
      {isPost && <SoldierStats soldier={soldier} next={next} config={config} />}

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
          {crewWait !== null && (
            <>
              <Glyph name="pause" size={13} />
              {formatLeft(crewWait)}
            </>
          )}
          <Glyph name="upgrade" size={13} />
          {parcel.level + 1}
          <AmountTags amounts={parcel.next_upgrade_cost} wallet={balances} />
        </button>
      )}
      {/* Con la obra en marcha no es la reserva lo que frena. */}
      {!parcel.building && (
        <ReserveFix
          cost={parcel.next_upgrade_cost} reservas={player?.reservas}
          onShowSources={onShowSources}
        />
      )}

      {open && (
        <>
          {green && (
            <p className="note">
              <strong>Celda verde.</strong>{' '}
              {parcel.produce_algo
                ? `Produce un ${bonus.toLocaleString('es-ES', { style: 'percent' })} más; la tabla `
                  + 'no lo cuenta.'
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
          {parcel.blueprint === 'huerto_exterior' && player?.poblacion && (
            <p className="note">
              Cada huerto pide {player.poblacion.colonos_por_huerto} hortelanos y da{' '}
              {player.poblacion.raciones_por_huerto} raciones. Tienen gente{' '}
              {player.poblacion.huertos_atendidos} de {player.poblacion.huertos}.
            </p>
          )}
          {isPost && soldier && (
            <p className="note">
              Oficio: {tradeName(soldier.role)}. Rinde el doble en su fase.
              {Number(soldier.garage ?? 0) > 0
                && ` De cochera: ${soldier.garage}.`}
            </p>
          )}
        </>
      )}

      <LevelTable
        rows={ladder}
        level={parcel.level}
        wallet={balances}
        isPost={isPost}
        resource={parcel.resource}
        config={config}
        // La cochera: sus niveles se leen en plazas, que es lo único que compra.
        slots={parcel.blueprint === 'cochera'}
      />
    </div>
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
 * Los segundos hasta que quede una cuadrilla libre, o `null` si ya la hay. La misma regla que el
 * servidor (`construccion.sin_cuadrilla`): las obras de construcción contra las cuadrillas.
 */
function crewLeft(player, colony) {
  const over = Number(player?.crews_busy ?? 0) - Number(player?.crews ?? 1)
  if (over < 0) return null
  const lefts = []
  colony?.forEach((other) => {
    if (other.owner === player.username && other.building) lefts.push(liveLeft(other))
  })
  lefts.sort((a, b) => a - b)
  // Con más obras que cuadrillas tienen que acabar varias antes de que quede una.
  return lefts[over] ?? 0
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
 * Lo que gana la siguiente serie: cuánto menos tarda cada máquina en una obra y, si toca, la máquina
 * de más. En el nivel máximo no hay siguiente y no sale nada.
 */
function SoldierStats({ soldier, next, config }) {
  if (!soldier) {
    return (
      <p className="note">Taller sin autómata. No debería pasar: vuelve a cargar la página.</p>
    )
  }
  if (!next) return null
  // El mismo trabajo a más ritmo: el tiempo va con el inverso de lo que rinde.
  const saved = 1 - workYield(soldier.level, config) / workYield(next.level, config)
  const ladder = soldier.type?.ladder
  const slots = slotsAt(ladder, next.level) - slotsAt(ladder, soldier.level)

  return (
    <div className="stat-gain">
      <span>
        <span className="stat-label" role="img" aria-label="Tiempo de obra" title="Tiempo de obra">
          <Glyph name="clock" size={13} />
        </span>
        −{saved.toLocaleString('es-ES', { style: 'percent' })}
      </span>
      {slots > 0 && (
        <span>
          <Glyph name="maquinas" size={13} />
          +{slots} a la vez
        </span>
      )}
    </div>
  )
}

function OriginPanel({ origin, config, player, busy, onClaim }) {
  const market = config?.market
  const stipend = liveStipend(player, market)
  const cap = Number(market?.stipend_cap ?? 0)
  const money = resourceMeta('money')
  const [open, setOpen] = useState(false)

  return (
    <>
      <div className="card-head">
        <div className="card-frame">
          <BuildingArt kind="core" size={40} />
        </div>
        <p className="card-title" style={{ flex: 1 }}>
          <FamilyMark familia="dinero" />
          {origin.name}
        </p>
        <DetailToggle open={open} onToggle={() => setOpen((was) => !was)} />
      </div>

      {open && (
        <p className="note">
          Nadie puede conquistarlo. Da {formatAmount(perHour(market?.stipend_rate))} monedas a la
          hora, hasta {formatAmount(cap)}.
        </p>
      )}

      <div className="card" style={{ marginTop: 10 }}>
        <div className="track">
          <div
            className="track-fill"
            style={{ background: money.color, width: `${cap > 0 ? Math.min(100, (stipend / cap) * 100) : 0}%` }}
          />
        </div>
        <Stat icon="stipend" label="Subvención" color={money.color}>
          {formatAmount(stipend)} / {formatAmount(cap)}
        </Stat>
        <button
          type="button"
          className={`btn btn-block pop-principal${stipend >= 1 ? ' btn-go' : ''}`}
          disabled={busy || stipend < 1}
          onClick={onClaim}
        >
          <Glyph name="coin" size={13} />
          Cobrar {stipend >= 1 ? `(+${formatAmount(stipend)})` : ''}
        </button>
      </div>

      {/*
        Aquí estaba el mercado de comida: vendía existencias a un precio malo, y era la única forma
        de convertir producción en monedas antes de tener un banco. Se ha ido con las existencias —
        la comida ya no se acumula, así que no hay nada que vender — y su papel lo hace ahora la
        subvención de arriba, que es lo que paga la primera placa.
      */}
    </>
  )
}
