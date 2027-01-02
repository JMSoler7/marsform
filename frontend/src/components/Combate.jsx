// Las piezas de pantalla que comparten la incursión y el saqueo, con la piel «Visor» de la muralla
// (`Muralla.css`).
import { HABILIDADES } from '../game/incursion/papeles'
import AutomatonArt from './AutomatonArt'
import Glyph from './Glyph'

/** El lienzo, el aviso de que te dan, el mapa pequeño y la mira. */
export function Campo({ combate, partida, fin, mapa }) {
  return (
    <>
      <canvas {...combate.lienzo} />
      {partida && !fin && (
        <>
          <div ref={combate.dano} className="incursion-dano" aria-hidden="true" />
          <div className="muralla-minimapa">
            <canvas ref={combate.mapa} role="img" aria-label={mapa} />
          </div>
        </>
      )}
      {!fin && !partida?.J.S.fin && (
        <div ref={combate.mira} className="muralla-mira" aria-hidden="true" hidden />
      )}
    </>
  )
}

/** Pausa y silencio; delante, lo que ponga cada modo. */
export function Botones({ combate, acabada, children }) {
  const { pausa, mudo, pausar, seguir, alternaSilencio } = combate
  return (
    <div className="muralla-botones">
      {children}
      <button
        type="button" className="btn muralla-icono" disabled={acabada}
        onClick={pausa ? seguir : pausar}
        aria-label="Pausa" aria-pressed={pausa} title="Pausa (Esc)"
      >
        <Glyph name={pausa ? 'play' : 'pause'} size={20} />
      </button>
      <button
        type="button" className="btn muralla-icono muralla-sonido" onClick={alternaSilencio}
        aria-label="Silencio" aria-pressed={mudo} title="Silencio (M)"
      >
        <Glyph name={mudo ? 'silencio' : 'sonido'} size={20} />
      </button>
    </div>
  )
}

/**
 * Un autómata en la barra: tú, con la recarga del cañón (y la del impulso, de 0 a 1, si se da); los
 * que te siguen, una ficha pequeña con el retrato y la vida, o lo que falta para levantarlos.
 */
/** Tú, a pie: casco con visera y hombreras, con los colores del tirador de la muralla. */
export function Soldado({ size = 42 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 42 42" aria-hidden="true">
      <path d="M7 40c0-9 5-13 14-13s14 4 14 13z" fill="#454a3e" />
      <path d="M5 33c1-5 5-7 9-7v6zM37 33c-1-5-5-7-9-7v6z" fill="#95a07c" />
      <path d="M11 19c0-8 4-13 10-13s10 5 10 13v3H11z" fill="#95a07c" />
      <path d="M9 20h24v3H9z" fill="#c3caa8" />
      <path d="M14 23h14v4c0 2-3 4-7 4s-7-2-7-4z" fill="#23252a" />
      <path d="M15 24h12v2H15z" fill="#7de8ff" />
    </svg>
  )
}

export function Tarjeta({ a, impulso, ...resto }) {
  const etiqueta = [a.nombre, a.estado].filter(Boolean).join(': ')
  if (!a.yo) {
    return (
      <button type="button" className={`combate-ficha${a.caido ? ' caida' : ''}`} tabIndex={-1} aria-label={etiqueta} title={a.habilidad} {...resto}>
        <kbd className={a.mandado ? 'guardia' : ''}>{a.tecla}</kbd>
        <span className="muralla-icono-automata">
          <AutomatonArt size={42} chasis={a.chasis} level={a.nivel} />
        </span>
        <span className="muralla-vida">
          <s
            className={!a.caido && a.vida < 0.35 ? 'poca' : ''}
            style={{ width: `${(a.caido ? a.carga : a.vida) * 100}%` }}
          />
        </span>
        <span className={`muralla-recarga${!a.caido && a.recarga >= 1 ? ' lista' : ''}`}>
          <u style={{ width: `${a.caido ? 0 : a.recarga * 100}%` }} />
        </span>
      </button>
    )
  }
  return (
    <button type="button" className="sel combate-yo" tabIndex={-1} aria-label={etiqueta}>
      <span className="muralla-tarjeta">
        <span className="muralla-icono-automata">
          {a.chasis === 'infante' ? <Soldado /> : <AutomatonArt size={42} chasis={a.chasis} level={a.nivel} />}
        </span>
        <span className="muralla-datos">
          {a.estado && (
            <span className={`muralla-estado${a.lista ? ' lista' : ''}${a.caido ? ' caido' : ''}`}>
              {!a.lista && <u style={{ width: `${a.carga * 100}%` }} />}
              <b>{a.estado}</b>
              {a.lista && a.yo && <kbd>Espacio</kbd>}
            </span>
          )}
          <span className="muralla-vida">
            <s className={a.vida < 0.35 ? 'poca' : ''} style={{ width: `${a.vida * 100}%` }} />
          </span>
          {impulso != null && (
            <span className={`combate-impulso${impulso >= 1 ? ' lista' : ''}`}>
              <u style={{ width: `${Math.max(0, Math.min(1, impulso)) * 100}%` }} />
            </span>
          )}
        </span>
      </span>
    </button>
  )
}

/** Lo que enseña la tarjeta de cada uno de los que están en la partida `J`. */
export function tarjetas(J) {
  const { yo } = J
  return [
    {
      id: yo.id ?? 'yo', yo: true, chasis: yo.chasis, nombre: yo.nombre, nivel: yo.nivel,
      estado: 'Cañón', lista: yo.canon <= 0, carga: Math.max(0, 1 - yo.canon / yo.recarga),
      vida: yo.hp / yo.max,
    },
    ...J.escolta.map((m, i) => ({
      id: m.id, chasis: m.chasis, nombre: m.nombre, nivel: m.nivel, caido: m.down,
      // En pie, solo retrato y vida. Caída, se levanta si te quedas a su lado.
      tecla: i + 1, habilidad: HABILIDADES[m.chasis]?.nombre, mandado: !!J.ordenes?.[i],
      recarga: Math.max(0, Math.min(1, 1 - m.hab / m.recarga)),
      estado: m.down ? 'Acércate' : null, carga: m.down ? m.rev / 2 : 0, vida: m.hp / m.max,
    })),
  ]
}

/** El velo de la pausa, con los mandos del modo. */
export function Pausa({ mandos, onSeguir }) {
  return (
    <div className="muralla-pausa" onClick={onSeguir} onContextMenu={(e) => e.preventDefault()}>
      <button type="button">Pausa</button>
      <ul aria-label="Mandos">
        {mandos.map(([etiqueta, tecla]) => (
          <li key={etiqueta}>{etiqueta} <kbd>{tecla}</kbd></li>
        ))}
      </ul>
    </div>
  )
}
