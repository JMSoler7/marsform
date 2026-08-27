import { useEffect, useRef, useState } from 'react'
import Glyph from './Glyph'
import ResourceIcon from './ResourceIcon'
import { armyTotals } from '../game/army'
import { formatAmount } from '../game/resources'
import { cellDefence, difficultyBand, liveDefence } from '../game/terrain'
import { CASTES } from '../render/fighters'
import { useTicker } from '../hooks/useTicker'
import {
  paintArenaGround, paintBeachhead, paintObstacles, paintPerimeter, paintTrack,
  paintTrackFromCells,
} from '../render/arena'

/*
 * Aquí estaba `TIERS`: los cinco nombres del asentamiento — Bocamina, Nidal, Colonia, Hormiguero,
 * Colmena — que encabezaban la dificultad. Se han ido con la cifra: eran una segunda escala en
 * paralelo a la de fácil-media-difícil, y dos escalas para la misma pregunta obligan a traducir
 * entre ellas. Lo que el nombre daba —de qué tamaño es esto— lo da mejor el dibujo de arriba, que
 * es el sitio de verdad, y el nido del mapa sigue creciendo con lo que defiende.
 */

/**
 * El informe de una celda que podrías atacar: **el terreno, lo que cuesta y lo que se gana.**
 *
 * Tres cosas y nada más, y cada una en el lenguaje que le toca:
 *
 * 1. **El terreno, dibujado.** El tablero de verdad, con las mismas funciones que la arena: el
 *    suelo, el camino como camino, la roca en formaciones y la cabeza de puente en el centro. Antes
 *    había aquí una rejilla de cuadraditos de colores con su leyenda —brecha, ruta, estructuras— y
 *    el nombre del circuito encima. Era un plano de la información, no el sitio: obligaba a
 *    aprenderse cuatro colores para leer lo que el propio tablero enseña sin explicación, y decir
 *    «La Serpiente» solo sirve a quien ya se sepa los tres circuitos de memoria. Lo que se viene a
 *    ver aquí es **por dónde se va a pelear**, y eso se ve mirándolo.
 * 2. **Lo que cuesta, en palabras.** Fácil, media o difícil, medido contra el ejército que tienes
 *    ahora. Ver `difficultyBand`.
 * 3. **Lo que se gana, en cifra.** El botín es dinero, y el dinero no tiene escala: cien es el
 *    doble de cincuenta y hay que poder sumarlo.
 *
 * Sigue sin haber resultado previsto: un tower defence no puede prometer honestamente un
 * resultado antes de que existan las posiciones.
 */
