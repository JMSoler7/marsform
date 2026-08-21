import AmountTags from './AmountTags'
import BattlePanel from './BattlePanel'
import Glyph from './Glyph'
import BuildingArt from './BuildingArt'
import { liveStipend, liveMoney, livePending } from '../game/economy'
import { canAfford, formatAmount, perHour, resourceMeta } from '../game/resources'
import { formatLeft, liveLeft, liveProgress } from '../game/clock'
import { useTicker } from '../hooks/useTicker'
import { formatReach } from '../game/spot'

export default function ParcelPanel({
  selected, parcel, player, config, busy, briefing,
  onSiege, onUpgrade, onCollect, onClaim, onShowBuildings, onCancel, onRush,
  aiming, onAimStart, onCease,
}) {
  useTicker(500)

  const origin = config?.origin
  // El monedero, que ahora solo tiene monedas. Se sigue pasando como diccionario porque quien
  // mira un precio no tiene por qué saber cuáles se pueden pagar.
  const balances = { money: liveMoney(player) }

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

  // Tuya o libre: no hay tercer caso. El mapa no devuelve celdas de otras colonias — este juego es
  // de un jugador — así que `isMine` e `isFree` son lo mismo dicho al revés.
  const isMine = parcel?.owner === player.username
  const isFree = !parcel?.owner
  const hasBuilding = isMine && parcel?.level >= 1
  // Una obra en marcha manda sobre todo lo demás: mientras dura, lo único que se puede hacer con
  // la parcela es esperar, apurar o cancelar.
  const working = isMine && !!parcel?.building

  // El suelo libre es una batalla, así que se lleva el panel entero y no una línea y un botón.
  if (isFree) {
    return (
      <BattlePanel
        selected={selected}
        parcel={parcel}
        player={player}
        config={config}
        briefing={briefing}
        busy={busy}
        onSiege={onSiege}
      />
    )
  }

  // Sin coordenadas en ningún sitio: la celda está resaltada en el mapa justo al lado, así
  // que escribir (x, y) otra vez solo ocupa la línea que podría llevar el edificio.
  return (
    <>
      {working && (
        <WorkPanel
          parcel={parcel} balances={balances} busy={busy}
          onCancel={onCancel} onRush={onRush}
        />
      )}

      {!working && isMine && parcel?.level < 1 && (
        <>
          <p className="note">Parcela tuya, nivelada y sin construir.</p>
          <button type="button" className="btn btn-go btn-block" onClick={onShowBuildings}>
            <Glyph name="build" size={13} />
            Ver edificios
          </button>
        </>
      )}

      {hasBuilding && parcel.battery && (
        <BatteryPanel
          parcel={parcel} busy={busy} aiming={aiming}
          onAimStart={onAimStart} onCease={onCease}
        />
      )}

      {hasBuilding && (
        <BuildingPanel
          parcel={parcel} player={player} balances={balances}
          busy={busy} onCollect={onCollect} onUpgrade={onUpgrade}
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
        <div className="card-frame" style={{ borderColor: '#B8862F66' }}>
          <BuildingArt kind={parcel.blueprint} size={40} level={parcel.building.to} />
        </div>
        <div style={{ minWidth: 0 }}>
          <p className="card-title">{parcel.blueprint_name}</p>
          <p className="card-sub" style={{ color: '#D9A94A' }}>
            {raising ? 'En obra' : `En obra · a serie ${parcel.building.to}`}
          </p>
        </div>
      </div>

      <div className="track">
        <div className="track-fill" style={{ background: '#D9A94A', width: `${done * 100}%` }} />
      </div>
      <div className="stat">
        <span className="stat-label">Listo en</span>
        <span className="stat-value" style={{ color: '#D9A94A' }}>{formatLeft(left)}</span>
      </div>

      <p className="note">
        La cuadrilla está aquí, así que <strong>no puede estar en otra obra</strong>. Una grúa
        añade otra.
      </p>

      <button
        type="button"
        className="btn btn-block"
        disabled={busy || !affordable}
        onClick={onRush}
        title="Terminarla ahora. Sale caro a propósito."
      >
        <Glyph name="upgrade" size={13} />
        Terminar ya
        <AmountTags amounts={{ money: rush }} wallet={balances} />
      </button>
      <button type="button" className="btn btn-block" disabled={busy} onClick={onCancel}>
        Cancelar la obra
      </button>
      <p className="note">Al cancelar se devuelve el dinero entero. Lo que se pierde es el rato.</p>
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
        <p className="note">Pulsa en el mapa la celda libre que quieras bombardear.</p>
      )}
    </div>
  )
}

