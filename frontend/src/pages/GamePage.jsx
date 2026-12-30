import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import GarageNotice from '../components/GarageNotice'
import { newMachines, newPeople } from '../game/arrivals'
import { useNews } from '../components/News'
import ResourceBar from '../components/ResourceBar'
import SituationColumn from '../components/SituationColumn'
import MarteCompacto from '../components/MarteCompacto'
import Reserves from '../components/Reserves'
import BarraAcciones from '../components/BarraAcciones'
import MenuAyuda from '../components/MenuAyuda'
import { BuildingsTray } from '../components/BuildingsPanel'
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
import { formatAmount, resourceMeta, walletOf } from '../game/resources'
import {
  CELL, cellAction, opensCatalogue, opensDetail,
} from '../game/selection'
import Muralla from '../components/Muralla'
import APie from '../components/APie'
import Incursion from '../components/Incursion'
import Saqueo from '../components/Saqueo'
import SaqueoEntrada from '../components/SaqueoEntrada'
import Escudo from '../components/Escudo'
import { enciendeSonido } from '../game/muralla/sonido'
import { cierraVieja } from '../game/muralla/cierraVieja'
import { cierraVieja as cierraIncursion } from '../game/incursion/cierraVieja'
import { cierraVieja as cierraSaqueo } from '../game/saqueo/cierraVieja'
import WorldMap from '../components/WorldMap'
import DebugStock from '../components/DebugStock'
import { useDebugShown } from '../game/debug'
import { liveLeft, repairLeft } from '../game/clock'
import { inFog, knownCells, nestAt } from '../game/niebla'
import {
  TUTORIAL_FINISHED, acked, remember, reviewStep, suggestedCell, tutorialStep,
} from '../game/tutorial'
import { crossedThresholds } from '../game/terraform'
import { countFinds, newFinds } from '../game/finds'