export default function BattlePanel({
  selected, parcel, player, config, briefing, busy, onSiege,
}) {
  useTicker(500)

  const army = armyTotals(player)
  const origin = config?.origin
  const defence = liveDefence(parcel, selected.x, selected.y, config, origin)
  const full = Number(briefing?.max_defence ?? cellDefence(selected.x, selected.y, config, origin))
  const damaged = defence < full - 0.05
  const elsewhere = briefing?.siege_elsewhere
  const board = briefing?.board
  // Solo la frontera se puede atacar. Hasta que llega el informe no se sabe nada, así que el
  // botón se queda arriba y el servidor sigue siendo la autoridad - siempre lo fue.
  const walledOut = briefing?.adjacent === false
  // Contra la defensa **de ahora**, no contra el techo: si la artillería lleva media hora
  // machacando la celda, la pelea que se va a jugar es la fácil, y el informe tiene que decirlo.
  const band = difficultyBand(defence, army.power, config)
  // Si la defiende un jefe. Lo dice el servidor, que es quien sabe dónde enterró cada cosa esta
  // partida — el cliente lo calcula para dibujar el mapa, pero de la pelea decide el servidor.
  const guarded = !!briefing?.guarded
  // El mismo semillero que la arena de verdad (ver `BattleScreen`), para que la miniatura y el
  // tablero sean el mismo sitio piedra por piedra y no dos dibujos del mismo plano.
  const seed = Math.abs(selected.x * 31 + selected.y * 17)

  return (
    <>
      <div className="card">
        {board
          ? <BoardPreview board={board} seed={seed} />
          : <p className="note">Cargando el terreno…</p>}
        {/*
          El aviso del jefe, **debajo del tablero y no encima**: primero se ve dónde se pelea y
          luego se lee contra qué. Es la información que más cambia la decisión, porque la
          dificultad de al lado no la refleja — un jefe no trae más vida, trae la misma repartida
          de la peor forma, así que la misma palabra «media» se paga muy distinto aquí.
        */}
        {guarded && (
          <p className="alarm" style={{ margin: '8px 0 0' }}>
            <strong>Aquí hay algo enterrado, y lo guardan.</strong> Se pelea en{' '}
            <strong>La Bóveda</strong> —tres brechas y nada que cubra el camino de cerca— y en la
            última oleada sale una <strong>reina</strong>: la mitad de la oleada en un cuerpo.
          </p>
        )}
      </div>

      <Garrison roster={briefing?.roster} force={briefing?.force} />

      <div className="card">
        <div className="stat">
          <span className="stat-label">Dificultad</span>
          <span
            className="stat-value"
            style={{ color: band.color }}
            title={`Aguanta ${defence.toFixed(1)} de ${full.toFixed(1)}`
              + ` · tu parque pega ${army.power.toFixed(1)} por tick`}
          >
            <Scale step={band.step} color={band.color} />
            {band.label}
          </span>
        </div>
        {/* Solo si hay artillería trabajando. Es la única forma de ver que el cañón sirve para
            algo, y la única cifra de esta tarjeta que el jugador puede mover. */}
        {damaged && (
          <p className="note">
            Ablandada: aguanta el {Math.round((defence / full) * 100)} % de lo normal.
          </p>
        )}
        <div className="stat">
          <span className="stat-label">Botín</span>
          <span className="stat-value" style={{ color: '#E0A33A' }}>
            <ResourceIcon resource="money" size={14} />
            {formatAmount(briefing?.loot ?? 0)}
          </span>
        </div>
      </div>

      {walledOut ? (
        <div className="alarm">
          <strong>Fuera de la muralla.</strong> Solo celdas pegadas a lo que ya tienes.
        </div>
      ) : elsewhere ? (
        <div className="alarm">
          <strong>Asedio en marcha</strong> en ({elsewhere.x}, {elsewhere.y}).
        </div>
      ) : army.soldiers === 0 ? (
        <div className="alarm">
          <strong>Sin autómatas.</strong> Levanta un taller desde Construir.
        </div>
      ) : (
        <button type="button" className="btn btn-go btn-block" disabled={busy} onClick={onSiege}>
          <Glyph name="sword" size={13} />
          Iniciar asedio
        </button>
      )}
    </>
  )
}

/**
 * **Contra quién se pelea**, antes de entrar.
 *
 * Esta tarjeta no existía, y su ausencia era el agujero que hacía injusto el juego nuevo: desde que
 * hay guarniciones que piden una herramienta concreta —El Velo se contesta con un Zumbador o con
 * algo que no apunte, La Coraza con estallidos, La Prole matando lejos del objetivo— el informe
 * tiene que decirlo **antes**. Un rasgo que se descubre a mitad de la primera oleada no es una
 * decisión difícil, es una emboscada, y una emboscada no se puede planificar: es exactamente lo
 * contrario de un tablero que se aprende.
 *
 * Tres cosas, en el orden en el que se deciden:
 *
 * 1. **El nombre.** Una celda se recuerda por su guarnición, y la misma guarnición se repite por el
 *    mapa: saber que ésta es La Coraza es saber ya media pelea.
 * 2. **El aviso, cuando trae rasgo.** En rojo y no como nota, porque es lo único de este panel que
 *    puede hacer que la respuesta correcta sea «todavía no»... o «no con estas máquinas». El texto
 *    lo escribe el servidor, al lado de la bolsa de castas que describe.
 * 3. **La composición, oleada a oleada.** Es lo que convierte «viene una oleada» en una decisión de
 *    colocación: tres saltadores y un tanque no se cubren igual.
 */