function BuildingPanel({ parcel, player, balances, busy, onCollect, onUpgrade }) {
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
  // Lo que valdría el nivel+1. Al lado de cada cifra de ahora y no en un bloque aparte,
  // porque una mejora es un trato - más producción por más consumo - y la única forma de
  // juzgarlo es contra lo que el edificio hace hoy.
  const next = parcel.next_level ?? null

  return (
    <div className="card">
      <div className="card-head">
        <div className="card-frame" style={{ borderColor: `${output.color}66` }}>
          <BuildingArt kind={parcel.blueprint} size={40} level={parcel.level} />
        </div>
        <div style={{ minWidth: 0 }}>
          <p className="card-title">{parcel.blueprint_name}</p>
          {/*
            El nivel, solo en los talleres. Un edificio de recursos ya no sube de nivel — la única
            forma de producir más es conquistar y poner otro — así que un «Nivel 1» permanente sería
            una cifra que nunca cambia ocupando la línea que describe el edificio.
          */}
          {isPost && (
            <p className="card-sub" style={{ color: output.color }}>Serie {parcel.level}</p>
          )}
        </div>
      </div>

      {/*
        Aquí iba el aviso de «parado por falta de suministro». Se ha ido con el modelo: un edificio
        que no se puede sostener ya no se puede construir, así que estar parado dejó de ser un
        estado alcanzable. El aviso llega antes, en el botón de construir.
      */}

      {isPost ? (
        <SoldierStats soldier={soldier} next={next} />
      ) : banks ? (
        <>
          <div className="track">
            <div
              className="track-fill"
              style={{
                background: output.color,
                width: `${capacity > 0 ? Math.min(100, (pending / capacity) * 100) : 0}%`,
              }}
            />
          </div>
          <div className="stat">
            <span className="stat-label">En el silo</span>
            <span className="stat-value" style={{ color: output.color }}>
              {formatAmount(pending)} / {formatAmount(capacity)}
              {next && <span className="stat-next">→ {formatAmount(next.capacity)}</span>}
            </span>
          </div>
          <div className="stat">
            <span className="stat-label">Produce</span>
            <span className="stat-value" style={{ color: output.color }}>
              {formatAmount(perHour(parcel.rate))}/h
              {next && <span className="stat-next">→ {formatAmount(perHour(next.rate))}/h</span>}
            </span>
          </div>
        </>
      ) : (
        <div className="stat">
          <span className="stat-label">Produce</span>
          <span className="stat-value" style={{ color: output.color }}>
            {formatAmount(perHour(parcel.rate))}/h
            {next && <span className="stat-next">→ {formatAmount(perHour(next.rate))}/h</span>}
          </span>
        </div>
      )}

      {/* Por hora, como los indicadores de arriba: son las mismas cifras y hay que poder
          compararlas sin multiplicar nada. */}
      <div className="stat">
        <span className="stat-label">Consume</span>
        <span className="stat-value">
          <AmountTags amounts={parcel.upkeep} perHour />
          {next && Object.keys(next.upkeep).length > 0 && (
            <span className="stat-next">
              → <AmountTags amounts={next.upkeep} perHour muted />
            </span>
          )}
        </span>
      </div>

      {next && (
        <p className="note">Atenuado, lo que haría en <strong>serie {next.level}</strong>.</p>
      )}

      {!isPost && (
        <p className="note">
          Un edificio de recursos no sube de nivel: para producir más,{' '}
          <strong>conquista otra parcela y pon otro</strong>.
        </p>
      )}

      {banks && (
        <button
          type="button"
          className={`btn btn-block${pending >= 1 ? ' btn-go' : ''}`}
          disabled={busy || pending < 1}
          onClick={onCollect}
        >
          <Glyph name="harvest" size={13} />
          Recolectar {pending >= 1 ? `(+${formatAmount(pending)})` : ''}
        </button>
      )}

      {parcel.next_upgrade_cost && (
        <button
          type="button"
          className="btn btn-block"
          disabled={busy || !canAfford(balances, parcel.next_upgrade_cost)}
          onClick={onUpgrade}
        >
          <Glyph name="upgrade" size={13} />
          {isPost ? 'Ascender a' : 'Nivel'} {parcel.level + 1}
          <AmountTags amounts={parcel.next_upgrade_cost} wallet={balances} />
        </button>
      )}
    </div>
  )
}

/**
 * El autómata que está en esta parcela.
 *
 * Dos cifras, que son las dos que un nivel compra... o mejor dicho, la que compra: el daño.
 * No hay condición ni forma que mirar, porque un autómata no tiene vida - lo que se pierde en
 * un asedio es terreno.
 */
function SoldierStats({ soldier, next }) {
  if (!soldier) {
    return (
      <p className="note">Taller sin autómata. No debería pasar: vuelve a cargar la página.</p>
    )
  }

  return (
    <>
      <div className="stat">
        <span className="stat-label">Dispara</span>
        <span className="stat-value" style={{ color: '#FFB894' }}>
          {Number(soldier.power)} por ronda
          {next?.power && <span className="stat-next">→ {Number(next.power)}</span>}
        </span>
      </div>
      <div className="stat">
        <span className="stat-label">Alcance</span>
        <span className="stat-value">{formatReach(soldier.reach)} casillas</span>
      </div>
      {soldier.deployed && (
        <p className="note">Está en el frente, colocado en un tablero de asedio.</p>
      )}
    </>
  )
}

function OriginPanel({ origin, config, player, busy, onClaim }) {
  const market = config?.market
  const stipend = liveStipend(player, market)
  const cap = Number(market?.stipend_cap ?? 0)
  const money = resourceMeta('money')

  return (
    <>
      <div className="card-head">
        <div className="card-frame">
          <BuildingArt kind="core" size={40} />
        </div>
        <p className="card-title">{origin.name}</p>
      </div>
      <p className="note">
        El centro de la colonia: terreno neutral y permanente que nadie puede conquistar,
        dentro de tu muralla. Siempre sirve de referencia.
      </p>

      <div className="card" style={{ marginTop: 10 }}>
        <p className="section-title">
          <Glyph name="stipend" size={13} /> Subvención
        </p>
        <p className="note">
          Ingreso mínimo garantizado, para que la colonia nunca se quede sin salida. Rinde{' '}
          {formatAmount(perHour(market?.stipend_rate))} monedas a la hora hasta {formatAmount(cap)}.
        </p>
        <div className="track">
          <div
            className="track-fill"
            style={{ background: money.color, width: `${cap > 0 ? Math.min(100, (stipend / cap) * 100) : 0}%` }}
          />
        </div>
        <div className="stat">
          <span className="stat-label">Acumulado</span>
          <span className="stat-value" style={{ color: money.color }}>
            {formatAmount(stipend)} / {formatAmount(cap)}
          </span>
        </div>
        <button
          type="button"
          className={`btn btn-block${stipend >= 1 ? ' btn-go' : ''}`}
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
