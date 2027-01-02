import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../api/client'
import { useAuth } from '../auth/AuthContext'
import DebugReset from '../components/DebugReset'
import Intro from '../components/Intro'
import DiscoveryNotice from '../components/DiscoveryNotice'
import Ganado from '../components/Ganado'
import { NewsNotice, useNews } from '../components/News'
import ResourceBar from '../components/ResourceBar'
import BarraAcciones from '../components/BarraAcciones'
import MenuAyuda from '../components/MenuAyuda'
import Maquinas from '../components/Maquinas'
import Construir from '../components/Construir'
import ModuloIcono from '../components/ModuloIcono'
import ResourceIcon from '../components/ResourceIcon'
import { alrededor, estaVacia, sitiosDe } from '../game/construir'
import MapCanvas from '../components/MapCanvas'
import ParcelPopup from '../components/ParcelPopup'
import { useEscape } from '../hooks/useEscape'
import Pista from '../components/Pista'
import Coach from '../components/Coach'
import TutorialQuestion from '../components/TutorialQuestion'
import { apuntaMejorasVistas, hayMejoraNueva, olvidaMejorasVistas } from '../game/mejoras'
import { CELL, cellAction, opensDetail } from '../game/selection'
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
import { useDebugShown } from '../game/debug'
import { esRapida } from '../game/rapida'
import { repairLeft } from '../game/clock'
import { inFog, knownCells, nestAt } from '../game/niebla'
import {
  TUTORIAL_FINISHED, acked, remember, reviewStep, suggestedCell, tutorialStep,
} from '../game/tutorial'

const MAP_RADIUS = 30
const SYNC_INTERVAL = 20000
// Lo que dura un aviso que se va solo: las monedas de una celda ganada.
const DEFAULT_ORIGIN = { x: 0, y: 0, name: 'Centro' }

