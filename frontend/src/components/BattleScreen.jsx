import { useEffect, useMemo, useState } from 'react'
import Glyph from './Glyph'
import ResourceIcon from './ResourceIcon'
import SiegeCanvas from './SiegeCanvas'
import AutomatonArt from './AutomatonArt'
import { formatReach } from '../game/spot'

/**
 * Las cifras que definen a una unidad, según lo que hace.
 *
 * Un mortero con «4 de daño» al lado de un tirador con «4 de daño» miente: el del mortero cae
 * cada seis rondas sobre un área. Y una criogénica con «0 de daño» parece rota. Así que cada rol
 * enseña lo suyo.
 */
function roleStats(soldier) {
  const role = soldier.role ?? soldier.type?.role ?? 'shooter'
  if (role === 'freezer') {
    return (
      <>
        <span><Glyph name="stable" size={10} /> congela</span>
        <span><Glyph name="reach" size={10} /> {formatReach(soldier.reach)}</span>
      </>
    )
  }
  if (role === 'mortar') {
    return (
      <>
        <span><Glyph name="sword" size={10} /> {Number(soldier.power)} en área</span>
        <span><Glyph name="clock" size={10} /> cada {soldier.cadence ?? 6}</span>
        <span><Glyph name="reach" size={10} /> {formatReach(soldier.reach)}</span>
      </>
    )
  }
  return (
    <>
      <span><Glyph name="sword" size={10} /> {Number(soldier.power)}</span>
      <span><Glyph name="reach" size={10} /> {formatReach(soldier.reach)}</span>
    </>
  )
}

const OUTCOMES = {
  won: { label: 'Parcela conquistada', colour: '#7FC96B' },
  lost: { label: 'Terreno perdido', colour: '#FF9F7F' },
  abandoned: { label: 'Asedio abandonado', colour: '#E0A33A' },
}

/**
 * La pantalla de asedio: la arena a pantalla completa y una barra lateral.
 *
 * Ya no hay barra superior. Tenía el título, el porcentaje de control, dos botones y, en la
 * bandeja, cuatro párrafos explicando cómo se juega — y todo eso comía sitio del tablero, que
 * es donde está el juego. Las instrucciones se han ido a la pestaña de ayuda, que es su sitio.
 *
 * Lo que queda en la barra: **tus tropas como fichas, un play y un abandonar.** Más el
 * medidor de control, que es una decisión consciente: no es una instrucción, es el marcador —
 * sin él no sabes si estás ganando y el botón de oleada sería a ciegas.
 *
 * La reproducción de la oleada la lleva `SiegeCanvas` con su propio bucle. Antes vivía aquí y
 * escribía estado de React sesenta veces por segundo, lo que repintaba toda la pantalla en
 * cada fotograma: de ahí venían los tirones al avanzar las tropas.
 */
