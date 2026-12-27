import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../api/client'
import { useAuth } from '../auth/AuthContext'
import DebugToggle from '../components/DebugToggle'
import DebugReset from '../components/DebugReset'
import DebugSkip from '../components/DebugSkip'
import DebugClock from '../components/DebugClock'
import DiscoveryNotice from '../components/DiscoveryNotice'
import ColonyReport, { useColonyReport } from '../components/ColonyReport'
import WallNotice from '../components/WallNotice'
import ThresholdNotice from '../components/ThresholdNotice'
import FindNotice from '../components/FindNotice'
import MachineNotice from '../components/MachineNotice'
import CrewNotice from '../components/CrewNotice'
import { newCrews, newMachines } from '../game/arrivals'
import { useNews } from '../components/News'
import ResourceBar from '../components/ResourceBar'
import SituationColumn from '../components/SituationColumn'
import MapCanvas from '../components/MapCanvas'
import SidePanel, { SECTIONS, isBuildSection } from '../components/SidePanel'
import ParcelPopup from '../components/ParcelPopup'
import { useEscape } from '../hooks/useEscape'
import { useApaisado, useNarrow } from '../hooks/useNarrow'
import { useAhora } from '../hooks/useAhora'
import Pista from '../components/Pista'
import { usePointedCard } from '../hooks/usePointedCard'
import Coach from '../components/Coach'
import TutorialQuestion from '../components/TutorialQuestion'
import { formatAmount, resourceMeta } from '../game/resources'
import {
  CELL, cellAction, claimsOnClick, collectsOnClick, opensCatalogue, opensDetail,
} from '../game/selection'
import MarkQueue from '../components/MarkQueue'
import SweepDialog from '../components/SweepDialog'
import WorldMap from '../components/WorldMap'
import DebugStock from '../components/DebugStock'
import { useDebugShown } from '../game/debug'
import { liveLeft } from '../game/clock'
import { livePending, liveStipend } from '../game/economy'
import { bugsResponded, cellLocked } from '../game/locks'
import { inFog, knownCells } from '../game/scouting'
import { liveLeft as liveWorkLeft, planFronts } from '../game/operations'
import {
  TUTORIAL_COLLECTED, TUTORIAL_FINISHED, acked, remember, reviewStep, suggestedCell, tutorialStep,
} from '../game/tutorial'
import { crossedThresholds } from '../game/terraform'
import { countFinds, newFinds } from '../game/finds'

const MAP_RADIUS = 30
const SYNC_INTERVAL = 20000
// Lo que dura un aviso que se va solo: un explorador, un umbral cruzado o un edificio desenterrado.
const TOAST_MS = 4000
const DEFAULT_ORIGIN = { x: 0, y: 0, name: 'Centro' }

