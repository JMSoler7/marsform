import Glyph from './Glyph'
import AutomatonArt from './AutomatonArt'
import RoleBadge from './RoleBadge'
import { formatReach } from '../game/spot'

/**
 * El parque de máquinas: una ficha por autómata construido, y nada más.
 *
 * Sin barra de forma ni porcentaje: un autómata no tiene vida. Lo que se lee aquí es qué chasis
 * tienes, de qué serie, lo que pega, hasta dónde llega y si está en el frente ahora mismo.
 *
 * Sin coordenadas, que son ruido en una ficha. Lo que hace falta es poder ir a mirarlo, y
 * para eso está el botón.
 */
export default function ArmyPanel({ player, onShowSoldier }) {
  const soldiers = player?.soldiers ?? []

  if (soldiers.length === 0) {
    return (
      <p className="note">
        El parque está vacío. Los talleres no se construyen: cada chasis está enterrado en una
        celda del mapa, y <strong>tomar esa celda es lo que levanta su taller</strong>.
      </p>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {soldiers.map((soldier) => (
        <div key={soldier.id} className="unit-card">
          <span className="unit-art">
            <AutomatonArt size={42} level={soldier.level} role={soldier.role} />
          </span>

          <span className="unit-body">
            <span className="unit-head">
              {/* La chapa antes del nombre: es la misma que el mapa le pone encima a su taller,
                  así que la lista del parque y la ciudad se leen con el mismo vocabulario.
                  Agrupada con el nombre, porque la cabecera reparte por los extremos y suelta
                  dejaría el nombre flotando en el medio. */}
              <span className="unit-title">
                <RoleBadge role={soldier.role} size={18} />
                <span className="unit-name">{soldier.type.name}</span>
                {/* Las plazas, cuando hay más de una. Con talleres únicos esta cifra *es* el
                    tamaño del ejército, así que va arriba y no entre las estadísticas. */}
                {Number(soldier.slots ?? 1) > 1 && (
                  <span className="unit-slots">
                    {soldier.out ?? 0}/{soldier.slots} en el frente
                  </span>
                )}
              </span>
              <span className="unit-level">{soldier.level}</span>
            </span>

            <span className="troop-stats">
              <span><Glyph name="sword" size={11} /> {Number(soldier.power)} por ronda</span>
              <span><Glyph name="reach" size={11} /> {formatReach(soldier.reach)} casillas</span>
            </span>

            <span className="unit-foot">
              {/* Aquí había un primer caso, «Taller sin suministro», para cuando un edificio se
                  quedaba parado por falta de recursos. Con los recursos convertidos en caudal eso
                  no existe: lo que no se puede sostener no se puede construir. Y como el campo
                  `supplied` dejó de viajar, la condición se cumplía siempre y todos los talleres
                  se anunciaban sin suministro. */}
              <span className="stencil">
                {soldier.deployed ? 'En el frente'
                  : (soldier.out ?? 0) > 0 ? 'Con plaza libre'
                    : 'En su taller'}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onShowSoldier?.(soldier.x, soldier.y)}
                title="Centrar el mapa en su taller"
              >
                <Glyph name="target" size={12} />
                Ver
              </button>
            </span>
          </span>
        </div>
      ))}
    </div>
  )
}