export default function BattleScreen({
  siege, player, config, wave, busy, error, onPlace, onRecall, onWave, onAbandon, onSettle,
  onLeave, onCharge, onWire, leaving = false,
}) {
  // **Nada elegido de salida.** Antes la bandeja preseleccionaba al mejor autómata, que con un
  // plantel gratis era inofensivo; ahora plantar cuesta dinero, así que un clic distraído sobre
  // el tablero gastaría presupuesto que el jugador no quería gastar. Se elige, y entonces se
  // lleva en el cursor.
  const [picked, setPicked] = useState(null)
  const [playing, setPlaying] = useState(false)
  const [liveControl, setLiveControl] = useState(null)
  // La grabación ya vista hasta el final. El resultado del asedio espera a esto, para que la
  // oleada que lo decide se juegue en vez de quedar sustituida por su propio veredicto.
  //
  // Se guarda el **número** de oleada, no el objeto. Al terminar de verse se liquida contra el
  // servidor y la respuesta trae el botín, que se pega sobre la grabación — y eso crea un objeto
  // nuevo. Comparando objetos, el cartel de resultado no aparecería nunca.
  const [played, setPlayed] = useState(null)

  const board = siege?.board
  const frames = wave?.frames ?? []
  const finished = siege && !siege.active
  const number = wave?.number ?? 0
  const settled = finished && (frames.length === 0 || played === number)

  const enemyMax = useMemo(
    () => new Map((wave?.enemies ?? []).map((enemy) => [enemy.id, Number(enemy.health)])),
    [wave],
  )
  /**
   * La casta de cada bicho, sacada del padrón de la oleada.
   *
   * El servidor manda la casta **una vez por bicho** en `wave.enemies` y no en cada tick, que es lo
   * correcto: no cambia durante la oleada, y repetirla ciento sesenta veces por cuerpo engordaría la
   * grabación por nada.
   *
   * Y hasta ahora nadie la leía. El tablero dibujaba a todos como milicia con un comentario que
   * decía «el tipo llegará en el frame cuando exista la plantilla de mobs» — la plantilla existe
   * desde hace cinco castas, así que el juego venía simulando saltadores, tanques y escupidores y
   * pintándolos todos iguales. Con esto se encienden las seis siluetas de golpe, la reina incluida.
   */
  const casteOf = useMemo(
    () => new Map((wave?.enemies ?? []).map((enemy) => [enemy.id, enemy.caste])),
    [wave],
  )

  // Cada grabación nueva se reproduce una vez, de principio a fin.
  useEffect(() => {
    if (frames.length) setLiveControl(null)
  }, [frames, wave])

  const control = liveControl != null ? liveControl : Number(siege?.control ?? 0)
  // El techo del terreno. Con un búnker son 125 y no 100, así que la barra tiene que escalar con
  // lo que diga el asedio: con 100 cableado, un asedio con búnker empezaría con la barra rebosando
  // y perder los primeros 25 puntos no se vería.
  const ceiling = Math.max(1, Number(siege?.ceiling ?? 100))
  // Las cargas fabricadas y sin gastar. Vienen con el jugador y no con el asedio: se fabrican en el
  // mapa y se gastan aquí.
  const charges = Number(player?.charges ?? 0)
  // Las alambradas puestas para la oleada que viene, y lo que cuesta cada una.
  const wires = siege?.wires ?? []
  const wireCost = Number(siege?.wire_cost ?? 0)
  const holdAt = Number(siege?.hold_at ?? 50)
  const holding = control >= holdAt

  // Quién está en el tablero. Un asedio terminado ya ha mandado los autómatas al taller, así que
  // para la oleada que lo cerró el tablero sale del propio reparto de la grabación: si no, el
  // combate decisivo se juega en terreno vacío con atacantes muriendo de disparos de nadie.
  const deployed = (finished && wave?.units?.length ? wave.units : siege?.units) ?? []
  // **Cuántas** copias de cada taller hay en el tablero, no si hay alguna. Era un conjunto cuando
  // un taller solo podía poner una máquina; con las plazas de la escalera de hitos, un trípode de
  // serie 5 pone dos, y con un conjunto la segunda no se podía ni elegir.
  const onBoard = useMemo(() => {
    const counts = new Map()
    deployed.forEach((unit) => counts.set(unit.soldier, (counts.get(unit.soldier) ?? 0) + 1))
    return counts
  }, [deployed])

  // Mejor primero, para que pulsar sin leer coja al veterano.
  const roster = useMemo(
    () => [...(player?.soldiers ?? [])].sort((a, b) => b.level - a.level), [player],
  )
  // Los controles de la reproducción. Estado local: qué se ve y a qué ritmo no cambia nada del
  // asedio, que lo decide el servidor.
  const [paused, setPaused] = useState(false)
  const [fast, setFast] = useState(false)
  const [auto, setAuto] = useState(false)
  // Saltar al final de una oleada **ya no es un botón del juego**. Se queda como herramienta de
  // depuración — ver `debug` más abajo — porque para probar un cambio de equilibrio es
  // impagable, y para jugar es lo contrario de lo que el asedio quiere: la oleada hay que
  // comérsela entera, que es de donde sale la tensión de decidir si refuerzas o aguantas.
  const [skip, setSkip] = useState(0)
  // La carga de demolición, armada y esperando una casilla. Una por asedio, así que en cuanto se
  // suelta el botón desaparece.
  const [charging, setCharging] = useState(false)
  // Cableando: el siguiente clic en el camino pone o quita alambrada, y sigue armado para poner
  // varias seguidas.
  const [wiring, setWiring] = useState(false)
  const [resolving, setResolving] = useState(false)
  // Los mandos de depuración: el resolutor de oleadas. Sale si el servidor concede sus
  // herramientas — el mismo interruptor que hace aparecer la obra instantánea en el mapa — o si se
  // pide con `?debug`. Las dos puertas y no una: `?debug` sigue valiendo para mirar algo en un
  // servidor que no las concede, y en desarrollo no hay que acordarse de la URL.
  const debug = useMemo(() => {
    if (config?.debug?.tools) return true
    try {
      return new URLSearchParams(window.location.search).has('debug')
    } catch { return false }
  }, [config])

  const slotsOf = (s) => Math.max(1, Number(s.slots ?? 1))
  const outOf = (s) => onBoard.get(s.id) ?? 0
  const free = roster.filter((s) => outOf(s) < slotsOf(s))
  const chosen = roster.find((s) => s.id === picked) ?? null

  // Lo elegido deja de estarlo en cuanto ya no se puede plantar: se acaba de depositar, o el
  // asedio se ha cerrado. Así el cursor nunca lleva algo que no se puede soltar.
  useEffect(() => {
    if (picked != null && !free.some((s) => s.id === picked)) setPicked(null)
  }, [free, picked])

  /**
   * El encadenado automático.
   *
   * Con la casilla marcada, en cuanto una oleada termina de verse y se liquida, sale la siguiente.
   * Se dispara del **estado que llega del servidor** — el asedio sigue activo, ya no se está
   * reproduciendo nada y quedan oleadas — y no de un temporizador: encadenar con un `setTimeout`
   * después de `onPlayed` lanzaría la oleada antes de que la liquidación hubiera vuelto, y el
   * servidor la rechazaría o la resolvería con el control de antes.
   *
   * Y se para solo en los tres casos en los que tiene que pararse: asedio cerrado, tablero vacío o
   * jugador que ha pausado. Un automático que no se pueda interrumpir es una trampa.
   */
  useEffect(() => {
    if (!(auto || resolving) || paused || busy || playing || finished) return
    if (!siege?.active || (siege.wave ?? 0) >= (siege.total_waves ?? 3)) return
    if (deployed.length === 0) return
    // Un latido de margen: da tiempo a leer el marcador entre oleadas, que si no se encadenan
    // tan seguidas que no se ve lo que ha pasado. Resolviendo en depuración no hay nada que leer.
    const timer = setTimeout(() => onWave?.(), resolving ? 0 : 900)
    return () => clearTimeout(timer)
  }, [auto, resolving, paused, busy, playing, finished, siege, deployed.length, onWave])

  /**
   * El resolutor de depuración: se come el asedio entero sin reproducir nada.
   *
   * Se apoya en las dos piezas que ya existen — el encadenado automático lanza la oleada siguiente
   * y el salto cierra la que está corriendo — así que no hay una segunda ruta que pueda
   * desincronizarse de la de verdad: resuelve exactamente lo mismo que resolvería jugando, solo
   * que sin verlo.
   */
  useEffect(() => {
    if (!resolving) return
    if (finished || !siege?.active) { setResolving(false); return }
    if (playing) setSkip((n) => n + 1)
  }, [resolving, playing, finished, siege])

  const budget = Number(siege?.budget ?? 0)
  const cost = chosen ? Number(chosen.deploy_cost ?? 0) : 0
  const affordable = !chosen || budget >= cost

  const outcome = settled ? OUTCOMES[siege.outcome] ?? OUTCOMES.lost : null
  // Solo la respuesta que cerró el asedio trae el pago, y es la misma en la que llega la
  // oleada ganadora, así que se lee de ahí y no del asedio.
  const loot = Number(wave?.loot ?? 0)

  return (
    <div className={`battle-shell${leaving ? ' is-leaving' : ''}`}>
      {/*
        La cortina de polvo. Al entrar arranca opaca y se asienta; al salir sube. Es lo que hace
        que el corte entre el mapa y el tablero se lea como un descenso y no como un cambio de
        pantalla, y va en el color del regolito y no en negro: no es una escena nueva, es el mismo
        planeta más de cerca.
      */}
      <div className={`dust-veil${leaving ? ' is-rising' : ''}`} />

      <SiegeCanvas
        board={board}
        // La geometría de la colocación —medio ancho del camino, separación mínima y el enganche
        // del cursor— la decide el servidor y viaja en la configuración. Ver `siege.spot_trouble`.
        limits={config?.siege ?? {}}
        // Con la primera oleada lanzada, lo plantado se queda: colocar es un borrador hasta que
        // empieza el asalto y una decisión a partir de ahí. La regla la aplica el servidor; esto
        // solo evita ofrecer un gesto que va a ser rechazado.
        committed={(siege?.wave ?? 0) >= 1}
        units={deployed}
        frames={frames}
        wave={wave}
        holding={holding}
        enemyMax={enemyMax}
        casteOf={casteOf}
        canPlace={!finished && chosen != null}
        picked={chosen}
        charging={charging}
        onCharge={(cell) => {
          setCharging(false)
          onCharge?.(cell)
        }}
        wiring={wiring}
        wires={wires}
        onWire={(cell) => onWire?.(cell)}
        affordable={affordable}
        onPlace={(cell, hot) => {
          if (finished || !chosen) return
          setPicked(null)
          onPlace(chosen.id, cell, hot)
        }}
        onRecall={(unit) => !finished && onRecall(unit)}
        speed={paused ? 0 : fast ? 2 : 1}
        skip={skip}
        onPlayingChange={setPlaying}
        onControlChange={setLiveControl}
        onPlayed={() => {
          setPlayed(number)
          // Solo si sigue abierto: un asedio abandonado a mitad de grabación ya no tiene nada
          // pendiente que liquidar, y pedirlo contestaría «no tienes ningún asedio».
          if (siege?.active) onSettle?.()
        }}
        // La grabación se identifica por asedio y número de oleada, no por su lista de ticks: un
        // refuerzo en caliente devuelve otra lista para la *misma* oleada, y eso no tiene que
        // rebobinar la reproducción. Ver el efecto de `recording` en SiegeCanvas.
        recording={`${siege?.x},${siege?.y}:${number}`}
        tickMs={Number(config?.siege?.tick_ms ?? 110)}
        seed={Math.abs((siege?.x ?? 0) * 31 + (siege?.y ?? 0) * 17)}
      />

      {error && <p className="battle-error">{error}</p>}

      {outcome && (
        <div className="arena-outcome">
          <div className="plate riveted arena-outcome-card">
            <p className="arena-outcome-title" style={{ color: outcome.colour }}>
              {outcome.label}
            </p>
            {siege.outcome === 'won' && loot > 0 && (
              <span className="arena-outcome-loot">
                <ResourceIcon resource="money" size={15} />
                {loot.toFixed(0)}
              </span>
            )}
            <button type="button" className="btn btn-go" onClick={onLeave}>
              Volver al mapa
            </button>
          </div>
        </div>
      )}

      <aside className="plate riveted tray">
        <div className="gauge" style={{ padding: '4px 6px 6px' }}>
          <div className="gauge-row">
            <span className="stencil">Terreno · {siege?.wave ?? 0}/{siege?.total_waves ?? 3}</span>
            <span className={`gauge-val${holding ? ' ok' : ' crit'}`}>
              {Math.round((control / ceiling) * 100)}%
            </span>
          </div>
          <div className="gauge-track">
            <div
              className={`gauge-fill${holding ? ' ok' : ' crit'}`}
              style={{ width: `${Math.max(0, Math.min(100, (control / ceiling) * 100))}%` }}
            />
          </div>
        </div>

        <div className="well tray-funds" title="Dinero de este asedio: se gasta plantando y se gana matando">
          <span className="stencil">Fondos</span>
          <span className="tray-coins">
            <ResourceIcon resource="money" size={15} />
            <b>{budget.toFixed(0)}</b>
          </span>
        </div>

        <div className="tray-actions">
          {settled ? (
            <button type="button" className="btn btn-go" onClick={onLeave}>
              Volver
            </button>
          ) : (
            <>
              {/*
                **Play y stop, cada uno con un trabajo.** Eran un botón que cambiaba de significado
                — lanzar, pausar, reanudar — y eso obliga a mirar el icono antes de cada pulsación
                para saber qué va a hacer. Ahora el verde siempre avanza y el gris siempre para.
              */}
              <button
                type="button"
                className="btn btn-go"
                disabled={busy || finished || (playing && !paused)
                  || (!playing && deployed.length === 0)}
                onClick={() => {
                  setWiring(false)
                  return paused ? setPaused(false) : onWave?.()
                }}
                title={!playing && deployed.length === 0
                  ? 'Coloca al menos un autómata'
                  : paused ? 'Reanudar el asalto'
                    : 'Lanzar la oleada. Puedes seguir plantando mientras corre.'}
              >
                <Glyph name={paused ? 'play' : 'sword'} size={13} />
                {paused ? 'Reanudar' : 'Oleada'}
              </button>

              <div className="tray-speed">
                <button
                  type="button"
                  className={`btn btn-sm${fast ? ' is-on' : ''}`}
                  onClick={() => setFast((was) => !was)}
                  title="Al doble de velocidad"
                >
                  <Glyph name="fast" size={12} />
                  ×2
                </button>
                {/*
                  Parar **no** salta al final: congela el asalto donde está. Y para eso sirve, no
                  para descansar — con el tablero quieto se puede plantar, y plantar en caliente es
                  la decisión que un asedio pide de verdad. La oleada hay que comérsela entera.
                */}
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!playing || paused}
                  onClick={() => setPaused(true)}
                  title="Parar el asalto para colocar autómatas"
                >
                  <Glyph name="pause" size={12} />
                  Stop
                </button>
              </div>

              {/*
                La alambrada: lo que se compra cuando ya no quedan plazas que llenar.

                Se arma y **se queda armado**, al contrario que la carga: se ponen varias seguidas
                y desarmarlo entre una y otra sería un clic de más cada vez. Pulsar en una que ya
                está la quita y devuelve el dinero.

                Solo entre oleadas: es una preparación, no una reacción.
              */}
              {wireCost > 0 && (
                <button
                  type="button"
                  className={`btn btn-sm tray-wire${wiring ? ' is-on' : ''}`}
                  disabled={busy || finished || playing}
                  onClick={() => setWiring((was) => !was)}
                  title={`Alambrada: ${wireCost} monedas, ralentiza a lo que la pise y dura una `
                    + 'oleada. Pulsa una puesta para quitarla'}
                >
                  <Glyph name="shield" size={12} />
                  {wiring ? `cableando · ${wires.length}` : `Alambrada ${wireCost}`}
                </button>
              )}

              {/*
                La carga de demolición: **una por asedio**, y solo con la oleada corriendo, que es
                cuando hay algo que reventar. Se arma y el siguiente clic en el tablero la suelta,
                igual que se lleva un autómata en el cursor: es el gesto que el jugador ya conoce.

                No aparece si la colonia no tiene ninguna fabricada. Un botón permanentemente
                apagado enseña una mecánica que no se puede usar y manda a buscar por qué.
              */}
              {charges > 0 && !siege?.charge_used && (
                <button
                  type="button"
                  className={`btn btn-sm tray-charge${charging ? ' is-on' : ''}`}
                  disabled={busy || finished || !playing}
                  onClick={() => setCharging((was) => !was)}
                  title={playing
                    ? 'Soltar una carga de demolición sobre una casilla'
                    : 'Se suelta con la oleada corriendo'}
                >
                  <Glyph name="fast" size={12} />
                  {charging ? 'elige casilla' : `Carga ×${charges}`}
                </button>
              )}

              <label className="tray-auto" title="Encadenar las oleadas sin volver a pulsar">
                <input
                  type="checkbox"
                  checked={auto}
                  onChange={(e) => setAuto(e.target.checked)}
                />
                <span className="stencil">Automático</span>
              </label>

              <button
                type="button"
                className="btn btn-danger"
                disabled={playing || busy || finished}
                onClick={onAbandon}
                title="Abandonar el asedio"
              >
                Abandonar
              </button>

              {/*
                Herramienta de depuración, solo con `?debug` en la URL. Resuelve el asedio entero
                sin reproducir nada, que es lo que hace soportable probar un cambio de equilibrio:
                sin esto, comprobar una escalera de niveles son tres oleadas de vídeo por celda.
                Fuera de la barra de mandos y en otro color, para que nadie la confunda con una
                jugada.
              */}
              {debug && (
                <button
                  type="button"
                  className={`btn btn-sm tray-debug${resolving ? ' is-on' : ''}`}
                  disabled={busy || finished || deployed.length === 0}
                  onClick={() => setResolving(true)}
                  title="Depuración: resolver todas las oleadas de golpe"
                >
                  <Glyph name="fast" size={12} />
                  {resolving ? 'resolviendo…' : 'debug: resolver'}
                </button>
              )}
            </>
          )}
        </div>

        <div className="well tray-list">
          {roster.length === 0 && <p className="note">No tienes autómatas.</p>}
          {roster.map((soldier) => {
            const slots = slotsOf(soldier)
            const out = outOf(soldier)
            const placed = out >= slots
            const price = Number(soldier.deploy_cost ?? 0)
            const broke = !placed && budget < price
            return (
              <button
                key={soldier.id}
                type="button"
                className={`troop${picked === soldier.id ? ' is-picked' : ''}`
                  + `${placed ? ' is-placed' : ''}${broke ? ' is-broke' : ''}`}
                disabled={finished || placed || broke}
                // Pulsar el que ya llevas lo suelta: sin esto, elegir por error obliga a
                // plantarlo en algún sitio para poder dejar de llevarlo.
                onClick={() => setPicked(picked === soldier.id ? null : soldier.id)}
                title={broke ? `Cuesta ${price} y tienes ${budget.toFixed(0)}`
                  : placed && slots > 1 ? `Ya tienes ${slots} en el tablero: es lo que da su `
                    + `taller de serie ${soldier.level}`
                    : undefined}
              >
                <span className="troop-art">
                  <AutomatonArt size={32} level={soldier.level} role={soldier.role} />
                </span>
                <span className="troop-body">
                  <span className="troop-name">
                    {soldier.type.name}
                    {/* Las plazas, solo cuando hay más de una: «1/2» en un taller que solo tiene
                        una plaza sería una cifra que no decide nada. */}
                    {slots > 1 && (
                      <span className="troop-slots">{out}/{slots}</span>
                    )}
                  </span>
                  <span className="troop-stats">
                    {roleStats(soldier)}
                  </span>
                </span>
                <span className="troop-tail">
                  <span className="troop-level">{soldier.level}</span>
                  <span className="troop-cost">
                    <ResourceIcon resource="money" size={11} />
                    {price}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </aside>
    </div>
  )
}
