import AmountTags from './AmountTags'
import BattlePanel from './BattlePanel'
import OperationPanel from './OperationPanel'
import ForgePanel from './ForgePanel'
import Glyph from './Glyph'
import LevelTable from './LevelTable'
import BuildingArt from './BuildingArt'
import { liveHarvest, liveStipend, liveMoney, livePending } from '../game/economy'
import { canAfford, formatAmount, perHour, resourceMeta } from '../game/resources'
import { formatLeft, liveLeft, liveProgress } from '../game/clock'
import { operationAt, tradeName, workYield } from '../game/operations'
import { useTicker } from '../hooks/useTicker'
import { formatReach } from '../game/spot'
import { arenaCell, arenaTier, cacheKey } from '../game/terrain'

export default function ParcelPanel({
  selected, parcel, player, config, busy, briefing,
  // Las escaleras de niveles, por la tabla del edificio elegido. Van aparte del catálogo
  // porque el catálogo esconde los talleres. Ver `LevelTable` y `views.list_ladders`.
  ladders,
  onSiege, onUpgrade, onCollect, onCollectAll, onClaim, onShowBuildings, onCancel, onRush,
  colony,
  aiming, onAimStart, onCease,
  onOpenWork, onAssign, onCrew, onAbandonWork,
  onAttach,
  // El autómata humanoide y las dos cosas que se le hacen dentro de su taller. Ver `ForgePanel`.
  robot, onPart, onRename, onEnterArena,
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

  /*
   * El suelo libre se lleva el panel entero, y **cuál de los dos lo decide el servidor**.
   *
   * `config.conquest.mode` es el mismo interruptor que abre y cierra las puertas de la API (ver
   * `GAME_CONQUEST_MODE`), así que el cliente no tiene una opinión propia sobre cómo se conquista:
   * enseña el panel del modo que este servidor juega. Con eso, recuperar el tower defence es
   * cambiar una variable de entorno y recargar — no hay una segunda decisión escondida aquí.
   */
  if (isFree) {
    /*
     * **Y si la celda esconde algo, no hay obra que abrir: hay que bajar.**
     *
     * Va antes del panel de la obra a propósito: la brigada no puede tomar una arena (el servidor lo
     * rechaza, ver `views.start_operation`), así que ofrecer el plan de fases aquí sería ofrecer un
     * botón que contesta que no. Lo que esta celda pide es al autómata.
     */
    if (arenaCell(selected.x, selected.y, config, player?.map_seed)) {
      return (
        <ArenaCard
          selected={selected}
          parcel={parcel}
          config={config}
          robot={robot}
          seed={player?.map_seed}
          busy={busy}
          onEnter={() => onEnterArena?.(selected.x, selected.y)}
        />
      )
    }
    if ((config?.conquest?.mode ?? 'operations') === 'operations') {
      return (
        <>
          <OperationPanel
            selected={selected}
            briefing={briefing}
            operation={operationAt(player, selected.x, selected.y)}
            player={player}
            config={config}
            busy={busy}
            onOpen={() => onOpenWork?.(selected)}
            // **Las opciones viajan en un objeto, y es por esto.** Este adaptador reenviaba dos
            // argumentos posicionales, así que cuando el panel aprendió a mandar «todas las plazas»
            // con un tercero, el tercero se quedaba aquí: el botón «máx» metía una sola máquina y
            // parecía un `+` con otro nombre. Con un objeto no hay orden que respetar ni hueco donde
            // perder una opción nueva — un adaptador que reenvía a mano es justo donde pasa.
            onAssign={(soldier, options) => onAssign?.(selected, soldier, options)}
            onCrew={() => onCrew?.(selected)}
            onAbandon={onAbandonWork}
          />
        </>
      )
    }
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
          <button
            type="button"
            className="btn btn-go btn-block"
            onClick={onShowBuildings}
            data-coach="show-buildings"
          >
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

      {/*
        **La Fragua no tiene ficha de edificio: tiene un taller dentro.**

        Pulsar el edificio *es* entrar, y lo que sale es el autómata con sus piezas. No hay una
        pestaña nueva ni un botón de «entrar» porque no hacen falta: en un mapa donde pulsar un banco
        lo cobra y pulsar una obra la abre, pulsar la casa de tu personaje tiene que enseñártelo.
      */}
      {hasBuilding && parcel.blueprint === 'fragua' && (
        <ForgePanel
          robot={robot}
          wallet={balances?.money}
          busy={busy}
          onPart={onPart}
          onRename={onRename}
        />
      )}

      {hasBuilding && parcel.blueprint !== 'fragua' && (
        <BuildingPanel
          parcel={parcel} player={player} balances={balances} config={config}
          busy={busy} onCollect={onCollect} onCollectAll={onCollectAll} onUpgrade={onUpgrade}
          colony={colony} market={config?.market} onAttach={onAttach}
          ladder={ladders?.[parcel.blueprint] ?? null}
        />
      )}
    </>
  )
}

/**
 * **La tarjeta de una arena**: qué esconde, cuánto aprieta y el botón de bajar.
 *
 * Es corta a propósito. Lo que hay que decidir aquí es una sola cosa —bajo o no bajo— y lo que
 * ayuda a decidirla no es una tabla de oleadas: es saber **a por qué vas** (un hallazgo tiene
 * nombre; un cofre es un cofre) y **con quién bajas** (tu autómata, con su nivel). El detalle de la
 * pelea está dentro, y dentro se puede salir sin pagar nada.
 */
function ArenaCard({ selected, parcel, config, robot, seed, busy, onEnter }) {
  const find = cacheKey(selected.x, selected.y, config, seed)
  const tier = arenaTier(selected.x, selected.y, config)
  const ring = Number(parcel?.ring ?? 0)
  return (
    <>
      <div className="card-head">
        <div className="card-frame" style={{ borderColor: '#7FD8F766' }}>
          <Glyph name="sword" size={22} />
        </div>
        <div style={{ minWidth: 0 }}>
          <p className="card-title">{find ? 'Hay algo enterrado' : 'Un cofre'}</p>
          <p className="card-sub" style={{ color: '#7FD8F7' }}>
            arena · tramo {tier}{ring ? ` · anillo ${ring}` : ''}
          </p>
        </div>
      </div>

      <p className="note">
        Esta celda no se trabaja: <strong>se pelea</strong>. Baja tu autómata y despeja las oleadas
        que hay dentro; si ganas, la celda es tuya y lo que esconde también.
      </p>

      {robot ? (
        <>
          <div className="stat">
            <span className="stat-label">Tu autómata</span>
            <span className="stat-value">{robot.name} · nivel {robot.level}</span>
          </div>
          <div className="stat">
            <span className="stat-label">Salud</span>
            <span className="stat-value">{Math.round(Number(robot.stats?.health ?? 0))}</span>
          </div>
          <button
            type="button"
            className="btn btn-go btn-block"
            disabled={busy}
            onClick={onEnter}
            data-coach="enter-arena"
          >
            <Glyph name="sword" size={13} /> Bajar a la arena
          </button>
        </>
      ) : (
        <p className="alarm">
          <strong>Todavía no tienes autómata.</strong> Se construye su taller —La Fragua, de 2×2
          casillas— y sale de él.
        </p>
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

function BuildingPanel({
  parcel, player, colony, market, balances, busy, onCollect, onCollectAll, onUpgrade, config,
  onAttach, ladder,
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
  // Lo que valdría el nivel+1. Al lado de cada cifra de ahora y no en un bloque aparte,
  // porque una mejora es un trato - más producción por más consumo - y la única forma de
  // juzgarlo es contra lo que el edificio hace hoy.
  const next = parcel.next_level ?? null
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
  const host = parcel.blueprint === 'cochera' ? (parcel.attached_to ?? null) : null
  const elsewhere = parcel.blueprint === 'cochera'
    ? workshopsTouching(parcel, colony).filter((shop) => shop.x !== host?.x || shop.y !== host?.y)
    : []

  return (
    <div className="card">
      <div className="card-head">
        <div className="card-frame" style={{ borderColor: `${output.color}66` }}>
          <BuildingArt kind={parcel.blueprint} size={40} level={parcel.level} />
        </div>
        <div style={{ minWidth: 0 }}>
          <p className="card-title">{parcel.blueprint_name}</p>
          {/*
            El nivel, en los dos. En un taller es su **serie**, que es lo que decide lo que pega la
            máquina; en un productor es cuánto rinde la celda. Aquí estaba escrito que un edificio
            de recursos no subía de nivel y que la única forma de producir más era conquistar y
            poner otro: dejó de ser verdad cuando los productores abrieron escalera, y ahora las
            dos formas de producir más conviven — más celdas o mejores celdas.
          */}
          <p className="card-sub" style={{ color: output.color }}>
            {isPost ? 'Serie' : 'Nivel'} {parcel.level}
          </p>
        </div>
      </div>

      {/*
        **Una cochera dice de quién es.** No es una vecina del taller: es una parte suya. Da su plaza
        a ése y a ninguno más, se muda con él, y si toca dos talleres el juego tiene que decir cuál
        de los dos se la queda — porque el reparto por omisión (el que va corto de plazas) acierta a
        menudo, pero no siempre. De ahí el botón: cambiar de taller es gratis y no derriba nada.

        En el mapa la misma cosa se ve sin leer: la rampa de hormigón va de la cochera a su taller.
      */}
      {parcel.blueprint === 'cochera' && (
        <div className="garage-note">
          {host ? (
            <p className="note">
              Forma parte del <strong>{host.name ?? 'taller'}</strong>: le da{' '}
              {/* **Las plazas de su nivel**, no «una plaza». Desde que se amplían, una cochera de
                  nivel 3 vale tres máquinas más a la vez, y decir «una» donde el juego cuenta tres
                  es la clase de texto que hace que nadie se crea el panel. */}
              <strong>{parcel.level} plaza{parcel.level === 1 ? '' : 's'}</strong> y se muda con él.
              {parcel.next_upgrade_cost && ' Ampliarla da una más.'}
            </p>
          ) : (
            <p className="alarm">
              <strong>No es de ningún taller</strong>, así que no da ninguna plaza. Múdala a una
              casilla pegada a uno — diagonales incluidas.
            </p>
          )}
          {elsewhere.length > 0 && onAttach && (
            <p className="note">
              {host ? 'Pasarla a' : 'Adherirla a'}:{' '}
              {elsewhere.map((shop) => (
                <button
                  key={`${shop.x},${shop.y}`}
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => onAttach({ x: parcel.x, y: parcel.y }, { x: shop.x, y: shop.y })}
                >
                  {shop.name}
                </button>
              ))}
            </p>
          )}
        </div>
      )}

      {/*
        Aquí iba el aviso de «parado por falta de suministro». Se ha ido con el modelo: un edificio
        que no se puede sostener ya no se puede construir, así que estar parado dejó de ser un
        estado alcanzable. El aviso llega antes, en el botón de construir.
      */}

      {isPost ? (
        <SoldierStats soldier={soldier} next={next} config={config} />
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
      ) : parcel.resource ? (
        <div className="stat">
          <span className="stat-label">Produce</span>
          <span className="stat-value" style={{ color: output.color }}>
            {formatAmount(perHour(parcel.rate))}/h
            {next && <span className="stat-next">→ {formatAmount(perHour(next.rate))}/h</span>}
          </span>
        </div>
      ) : null}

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
        <p className="note">
          Atenuado, lo que haría en{' '}
          <strong>{isPost ? 'serie' : 'nivel'} {next.level}</strong>.
        </p>
      )}

      {/*
        Y aquí iba la nota de «un edificio de recursos no sube de nivel: conquista otra parcela y
        pon otro». Se ha ido con el techo: los cuatro productores llegan al nivel 10, y subir es la
        otra mitad de la respuesta a «quiero producir más». La nota que falta ahora la dice el
        propio trato, que está justo encima: más producción por más consumo, y un precio que crece
        más deprisa que las dos.
      */}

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

      {/*
        El recolector: su panel **es** el botón... y ya no es el único.

        Cobra todos los bancos de la colonia de una vez, que es lo único que hace. Va aquí y no en el
        HUD a propósito: cuando el botón estaba arriba, dónde tuvieras los bancos daba exactamente
        igual. Estando en el edificio hay que ir a él — o al menos pulsarlo — y sobre todo hay que
        **haberlo encontrado**, que es lo que convierte la comodidad en un premio.

        Lo que ha cambiado es que **pulsar el edificio en el mapa ya cobra**, sin pasar por aquí: el
        premio era ahorrar clics y este panel cobraba tres por los que ahorraba. Ver
        `harvestsOnClick`. Este botón se queda porque es donde se lee la cifra exacta antes de
        decidir, que en el mapa solo se ve como chapa.
      */}
      {parcel.blueprint === 'recolector' && (
        <button
          type="button"
          className={`btn btn-block${waiting >= 1 ? ' btn-go' : ''}`}
          disabled={busy || waiting < 1}
          onClick={onCollectAll}
          title="Cobra de golpe todos los bancos de la colonia"
        >
          <Glyph name="harvest" size={13} />
          Cobrar toda la colonia {waiting >= 1 ? `(+${formatAmount(waiting)})` : ''}
        </button>
      )}

      {parcel.next_upgrade_cost && (
        <button
          type="button"
          className="btn btn-block"
          disabled={busy || !canAfford(balances, parcel.next_upgrade_cost)}
          onClick={onUpgrade}
          data-coach="upgrade"
        >
          <Glyph name="upgrade" size={13} />
          {isPost ? 'Ascender a' : 'Nivel'} {parcel.level + 1}
          <AmountTags amounts={parcel.next_upgrade_cost} wallet={balances} />
        </button>
      )}

      {/* Y **abajo**, la escalera entera: nivel, coste y producción. Va la última porque es
          consulta y no acción — lo que se hace con esta parcela está arriba y a un dedo — y
          justo debajo del botón porque la fila del siguiente nivel es la que ese botón cobra. */}
      <LevelTable
        rows={ladder}
        level={parcel.level}
        wallet={balances}
        isPost={isPost}
        resource={parcel.resource}
        config={config}
        // La cochera: su escalera se lee en plazas, que es lo único que compra.
        slots={parcel.blueprint === 'cochera'}
      />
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

function SoldierStats({ soldier, next, config }) {
  if (!soldier) {
    return (
      <p className="note">Taller sin autómata. No debería pasar: vuelve a cargar la página.</p>
    )
  }
  /*
   * **Las dos cifras cambian con el modo de conquista.** En una obra un autómata no dispara ni tiene
   * alcance: cava. Enseñar «2 por ronda · 2 casillas» en el modo obra es enseñar las estadísticas de
   * un juego que no se está jugando — y encima es la tarjeta que el tour señala cuando toca subir el
   * taller, así que es justo donde una cifra que no significa nada hace más daño.
   */
  const works = (config?.conquest?.mode ?? 'operations') === 'operations'
  const yields = (level) => workYield(level, config)

  return (
    <>
      <div className="stat">
        <span className="stat-label">{works ? 'Rinde' : 'Dispara'}</span>
        <span className="stat-value" style={{ color: '#FFB894' }}>
          {works
            ? `${yields(soldier.level)} por segundo`
            : `${Number(soldier.power)} por ronda`}
          {works
            ? next && <span className="stat-next">→ {yields(next.level)}</span>
            : next?.power && <span className="stat-next">→ {Number(next.power)}</span>}
        </span>
      </div>
      <div className="stat">
        <span className="stat-label">{works ? 'Oficio' : 'Alcance'}</span>
        <span className="stat-value">
          {works ? tradeName(soldier.role) : `${formatReach(soldier.reach)} casillas`}
        </span>
      </div>
      {works && (
        <p className="note">
          El doble en su fase, y sube con la serie. Las <strong>plazas</strong> son cuántas máquinas
          puede tener fuera a la vez.
          {Number(soldier.garage ?? 0) > 0 && (
            <>
              {' '}De ésas, <strong>{soldier.garage}</strong> {soldier.garage === 1 ? 'la da' : 'las dan'}{' '}
              {soldier.garage === 1 ? 'una cochera' : 'sus cocheras'} — las que son{' '}
              <strong>suyas</strong>: forman parte del taller, se ven unidas a él por una rampa y se
              mudan con él.
            </>
          )}
        </p>
      )}
      {soldier.deployed && !works && (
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
