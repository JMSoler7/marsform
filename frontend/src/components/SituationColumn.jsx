import { formatAmount } from '../game/resources'
import Glyph from './Glyph'
import PlanetPanel from './PlanetPanel'
import PopulationPanel from './PopulationPanel'

/**
 * La columna de situación: cómo va el planeta, lo que se acumula mientras no estás — las reservas
 * con su techo — y la gente de la colonia, en ese orden. La fila de arriba se queda con lo que
 * decide si puedes empezar algo ahora.
 *
 * Va dentro de `.hud-left`, debajo de `ResourceBar`, así que baja sola cuando la fila se parte.
 *
 * En estrecho (`narrow`) se pliega a un botón para dejar ver el mapa. El botón avisa de que hay un
 * almacén lleno, que plegada no se vería. En ancho está siempre abierta.
 *
 * Como `ResourceBar`, recibe `player` por props para que `mapcheck` la monte sin servidor.
 */
export default function SituationColumn({
  player, narrow = false, open = false, onToggle, onShowSources,
}) {
  const reserves = player?.reservas ?? []
  const full = reserves.some((reserve) => reserve.llena)
  const shown = !narrow || open

  return (
    <aside className="plate riveted situation" aria-label="Situación de la colonia">
      {narrow ? (
        <button
          type="button"
          className="situation-head"
          aria-expanded={shown}
          onClick={onToggle}
        >
          <Glyph name="chevron" size={11} />
          Situación
          {full && !shown && <span className="situation-alert">lleno</span>}
        </button>
      ) : (
        <h2 className="situation-head">Situación</h2>
      )}

      {shown && (
        <div className="situation-body">
          {/* Marte primero: terraformar es el objetivo (diseño §3). */}
          <PlanetPanel planet={player?.planeta} onShowSources={onShowSources} />

          {/* Lo que se acumula, se ve en grande y con su techo. Las cifras son las de la última
              sincronización. Una llena se marca en ámbar: ya no entra más. */}
          {reserves.map((reserve) => (
            <div
              key={reserve.key}
              className={`well hud-reserve${reserve.llena ? ' is-full' : ''}`}
              title={`${reserve.name}: ${formatAmount(reserve.cantidad)} de `
                + `${formatAmount(reserve.techo)} ${reserve.unidad}`
                + (reserve.llena
                  ? ' · almacén lleno: una nave de acopio sube el techo'
                  : ` · entran ${formatAmount(reserve.por_hora)} a la hora`)}
            >
              <span className="stencil">{reserve.name}{reserve.llena ? ' · lleno' : ''}</span>
              <span className="hud-reserve-figs">
                <b className="res-fig">{formatAmount(reserve.cantidad)}</b>
                <span className="hud-reserve-cap">
                  / {formatAmount(reserve.techo)} {reserve.unidad}
                </span>
              </span>
            </div>
          ))}

          <PopulationPanel
            population={player?.poblacion}
            stageCap={player?.planeta?.tope_de_etapa}
            onShowSources={onShowSources}
          />
        </div>
      )}
    </aside>
  )
}