export default function GamePage() {
  const news = useNews()
  const debugShown = useDebugShown()
  const { player, syncPlayer, refreshPlayer, logout } = useAuth()
  const [parcels, setParcels] = useState(new Map())
  const [config, setConfig] = useState(null)
  const [soldierTypes, setSoldierTypes] = useState([])
  const [selected, setSelected] = useState(null)
  // Lo que hay abierto sobre la barra: `'machines'` (las máquinas y el tirador), `'build'` (construir),
  // `'help'` (☰) o nada.
  const [panel, setPanel] = useState(null)
  // Lo elegido en «Construir» y esperando sitio en el mapa. Ver `game/construir.js`.
  const [colocando, setColocando] = useState(null)
  const [focus, setFocus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  // The server describes the ground and the force for the selected cell; nothing here
  // predicts an outcome, because in a tower defence the placement decides it.
  const [briefing, setBriefing] = useState(null)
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
  // Lo ganado en la última celda, mientras se anuncia.
  const [ganado, setGanado] = useState(null)
  // Una frase que sale sola unos segundos.
  const [aviso, setAviso] = useState('')
  useEffect(() => {
    if (!aviso) return undefined
    const reloj = setTimeout(() => setAviso(''), 6000)
    return () => clearTimeout(reloj)
  }, [aviso])
  // Cambia con «Otra vez»: como `key`, monta una partida nueva en la misma celda.
  const [intento, setIntento] = useState(0)
  // Si el sector entero está abierto. Ver `WorldMap`.
  const [world, setWorld] = useState(false)
  // La máquina recién encontrada, esperando a que se vuelva al mapa para anunciarse. Ver más
  // abajo el efecto que lo detecta.
  const [discovery, setDiscovery] = useState(null)
  const knownChassis = useRef(null)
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
    api.get('/marsform/soldiers/').then((res) => setSoldierTypes(res.data))
  }, [loadMap])

  // La configuración es la del cuerpo que se mira: al cambiar de cuerpo se vuelve a pedir.
  useEffect(() => {
    api.get('/marsform/config/').then((res) => setConfig(res.data))
  }, [player?.planeta?.cuerpo])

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
      const cerradas = []
      for (const game of open) cerradas.push(await cierraVieja(game))
      for (const one of raids) cerradas.push(await cierraIncursion(one))
      for (const one of loots) await cierraSaqueo(one)
      // Ganada sin llegar a guardarse: se anuncia como las demás. Si no, se dice que se cerró.
      const ganada = cerradas.find((one) => one?.ganado)
      if (ganada) setGanado(ganada.ganado)
      else setAviso('La batalla que dejaste a medias se ha cerrado')
      // El mapa también: la celda puede haber ganado tramos.
      await Promise.all([refreshPlayer(), loadMap()])
    }
    close().catch(() => {})
  }, [player, refreshPlayer, loadMap])

  /*
   * **Y una sincronización justo cuando una avería termina.** El servidor no tiene reloj propio, así
   * que en vez de preguntar más a menudo se pregunta en el momento exacto. Con medio segundo de
   * margen y un suelo de uno, para que un reloj adelantado no pida en bucle.
   */
  useEffect(() => {
    const due = []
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
  }, [player, refreshPlayer, loadMap])

  /**
   * Detectar **una máquina nueva**: un taller recién tomado. Se mira el parque y no la respuesta de
   * la batalla, para que la noticia salga de cualquier sincronización que la traiga. La primera
   * carga solo apunta las que ya hay.
   */
  useEffect(() => {
    const army = player?.soldiers
    if (!army) return
    const ids = new Set(army.map((unit) => unit.id))
    if (knownChassis.current === null) {
      knownChassis.current = ids
      return
    }
    const fresh = army.find((unit) => !knownChassis.current.has(unit.id))
    knownChassis.current = ids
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
    .map((one) => `${one.slots - one.out}`).join()
  useEffect(() => {
    if (briefing) loadBriefing(briefing.x, briefing.y)
  }, [crew, loadBriefing])
  // Y el tipo de la celda, del interruptor «Conquistas a pie» y de si el tutorial sigue en marcha.
  useEffect(() => {
    if (briefing) loadBriefing(briefing.x, briefing.y)
  }, [player?.conquistas_a_pie, player?.tutorial])

  // Las novedades del juego, al volver: una ventana cada vez, después del anuncio de máquina.
  /**
   * **La intro.** Sale al empezar por primera vez y al reiniciar la partida.
   *
   * «Por primera vez» es una cuenta que aún no ha contestado si quiere el tutorial (`tutorial`
   * vacío), y que no la ha visto ya en este navegador: así no vuelve a cada recarga antes de
   * contestar. Lo de haberla visto se apunta al acabarla o saltarla, no al empezarla.
   */
  const introKey = `marsform_intro_${player?.username}`
  // Las pruebas que juegan solas (`scripts/*.mjs`, con `marsform_prueba`) van sin ella: esperan
  // la pregunta del tutorial nada más entrar, y la intro sale antes.
  const sinIntro = () => !!localStorage.getItem('marsform_prueba')
  const [intro, setIntro] = useState(
    () => player?.tutorial === '' && !localStorage.getItem(introKey) && !sinIntro(),
  )
  const endIntro = () => {
    localStorage.setItem(introKey, '1')
    setIntro(false)
  }

  const returnOpen = !intro && !discovery && news.checked && news.fresh.length > 0
  const findHidden = returnOpen || !!discovery || !!conquista || !!raid || looting

  const selectedAction = selected && config
    ? cellAction(selectedParcel, { origin, x: selected.x, y: selected.y })
    : null
  // La moneda de «Máquinas»: con ella abierta y a la vista, lo que está al alcance queda visto.
  const viendoMaquinas = panel === 'machines' && !conquista && !raid && !loot
  useEffect(() => {
    if (viendoMaquinas) apuntaMejorasVistas(player)
  }, [viendoMaquinas, player])
  /** Escape, sin nada abierto encima: suelta la celda y cierra lo que haya sobre la barra. */
  useEscape(() => {
    setSelected(null)
    setPanel(null)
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
  const spot = suggestedCell(parcels, player, config, (x, y) => inFog(known, x, y))
  const tour = {
    player,
    config,
    parcels,
    selected,
    parcel: selectedParcel,
    briefing,
    hint: spot,
    seen: taught,
    machinesOpen: panel === 'machines',
    buildOpen: panel === 'build',
    colocando,
  }
  const step = player?.tutorial === 'si' ? tutorialStep(tour) : null
  // Dónde cabe lo que se está colocando.
  const sitios = colocando && {
    tipo: colocando.tipo, ...sitiosDe(colocando, { player, config, parcels, origin }),
  }
  useEscape(() => setColocando(null), !!colocando)
  // Con «Construir» abierto y una celda tuya vacía elegida, el menú es el de esa celda.
  const celdaLibre = selected && estaVacia(selectedParcel, { player, origin }) ? selected : null
  // Un nido tiene su ficha aunque la celda sea un solar.
  // Una tuya y vacía, no: se construye desde el taller o desde la barra.
  const popup = !!selected && panel !== 'build' && !celdaLibre
    && (opensDetail(selectedAction) || !!nestAt(player, selected.x, selected.y))
  // Con la ficha de lo que guardaba una celda a la vista, las tarjetas del cierre del tutorial
  // esperan: la niebla soltaría la celda recién ganada. Con «Máquinas» abierta, no.
  const leyendoPremio = !!ganado || (!!selectedParcel?.owner && !celdaLibre && panel !== 'machines')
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
    setPanel(null)
    const live = tutorialStep({ ...tour, selected: null, parcel: null, seen: 0 })
    if (!live || live.closing) setReview(0)
    else answerTutorial(true)
  }
  // Un paso que señala el mapa lo despeja: la ficha y la bandeja lo tapan.
  useEffect(() => {
    if (step?.target !== 'map') return
    setPanel(null)
    setSelected(null)
  }, [step?.key, step?.target, selectedKey])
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
    && !returnOpen && !discovery && !conquista && !raid && !loot && !leyendoPremio
  useEffect(() => {
    if (!nestCard) return undefined
    setSelected(null)
    setPanel(null)
    setColocando(null)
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
  const handleReset = async ({ conIntro = true } = {}) => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.post('/marsform/player/reset/')
      syncPlayer(res.data.player)
      setBriefing(null)
      setSelected(null)
      // El parque vuelve a ser solo el chasis de salida, así que lo que el aviso de
      // descubrimiento tenía apuntado ya no vale: se olvida para que la partida nueva pueda
      // anunciar el primer hallazgo otra vez.
      knownChassis.current = null
      setDiscovery(null)
      // El tutorial no vuelve: es de la cuenta, no de la partida. Está en la Ayuda.
      setReview(null)
      setPanel(null)
      setColocando(null)
      olvidaMejorasVistas(player)
      // La partida nueva empieza por la historia. El clic de reiniciar vale para abrir el sonido.
      if (conIntro && !sinIntro()) {
        enciendeSonido()
        setIntro(true)
      }
      await loadMap()
      setFocus({ ...origin, at: Date.now() })
    } catch (e) {
      setError(e.response?.data?.error || 'No se ha podido reiniciar la partida')
    } finally {
      setBusy(false)
    }
  }

  /** Montar un módulo guardado en una de las máquinas de su chasis. */
  const handleMount = (indice, soldier) => workAction(
    () => api.post('/marsform/maquinas/montar/', { indice, soldier }),
  )

  /** Construir lo elegido en una celda tuya; hecho, se enseña su ficha. */
  const construye = async (opcion, cell) => {
    const hecho = await workAction(() => (opcion.tipo === 'extractor'
      ? api.post('/marsform/obras/extractor/', { x: cell.x, y: cell.y, material: opcion.material })
      : api.post('/marsform/obras/modulo/', { x: cell.x, y: cell.y, modulo: opcion.key })))
    if (!hecho) return false
    setColocando(null)
    setPanel(null)
    setSelected({ x: cell.x, y: cell.y })
    return true
  }

  /** Si una celda toca algún taller tuyo. */
  const junto = ({ x, y }) => (player?.soldiers ?? [])
    .some((one) => alrededor(one).some((c) => c.x === x && c.y === y))

  /** Elegido en «Construir»: con la celda ya puesta, se construye; si no, se encienden en el mapa. */
  const handlePick = (opcion) => {
    if (celdaLibre) {
      construye(opcion, celdaLibre)
      return
    }
    setError(null)
    setPanel(null)
    setSelected(null)
    setColocando(opcion)
    const { talleres } = sitiosDe(opcion, { player, config, parcels, origin })
    if (talleres.length > 0) setFocus({ ...talleres[0], at: Date.now() })
  }

  /** Construir desde la lista del taller: la ficha del taller se queda abierta. */
  const handleBuildModule = (modulo, cell) => workAction(
    () => api.post('/marsform/obras/modulo/', { x: cell.x, y: cell.y, modulo }),
  )

  const handleUpgradeModule = (cell) => workAction(
    () => api.post('/marsform/obras/subir/', { x: cell.x, y: cell.y }),
  )
  const handleDemolish = (cell) => workAction(
    () => api.post('/marsform/obras/demoler/', { x: cell.x, y: cell.y }),
  )

  /** Soltar un edificio en otra celda; la ficha abierta, si la hay, lo sigue. */
  const handleMove = async (from, to) => {
    const data = await workAction(() => api.post('/marsform/obras/mover/', {
      x: from.x, y: from.y, a_x: to.x, a_y: to.y,
    }))
    if (!data) return
    data.parcels.forEach(applyParcel)
    setSelected((was) => (was?.x === from.x && was?.y === from.y ? { x: to.x, y: to.y } : was))
  }

  /** Un hueco del 3×3 del taller: vacío, abre lo que cabe en él; si no, su ficha. */
  const handleHueco = (x, y) => {
    handleSelect(x, y)
    if (estaVacia(parcels.get(`${x},${y}`), { player, origin })) setPanel('build')
  }

  /** Comprar un nivel de una barra del tirador. */
  const handleUpgradeGunner = (barra) => workAction(
    () => api.post('/marsform/tirador/mejorar/', { barra }),
  )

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

  // Encendida en este ordenador y permitida a esta cuenta: lo concede el servidor.
  const rapida = () => esRapida() && !!config?.debug?.rapida

  /** Conquista rápida (para probar): ganada sin jugar, y la celda queda elegida. */
  const conquerNow = async (cell) => {
    const data = await workAction(() => api.post('/marsform/conquista/rapida/', { x: cell.x, y: cell.y }))
    if (data) {
      setShield(true)
      setGanado(data.ganado)
      setSelected({ x: cell.x, y: cell.y })
    }
    loadMap().catch(() => {})
  }
  const clearNow = async (nido) => {
    const data = await workAction(() => api.post('/marsform/incursion/rapida/', { x: nido.x, y: nido.y }))
    if (data) setGanado(data.ganado)
    setSelected(null)
    loadMap().catch(() => {})
  }

  /** Entrar a jugar la celda. El sonido se abre aquí, con el gesto del jugador. */
  const handleConquer = (cell) => {
    if (rapida()) {
      conquerNow(cell)
      return
    }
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

  /** Ganada y guardada: al mapa, con la celda elegida, que en su ficha enseña lo que guardaba. */
  const showConquest = ({ ganado: lo }) => {
    const cell = conquista
    closeConquest()
    setShield(true)
    setGanado(lo ?? null)
    setError(null)
    setPanel(null)
    setSelected({ x: cell.x, y: cell.y })
  }

  /** Bajar al cañón del nido. */
  const handleRaid = (nido, escolta) => {
    // Entrar con la tarjeta de la niebla delante la da por leída.
    if (review == null && step?.key === 'fog') teach(step.ack)
    if (rapida()) {
      clearNow(nido)
      return
    }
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
  const winRaid = ({ ganado: lo }) => {
    setOpenFrom(raid.nido)
    closeRaid()
    setShield(true)
    setGanado(lo ?? null)
  }

  const handleSelect = (x, y) => {
    setColocando(null)
    setSelected({ x, y })
    setError(null)
    setBriefing(null)
    const action = cellAction(parcels.get(`${x},${y}`), { origin, x, y })
    if (action === CELL.FREE && !inFog(known, x, y)) loadBriefing(x, y)
    // La bandeja de máquinas no tiene que ver con la celda elegida; en su paso del tutorial se queda.
    if (panel === 'machines' && !step?.key.startsWith('gunner')) setPanel(null)
  }

  // Para las pruebas del navegador (`scripts/modulos.mjs`): elegir una celda sin apuntar al mapa.
  const selectRef = useRef(null)
  selectRef.current = handleSelect
  useEffect(() => {
    if (!localStorage.getItem('marsform_prueba')) return undefined
    window.__juego = { elige: (x, y) => selectRef.current(x, y) }
    return () => { delete window.__juego }
  }, [])

  /** Un clic en el mapa colocando: solo construye en una celda encendida. */
  const handlePlace = (x, y) => {
    if (!busy && sitios?.celdas.some((one) => one.x === x && one.y === y)) construye(colocando, { x, y })
  }

  /** Llevar el mapa y la ficha a una celda: la del taller de una máquina. */
  const handleShowSoldier = (x, y) => {
    setPanel(null)
    setSelected({ x, y })
    setFocus({ x, y, at: Date.now() })
    setBriefing(null)
  }

  /** «Máquinas» de la barra y ☰: abren lo suyo y, estando ya abierto, lo cierran. */
  const toggle = (which) => {
    setColocando(null)
    setError(null)
    // «Máquinas» ocupa el sitio de la ficha del taller: las dos a la vez se pisan.
    if (which === 'machines') setSelected(null)
    setPanel((open) => (open === which ? null : which))
  }

  /** La entrada del saqueo: desde la barra y desde un precio que no se puede pagar. */
  const handleLoot = () => {
    // Pulsarlo con su tarjeta delante la da por leída: al volver sale la siguiente.
    if (review == null && step?.key === 'loot') teach(step.ack)
    setSelected(null)
    setPanel(null)
    setColocando(null)
    setLoot('entrada')
  }

  // El mundo ocupa toda la pantalla y la interfaz flota encima. Antes el mapa era una
  // columna con una barra arriba y otra al lado, que es la maquetación de una web.
  return (
    <div
      className="game-shell"
      // La celda elegida, a la vista de las pruebas (`scripts/muralla.mjs`).
      data-celda={selectedKey ?? undefined}
    >
      <MapCanvas
        paused={intro || !!conquista || !!raid || !!loot}
        openFrom={openFrom}
        onWorld={() => setWorld(true)}
        parcels={parcels}
        username={player.username}
        player={player}
        config={config}
        selected={selected}
        onSelect={handleSelect}
        colocando={sitios}
        onPlace={handlePlace}
        onRelocate={colocando || busy ? undefined : handleMove}
        origin={origin}
        focus={focus}
        mandos={false}
        // La celda que el tutorial está señalando, para que el mapa la marque. Va al mapa y no a
        // una flecha en la pantalla porque lo que hay que aprender a mirar es el mapa.
        hint={hint}
        onHintRect={(box) => { hintRect.current = box }}
      />
      {/* El anuncio de un chasis nuevo, ya de vuelta en el mapa. Fuera de la capa del HUD porque
          no es un panel: cubre la pantalla entera y se queda hasta que se lee. */}
      <Pista />
      {aviso && <p className="pista plate" role="status">{aviso}</p>}
      {/* Con la partida delante espera: debajo de ella cogería el foco y las teclas sin verse. */}
      <Ganado
        ganado={conquista || raid || looting ? null : ganado}
        player={player} config={config} parcels={parcels} busy={busy} error={error}
        onBuild={async (opcion, cell) => { if (await construye(opcion, cell)) setGanado(null) }}
        onMachines={() => {
          setDiscovery(null)
          setGanado(null)
          setSelected(null)
          setPanel('machines')
        }}
        onClose={() => {
          // El autómata nuevo ya se ha contado aquí.
          if (ganado.maquina) setDiscovery(null)
          setGanado(null)
        }}
      />
      <DiscoveryNotice soldier={conquista || raid || looting || ganado ? null : discovery} onClose={() => setDiscovery(null)} />

      {/* Al volver: las novedades del juego. */}
      {returnOpen && !conquista && !raid && !loot && (
        <NewsNotice entries={news.fresh} onClose={news.markFresh} />
      )}

      {/* El tutorial de la primera conquista: apaga la pantalla menos lo que hay que pulsar. Fuera
          de la capa del HUD por lo mismo que el cartel de hallazgo — no es un panel, es una capa
          que manda sobre todos ellos. Se apaga solo con la segunda celda de la colonia, y espera a
          que se cierre el parte para no apilar dos ventanas. */}
      <Coach
        step={intro || returnOpen || discovery || conquista || raid || loot || ganado ? null
          : reviewStep(review) ?? (step?.closing && leyendoPremio ? null : step)}
        mapRect={hintRect}
        onAck={review == null ? teach : setReview}
        onDismiss={() => (review == null ? teach(TUTORIAL_FINISHED) : setReview(null))}
      />

      <TutorialQuestion
        ask={player?.tutorial === ''}
        waiting={intro || Boolean(discovery) || !news.checked || returnOpen}
        busy={busy}
        error={error}
        onAnswer={answerTutorial}
      />

      {/* La bandeja de depuración, **fuera de la capa del HUD y por encima del tour**: saltarse el
          tutorial es lo que más falta hace mientras el tutorial está bloqueando la pantalla. Solo
          salen si el servidor concede las herramientas y se han encendido en la Ayuda. */}
      {debugShown && (
        <div className="hud-debug-tray">
          <DebugReset config={config} onReset={() => handleReset({ conIntro: false })} busy={busy} />
        </div>
      )}

      {/* La historia, encima de todo: al empezar por primera vez y al reiniciar. */}
      {intro && <Intro onEnd={endIntro} />}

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
        <div className="hud-left">
          <ResourceBar player={player} />
        </div>
        {/* La celda elegida, en su ventana: es lo que antes era la pestaña «Parcela». Ver `ParcelPopup`. */}
        {popup && (
          <ParcelPopup
            onClose={() => setSelected(null)}
            selected={selected}
            parcel={selectedParcel}
            parcels={parcels}
            player={player}
            config={config}
            busy={busy}
            briefing={briefing}
            onConquer={handleConquer}
            onSquad={handleSquad}
            onRaid={handleRaid}
            onLoot={handleLoot}
            onMount={handleMount}
            onShow={handleShowSoldier}
            onPick={handleHueco}
            onBuildModule={handleBuildModule}
            onUpgradeModule={handleUpgradeModule}
            onDemolish={handleDemolish}
            error={error}
          />
        )}
        <BarraAcciones
          player={player}
          machinesOpen={panel === 'machines'}
          buildOpen={panel === 'build'}
          onBuild={() => {
            // En el tutorial hay que elegir un módulo: con una celda que no toca el taller delante no
            // saldría ninguno, así que se abre el menú entero.
            if (step?.key === 'build' && celdaLibre && !junto(celdaLibre)) setSelected(null)
            toggle('build')
          }}
          mejoraNueva={panel !== 'machines' && hayMejoraNueva(player)}
          helpOpen={panel === 'help'}
          onMachines={() => toggle('machines')}
          onLoot={handleLoot}
          onWorld={() => setWorld(true)}
          onHelp={() => toggle('help')}
          menu={panel === 'help' && (
            <MenuAyuda
              error={error}
              onClose={() => setPanel(null)}
              config={config}
              player={player}
              busy={busy}
              onLogout={logout}
              onReset={() => handleReset()}
              onNews={news.reread}
              onTutorial={replayTutorial}
              onOnFoot={saveOnFoot}
            />
          )}
          bandeja={colocando ? (
            <div className="bandeja">
              {error && <p className="console-error">{error}</p>}
              <div className="plate colocando" role="status" data-testid="colocando">
                {colocando.tipo === 'extractor'
                  ? <ResourceIcon resource={colocando.material} size={18} />
                  : <ModuloIcono modulo={colocando.key} obras={config?.obras} />}
                <b>{sitios.celdas.length > 0 ? 'Elige celda' : 'Conquista un hueco'}</b>
                <button type="button" className="btn btn-sm" onClick={() => setColocando(null)}>Esc</button>
              </div>
            </div>
          ) : panel === 'build' ? (
            <Construir
              player={player}
              config={config}
              soldierTypes={soldierTypes}
              celda={celdaLibre}
              busy={busy}
              error={error}
              onElige={handlePick}
              onTodo={() => setSelected(null)}
            />
          ) : panel === 'machines' && (
            <Maquinas
              player={player}
              busy={busy}
              error={error}
              onMount={handleMount}
              onUpgrade={handleUpgradeGunner}
              onUpgradeModule={handleUpgradeModule}
              onShow={handleShowSoldier}
            />
          )}
        />
      </div>
    </div>
  )
}