const MAP_RADIUS = 30
const SYNC_INTERVAL = 20000
// Lo que dura un aviso que se va solo: un umbral cruzado o un edificio desenterrado.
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
  const [catalogue, setBlueprints] = useState([])
  // El módulo de vivienda se encarece con cada uno: su precio es el de la partida, no el del catálogo.
  const modulePrice = player?.poblacion?.precio_modulo
  const blueprints = useMemo(() => (modulePrice ? catalogue.map((one) => (
    one.key === 'vivienda' ? { ...one, build_cost: modulePrice } : one
  )) : catalogue), [catalogue, modulePrice])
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
  // La consola empieza plegada: se abre con «Construir», con el ☰ o al pulsar un solar propio. En
  // escritorio, «Construir» es la bandeja de la barra y la consola, solo la ayuda (`section` dice cuál).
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
  // Si la que está en la mano se cogió con Ctrl: solo entonces sigue cogida después de plantar.
  const armedSticky = useRef(false)
  const [focus, setFocus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  // The server describes the ground and the force for the selected cell; nothing here
  // predicts an outcome, because in a tower defence the placement decides it.
  const [briefing, setBriefing] = useState(null)
  /*
   * El recurso que el HUD tiene encendido, o `null`.
   *
   * Vive aquí y no en la fila de recursos porque lo que hace está **en el mapa**: la fila lo pulsa y
   * el mapa lo dibuja, así que el estado es de la pantalla y no de ninguno de los dos.
   */
  const [spotlight, setSpotlight] = useState(null)
  // La celda que se está jugando en «La muralla avanza», o `null`.
  const [conquista, setConquista] = useState(null)
  // La incursión que se está jugando, `{ nido, escolta }`, y el nido recién destruido.
  // El saqueo: `'entrada'` mientras se elige destino; `{ destino, escolta }` mientras se juega.
  const [loot, setLoot] = useState(null)
  const looting = typeof loot === 'object' && loot !== null
  const [raid, setRaid] = useState(null)
  const [openFrom, setOpenFrom] = useState(null)
  // Recién ganada una celda: el escudo contra la batalla y las monedas que ha dado.
  const [shield, setShield] = useState(false)
  const [lootToast, setLootToast] = useState(null)
  // Cambia con «Otra vez»: como `key`, monta una partida nueva en la misma celda.
  const [intento, setIntento] = useState(0)
  // Si el sector entero está abierto. Ver `WorldMap`.
  const [world, setWorld] = useState(false)
  // El chasis recién desenterrado, esperando a que se vuelva al mapa para anunciarse. Ver más
  // abajo el efecto que lo detecta.
  const [discovery, setDiscovery] = useState(null)
  const knownChassis = useRef(null)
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

  // La configuración es la del cuerpo que se mira: al cambiar de cuerpo se vuelve a pedir.
  useEffect(() => {
    api.get('/marsform/config/').then((res) => setConfig(res.data))
  }, [player?.planeta?.cuerpo])

  // El catálogo dice lo que tarda cada obra y eso cambia con el tamaño de la colonia y con los
  // umbrales del planeta, así que se vuelve a pedir cuando cambia cualquiera de los dos.
  useEffect(() => {
    api.get('/marsform/blueprints/').then((res) => setBlueprints(res.data))
  }, [player?.parcels_owned, player?.planeta?.umbrales?.length, player?.con_incursiones])

  /** Ask the server what taking this cell involves. */
  // La escuadra que se está cambiando en la ficha, sin usar todavía: `{ x, y, chasis }`.
  const squad = useRef(null)
  const briefingAsked = useRef(0)
  const loadBriefing = useCallback(async (x, y) => {
    const asked = ++briefingAsked.current
    const picked = squad.current?.x === x && squad.current?.y === y ? squad.current.chasis : null
    try {
      const res = await api.get('/marsform/parcels/briefing/', {
        params: { x, y, escuadra: picked?.join(',') },
      })
      // Con varios clics seguidos, solo vale la última respuesta.
      if (asked !== briefingAsked.current) return
      // Si ya no se puede, el servidor contesta con su propuesta y la elegida se olvida.
      const own = !!picked
        && [...picked].sort().join() === [...res.data.escuadra.chasis].sort().join()
      if (picked && !own) squad.current = null
      setBriefing({ ...res.data, propia: own, _syncedAt: Date.now() })
    } catch {
      // Already conquered, or off the board: the panel falls back to its own estimate.
      if (asked === briefingAsked.current) setBriefing(null)
    }
  }, [])

  /** Cambiar quién entra: se ve al momento, y el servidor vuelve a contar los bichos. */
  const handleSquad = ({ x, y }, chasis) => {
    squad.current = { x, y, chasis }
    setBriefing((was) => was && {
      ...was, propia: true, escuadra: { ...was.escuadra, chasis },
    })
    loadBriefing(x, y)
  }

  // Upkeep keeps running while nothing is clicked, so re-sync periodically instead of
  // letting the client extrapolate away from the server for minutes on end.
  useEffect(() => {
    const interval = setInterval(() => {
      refreshPlayer().catch(() => {})
      loadMap().catch(() => {})
    }, SYNC_INTERVAL)
    return () => clearInterval(interval)
  }, [refreshPlayer, loadMap])

  // Una partida (de la muralla o una incursión) que se quedó abierta (se recargó o se cerró el navegador) se cierra al
  // cargar, para que vuelvan sus autómatas. Solo una vez: más tarde podría ser la que se está jugando.
  const oldGamesChecked = useRef(false)
  useEffect(() => {
    if (!player || oldGamesChecked.current) return
    oldGamesChecked.current = true
    const open = player.conquistas ?? []
    const raids = player.incursiones ?? []
    const loots = player.saqueos ?? []
    if (open.length === 0 && raids.length === 0 && loots.length === 0) return
    const close = async () => {
      for (const game of open) await cierraVieja(game)
      for (const one of raids) await cierraIncursion(one)
      for (const one of loots) await cierraSaqueo(one)
      // El mapa también: la celda puede haber ganado tramos.
      await Promise.all([refreshPlayer(), loadMap()])
    }
    close().catch(() => {})
  }, [player, refreshPlayer, loadMap])

  /*
   * **Y una sincronización justo cuando algo termina.**
   *
   * El servidor no tiene reloj propio: cierra las obras de
   * construcción cuando le llega una petición, cualquiera. Ver `views._tick`. Eso está bien para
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
    parcels.forEach((parcel) => {
      if (parcel.owner === player?.username && parcel.building) due.push(liveLeft(parcel))
    })
    if (player?.expedicion?.segundos != null) due.push(player.expedicion.segundos)
    ;(player?.soldiers ?? []).forEach((soldier) => {
      const left = repairLeft(soldier)
      if (left != null) due.push(left)
    })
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

  // Si la niebla se levanta con su celda abierta, la ventana pasa a necesitar el informe.
  const wasInFog = useRef(null)
  useEffect(() => {
    if (wasInFog.current === selectedKey && !selectedInFog && selected) {
      loadBriefing(selected.x, selected.y)
    }
    wasInFog.current = selectedInFog ? selectedKey : null
  }, [selectedKey, selectedInFog, loadBriefing])

  // Lo elegido y no usado no pasa de una ficha a otra.
  useEffect(() => { squad.current = null }, [selectedKey])

  // La horda de la ficha depende de los autómatas libres: si cambian con ella abierta, se vuelve a
  // pedir.
  const crew = (player?.soldiers ?? [])
    .map((one) => `${one.slots - one.out}:${one.level}`).join()
  useEffect(() => {
    if (briefing) loadBriefing(briefing.x, briefing.y)
  }, [crew, loadBriefing])
  // Y el tipo de la celda, del interruptor «Conquistas a pie».
  useEffect(() => {
    if (briefing) loadBriefing(briefing.x, briefing.y)
  }, [player?.conquistas_a_pie])

  /*
   * **La ventana de vuelta.** Solo sale si hay parte de la colonia: las
   * novedades van dentro, pero solas no la abren. Espera a tener el parte y las novedades, para salir
   * una sola vez y entera, y al anuncio de chasis: una ventana cada vez.
   */
  const returnReady = !discovery && colonyReport.loaded && news.checked
  const returnOpen = returnReady
    && !!colonyReport.report
  const closeReturn = () => {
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
    // Si hay otro esperando, se juntan: en una partida pueden cruzarse dos.
    if (fresh.length > 0) {
      setThresholdToast((shown) => [
        ...(shown ?? []).filter((old) => !fresh.some((goal) => goal.key === old.key)), ...fresh,
      ])
    }
  }, [player?.planeta, player?.map_seed, colonyReport.pending, colonyReport.report])
  // Con la ventana de vuelta o una conquista delante, el aviso espera: no se gasta sin verse.
  const thresholdHidden = returnOpen || !!conquista || !!raid || looting
  useEffect(() => {
    if (!thresholdToast || thresholdHidden) return undefined
    const timer = setTimeout(() => setThresholdToast(null), TOAST_MS)
    return () => clearTimeout(timer)
  }, [thresholdToast, thresholdHidden])
  const crossed = thresholdHidden ? []
    : (thresholdToast ?? []).filter((goal) => !toldByReport.current.has(goal.key))

  // Un edificio desenterrado (grúa, vigía), con la misma espera que el umbral: con la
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
  const findHidden = returnOpen || !!discovery || !!conquista || !!raid || looting
  useEffect(() => {
    if (!findToast || findHidden) return undefined
    const timer = setTimeout(() => setFindToast(null), TOAST_MS)
    return () => clearTimeout(timer)
  }, [findToast, findHidden])

  // Las monedas de una celda ganada, con la misma espera.
  useEffect(() => {
    if (!lootToast || findHidden) return undefined
    const timer = setTimeout(() => setLootToast(null), TOAST_MS)
    return () => clearTimeout(timer)
  }, [lootToast, findHidden])

  // Una máquina nueva (un nivel del taller que la da), con la misma espera.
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

  // Colonos que acaban de llegar, con la misma espera.
  const [peopleToast, setPeopleToast] = useState(null)
  const seenPeople = useRef(null)
  const settlers = player?.poblacion
    && player.poblacion.colonos - player.poblacion.colonos_de_umbral
  const mechanics = player?.poblacion?.mecanicos
  useEffect(() => {
    if (settlers == null || document.hidden) return
    const now = { key: player.map_seed, people: Number(settlers), mechanics: Number(mechanics) }
    const fresh = newPeople(seenPeople.current, now)
    seenPeople.current = now
    if (fresh) setPeopleToast(fresh)
  }, [settlers, mechanics, player?.map_seed])
  useEffect(() => {
    if (!peopleToast || findHidden) return undefined
    const timer = setTimeout(() => setPeopleToast(null), TOAST_MS)
    return () => clearTimeout(timer)
  }, [peopleToast, findHidden])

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
   * un modo activo —con una ficha en la mano— es lo
   * último que el jugador ha pedido, así que es lo primero que Escape deshace. Cuando no queda
   * ninguno, la tecla hace las dos cosas de golpe: suelta la celda y cierra la consola. Es un solo
   * gesto —«déjame ver el mapa»— y partirlo en dos pulsaciones sería contarlo como dos.
   */
  useEscape(() => {
    if (armed) return setArmed(null)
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
  const spot = suggestedCell(parcels, player, config, (x, y) => inFog(known, x, y))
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
  // Las monedas y las averías corren entre sincronizaciones: mientras el tour las espera, se repinta
  // cada segundo para que la cifra baje y el paso avance al llegar.
  const [, setWaitTick] = useState(0)
  const waiting = step?.key === 'money' || step?.key === 'rest'
  useEffect(() => {
    if (!waiting) return undefined
    const timer = setInterval(() => setWaitTick((tick) => tick + 1), 1000)
    return () => clearInterval(timer)
  }, [waiting])
  // Un nido tiene su ficha aunque la celda sea un solar.
  const popup = !!selected
    && (opensDetail(selectedAction) || !!nestAt(player, selected.x, selected.y))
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
    setDockOpen(false)
    const live = tutorialStep({ ...tour, selected: null, parcel: null, seen: 0 })
    if (!live || live.closing) setReview(0)
    else answerTutorial(true)
  }
  /*
   * **Un paso que señala el mapa lo despeja**: la ventana de la celda y, en estrecho, la consola y la
   * hoja de situación lo tapan, y la máscara no deja cerrarlas a mano. En ancho la ventana sale
   * al plantar un edificio y puede caer justo encima de la celda que toca pulsar.
   */
  useEffect(() => {
    if (step?.target !== 'map') return
    if (oneSlot) setDockOpen(false)
    // La hoja desplegada taparía el mapa; el carril, no.
    if (narrow) setSituationOpen(false)
    setSelected(null)
  }, [oneSlot, step?.key, step?.target, selectedKey])
  /*
   * Dónde cae en la pantalla la celda que el tutorial señala.
   *
   * En una referencia y no en estado: la escribe el bucle de dibujo del mapa sesenta veces por
   * segundo —para que el foco siga a la celda al arrastrar y al hacer zoom— y meter eso en estado
   * de React sería repintar la aplicación entera sesenta veces por segundo para mover un recorte.
   * El foco la lee en su propio fotograma. Ver `MapCanvas` y `Coach`.
   */
  const hintRect = useRef(null)
  /*
   * **La tarjeta de la niebla señala un nido** (`fogStep`): al salir se aparta lo que tape el mapa
   * y, si el nido queda fuera de la vista, la cámara va a él. Una sola vez: después manda el
   * jugador, que tiene que poder abrir su ficha.
   */
  const nestCard = review == null && step?.key === 'fog' && !!step.at
    && !returnOpen && !conquista && !raid && !loot
  useEffect(() => {
    if (!nestCard) return undefined
    setSelected(null)
    setDockOpen(false)
    // Dos fotogramas: el mapa tiene que haber medido ya esta celda y no la del paso anterior.
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        const box = hintRect.current
        const floor = document.querySelector('.barra')?.getBoundingClientRect().top
          ?? window.innerHeight
        const inside = box && box.x >= 0 && box.y >= 0
          && box.x + box.w <= window.innerWidth && box.y + box.h <= floor
        if (!inside) setFocus({ ...step.at, at: Date.now() })
      })
    })
    return () => cancelAnimationFrame(raf)
  }, [nestCard])

  const runAction = async (request) => {
    setBusy(true)
    setError(null)
    try {
      const res = await request()
      syncPlayer(res.data.player)
      // Las obras de planeta tocan la cartera sin tocar ninguna parcela.
      if (res.data.parcel) applyParcel(res.data.parcel)
      // Y las de al lado, cuando la acción cambia más de una celda: comprar una cochera cambia
      // también el taller del que pasa a ser parte.
      ;(res.data.parcels ?? []).forEach(applyParcel)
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
      colonyReport.drop()
      toldByReport.current.clear()
      setThresholdToast(null)
      setFindToast(null)
      seenFinds.current = null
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
      teach(TUTORIAL_FINISHED)
      await loadMap()
    } catch (e) {
      setError(e.response?.data?.error || 'No se ha podido saltar el tutorial')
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
      () => api.post('/marsform/parcels/build/', { x, y, blueprint }),
    )
    if (ok && !sticky) setArmed(null)
    if (ok && !sticky) {
      // La cochera se queda con su ficha abierta: falta elegir la mejora.
      if (blueprint === 'cochera') setSelected({ x, y })
      else if (!step) setSelected(null)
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
    if (sticky) {
      armedSticky.current = true
      setArmed(blueprint)
    }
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
   * Cambiar de taller una cochera.
   *
   * Gratis y sin obra, como la mudanza: lo que cambia es de quién es, no dónde está. Responde con
   * las dos celdas —la cochera y el taller nuevo— porque el mapa dibuja la unión.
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

  /** Elegir o cambiar la mejora de una cochera. */
  const handleMejora = (garage, mejora) => workAction(
    () => api.post('/marsform/parcels/mejora/', { ...garage, mejora }),
  )

  /** Cerrar el aviso de lo que cambió con las cocheras. */
  const handleCloseNotice = () => workAction(() => api.post('/marsform/player/aviso/'))

  /** Una petición que puede devolver el jugador, una parcela o las dos. */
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

  /** El interruptor «Conquistas a pie» (§21): cambia el tipo de las celdas, sin recargar. */
  const saveOnFoot = async (activas) => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.post('/marsform/player/a-pie/', { activas })
      syncPlayer(res.data.player)
    } catch (e) {
      setError(e.response?.data?.error || 'No se ha podido cambiar')
    } finally {
      setBusy(false)
    }
  }

  /** El interruptor «Incursiones» (§19): cambia cómo se despeja la niebla, sin recargar. */
  const saveRaids = async (activas) => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.post('/marsform/player/incursiones/', { activas })
      syncPlayer(res.data.player)
      await loadMap()
    } catch (e) {
      setError(e.response?.data?.error || 'No se ha podido cambiar')
    } finally {
      setBusy(false)
    }
  }

  /** Entrar a jugar la celda. El sonido se abre aquí, con el gesto del jugador. */
  const handleConquer = (cell) => {
    enciendeSonido()
    setError(null)
    const shown = briefing?.x === cell.x && briefing.y === cell.y ? briefing : null
    squad.current = null
    setConquista({
      x: cell.x, y: cell.y, tipo: shown?.tipo,
      escuadra: shown?.propia ? shown.escuadra.chasis : undefined,
    })
  }

  /** De vuelta al mapa, con la celda jugada delante. */
  const closeConquest = () => {
    const cell = conquista
    setConquista(null)
    setSelected(null)
    setBriefing(null)
    setFocus({ ...cell, at: Date.now() })
    refreshPlayer().catch(() => {})
    loadMap().catch(() => {})
  }

  /**
   * Ganada y guardada: al mapa, con la celda elegida como si se acabara de pulsar. Un solar abre el
   * catálogo; si traía un edificio enterrado, sale su ficha.
   */
  const showConquest = ({ botin, parcel }) => {
    const cell = conquista
    closeConquest()
    setShield(true)
    if (Number(botin) > 0) setLootToast(botin)
    setArmed(null)
    setToBuild(null)
    setError(null)
    setSelected({ x: cell.x, y: cell.y })
    const action = cellAction(parcel, { username: player.username, origin, ...cell })
    if (opensCatalogue(action)) {
      point()
      setSection(SECTIONS.BUILD)
      setDockOpen(true)
    } else {
      setDockOpen(false)
    }
  }

  /** Bajar al cañón del nido. */
  const handleRaid = (nido, escolta) => {
    // Entrar con la tarjeta de la niebla delante la da por leída.
    if (review == null && step?.key === 'fog') teach(step.ack)
    enciendeSonido()
    setError(null)
    setRaid({ nido: { x: nido.x, y: nido.y }, escolta })
  }

  /** De vuelta al mapa, sobre el nido. */
  const closeRaid = () => {
    const cell = raid.nido
    setRaid(null)
    setSelected(null)
    setBriefing(null)
    setFocus({ ...cell, at: Date.now() })
    refreshPlayer().catch(() => {})
    loadMap().catch(() => {})
  }

  /** Ganada: sin resumen, al mapa, y la zona se abre desde el nido. */
  const winRaid = () => {
    setOpenFrom(raid.nido)
    closeRaid()
    setShield(true)
  }

  /** Mandar la expedición desde el Puerto. Ver `views.send_expedition`. */
  const handleSendExpedition = () => workAction(
    () => api.post('/marsform/expedicion/mandar/'),
  )

  /** Coger una ficha (o soltarla, con `null`). */
  const handleArm = (blueprint, sticky = false) => {
    armedSticky.current = sticky
    setArmed(blueprint)
    if (!blueprint) return
    setError(null)
    // La ventana de la celda que hubiera abierta taparía el mapa donde se va a plantar. Un solar
    // elegido se queda, y con el tutorial en marcha no se toca: sus pasos cuentan con la selección.
    if (!buildTarget && !step) setSelected(null)
  }

  // `ctrl` es la tecla puesta al pulsar el mapa.
  const handleSelect = (rawX, rawY, ctrl = false) => {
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
     * Cogida con Ctrl, antes de cualquier otra cosa, porque plantar en fila es un modo: mientras
     * dura, el clic no elige casillas, las llena. Si el servidor dice que ahí no cabe, lo dice en
     * la consola y la ficha sigue en la mano — el error no debe echar del modo a quien está
     * plantando ocho placas.
     *
     * Cogida sin Ctrl planta una y se suelta. Y si lo pulsado no es un solar vacío tuyo, se suelta
     * sin más y el clic elige la celda, como siempre.
     */
    if (armed) {
      const plot = parcels.get(`${x},${y}`)
      const empty = plot?.owner === player.username && plot.level < 1 && !plot.building
        && !(x === origin.x && y === origin.y)
      if (armedSticky.current || empty) {
        setSelected({ x, y })
        buildAt(x, y, armed, armedSticky.current || ctrl)
        return
      }
      setArmed(null)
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
    } else if (opensDetail(action)) {
      // En el móvil la ficha de la celda ocupa el sitio de la consola. En escritorio solo se va la
      // bandeja, que no tiene nada que ver con la celda elegida; ni con una ficha en la mano ni en
      // los pasos de construir del tutorial, que cuentan con ella.
      const closeTray = tray && !armed && !step?.key.startsWith('build:')
      if (sheet || apaisado || closeTray) setDockOpen(false)
    }
  }

  /**
   * Llevar el mapa y el panel a una celda: la de un autómata o la de una máquina enterrada, desde
   * el parque o desde la brigada.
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
   * Pulsar una entrada de «Ahora» (columna u hoja): llevar a donde se hace.
   */
  const handleGoNow = (option) => {
    setError(null)
    setArmed(null)
    // Un nido: su ficha, sobre el mapa.
    if (option.tipo === 'incursion') {
      setSelected({ x: option.x, y: option.y })
      setToBuild(null)
      setBriefing(null)
      setFocus({ x: option.x, y: option.y, at: Date.now() })
      document.activeElement?.blur?.()
      setDockOpen(false)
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
      // El foco se suelta de la entrada pulsada, para que Intro sea de la ficha (`useIntro`).
      document.activeElement?.blur?.()
      // La ficha de la celda se abre sola; con la consola abierta taparía la celda recién centrada.
      setDockOpen(false)
    }
  }

  /** «Construir» de la barra: abre la consola en su catálogo y, estando ya en él, la cierra. */
  const toggleBuild = () => {
    if (dockOpen && isBuildSection(section)) {
      setDockOpen(false)
      return
    }
    point()
    setSection(SECTIONS.BUILD)
    setDockOpen(true)
  }

  /** ☰ de la barra: abre la ayuda y, estando ya en ella, la cierra. */
  const toggleHelp = () => {
    if (dockOpen && section === SECTIONS.HELP) {
      setDockOpen(false)
      return
    }
    point()
    setSection(SECTIONS.HELP)
    setDockOpen(true)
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

  /** La entrada del saqueo: desde la barra y desde un precio que no se puede pagar. */
  const handleLoot = () => {
    // Pulsarlo con su tarjeta delante la da por leída: al volver sale la siguiente.
    if (review == null && step?.key === 'loot') teach(step.ack)
    setSelected(null)
    setDockOpen(false)
    // Cerrado, ☰ sigue montado fuera de la pantalla: se desmonta también.
    setSection(SECTIONS.BUILD)
    setArmed(null)
    setLoot('entrada')
  }

  const withSelected = (fn) => (...args) => selected && runAction(() => fn(selected, ...args))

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
   * La columna de situación es solo del móvil. En estrecho es una hoja baja, que se quita cuando otra
   * cosa necesita ese sitio: el tutorial, la ficha y la consola. ▦ y ☰ van con ella.
   */
  // En horizontal es el carril de la derecha (o su franja), y la ficha y la consola la sustituyen. En
  // escritorio no hay columna: `MarteCompacto`, las reservas junto a los pozos y `BarraAcciones`.
  const showColumn = apaisado ? !popup && !dockOpen
    : narrow && !step && !reviewStep(review, player.con_incursiones) && !popup && !dockOpen

  // En escritorio «Construir» es la bandeja sobre la barra, y la ayuda el menú de ☰: no hay panel lateral.
  const tray = !oneSlot && dockOpen && isBuildSection(section)
  const panelOpen = dockOpen && !tray
  const coached = step?.key?.match(/^build:([^:]+):/)?.[1]

  const planetWork = (parametro) => runAction(
    () => api.post('/marsform/planeta/obra/', { parametro }))

  // El mundo ocupa toda la pantalla y la interfaz flota encima. Antes el mapa era una
  // columna con una barra arriba y otra al lado, que es la maquetación de una web.
  return (
    <div
      className="game-shell"
      // La celda elegida, a la vista de las pruebas (`scripts/muralla.mjs`).
      data-celda={selectedKey ?? undefined}
    >
      <MapCanvas
        paused={!!conquista || !!raid || !!loot}
        openFrom={openFrom}
        spotlight={spotlight}
        footprints={footprints}
        onWorld={() => setWorld(true)}
        parcels={parcels}
        username={player.username}
        player={player}
        config={config}
        selected={selected}
        onSelect={handleSelect}
        onDropBuild={handleDropBuild}
        onRelocate={handleRelocate}
        origin={origin}
        // La ficha que se está plantando a clics, si hay alguna: el mapa marca la casilla bajo el
        // cursor en verde o en rojo, igual que mientras se arrastra. Ver `MapCanvas`.
        armed={armed}
        onDisarm={() => setArmed(null)}
        focus={focus}
        // Con la hoja del catálogo abierta, el mapa aparta la celda elegida de debajo.
        sheet={sheet && dockOpen}
        building={tray}
        mandos={oneSlot && (apaisado || showColumn)}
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
      {/* Con la partida delante espera: debajo de ella cogería el foco y las teclas sin verse. */}
      <DiscoveryNotice soldier={conquista || raid || looting ? null : discovery} onClose={() => setDiscovery(null)} />

      {/* Al volver: el parte de la colonia y, plegadas, las novedades del juego. */}
      {returnOpen && (
        <ColonyReport
          report={colonyReport.report}
          news={news.fresh}
          more={news.more}
          onClose={closeReturn}
          onGo={handleGoNow}
        />
      )}

      <div className="avisos">
        {player?.aviso_cocheras && (
          <GarageNotice notice={player.aviso_cocheras} busy={busy} onClose={handleCloseNotice} />
        )}
        {crossed.length > 0 && <ThresholdNotice goals={crossed} />}
        {lootToast && !findHidden && (
          <div className="aviso-explorador riveted aviso-botin" role="status">
            <b>+{formatAmount(lootToast)} monedas</b>
          </div>
        )}
        {findToast && !findHidden && <FindNotice finds={findToast} />}
        {machineToast && !findHidden && <MachineNotice machines={machineToast} />}
        {peopleToast && !findHidden && <CrewNotice {...peopleToast} />}
      </div>

      {/* El gran hito del planeta. El último de la fila: espera al chasis y al parte. */}
      <WallNotice
        planet={player?.planeta}
        seed={player?.map_seed}
        waiting={Boolean(discovery) || !colonyReport.loaded || returnOpen || !!conquista || !!raid || looting}
      />

      {/* El tutorial de la primera conquista: apaga la pantalla menos lo que hay que pulsar. Fuera
          de la capa del HUD por lo mismo que el cartel de hallazgo — no es un panel, es una capa
          que manda sobre todos ellos. Se apaga solo con la segunda celda de la colonia, y espera a
          que se cierre el parte para no apilar dos ventanas. */}
      <Coach
        step={returnOpen || conquista || raid || loot ? null
          : reviewStep(review, player.con_incursiones) ?? step}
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

      {conquista && player && (() => {
        const Conquest = ['nido', 'oruga'].includes(conquista.tipo) ? APie : Muralla
        return (
          <Conquest
            key={intento}
            celda={conquista}
            player={player}
            onPlayer={syncPlayer}
            onParcel={applyParcel}
            onClose={closeConquest}
            onWon={showConquest}
            onLoot={() => {
              closeConquest()
              handleLoot()
            }}
            onRetry={() => {
              // La elegida ya está guardada: de nuevo entra la propuesta, con los que sigan libres.
              setConquista(({ x, y, tipo }) => ({ x, y, tipo }))
              setIntento((n) => n + 1)
            }}
          />
        )
      })()}

      {raid && player && (
        <Incursion
          key={intento}
          nido={raid.nido}
          escolta={raid.escolta}
          player={player}
          onPlayer={syncPlayer}
          onClose={closeRaid}
          onWon={winRaid}
          onLoot={() => {
            closeRaid()
            handleLoot()
          }}
          onRetry={() => setIntento((n) => n + 1)}
        />
      )}

      {loot === 'entrada' && player && (
        <SaqueoEntrada
          player={player}
          onClose={() => setLoot(null)}
          onGo={(destino, escolta) => {
            // Dentro del gesto del clic: es cuando el navegador deja sonar.
            enciendeSonido()
            setLoot({ destino, escolta })
          }}
        />
      )}

      {looting && player && (
        <Saqueo
          destino={loot.destino}
          escolta={loot.escolta}
          player={player}
          onPlayer={syncPlayer}
          onClose={() => setLoot(null)}
          onAgain={() => setLoot('entrada')}
        />
      )}

      {shield && <Escudo onEnd={() => setShield(false)} />}

      {/* El sector entero, encima de todo: es una pantalla, no un panel. */}
      <WorldMap
        config={config}
        player={player}
        open={world}
        onClose={() => setWorld(false)}
        soldierTypes={soldierTypes}
        onGo={(x, y) => setFocus({ x, y, at: Date.now() })}
      />

      <div className="hud-layer">
        {/* La fila de recursos, **con los pozos encendibles** (pulsar uno señala en el mapa quién lo
            produce, ver `MapCanvas` y `overlay.spotlightRing`), y debajo, en el móvil, la columna de
            situación. Van antes que la ventana y la consola para quedar por debajo de ellas. */}
        <div className="hud-left">
          <ResourceBar
            player={player}
            spotlight={spotlight}
            onSpotlight={setSpotlight}
          >
            {!oneSlot && <Reserves reserves={player?.reservas ?? []} bar />}
          </ResourceBar>
          {showColumn && (
            <SituationColumn
              player={player}
              narrow={narrow}
              apaisado={apaisado}
              open={situationOpen}
              onToggle={chooseSituation}
              onShowSources={handleShowSources}
              busy={busy}
              onPlanetWork={planetWork}
              onGo={handleGoNow}
              onShowCell={handleShowSoldier}
            />
          )}
        </div>
        {!oneSlot && (
          <MarteCompacto
            player={player}
            busy={busy}
            onShowSources={handleShowSources}
            onPlanetWork={planetWork}
          />
        )}
        {/* La celda elegida, en su ventana: es lo que antes era la pestaña «Parcela». Ver `ParcelPopup`. */}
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
            onConquer={handleConquer}
            onSquad={handleSquad}
            onRaid={handleRaid}
            onSendExpedition={handleSendExpedition}
            onUpgrade={withSelected(({ x, y }) => api.post('/marsform/parcels/upgrade/', { x, y }))}
            colony={parcels}
            onShowSources={handleShowSources}
            onLoot={handleLoot}
            blueprints={blueprints}
            catalogueOpen={dockOpen && isBuildSection(section)}
            onAttach={handleAttach}
            onMejora={handleMejora}
            onShowBuildings={() => {
              setSection(SECTIONS.BUILD)
              setDockOpen(true)
              // En estrecho las dos son hojas inferiores: se quita la de la celda.
              if (oneSlot) setSelected(null)
            }}
          />
        )}
        {oneSlot && <SidePanel
          section={section}
          // Elegir pestaña a mano deja de señalar.
          onSection={(next) => { point(); setSection(next) }}
          pointed={pointed}
          coached={coached}
          error={error}
          player={player}
          config={config}
          blueprints={blueprints}
          busy={busy}
          buildTarget={buildTarget}
          armed={armed}
          onShowSources={handleShowSources}
          onLoot={handleLoot}
          onBuild={handleBuild}
          onArm={handleArm}
          onLogout={logout}
          onReset={handleReset}
          onNews={news.reread}
          onTutorial={replayTutorial}
          onRaids={saveRaids}
          onOnFoot={saveOnFoot}
          collapsed={!panelOpen}
          onToggle={() => setDockOpen((open) => !open)}
        />}
        {!oneSlot && (
          <BarraAcciones
            player={player}
            onGo={handleGoNow}
            building={tray}
            helpOpen={panelOpen}
            onBuild={toggleBuild}
            onLoot={handleLoot}
            onWorld={() => setWorld(true)}
            onHelp={toggleHelp}
            menu={panelOpen && (
              <MenuAyuda
                error={error}
                onClose={() => setDockOpen(false)}
                config={config}
                player={player}
                busy={busy}
                onLogout={logout}
                onReset={handleReset}
                onNews={news.reread}
                onTutorial={replayTutorial}
                onRaids={saveRaids}
                onOnFoot={saveOnFoot}
              />
            )}
            bandeja={tray && (
              <BuildingsTray
                blueprints={blueprints}
                wallet={walletOf(player)}
                reservas={player?.reservas}
                headroom={player?.headroom}
                goals={player?.planeta?.metas}
                loaded={!!player}
                // En el paso «ficha y después celda» del tutorial, pulsar la ficha la coge aunque
                // la celda ya esté elegida (se llega así de ganarla): si no, construiría de un clic.
                target={step?.targets ? null : buildTarget}
                busy={busy}
                armed={armed}
                pointed={pointed}
                coached={coached}
                error={error}
                onShowSources={handleShowSources}
                onLoot={handleLoot}
                onBuild={handleBuild}
                onArm={handleArm}
              />
            )}
          />
        )}
      </div>
    </div>
  )
}