export default function GamePage() {
  const navigate = useNavigate()
  const news = useNews()
  const debugShown = useDebugShown()
  const { player, syncPlayer, refreshPlayer, logout } = useAuth()
  const [parcels, setParcels] = useState(new Map())
  // Hasta que no llega el primer mapa no hay colonia que comparar. Ver `newFinds`.
  const mapLoaded = useRef(false)
  const [config, setConfig] = useState(null)
  const [blueprints, setBlueprints] = useState([])
  // La escalera de niveles de cada edificación: dato de referencia, se pide una vez y no cambia.
  // Es lo que dibuja la tabla del panel de la parcela. Ver `views.list_ladders`.
  const [ladders, setLadders] = useState({})
  const [soldierTypes, setSoldierTypes] = useState([])
  const [selected, setSelected] = useState(null)
  // La celda a la que se ha llegado con «Construir»: su ventana no sale, basta el catálogo.
  const [toBuild, setToBuild] = useState(null)
  // La pestaña de la consola: «Construir» por defecto.
  const [section, setSection] = useState(SECTIONS.BUILD)
  const [pointed, point] = usePointedCard()
  const narrow = useNarrow()
  const apaisado = useApaisado()
  // En los dos móviles, la ficha de la celda y la consola ocupan el mismo sitio: se ve una.
  const oneSlot = narrow || apaisado
  // La consola empieza plegada: se abre con el ☰, con «Construir» o al pulsar un solar propio.
  const [dockOpen, setDockOpen] = useState(false)
  // En el móvil la situación se pliega a una línea; se recuerda como la deja el jugador.
  const [situationOpen, setSituationOpen, chooseSituation] = useAhora()
  /*
   * **La ficha que se queda en la mano.**
   *
   * > «Si al instalar un edificio se tiene apretado Ctrl, no se desmarque el edificio para poder
   * > instalar más de uno.»
   *
   * Es la clave de un plano, o `null`. Mientras hay una cogida, el mapa deja de seleccionar y
   * empieza a plantar: cada clic en una casilla levanta otro, con el cuadrado verde o rojo bajo el
   * cursor para decir si cabe. Instalar cinco placas pasa de cinco arrastres a cinco clics.
   */
  const [armed, setArmed] = useState(null)
  const [focus, setFocus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [floatingTexts, setFloatingTexts] = useState([])
  // El «+total» de cobrar toda la colonia, bajo el pozo de monedas. Ver `handleCollectAll`.
  const [harvested, setHarvested] = useState(null)
  // The server describes the ground and the force for the selected cell; nothing here
  // predicts an outcome, because in a tower defence the placement decides it.
  const [briefing, setBriefing] = useState(null)
  // La batería que está eligiendo objetivo, o null. Vive aquí y no en el mapa porque la orden sale
  // del panel y se resuelve en el mapa: son dos componentes hermanos.
  const [aiming, setAiming] = useState(null)
  /*
   * El recurso que el HUD tiene encendido, o `null`.
   *
   * Vive aquí y no en la fila de recursos porque lo que hace está **en el mapa**: la fila lo pulsa y
   * el mapa lo dibuja, así que el estado es de la pantalla y no de ninguno de los dos.
   */
  const [spotlight, setSpotlight] = useState(null)
  /*
   * **Las celdas marcadas con Ctrl**, en el orden en el que se marcaron.
   *
   * Ese orden es la prioridad del jugador: cuando la brigada no llega para todas, se abren las
   * primeras. Vive aquí y no en el mapa porque lo que hace con ellas es una petición.
   */
  const [marks, setMarks] = useState([])
  // Si el sector entero está abierto. Ver `WorldMap`.
  const [world, setWorld] = useState(false)
  // El mapa de calor: apagado por defecto. Se enciende en la ventana del sector y se apaga en su
  // leyenda, sobre el mapa.
  const [heat, setHeat] = useState(false)
  /*
   * **El barrido propuesto**: el área que Mayús+clic ha pedido, con su plan, esperando un sí.
   *
   * No hay nada abierto todavía —el servidor ha hecho un ensayo— así que esto es a la vez el
   * contenido del diálogo y lo que el mapa dibuja: las dos cosas salen del mismo objeto para que no
   * puedan discrepar. Ver `SweepDialog` y `views.sweep_operations`.
   */
  const [proposal, setProposal] = useState(null)
  // El chasis recién desenterrado, esperando a que se vuelva al mapa para anunciarse. Ver más
  // abajo el efecto que lo detecta.
  const [discovery, setDiscovery] = useState(null)
  const knownChassis = useRef(null)
  const nextFloatId = useRef(0)
  // El parte de la colonia al volver. Ver `ColonyReport`.
  const colonyReport = useColonyReport()

  const origin = config?.origin ?? DEFAULT_ORIGIN

  const loadMap = useCallback(async () => {
    const res = await api.get('/marsform/map/', { params: { cx: 0, cy: 0, radius: MAP_RADIUS } })
    const syncedAt = Date.now()
    const next = new Map()
    res.data.forEach((p) => next.set(`${p.x},${p.y}`, { ...p, _syncedAt: syncedAt }))
    mapLoaded.current = true
    setParcels(next)
  }, [])

  useEffect(() => {
    loadMap()
    api.get('/marsform/blueprints/ladders/').then((res) => setLadders(res.data))
    api.get('/marsform/soldiers/').then((res) => setSoldierTypes(res.data))
  }, [loadMap])

  // Las guarniciones son las del cuerpo que se mira: al cambiar de cuerpo se vuelve a pedir.
  useEffect(() => {
    api.get('/marsform/config/').then((res) => setConfig(res.data))
  }, [player?.planeta?.cuerpo])

  // El catálogo dice lo que tarda cada obra y eso cambia con el tamaño de la colonia y con los
  // umbrales del planeta, así que se vuelve a pedir cuando cambia cualquiera de los dos.
  useEffect(() => {
    api.get('/marsform/blueprints/').then((res) => setBlueprints(res.data))
  }, [player?.parcels_owned, player?.planeta?.umbrales?.length])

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

  /*
   * **Y una sincronización justo cuando algo termina.**
   *
   * El servidor no tiene reloj propio: cuenta el trabajo de una obra —y cierra las de
   * construcción— cuando le llega una petición, cualquiera. Ver `views._tick`. Eso está bien para
   * todo menos para el instante en el que algo acaba: la barra del cliente llega al final, la celda
   * sigue sin ser tuya, y no lo será hasta la siguiente sincronización periódica — **hasta veinte
   * segundos mirando una barra llena**.
   *
   * Así que en vez de preguntar más a menudo, se pregunta **en el momento exacto**: el cliente ya
   * sabe cuánto le queda a cada cosa —lo extrapola para mover la barra— así que arma un solo aviso
   * para lo primero que vaya a terminar. Un `setTimeout` en vez de bajar el intervalo, que sería
   * multiplicar las peticiones de toda la partida para arreglar un segundo.
   *
   * Con medio segundo de margen y un suelo de uno: sin el suelo, un reloj del navegador que va un
   * poco adelantado del servidor pediría, se encontraría la obra sin cerrar, y volvería a pedir en
   * bucle.
   */
  useEffect(() => {
    const due = []
    ;(player?.operations ?? []).forEach((front) => {
      const left = liveWorkLeft(front)
      if (left != null) due.push(left)
    })
    parcels.forEach((parcel) => {
      if (parcel.owner === player?.username && parcel.building) due.push(liveLeft(parcel))
    })
    ;(player?.niebla?.exploradores ?? []).forEach((trip) => due.push(trip.left))
    if (player?.expedicion?.segundos != null) due.push(player.expedicion.segundos)
    const ship = player?.poblacion?.segundos_para_la_nave
    if (ship != null) due.push(ship)
    if (due.length === 0) return undefined
    const next = Math.max(1, Math.min(...due) + 0.5)
    const timer = setTimeout(() => {
      refreshPlayer().catch(() => {})
      loadMap().catch(() => {})
    }, next * 1000)
    return () => clearTimeout(timer)
  }, [player, parcels, refreshPlayer, loadMap])

  /**
   * Detectar que la colonia sabe montar un chasis que antes no sabía.
   *
   * Se mira **el parque**, y a propósito: una obra termina en la siguiente petición que llegue, sea
   * cual sea. Comparando el parque contra lo que había, la noticia sale de cualquier sincronización
   * que la traiga.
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
  const known = knownCells(player)
  const selectedInFog = !!selected && inFog(known, selected.x, selected.y)

  // Si el explorador vuelve con su celda abierta, la ventana pasa a necesitar el informe.
  const wasInFog = useRef(null)
  useEffect(() => {
    if (wasInFog.current === selectedKey && !selectedInFog && selected) {
      loadBriefing(selected.x, selected.y)
    }
    wasInFog.current = selectedInFog ? selectedKey : null
  }, [selectedKey, selectedInFog, loadBriefing])

  // Las vueltas de explorador ya contadas, para no repetirlas antes de que conteste el servidor.
  const seenScouts = useRef(new Set())
  const { scouts } = colonyReport
  const markScouts = (list) => {
    const ids = list.map((one) => one.id)
    ids.forEach((id) => seenScouts.current.add(id))
    api.post('/marsform/parcels/scout/seen/', { ids })
      .then((res) => syncPlayer(res.data.player))
      .catch(() => {})
  }

  // Un explorador que vuelve mientras juegas es un aviso que se va solo, nunca la ventana.
  const [scoutToast, setScoutToast] = useState(null)
  const returned = player?.niebla?.vueltas
  useEffect(() => {
    if (colonyReport.pending || document.hidden) return
    const live = (returned ?? []).filter((one) => (
      !seenScouts.current.has(one.id) && !scouts.some((told) => told.id === one.id)))
    if (live.length === 0) return
    markScouts(live)
    setScoutToast(live)
  }, [returned, scouts, colonyReport.pending])
  useEffect(() => {
    if (!scoutToast) return undefined
    const timer = setTimeout(() => setScoutToast(null), TOAST_MS)
    return () => clearTimeout(timer)
  }, [scoutToast])

  /*
   * **La ventana de vuelta.** Solo sale si hay parte de la colonia o exploradores de vuelta: las
   * novedades van dentro, pero solas no la abren. Espera a tener el parte y las novedades, para salir
   * una sola vez y entera, y al anuncio de chasis: una ventana cada vez.
   */
  const returnReady = !discovery && colonyReport.loaded && news.checked
  const returnOpen = returnReady
    && !!(colonyReport.report || scouts.length > 0)
  const closeReturn = () => {
    if (scouts.length > 0) markScouts(scouts)
    colonyReport.close()
    if (news.fresh.length > 0) news.markFresh()
  }

  /*
   * **Un umbral cruzado mientras juegas** es un aviso que se va solo. Con la pestaña oculta o el
   * parte sin contestar no se compara: la foto anterior se queda, y lo que cuente la ventana de
   * vuelta no se repite. El de salir de la muralla es de `WallNotice`.
   */
  const [thresholdToast, setThresholdToast] = useState(null)
  const seenPlanet = useRef(null)
  const toldByReport = useRef(new Set())
  useEffect(() => {
    colonyReport.report?.historia.forEach((story) => toldByReport.current.add(story.key))
    if (!player?.planeta || colonyReport.pending || document.hidden) return
    const now = { seed: player.map_seed, planet: player.planeta }
    const fresh = crossedThresholds(seenPlanet.current, now)
      .filter((goal) => !goal.sale_de_la_muralla && !toldByReport.current.has(goal.key))
    seenPlanet.current = now
    if (fresh.length > 0) setThresholdToast(fresh)
  }, [player?.planeta, player?.map_seed, colonyReport.pending, colonyReport.report])
  // Con la ventana de vuelta delante, el aviso espera: no se gasta sin verse.
  useEffect(() => {
    if (!thresholdToast || returnOpen) return undefined
    const timer = setTimeout(() => setThresholdToast(null), TOAST_MS)
    return () => clearTimeout(timer)
  }, [thresholdToast, returnOpen])
  const crossed = returnOpen ? []
    : (thresholdToast ?? []).filter((goal) => !toldByReport.current.has(goal.key))

  // Un edificio desenterrado (grúa, vigía, recolector), con la misma espera que el umbral: con la
  // pestaña oculta no se compara, y con una ventana delante el aviso no se gasta.
  const [findToast, setFindToast] = useState(null)
  const seenFinds = useRef(null)
  useEffect(() => {
    if (!mapLoaded.current || !player?.planeta || document.hidden) return
    const now = {
      seed: player.map_seed,
      body: player.planeta.cuerpo,
      counts: countFinds(parcels, player.username),
    }
    const fresh = newFinds(seenFinds.current, now, parcels)
    seenFinds.current = now
    if (fresh.length > 0) setFindToast(fresh)
  }, [parcels])
  const findHidden = returnOpen || !!discovery
  useEffect(() => {
    if (!findToast || findHidden) return undefined
    const timer = setTimeout(() => setFindToast(null), TOAST_MS)
    return () => clearTimeout(timer)
  }, [findToast, findHidden])

  // Una máquina nueva (cochera terminada, hito del taller), con la misma espera.
  const [machineToast, setMachineToast] = useState(null)
  const seenMachines = useRef(null)
  useEffect(() => {
    if (!player?.soldiers || document.hidden) return
    const now = {
      key: `${player.map_seed}:${player.planeta?.cuerpo}`, soldiers: player.soldiers,
    }
    const fresh = newMachines(seenMachines.current, now)
    seenMachines.current = now
    if (fresh.length > 0) setMachineToast(fresh)
  }, [player?.soldiers, player?.map_seed, player?.planeta?.cuerpo])
  useEffect(() => {
    if (!machineToast || findHidden) return undefined
    const timer = setTimeout(() => setMachineToast(null), TOAST_MS)
    return () => clearTimeout(timer)
  }, [machineToast, findHidden])

  // Una cuadrilla nueva de los colonos (ha aterrizado una nave), con la misma espera.
  const [crewToast, setCrewToast] = useState(0)
  const seenCrews = useRef(null)
  const peopleCrews = player?.poblacion?.cuadrillas
  useEffect(() => {
    if (peopleCrews == null || document.hidden) return
    const now = { key: player.map_seed, crews: Number(peopleCrews) }
    const fresh = newCrews(seenCrews.current, now)
    seenCrews.current = now
    if (fresh > 0) setCrewToast(fresh)
  }, [peopleCrews, player?.map_seed])
  useEffect(() => {
    if (!crewToast || findHidden) return undefined
    const timer = setTimeout(() => setCrewToast(0), TOAST_MS)
    return () => clearTimeout(timer)
  }, [crewToast, findHidden])

  /*
   * **Qué enseña la celda elegida**, que ahora son dos sitios distintos: el catálogo si es un solar
   * tuyo, y su popup en todo lo demás. Ver `selection.opensCatalogue` y `opensDetail`.
   */
  const selectedAction = selected && config
    ? cellAction(selectedParcel, {
      username: player.username, origin, x: selected.x, y: selected.y,
    })
    : null
  /*
   * **Escape, la capa de abajo.**
   *
   * > «Si estoy en el mapa, debería quitarme la selección de celda y contraer el menú.»
   *
   * Esto es lo que hace Escape **cuando no hay nada abierto encima**: los diálogos se apuntan a la
   * misma pila y salen antes, sin declarar prioridades (ver `useEscape`).
   *
   * El orden de aquí es «primero los modos, luego lo que se ve», y cada escalón es una pulsación:
   * un modo activo —apuntando una batería, con una ficha en la mano, con celdas marcadas— es lo
   * último que el jugador ha pedido, así que es lo primero que Escape deshace. Cuando no queda
   * ninguno, la tecla hace las dos cosas de golpe: suelta la celda y cierra la consola. Es un solo
   * gesto —«déjame ver el mapa»— y partirlo en dos pulsaciones sería contarlo como dos.
   */
  useEscape(() => {
    if (aiming) return setAiming(null)
    if (armed) return setArmed(null)
    if (marks.length > 0) return setMarks([])
    setSelected(null)
    setDockOpen(false)
    return undefined
  })

  /*
   * **El tutorial de la primera conquista.**
   *
   * El paso se deduce de la partida —ver `game/tutorial.js`— así que aquí no hay máquina de estados
   * ni orden que mantener: lo único que se guarda es hasta qué aviso de los que solo explican ha
   * llegado el jugador, y eso vive en `localStorage` porque es de este navegador y de nadie más.
   * Si se enseña o no es de la cuenta y lo dice el servidor (`player.tutorial`).
   *
   * El paso se recalcula en cada render y eso está bien: es una comparación de cuatro campos, y a
   * cambio el tutorial reacciona **en el mismo instante** en que el jugador hace la cosa, sin que
   * nadie tenga que acordarse de avisarle.
   */
  // Un «terminado» guardado en el navegador no cuenta: si el tour se enseña, lo dice la cuenta.
  const [taught, setTaught] = useState(() => {
    const read = acked()
    return read < TUTORIAL_FINISHED ? read : 0
  })
  // La tarjeta del repaso que se está viendo, o `null`. Ver `reviewStep`.
  const [review, setReview] = useState(null)
  /*
   * El tour necesita ver **la partida entera**, no la celda seleccionada: en qué eslabón de la
   * cadena va sale de las parcelas y de lo construido, y qué hay que pulsar ahora sale de la
   * pestaña abierta. Es una pasada por las parcelas propias en cada render, que en la apertura son
   * cinco.
   */
  const trades = new Set((player?.soldiers ?? []).map((soldier) => soldier.role))
  const spot = suggestedCell(parcels, player, config, (x, y) => (
    inFog(known, x, y) ? ['niebla'] : cellLocked(x, y, config, player?.map_seed, trades,
      bugsResponded(player, config, x, y))))
  const tour = {
    player,
    config,
    parcels,
    section,
    // El catálogo, para que el paso de construir sepa cómo se llama la ficha que toca.
    blueprints,
    selected,
    parcel: selectedParcel,
    briefing,
    hint: spot,
    seen: taught,
    // Para el tutorial los dos móviles son lo mismo: se toca, no se arrastra, y hay un solo hueco.
    narrow: oneSlot,
    dockOpen,
  }
  const step = player?.tutorial === 'si' ? tutorialStep(tour) : null
  const popup = !!selected && opensDetail(selectedAction)
  // Dónde señalar: lo que diga el paso, y si no dice nada, la celda más blanda de la frontera.
  const hint = step ? (step.at ?? (step.target === 'map' ? spot : null)) : null
  const saveTutorial = async (activo) => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.post('/marsform/player/tutorial/', { activo })
      syncPlayer(res.data.player)
    } catch (e) {
      setError(e.response?.data?.error || 'No se ha podido guardar el tutorial')
    } finally {
      setBusy(false)
    }
  }
  const teach = (value) => {
    remember(value)
    setTaught(value)
    if (value >= TUTORIAL_FINISHED) saveTutorial(false)
  }
  const answerTutorial = (activo) => {
    if (activo) teach(0)
    saveTutorial(activo)
  }
  const replayTutorial = () => {
    setSelected(null)
    if (oneSlot) setDockOpen(false)
    const live = tutorialStep({ ...tour, selected: null, parcel: null, seen: 0 })
    if (!live || live.closing) setReview(0)
    else answerTutorial(true)
  }
  /*
   * **Un paso que señala el mapa lo despeja**: la ventana de la celda y, en estrecho, la consola y la
   * hoja de situación lo tapan, y la máscara no deja cerrarlas a mano. En ancho la ventana sale
   * al soltar un edificio y puede caer justo encima de la celda que toca pulsar.
   */
  useEffect(() => {
    if (step?.target !== 'map') return
    if (oneSlot) setDockOpen(false)
    // La hoja desplegada taparía el mapa; el carril, no.
    if (narrow) setSituationOpen(false)
    setSelected(null)
  }, [oneSlot, step?.key, step?.target, selectedKey])
  // En ancho, **un paso que señala la consola la abre**: plegada, la ficha que hay que arrastrar
  // queda fuera de la pantalla.
  useEffect(() => {
    if (oneSlot || !step) return
    if (step.target === '.dock' || step.key.startsWith('build:')) setDockOpen(true)
  }, [oneSlot, step?.key, step?.target, dockOpen])
  /*
   * Dónde cae en la pantalla la celda que el tutorial señala.
   *
   * En una referencia y no en estado: la escribe el bucle de dibujo del mapa sesenta veces por
   * segundo —para que el foco siga a la celda al arrastrar y al hacer zoom— y meter eso en estado
   * de React sería repintar la aplicación entera sesenta veces por segundo para mover un recorte.
   * El foco la lee en su propio fotograma. Ver `MapCanvas` y `Coach`.
   */
  const hintRect = useRef(null)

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
      // Y las de al lado, cuando la acción cambia más de una celda: comprar una cochera cambia
      // también el taller del que pasa a ser parte.
      ;(res.data.parcels ?? []).forEach(applyParcel)
      spawnFloatingText(x, y, res.data.collected ?? 0, res.data.collected_resource)
      return true
    } catch (e) {
      setError(e.response?.data?.error || 'Ha ocurrido un error')
      return false
    } finally {
      setBusy(false)
    }
  }

  /**
   * Empezar de nuevo. Lo único que borra lo que el jugador ha hecho.
   *
   * Después del reinicio **no queda nada válido en pantalla**: la selección apunta a una celda que
   * ya no es suya, el informe describe una celda que ya no existe y el mapa entero ha cambiado de
   * dueño. Así que en vez de parchear estado pieza a pieza, se limpia todo lo que depende de la
   * partida y se vuelve a cargar el mapa desde el servidor — que es exactamente lo que hace abrir
   * el juego, y ya está probado.
   *
   * La cámara vuelve al Núcleo a propósito: si el jugador estaba mirando el anillo veinte, la
   * colonia nueva le queda fuera de pantalla y el reinicio parece haber borrado el juego entero.
   */
  const handleReset = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.post('/marsform/player/reset/')
      syncPlayer(res.data.player)
      setBriefing(null)
      setSelected(null)
      setAiming(null)
      colonyReport.drop()
      toldByReport.current.clear()
      setThresholdToast(null)
      setFindToast(null)
      seenFinds.current = null
      setFloatingTexts([])
      // El parque vuelve a ser solo el chasis de salida, así que lo que el aviso de
      // descubrimiento tenía apuntado ya no vale: se olvida para que la partida nueva pueda
      // anunciar el primer hallazgo otra vez.
      knownChassis.current = null
      setDiscovery(null)
      // El tutorial no vuelve: es de la cuenta, no de la partida. Está en la Ayuda.
      setReview(null)
      setSection(SECTIONS.BUILD)
      setArmed(null)
      await loadMap()
      setFocus({ ...origin, at: Date.now() })
    } catch (e) {
      setError(e.response?.data?.error || 'No se ha podido reiniciar la partida')
    } finally {
      setBusy(false)
    }
  }

  /**
   * Adelantar el reloj un minuto. Herramienta de depuración.
   *
   * Después de esto puede haber cambiado cualquier cosa que el reloj toque —silos, obras acabadas,
   * brigadas que han terminado su celda— así que se recarga el mapa entero en vez de parchear
   * parcela a parcela. Es lo mismo que hace el interruptor de obra instantánea, y por lo mismo.
   */
  const handleSkipClock = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.post('/marsform/player/skip-clock/')
      syncPlayer(res.data.player)
      await loadMap()
    } catch (e) {
      setError(e.response?.data?.error || 'No se ha podido adelantar el reloj')
    } finally {
      setBusy(false)
    }
  }

  /**
   * Saltarse el tutorial: el servidor deja la colonia donde el tour la deja.
   *
   * Después de esto la partida ha cambiado tanto como después de un reinicio —cuatro celdas nuevas,
   * cuatro edificios, el taller subido— así que se limpia lo que apunta a la partida vieja y se
   * recarga el mapa, igual que allí. La diferencia es el tour: allí vuelve y aquí se cierra, que es
   * justo lo que se ha pedido.
   */
  const handleSkipTutorial = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.post('/marsform/player/skip-tutorial/')
      syncPlayer(res.data.player)
      setBriefing(null)
      setSelected(null)
      setFloatingTexts([])
      teach(TUTORIAL_FINISHED)
      await loadMap()
    } catch (e) {
      setError(e.response?.data?.error || 'No se ha podido saltar el tutorial')
    } finally {
      setBusy(false)
    }
  }

  /**
   * Cobrar toda la colonia de una vez, desde «Cobrar» en «Ahora».
   *
   * No pasa por `runAction` y no es pereza: `runAction` está escrito para una acción sobre **una**
   * celda —sincroniza al jugador, aplica una parcela y suelta la cifra flotando sobre ella— y esto
   * toca todos los bancos a la vez. Así que aplica la lista entera de parcelas que devuelve el
   * servidor y enseña **una sola cifra con el total**, bajo el pozo de monedas, que es adonde va el
   * dinero. Una por banco eran docenas de «+600» a la vez, encima de bancos y murallas, y no se
   * podían leer ni sumar.
   *
   * Quién puede llamarlo lo decide el servidor: `views.collect_all` exige algún silo lleno (un
   * banco o la subvención del Núcleo).
   */
  const handleCollectAll = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.post('/marsform/parcels/collect-all/')
      syncPlayer(res.data.player)
      ;(res.data.parcels ?? []).forEach(applyParcel)
      const total = (res.data.collected ?? [])
        .reduce((sum, entry) => sum + Number(entry.amount), 0)
      if (total >= 1) {
        const id = nextFloatId.current++
        setHarvested({ id, amount: total })
        setTimeout(() => setHarvested((prev) => (prev?.id === id ? null : prev)), 1300)
      }
    } catch (e) {
      setError(e.response?.data?.error || 'Ha ocurrido un error')
    } finally {
      setBusy(false)
    }
  }

  /**
   * Levantar algo en una casilla.
   *
   * `sticky` es Ctrl: la ficha se queda en la mano para plantar otro. Sin él, plantar la suelta —
   * incluido cuando ya estaba cogida, así que un clic sin Ctrl en el mapa planta **el último** y
   * vuelve a seleccionar, que es cómo se sale de plantar en fila sin buscar ninguna tecla.
   *
   * Al acabar sin Ctrl se vuelve al mapa sin paneles: la obra ya se ve en la celda y en «Ahora».
   * Con el tutorial en marcha no, que sus pasos cuentan con la ficha y la consola donde estaban.
   */
  const buildAt = async (x, y, blueprint, sticky = false) => {
    const ok = await runAction(
      () => api.post('/marsform/parcels/build/', { x, y, blueprint }), { x, y },
    )
    if (ok && !sticky) setArmed(null)
    if (ok && !sticky) {
      if (!step) setSelected(null)
      if (!step || oneSlot) setDockOpen(false)
    }
    return ok
  }

  const handleBuild = (blueprint, sticky = false) => (
    selected && buildAt(selected.x, selected.y, blueprint, sticky)
  )

  /** Dropping a card on the map builds there, whatever was selected before. */
  const handleDropBuild = (x, y, blueprint, sticky = false) => {
    setSelected({ x, y })
    // Soltar con Ctrl deja la ficha en la mano: el arrastre no se puede continuar —el navegador lo
    // da por terminado al soltar— así que lo que continúa es el modo, y a partir de ahí se planta
    // con un clic.
    if (sticky) setArmed(blueprint)
    buildAt(x, y, blueprint, sticky)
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

  /**
   * **El barrido**: una obra masiva que empieza en esa celda y crece sola.
   *
   * El cliente no calcula el área: la calcula el servidor con las máquinas de verdad y la devuelve ya
   * abierta (`views.sweep_operations`). Aquí solo se recarga el mapa —el área cambia la frontera y la
   * escena de esas celdas— y se cuenta lo que ha cogido, que es lo único que el jugador quiere saber
   * después de pulsar una vez.
   */
  const proposeSweep = async (x, y) => {
    setBusy(true)
    setError(null)
    setProposal(null)
    try {
      const res = await api.post('/marsform/operations/sweep/', { x, y, dry: true })
      setProposal({
        from: { x, y },
        cells: (res.data.cells ?? []).map(([cx, cy]) => ({ x: cx, y: cy })),
        plan: res.data.plan,
      })
    } catch (e) {
      setError(e.response?.data?.error || 'No se ha podido barrer')
    } finally {
      setBusy(false)
    }
  }

  /** El sí del diálogo: ahora sí se abre, y con el mismo área que se enseñó. */
  const confirmSweep = async () => {
    if (!proposal) return
    setBusy(true)
    setError(null)
    try {
      const res = await api.post('/marsform/operations/sweep/', proposal.from)
      syncPlayer(res.data.player)
      setProposal(null)
      await loadMap()
      // Sin aviso de «ha ido bien»: **el aviso es el mapa**. El área aparece con su cerco, su
      // gente dentro y su barra — un cartel encima diciendo «7 celdas» sería contar lo que se ve.
    } catch (e) {
      setError(e.response?.data?.error || 'No se ha podido barrer')
    } finally {
      setBusy(false)
    }
  }

  /** Alt+clic sobre un área en obras: todas las plazas libres allí, repartidas. */
  const crewSweep = async (x, y) => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.post('/marsform/operations/crew-sweep/', { x, y })
      syncPlayer(res.data.player)
    } catch (e) {
      setError(e.response?.data?.error || 'No se ha podido repartir la brigada')
    } finally {
      setBusy(false)
    }
  }

  /** Marcar o desmarcar una celda de la cola. Solo suelo libre: lo demás no se abre. */
  const toggleMark = (x, y) => {
    const parcel = parcels.get(`${x},${y}`)
    if (parcel?.owner || inFog(known, x, y) || (origin.x === x && origin.y === y)) return
    setMarks((prev) => (prev.some((cell) => cell.x === x && cell.y === y)
      ? prev.filter((cell) => cell.x !== x || cell.y !== y)
      : [...prev, { x, y }]))
  }

  /**
   * Abrir de golpe todas las marcadas que quepan.
   *
   * El servidor recorre la lista en este mismo orden y contesta con las que abrió y las que no, con
   * su motivo (ver `views.start_operations`). Las que sí se quitan de la cola y las que no **se
   * quedan marcadas**: son las que se abrirán en cuanto vuelva una máquina, y borrarlas obligaría a
   * volver a marcarlas a mano.
   */
  const startMarked = async () => {
    if (marks.length === 0) return
    setBusy(true)
    setError(null)
    try {
      const res = await api.post('/marsform/operations/start-many/', { cells: marks })
      syncPlayer(res.data.player)
      const opened = new Set((res.data.opened ?? []).map((op) => `${op.x},${op.y}`))
      setMarks((prev) => prev.filter((cell) => !opened.has(`${cell.x},${cell.y}`)))
      await loadMap()
      if (opened.size === 0 && (res.data.refused ?? []).length > 0) {
        setError(res.data.refused[0].error)
      }
    } catch (e) {
      setError(e.response?.data?.error || 'No se han podido abrir las obras')
    } finally {
      setBusy(false)
    }
  }


  /**
   * Cambiar de taller una cochera.
   *
   * Gratis y sin obra, como la mudanza: lo que cambia es de quién es, no dónde está. Responde con
   * las dos celdas —la cochera y el taller nuevo— porque las plazas del taller cambian con ella.
   */
  const handleAttach = async (garage, host) => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.post('/marsform/parcels/attach/', { ...garage, to: host })
      syncPlayer(res.data.player)
      res.data.parcels.forEach(applyParcel)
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

  /**
   * Las obras de conquista: abrir, repartir la brigada y levantarla.
   *
   * **No hay estado propio.** Las obras viajan dentro del jugador —`player.operations`— así que
   * sincronizar al jugador es sincronizar los frentes, y el intervalo de refresco que ya existía
   * para el caudal de la colonia los pone al día solos. Un segundo cargador, un segundo intervalo y
   * un segundo estado serían tres sitios donde el mismo dato puede quedarse viejo.
   *
   * Y el progreso entre sincronizaciones lo extrapola el cliente con el ritmo que manda el
   * servidor, igual que el silo de un banco. Ver `game/operations.js`.
   */
  const workAction = async (request) => {
    setBusy(true)
    setError(null)
    try {
      const res = await request()
      if (res.data.player) syncPlayer(res.data.player)
      if (res.data.parcel) applyParcel(res.data.parcel)
      return res.data
    } catch (e) {
      setError(e.response?.data?.error || 'Ha ocurrido un error')
      return null
    } finally {
      setBusy(false)
    }
  }

  // Con `all`, además de abrirla se manda el resto de plazas libres, lo mismo que «Todo» en la
  // brigada. Si eso fallara, la obra se queda abierta con su cuadrilla y se enseña el error.
  // Si va bien, la ficha se suelta (salvo en el tutorial): la obra ya se ve en el mapa.
  const handleOpenWork = async (cell, { all = false } = {}) => {
    if (!cell) return
    const data = await workAction(
      () => api.post('/marsform/operations/start/', { x: cell.x, y: cell.y }))
    const ok = data && all ? await handleCrew(cell) : data
    // El informe de la celda cambia al abrir la obra —deja de ofrecerla y pasa a contarla— y el
    // mapa tiene que enseñar la obra ya, no en el refresco de dentro de veinte segundos.
    if (data) {
      if (ok && !step) setSelected(null)
      else loadBriefing(cell.x, cell.y)
      loadMap().catch(() => {})
    }
  }

  /** Mandar un explorador a una celda en la niebla. Ver `views.scout_parcel`. */
  const handleScout = (cell) => workAction(
    () => api.post('/marsform/parcels/scout/', { x: cell.x, y: cell.y }),
  )

  /** Mandar la expedición desde el Puerto. Ver `views.send_expedition`. */
  const handleSendExpedition = () => workAction(
    () => api.post('/marsform/expedicion/mandar/'),
  )

  /** Ir con todo: llenar la obra con cada plaza libre que le sirva. Ver `views.crew_operation`. */
  const handleCrew = (cell) => workAction(
    () => api.post('/marsform/operations/crew/', { x: cell.x, y: cell.y }),
  )

  // Con `from`, la máquina se trae de esa otra obra, en la misma petición.
  const handleAssign = (
    cell, soldier, { remove = false, all = false, min = false, from } = {},
  ) => workAction(
    () => api.post('/marsform/operations/assign/', {
      x: cell.x, y: cell.y, soldier, remove, all, min, from,
    }),
  )

  const handleAbandonWork = async (cell) => {
    if (!cell) return
    const data = await workAction(
      () => api.post('/marsform/operations/abandon/', { x: cell.x, y: cell.y }))
    if (data) loadBriefing(cell.x, cell.y)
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

  const handleSelect = (rawX, rawY) => {
    /*
     * **Pulsar el patio de un edificio grande es pulsar el edificio.**
     *
     * Las tres casillas que rodean a un edificio de 2×2 son su huella: no tienen plano propio (ver
     * `models.Parcel.covered`), así que sin esto pulsar una de ellas abría el panel de «parcela vacía,
     * construye algo» al lado de un edificio que ocupa esa casilla. Se redirige aquí y no en el panel
     * porque lo que hay que corregir es **qué celda está elegida**, y de eso vive media pantalla: el
     * panel, la marca del mapa y la cámara.
     */
    const clicked = parcels.get(`${rawX},${rawY}`)
    const host = clicked?.covered && clicked.attached_to ? clicked.attached_to : null
    const x = host ? host.x : rawX
    const y = host ? host.y : rawY

    /*
     * **Con una ficha en la mano, pulsar el mapa planta.**
     *
     * Antes de cualquier otra cosa, porque plantar en fila es un modo: mientras dura, el clic no
     * elige casillas, las llena. Si el servidor dice que ahí no cabe, lo dice en la consola y la
     * ficha sigue en la mano — el error no debe echar del modo a quien está plantando ocho placas.
     */
    if (armed) {
      setSelected({ x, y })
      buildAt(x, y, armed, true)
      return
    }

    setSelected({ x, y })
    setToBuild(null)
    setError(null)

    const parcel = parcels.get(`${x},${y}`)
    const action = cellAction(parcel, { username: player.username, origin, x, y })

    setBriefing(null)
    if (action === CELL.FREE && !inFog(known, x, y)) loadBriefing(x, y)

    /*
     * **Y la celda abre lo que hace falta**, que ahora son dos superficies distintas.
     *
     * Una parcela tuya vacía es una pregunta de catálogo: abre la consola en «Construir». Cualquier otra celda abre su popup, y para eso no hace
     * falta tocar la consola: si la tenías cerrada para ver el mapa, sigue cerrada.
     */
    if (opensCatalogue(action)) {
      setSection(SECTIONS.BUILD)
      setDockOpen(true)
    } else if ((sheet || apaisado) && opensDetail(action)) {
      // La ficha de la celda ocupa el sitio de la consola.
      setDockOpen(false)
    }

    if (collectsOnClick(parcel, action, player.username)) {
      // Cobrar cierra el paso del tour que enseña a cobrar, y **solo si había algo que cobrar**:
      // pulsar un banco vacío no es la lección. Es el único paso que no se deduce de la partida,
      // porque el silo vuelve a tener monedas cinco segundos después de vaciarlo.
      const full = livePending(parcel) >= 1
      runAction(() => api.post('/marsform/parcels/collect/', { x, y }), { x, y })
        .then((ok) => {
          if (ok && full && step?.key === 'collect') teach(TUTORIAL_COLLECTED)
        })
    }
    // Y el Núcleo cobra su subvención, que es la primera moneda que existe en una partida.
    if (claimsOnClick(action, liveStipend(player, config?.market))) {
      runAction(() => api.post('/marsform/origin/claim/'), origin)
    }
  }

  /**
   * Llevar el mapa y el panel a una celda: la de un autómata o la de una máquina enterrada, desde
   * el parque o desde el «Falta …» de una obra.
   *
   * El objeto de foco se recrea siempre, marca de tiempo incluida: pulsar «Ver» dos veces
   * sobre el mismo autómata tiene que volver a viajar, y con un objeto igual React no vería
   * ningún cambio.
   */
  const handleShowSoldier = (x, y) => {
    setSelected({ x, y })
    setFocus({ x, y, at: Date.now() })
    // El informe es el de la celda de destino, no el de la que se estaba mirando.
    const action = cellAction(parcels.get(`${x},${y}`), { username: player.username, origin, x, y })
    setBriefing(null)
    if (action === CELL.FREE && !inFog(known, x, y)) loadBriefing(x, y)
    // En el móvil la ventana de la celda y la consola ocupan el mismo sitio: se queda la ventana.
    if (oneSlot) setDockOpen(false)
  }

  /**
   * Pulsar una entrada de «Ahora» (columna u hoja): llevar a donde se hace. No es un clic en el
   * mapa, así que no cobra nada de paso.
   */
  const handleGoNow = (option) => {
    setError(null)
    setArmed(null)
    // Cobrar se hace aquí mismo, sin mover la cámara.
    if (option.tipo === 'cobrar') {
      if (!busy) handleCollectAll()
      return
    }
    // Un almacén lleno: lo que hay que abrir es el catálogo, en la nave de acopio.
    if (option.x == null) {
      point(option.plano)
      setSection(SECTIONS.BUILD)
      setSelected(null)
      setDockOpen(true)
      return
    }
    const { x, y } = option
    const action = cellAction(parcels.get(`${x},${y}`), { username: player.username, origin, x, y })
    const catalogue = opensCatalogue(action)
    setSelected({ x, y })
    setToBuild(catalogue ? `${x},${y}` : null)
    setFocus({ x, y, at: Date.now() })
    setBriefing(null)
    if (action === CELL.FREE && !inFog(known, x, y)) loadBriefing(x, y)
    if (catalogue) {
      point(option.plano)
      setSection(SECTIONS.BUILD)
      setDockOpen(true)
    } else {
      // La ficha de la celda se abre sola; con la consola abierta taparía la celda recién centrada.
      setDockOpen(false)
    }
  }

  /** Al catálogo, a la ficha del edificio que piden Marte, la colonia o un precio en reservas. */
  const handleShowSources = (key) => {
    point(key)
    setError(null)
    setArmed(null)
    setSection(SECTIONS.BUILD)
    setDockOpen(true)
    // En estrecho no caben a la vez: se apartan la columna de situación y la ficha de la celda.
    if (narrow) setSituationOpen(false)
    if (oneSlot && popup) setSelected(null)
  }

  const withSelected = (fn) => (...args) => selected && runAction(() => fn(selected, ...args), selected)

  /*
   * **La cuenta de la cola**: cuántas de las marcadas caben con la brigada de ahora.
   *
   * Se recalcula en cada render porque cambia con todo — cada marca, cada máquina que vuelve, cada
   * obra que termina — y es barata: una vuelta a la lista marcada. Ver `planFronts`.
   */
  const queue = (() => {
    const plan = planFronts(marks, player, config, player?.map_seed)
    const ready = new Set(plan.ok.map((cell) => `${cell.x},${cell.y}`))
    return {
      plan,
      // Lo que el mapa dibuja: la marca sabe si entra o no, para poder apagarse.
      shown: marks.map((cell) => ({ ...cell, ready: ready.has(`${cell.x},${cell.y}`) })),
    }
  })()

  /*
   * La huella de cada plano, por clave. Sale del catálogo y viaja al mapa para que arrastrar un
   * edificio de 2×2 marque **su cuadrado** en verde o en rojo, y no una casilla de cuatro.
   */
  const footprints = (blueprints ?? []).reduce((all, blueprint) => (
    { ...all, [blueprint.key]: blueprint.footprint ?? 1 }), {})

  // Only an owned, empty, non-origin parcel can be built on.
  const buildTarget = selectedParcel?.owner === player.username && selectedParcel.level < 1
    ? selected
    : null


  /** En estrecho el catálogo es una hoja inferior. Ver `SidePanel`. */
  const sheet = narrow && isBuildSection(section)

  /*
   * En estrecho la columna de situación es una hoja baja, que se quita cuando otra cosa necesita ese
   * sitio: el tutorial, la cola de marcadas, el barrido, la ficha y la consola. ▦ y ☰ van con ella.
   */
  // En horizontal la columna es el carril de la derecha (o su franja), y la ficha y la consola la
  // sustituyen.
  const showColumn = apaisado ? !popup && !dockOpen
    : !narrow || (!step && !reviewStep(review) && marks.length === 0 && !proposal
      && !popup && !dockOpen)

  // El mundo ocupa toda la pantalla y la interfaz flota encima. Antes el mapa era una
  // columna con una barra arriba y otra al lado, que es la maquetación de una web.
  return (
    <div
      className="game-shell"
      // --dock-w es lo que la consola le quita al mapa. Plegada no quita nada, y los controles del
      // mapa se recolocan solos sin saber nada de la consola.
      style={{
        // En estrecho la consola abierta (hoja o pantalla entera) no quita nada por la derecha.
        // En horizontal el mapa ya deja libre el carril (ver `index.css`).
        '--dock-w': dockOpen && !oneSlot ? 'var(--dock-panel)' : '0px',
      }}
    >
      <MapCanvas
        spotlight={spotlight}
        marks={queue.shown}
        onMark={toggleMark}
        proposal={proposal?.cells ?? null}
        footprints={footprints}
        onSweep={proposeSweep}
        onCrewSweep={crewSweep}
        onWorld={() => setWorld(true)}
        heat={heat}
        onHeatOff={() => setHeat(false)}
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
        // La ficha que se está plantando a clics, si hay alguna: el mapa marca la casilla bajo el
        // cursor en verde o en rojo, igual que mientras se arrastra. Ver `MapCanvas`.
        armed={armed}
        focus={focus}
        // Con la hoja del catálogo abierta, el mapa aparta la celda elegida de debajo.
        sheet={sheet && dockOpen}
        mandos={apaisado || showColumn}
        consoleOpen={dockOpen}
        onConsole={() => setDockOpen((open) => !open)}
        // La celda que el tutorial está señalando, para que el mapa la marque. Va al mapa y no a
        // una flecha en la pantalla porque lo que hay que aprender a mirar es el mapa.
        hint={hint}
        onHintRect={(box) => { hintRect.current = box }}
      />
      {/* El anuncio de un chasis nuevo, ya de vuelta en el mapa. Fuera de la capa del HUD porque
          no es un panel: cubre la pantalla entera y se queda hasta que se lee. */}
      <Pista />
      <DiscoveryNotice soldier={discovery} onClose={() => setDiscovery(null)} />

      {/* Al volver: el parte de la colonia y, plegadas, las novedades del juego. */}
      {returnOpen && (
        <ColonyReport
          report={colonyReport.report}
          scouts={scouts}
          news={news.fresh}
          more={news.more}
          onClose={closeReturn}
          onGo={handleGoNow}
        />
      )}

      <div className="avisos">
        {crossed.length > 0 && <ThresholdNotice goals={crossed} />}
        {findToast && !findHidden && <FindNotice finds={findToast} />}
        {machineToast && !findHidden && <MachineNotice machines={machineToast} />}
        {crewToast > 0 && !findHidden && <CrewNotice count={crewToast} />}
        {scoutToast && (
          <div className="aviso-explorador riveted" role="status">
            {scoutToast.map((one) => `Explorado (${one.x}, ${one.y})${one.yacimiento
              ? ` · ${resourceMeta(one.yacimiento).label.toLowerCase()}` : ''}`).join(' — ')}
          </div>
        )}
      </div>

      {/* El gran hito del planeta. El último de la fila: espera al chasis y al parte. */}
      <WallNotice
        planet={player?.planeta}
        seed={player?.map_seed}
        waiting={Boolean(discovery) || !colonyReport.loaded || returnOpen}
      />

      {/* El tutorial de la primera conquista: apaga la pantalla menos lo que hay que pulsar. Fuera
          de la capa del HUD por lo mismo que el cartel de hallazgo — no es un panel, es una capa
          que manda sobre todos ellos. Se apaga solo con la segunda celda de la colonia, y espera a
          que se cierre el parte para no apilar dos ventanas. */}
      <Coach
        step={returnOpen ? null : reviewStep(review) ?? step}
        mapRect={hintRect}
        onAck={review == null ? teach : setReview}
        onDismiss={() => (review == null ? teach(TUTORIAL_FINISHED) : setReview(null))}
      />

      <TutorialQuestion
        ask={player?.tutorial === ''}
        waiting={Boolean(discovery) || !colonyReport.loaded || returnOpen}
        busy={busy}
        error={error}
        onAnswer={answerTutorial}
      />

      {/* La bandeja de depuración, **fuera de la capa del HUD y por encima del tour**: saltarse el
          tutorial es lo que más falta hace mientras el tutorial está bloqueando la pantalla. Solo
          salen si el servidor concede las herramientas y se han encendido en la Ayuda. */}
      {debugShown && (
        <div className="hud-debug-tray">
          <DebugClock config={config} onSkip={handleSkipClock} busy={busy} />
          <DebugSkip config={config} onSkip={handleSkipTutorial} busy={busy} />
          <DebugReset config={config} onReset={handleReset} busy={busy} />
          <DebugStock config={config} />
          <DebugToggle
            config={config}
            onChange={() => {
              refreshPlayer().catch(() => {})
              loadMap().catch(() => {})
            }}
          />
        </div>
      )}

      {/* El sector entero, encima de todo: es una pantalla, no un panel. */}
      <WorldMap
        config={config}
        player={player}
        open={world}
        onClose={() => setWorld(false)}
        soldierTypes={soldierTypes}
        onGo={(x, y) => setFocus({ x, y, at: Date.now() })}
        onHeat={() => setHeat(true)}
      />

      {/* El barrido propuesto: sus cifras aquí y su forma en el mapa. Ver `SweepDialog`. */}
      <SweepDialog
        proposal={proposal}
        busy={busy}
        onConfirm={confirmSweep}
        onCancel={() => setProposal(null)}
      />

      {/* La cola de celdas marcadas con Ctrl. Fuera de la capa del HUD y sobre el mapa, porque lo
          que hay que ver mientras se marca es el mapa. Ver `MarkQueue`. */}
      <MarkQueue
        marks={marks}
        plan={queue.plan}
        busy={busy}
        onStart={startMarked}
        onClear={() => setMarks([])}
      />

      <div className="hud-layer">
        {/* La fila de recursos, **con los pozos encendibles** (pulsar uno señala en el mapa quién lo
            produce, ver `MapCanvas` y `overlay.spotlightRing`), y debajo la columna de situación. Van
            antes que la ventana y la consola para quedar por debajo de ellas. */}
        <div className="hud-left">
          <ResourceBar
            player={player}
            spotlight={spotlight}
            onSpotlight={setSpotlight}
            harvested={harvested}
          />
          {showColumn && (
            <SituationColumn
              player={player}
              narrow={narrow}
              apaisado={apaisado}
              open={situationOpen}
              onToggle={chooseSituation}
              onShowSources={handleShowSources}
              busy={busy}
              onPlanetWork={(parametro) => runAction(
                () => api.post('/marsform/planeta/obra/', { parametro }), origin)}
              onGo={handleGoNow}
              config={config}
              onAssign={handleAssign}
              onShowCell={handleShowSoldier}
            />
          )}
        </div>
        {/* La celda elegida, en su ventana: es lo que antes era la pestaña «Parcela». Va dentro de
            la capa del HUD, con la consola, porque las dos comparten la columna de la derecha y una
            se aparta de la otra con `--dock-w`. Ver `ParcelPopup`. */}
        {popup && (
          <ParcelPopup
            onClose={() => setSelected(null)}
            selected={selected}
            parcel={selectedParcel}
            player={player}
            config={config}
            ladders={ladders}
            busy={busy}
            briefing={briefing}
            onOpenWork={handleOpenWork}
            onScout={handleScout}
            onSendExpedition={handleSendExpedition}
            onAssign={handleAssign}
            onCrew={handleCrew}
            onAbandonWork={handleAbandonWork}
            onUpgrade={withSelected(({ x, y }) => api.post('/marsform/parcels/upgrade/', { x, y }))}
            onCollect={withSelected(({ x, y }) => api.post('/marsform/parcels/collect/', { x, y }))}
            colony={parcels}
            soldierTypes={soldierTypes}
            onShowSoldier={handleShowSoldier}
            onShowSources={handleShowSources}
            blueprints={blueprints}
            catalogueOpen={dockOpen && isBuildSection(section)}
            aiming={aiming}
            onAimStart={setAiming}
            onCease={withSelected(({ x, y }) => api.post('/marsform/parcels/aim/', { x, y }))}
            onCancel={withSelected(({ x, y }) => api.post('/marsform/parcels/cancel/', { x, y }))}
            onRush={withSelected(({ x, y }) => api.post('/marsform/parcels/rush/', { x, y }))}
            onAttach={handleAttach}
            onClaim={() => runAction(() => api.post('/marsform/origin/claim/'), origin)}
            onShowBuildings={() => {
              setSection(SECTIONS.BUILD)
              setDockOpen(true)
              // En estrecho las dos son hojas inferiores: se quita la de la celda.
              if (oneSlot) setSelected(null)
            }}
          />
        )}
        <SidePanel
          section={section}
          // Elegir pestaña a mano deja de señalar.
          onSection={(next) => { point(); setSection(next) }}
          pointed={pointed}
          coached={step?.key?.match(/^build:([^:]+):/)?.[1]}
          error={error}
          player={player}
          config={config}
          blueprints={blueprints}
          soldierTypes={soldierTypes}
          busy={busy}
          buildTarget={buildTarget}
          armed={armed}
          onShowSoldier={handleShowSoldier}
          onShowSources={handleShowSources}
          onBuild={handleBuild}
          onArm={setArmed}
          colony={parcels}
          onLogout={logout}
          onReset={handleReset}
          onNews={news.reread}
          onTutorial={replayTutorial}
          collapsed={!dockOpen}
          onToggle={() => setDockOpen((open) => !open)}
        />
      </div>
    </div>
  )
}
