import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../api/client'
import { useAuth } from '../auth/AuthContext'
import BattleScreen from '../components/BattleScreen'
import DebugToggle from '../components/DebugToggle'
import DiscoveryNotice from '../components/DiscoveryNotice'
import ResourceBar from '../components/ResourceBar'
import MapCanvas from '../components/MapCanvas'
import SidePanel, { SECTIONS } from '../components/SidePanel'
import { formatAmount, resourceMeta } from '../game/resources'
import { CELL, cellAction, collectsOnClick, opensPanel } from '../game/selection'

const MAP_RADIUS = 30
const SYNC_INTERVAL = 20000
// Lo que dura el despegue del asedio, emparejado con `siege-depart` de index.css.
const LEAVE_MS = 260
const DEFAULT_ORIGIN = { x: 0, y: 0, name: 'Centro' }

export default function GamePage() {
  const { player, syncPlayer, refreshPlayer, logout } = useAuth()
  const [parcels, setParcels] = useState(new Map())
  const [config, setConfig] = useState(null)
  const [blueprints, setBlueprints] = useState([])
  const [soldierTypes, setSoldierTypes] = useState([])
  const [selected, setSelected] = useState(null)
  const [section, setSection] = useState(SECTIONS.PARCEL)
  const [dockOpen, setDockOpen] = useState(true)
  const [focus, setFocus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [floatingTexts, setFloatingTexts] = useState([])
  // The server describes the ground and the force for the selected cell; nothing here
  // predicts an outcome, because in a tower defence the placement decides it.
  const [briefing, setBriefing] = useState(null)
  // A siege in progress, and the recording of its last wave.
  const [siege, setSiege] = useState(null)
  // Saliendo del asedio: se queda montado mientras corre la animación. Ver handleLeaveBattle.
  const [leaving, setLeaving] = useState(false)
  // La batería que está eligiendo objetivo, o null. Vive aquí y no en el mapa porque la orden sale
  // del panel y se resuelve en el mapa: son dos componentes hermanos.
  const [aiming, setAiming] = useState(null)
  const [wave, setWave] = useState(null)
  // El chasis recién desenterrado, esperando a que se vuelva al mapa para anunciarse. Ver más
  // abajo el efecto que lo detecta.
  const [discovery, setDiscovery] = useState(null)
  const knownChassis = useRef(null)
  const nextFloatId = useRef(0)

  const origin = config?.origin ?? DEFAULT_ORIGIN

  const loadMap = useCallback(async () => {
    const res = await api.get('/marsform/map/', { params: { cx: 0, cy: 0, radius: MAP_RADIUS } })
    const syncedAt = Date.now()
    const next = new Map()
    res.data.forEach((p) => next.set(`${p.x},${p.y}`, { ...p, _syncedAt: syncedAt }))
    setParcels(next)
  }, [])

  useEffect(() => {
    loadMap()
    api.get('/marsform/config/').then((res) => setConfig(res.data))
    api.get('/marsform/blueprints/').then((res) => setBlueprints(res.data))
    api.get('/marsform/soldiers/').then((res) => setSoldierTypes(res.data))
    // A siege outlives the tab it was started in, so pick up whatever is in progress.
    api.get('/marsform/sieges/current/').then((res) => setSiege(res.data.siege)).catch(() => {})
  }, [loadMap])

  /** Ask the server what taking this cell involves. */
  const loadBriefing = useCallback(async (x, y) => {
    try {
      const res = await api.get('/marsform/parcels/briefing/', { params: { x, y } })
      setBriefing({ ...res.data, _syncedAt: Date.now() })
    } catch {
      // Already conquered, or off the board: the panel falls back to its own estimate.
      setBriefing(null)
    }
  }, [])

  // Upkeep keeps running while nothing is clicked, so re-sync periodically instead of
  // letting the client extrapolate away from the server for minutes on end.
  useEffect(() => {
    const interval = setInterval(() => {
      refreshPlayer().catch(() => {})
      loadMap().catch(() => {})
    }, SYNC_INTERVAL)
    return () => clearInterval(interval)
  }, [refreshPlayer, loadMap])

  /**
   * Detectar que la colonia sabe montar un chasis que antes no sabía.
   *
   * Se mira **el parque, no la respuesta del asedio**, y a propósito. La noticia podría venir en la
   * respuesta de `settle_wave`, que es donde se toma la celda, pero entonces cerrar la pestaña a
   * mitad de oleada se la comería: el servidor liquida esa grabación en la siguiente petición que
   * llegue, sea cual sea, y esa petición ya no es la del asedio. Comparando el parque contra lo que
   * había, la noticia sale de cualquier sincronización que la traiga.
   *
   * Los talleres son únicos, así que un chasis nuevo en el parque es un chasis nuevo, punto. La
   * primera carga solo apunta lo que ya hay: si anunciara, cada refresco de página abriría el
   * cartel del trípode.
   */
  useEffect(() => {
    const army = player?.soldiers
    if (!army) return
    const keys = new Set(army.map((unit) => unit.type?.key).filter(Boolean))
    if (knownChassis.current === null) {
      knownChassis.current = keys
      return
    }
    const fresh = army.find((unit) => unit.type?.key && !knownChassis.current.has(unit.type.key))
    knownChassis.current = keys
    if (fresh) setDiscovery(fresh)
  }, [player])

  const applyParcel = useCallback((parcelData) => {
    setParcels((prev) => {
      const next = new Map(prev)
      const key = `${parcelData.x},${parcelData.y}`
      next.set(key, { ...prev.get(key), ...parcelData, _syncedAt: Date.now() })
      return next
    })
  }, [])

  // Aquí se enganchaba un websocket al mapa compartido: cada vez que **cualquier** jugador
  // conquistaba, construía o subía de nivel, la celda llegaba por ahí y se fusionaba. Se ha ido con
  // el multijugador. En un juego de un jugador no hay nada que avisar: los cambios de tu mapa te los
  // devuelve la misma petición que los ha hecho, y lo demás lo pone al día la sincronización.

  const selectedKey = selected ? `${selected.x},${selected.y}` : null
  const selectedParcel = selectedKey ? parcels.get(selectedKey) : null

  const spawnFloatingText = (x, y, amount, resource) => {
    if (Number(amount) < 1) return
    const meta = resourceMeta(resource)
    const id = nextFloatId.current++
    setFloatingTexts((prev) => [...prev, {
      // Sin icono en el texto: el color ya dice de qué recurso es, y el emoji que iba aquí
      // era del sistema operativo. Un icono propio exigiría dibujar SVG en el canvas.
      id, x, y, text: `+${formatAmount(amount)}`, color: meta.color, createdAt: Date.now(),
    }])
    setTimeout(() => setFloatingTexts((prev) => prev.filter((f) => f.id !== id)), 1300)
  }

  const runAction = async (request, { x, y }) => {
    setBusy(true)
    setError(null)
    try {
      const res = await request()
      syncPlayer(res.data.player)
      // Market and stipend actions touch the wallet without touching a parcel.
      if (res.data.parcel) applyParcel(res.data.parcel)
      spawnFloatingText(x, y, res.data.collected ?? 0, res.data.collected_resource)
      return true
    } catch (e) {
      setError(e.response?.data?.error || 'Ha ocurrido un error')
      return false
    } finally {
      setBusy(false)
    }
  }

  /** Building is the one action that changes what the panel should be showing. */
  const buildAt = async (x, y, blueprint) => {
    if (await runAction(() => api.post('/marsform/parcels/build/', { x, y, blueprint }), { x, y })) {
      setSection(SECTIONS.PARCEL)
    }
  }

  const handleBuild = (blueprint) => selected && buildAt(selected.x, selected.y, blueprint)

  /** Dropping a card on the map builds there, whatever was selected before. */
  const handleDropBuild = (x, y, blueprint) => {
    setSelected({ x, y })
    buildAt(x, y, blueprint)
  }

  /** Mudar un edificio terminado a otra parcela vacía. Gratis: es una mudanza. */
  const handleRelocate = async (from, to) => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.post('/marsform/parcels/relocate/', { from, to })
      syncPlayer(res.data.player)
      res.data.parcels.forEach(applyParcel)
      setSelected(to)
    } catch (e) {
      setError(e.response?.data?.error || 'Ha ocurrido un error')
    } finally {
      setBusy(false)
    }
  }

  /*
   * Aquí estaba `handleCollectAll`, que vaciaba todos los edificios de una vez.
   *
   * Se ha ido con el botón: cobrar es pulsar el banco, y eso es lo que hace que dónde estén los
   * bancos importe. Un atajo que los cobra todos desde la barra superior le quitaría a la
   * colocación la única consecuencia que tiene.
   */

  /** Anything that changes a siege answers with its new state; this applies it. */
  const applySiege = (data) => {
    if (data.player) syncPlayer(data.player)
    if (data.parcel) applyParcel(data.parcel)
    // Red de seguridad: hoy todas las salidas del asedio pasan por el botón de volver — abandonar
    // devuelve el asedio con su desenlace y la pantalla enseña la tarjeta antes de soltarlo — pero
    // si alguna respuesta llega sin asedio con uno en pantalla, que se vaya con su animación y no
    // de un fotograma a otro.
    if (data.siege == null && siege) handleLeaveBattle()
    else setSiege(data.siege ?? null)
  }

  const siegeAction = async (request, { keepWave = false } = {}) => {
    setBusy(true)
    setError(null)
    try {
      const res = await request()
      if (!keepWave) setWave(null)
      applySiege(res.data)
      return res.data
    } catch (e) {
      setError(e.response?.data?.error || 'Ha ocurrido un error')
      return null
    } finally {
      setBusy(false)
    }
  }

  const handleSiege = async () => {
    if (!selected) return
    const { x, y } = selected
    const data = await siegeAction(() => api.post('/marsform/sieges/start/', { x, y }))
    if (data) setBriefing(null)
  }

  /**
   * Plantar una unidad. `hot` es «con la oleada corriendo».
   *
   * En caliente el servidor **rehace la oleada** con el refuerzo apuntado en su tick y devuelve
   * la grabación nueva, así que hay que conservarla y sustituirla; los ticks anteriores al
   * refuerzo son idénticos, y el tablero sigue reproduciendo donde estaba. En frío no hay
   * grabación que conservar: la anterior ya se ha visto.
   */
  const handlePlace = async (soldier, cell, hot = false) => {
    const data = await siegeAction(
      () => api.post('/marsform/sieges/deploy/', { soldier, ...cell }),
      { keepWave: hot },
    )
    if (hot && data?.wave) setWave(data.wave)
  }

  /**
   * La grabación se ha terminado de ver: que el servidor aplique lo que quedaba pendiente.
   *
   * El desenlace de una oleada no se aplica al resolverla, porque mientras se ve todavía puede
   * entrar un refuerzo y cambiarlo — y capturar una celda no se puede deshacer. El servidor no
   * depende de esta llamada (cualquier petición liquida una grabación caducada), pero es lo que
   * hace que el jugador vea el resultado justo cuando termina de verlo pasar.
   */
  const handleSettle = async () => {
    const data = await siegeAction(() => api.post('/marsform/sieges/settle/', {}),
                                   { keepWave: true })
    if (data?.loot != null) setWave((current) => (current ? { ...current, loot: data.loot } : current))
  }

  const handleRecall = (unit) =>
    siegeAction(() => api.post('/marsform/sieges/recall/', { x: unit.x, y: unit.y }))

  const handleWave = async () => {
    const data = await siegeAction(() => api.post('/marsform/sieges/wave/', {}), { keepWave: true })
    // The wave arrives as a recording; the battle screen plays it out.
    if (data) setWave(data.wave)
  }

  const handleAbandon = () => siegeAction(() => api.post('/marsform/sieges/abandon/', {}))

  /**
   * Soltar la carga de demolición sobre una casilla del tablero.
   *
   * Se conserva la grabación, igual que con un refuerzo en caliente: el servidor devuelve la oleada
   * rehecha desde el tick de la explosión y el tablero sigue reproduciendo donde estaba.
   */
  /** Poner o quitar una alambrada. Alterna, así que el mismo clic sirve para las dos cosas. */
  const handleWire = (cell) => siegeAction(
    () => api.post('/marsform/sieges/wire/', { x: cell.x, y: cell.y }),
    { keepWave: true },
  )

  const handleCharge = async (cell) => {
    const data = await siegeAction(
      () => api.post('/marsform/sieges/charge/', { x: cell.x, y: cell.y }),
      { keepWave: true },
    )
    if (data?.wave) setWave(data.wave)
  }

  /**
   * Volver al mapa, con la animación de despegue por delante.
   *
   * El asedio se queda **montado** mientras la animación corre: desmontarlo y animarlo son cosas
   * incompatibles, así que primero se marca como saliendo — eso le pone la clase que lo aparta y
   * levanta la cortina de polvo — y solo cuando ha terminado se suelta el estado. Los 260 ms son
   * los mismos que dura `siege-depart` en la hoja de estilos, y ese emparejamiento es la única
   * cosa frágil de aquí: si cambia uno hay que cambiar el otro.
   */
  const handleLeaveBattle = () => {
    if (leaving) return
    setLeaving(true)
    // Se pide ya, para que el mapa aparezca al día y no se vea un fotograma con el estado viejo.
    refreshPlayer().catch(() => {})
    loadMap().catch(() => {})
    setTimeout(() => {
      setSiege(null)
      setWave(null)
      setBriefing(null)
      setLeaving(false)
    }, LEAVE_MS)
  }

  /**
   * Apuntar una batería a una celda, o mandar alto el fuego con `target` nulo.
   *
   * Se sale del modo puntería en cuanto se contesta, acierte o falle: si al fallar se quedara
   * armado, el siguiente clic en el mapa — que el jugador dará para leer el error o mirar otra
   * cosa — volvería a apuntar sin querer.
   */
  const aimBattery = async (battery, target) => {
    setAiming(null)
    await runAction(
      () => api.post('/marsform/parcels/aim/', { x: battery.x, y: battery.y, target }),
      battery,
    )
  }

  const handleSelect = (x, y) => {
    setSelected({ x, y })
    setError(null)

    const parcel = parcels.get(`${x},${y}`)
    const action = cellAction(parcel, { username: player.username, origin, x, y })

    setBriefing(null)
    if (action === CELL.SIEGE) loadBriefing(x, y)

    // La celda decide la pestaña, y si trae algo que pulsar abre la consola: el botón de
    // iniciar asedio o el catálogo para arrastrar no sirven de nada detrás de un asa.
    setSection(action === CELL.BUILD ? SECTIONS.BUILDINGS : SECTIONS.PARCEL)
    if (opensPanel(action)) setDockOpen(true)

    if (collectsOnClick(parcel, action, player.username)) {
      runAction(() => api.post('/marsform/parcels/collect/', { x, y }), { x, y })
    }
  }

  /**
   * Llevar el mapa y el panel al taller de un autómata, desde la lista del parque.
   *
   * El objeto de foco se recrea siempre, marca de tiempo incluida: pulsar «Ver» dos veces
   * sobre el mismo autómata tiene que volver a viajar, y con un objeto igual React no vería
   * ningún cambio.
   */
  const handleShowSoldier = (x, y) => {
    setSelected({ x, y })
    setSection(SECTIONS.PARCEL)
    setFocus({ x, y, at: Date.now() })
  }

  const withSelected = (fn) => (...args) => selected && runAction(() => fn(selected, ...args), selected)

  // Only an owned, empty, non-origin parcel can be built on.
  const buildTarget = selectedParcel?.owner === player.username && selectedParcel.level < 1
    ? selected
    : null

  if (siege) {
    return (
      <BattleScreen
        siege={siege}
        player={player}
        config={config}
        wave={wave}
        busy={busy}
        error={error}
        onPlace={handlePlace}
        onRecall={handleRecall}
        onWave={handleWave}
        onAbandon={handleAbandon}
        onSettle={handleSettle}
        onCharge={handleCharge}
        onWire={handleWire}
        onLeave={handleLeaveBattle}
        leaving={leaving}
      />
    )
  }

  // El mundo ocupa toda la pantalla y la interfaz flota encima. Antes el mapa era una
  // columna con una barra arriba y otra al lado, que es la maquetación de una web.
  return (
    <div
      className="game-shell"
      // --dock-w es lo que la consola le quita al mapa. Al colapsar baja a lo que mide el
      // asa, y los controles del mapa se recolocan solos sin saber nada de la consola.
      style={{ '--dock-w': dockOpen ? '348px' : '48px' }}
    >
      <MapCanvas
        parcels={parcels}
        username={player.username}
        player={player}
        config={config}
        selected={selected}
        onSelect={handleSelect}
        onDropBuild={handleDropBuild}
        onRelocate={handleRelocate}
        aiming={aiming}
        onAim={(battery, cell) => aimBattery(battery, { x: cell.x, y: cell.y })}
        floatingTexts={floatingTexts}
        origin={origin}
        // Con el menú de edificios abierto el mapa saca la rejilla de agrimensor en las
        // parcelas donde cabe algo. Fuera de ahí no dibuja ninguna: es la ley II.
        placing={section === SECTIONS.BUILDINGS}
        focus={focus}
      />
      {/* El anuncio de un chasis nuevo, ya de vuelta en el mapa. Fuera de la capa del HUD porque
          no es un panel: cubre la pantalla entera y se queda hasta que se lee. */}
      <DiscoveryNotice soldier={discovery} onClose={() => setDiscovery(null)} />

      <div className="hud-layer">
        <ResourceBar player={player} config={config} />

        {/* El interruptor de obra instantánea. Solo sale si el servidor lo concede. */}
        <DebugToggle
          config={config}
          onChange={() => {
            refreshPlayer().catch(() => {})
            loadMap().catch(() => {})
          }}
        />
        <SidePanel
          section={section}
          onSection={setSection}
          error={error}
          selected={selected}
          parcel={selectedParcel}
          player={player}
          config={config}
          blueprints={blueprints}
          soldierTypes={soldierTypes}
          busy={busy}
          buildTarget={buildTarget}
          briefing={briefing}
          onSiege={handleSiege}
          onShowSoldier={handleShowSoldier}
          onBuild={handleBuild}
          onUpgrade={withSelected(({ x, y }) => api.post('/marsform/parcels/upgrade/', { x, y }))}
          onCollect={withSelected(({ x, y }) => api.post('/marsform/parcels/collect/', { x, y }))}
          aiming={aiming}
          onAimStart={setAiming}
          onCease={withSelected(({ x, y }) => api.post('/marsform/parcels/aim/', { x, y }))}
          onCancelWork={withSelected(({ x, y }) => api.post('/marsform/parcels/cancel/', { x, y }))}
          onRushWork={withSelected(({ x, y }) => api.post('/marsform/parcels/rush/', { x, y }))}
          onClaim={() => runAction(() => api.post('/marsform/origin/claim/'), origin)}
          onLogout={logout}
          collapsed={!dockOpen}
          onToggle={() => setDockOpen((open) => !open)}
        />
      </div>
    </div>
  )
}