function Garrison({ roster, force }) {
  if (!roster) return null
  const locked = (roster.traits ?? []).length > 0

  return (
    <div className="card">
      <div className="stat">
        <span className="stat-label">Guarnición</span>
        <span className="stat-value" style={{ color: locked ? '#E0684C' : '#E6C9A4' }}>
          {roster.name}
        </span>
      </div>
      {roster.note && (
        locked
          ? <p className="alarm" style={{ margin: '6px 0 0' }}>{roster.note}</p>
          : <p className="note">{roster.note}</p>
      )}
      {(force ?? []).map((wave, index) => (
        // La clave es el índice porque **es** el dato: la oleada 2 es la oleada 2, no una fila de
        // una lista que se pueda reordenar.
        // eslint-disable-next-line react/no-array-index-key
        <div className="stat" key={index}>
          <span className="stat-label">Oleada {index + 1}</span>
          <span className="stat-value" style={{ fontWeight: 400 }}>
            {(wave.castes ?? []).map((chunk) => (
              <span key={chunk.caste} style={{ marginLeft: 8, whiteSpace: 'nowrap' }}>
                {chunk.count}× {CASTES[chunk.caste]?.name ?? chunk.caste}
              </span>
            ))}
          </span>
        </div>
      ))}
    </div>
  )
}

/**
 * Los tres peldaños de la escala, dibujados.
 *
 * La palabra dice cuál es y los peldaños dicen **de cuántos**: «difícil» a secas no informa si no
 * se sabe si hay un escalón más arriba. Tres barras y el color valen para eso sin gastar una línea.
 */
function Scale({ step, color }) {
  return (
    <span className="scale" aria-hidden="true">
      {[1, 2, 3].map((n) => (
        <i key={n} style={{ background: n <= step ? color : 'rgba(230,201,164,.18)' }} />
      ))}
    </span>
  )
}

/**
 * El tablero en miniatura, dibujado con el pincel de la arena.
 *
 * Las mismas funciones que `SiegeCanvas` y en el mismo orden — suelo, camino, recinto, roca, cabeza
 * de puente — con el mismo semillero. Eso es lo que hace que la miniatura no sea una ilustración
 * *de* la arena sino la arena a otra escala: la piedra que se ve aquí en la esquina es la piedra
 * que va a estorbar ahí.
 *
 * Sin unidades, sin bichos y sin alambradas: nada de eso existe todavía. Y sin la capa de casillas
 * legales, que ya no existe en ninguna parte.
 *
 * La celda se calcula del ancho que le den, con un suelo: por debajo de doce píxeles la roca y el
 * camino dejan de distinguirse y la miniatura vuelve a ser un plano.
 */
const MIN_TILE = 12

function BoardPreview({ board, seed = 0 }) {
  const wrapRef = useRef(null)
  const canvasRef = useRef(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const element = wrapRef.current
    if (!element) return undefined
    const update = () => setWidth(element.clientWidth)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !board || !width) return
    const tile = Math.max(MIN_TILE, Math.floor(width / board.width))
    const w = tile * board.width
    const h = tile * board.height
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    canvas.style.width = `${w}px`
    canvas.style.height = `${h}px`
    const ctx = canvas.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)

    const ground = paintArenaGround(board, tile, seed)
    ctx.drawImage(ground.canvas, 0, 0, w, h)
    if (board.paths) paintTrack(ctx, board.paths, tile, seed)
    else paintTrackFromCells(ctx, board.route, tile)
    paintPerimeter(ctx, board, tile)
    // Sin el anillo exterior, igual que en la arena: de ese borde se encarga la empalizada.
    const props = (board.rubble ?? [])
      .filter(([x, y]) => x > 0 && y > 0 && x < board.width - 1 && y < board.height - 1)
    paintObstacles(ctx, props, tile, seed)
    // Control entero y reloj parado: el asedio no ha empezado, así que la cabeza de puente está
    // intacta y no tiene por qué latir en un panel.
    const [cx, cy] = board.centre ?? [0, 0]
    paintBeachhead(ctx, cx, cy, tile, 1, 0)
  }, [board, width, seed])

  return (
    <div className="board-shot" ref={wrapRef}>
      <canvas ref={canvasRef} aria-hidden="true" />
    </div>
  )
}

/*
 * Aquí estaba `OccupiedNotice`: la cabecera que salía al pulsar una celda de **otra colonia**, con
 * su nombre y un aviso de que solo se puede conquistar suelo libre. Se ha ido con el multijugador —
 * una celda del mapa es tuya o es libre, no hay tercer caso — y el mapa ya no devuelve celdas de
 * nadie más. Ver el filtro de `get_map`.
 */
