import Glyph from './Glyph'
import BrigadePanel from './BrigadePanel'
import AutomatonArt from './AutomatonArt'
import RoleBadge from './RoleBadge'
import { formatReach } from '../game/spot'
import { livePhase, tradeName } from '../game/operations'
import { convoy } from '../game/convoy'

/**
 * Lo que rinde una máquina por segundo en una obra, fuera de su fase.
 *
 * Del mismo sitio que lo calcula el servidor —`GAME_OPERATION_YIELD_STEP`, que viaja en
 * `/config/`— y sin el doble del oficio: aquí no hay fase, así que lo que se enseña es su
 * rendimiento base. El doble se ve en el panel de la obra, que es donde hay una fase.
 */
function yieldOf(soldier, config) {
  const step = Number(config?.conquest?.yield_step ?? 0.4)
  return (1 + (Number(soldier.level ?? 1) - 1) * step).toFixed(1)
}

/** La fase de una obra, con su nombre. Extrapolada, igual que la barra de su panel. */
function phaseName(operation) {
  return livePhase(operation)?.name ?? 'Obra'
}

/**
 * El parque de máquinas: una ficha por autómata construido, y nada más.
 *
 * Sin barra de forma ni porcentaje: un autómata no tiene vida. Lo que se lee aquí es qué chasis
 * tienes, de qué serie, lo que pega, hasta dónde llega y si está en el frente ahora mismo.
 *
 * Sin coordenadas, que son ruido en una ficha. Lo que hace falta es poder ir a mirarlo, y
 * para eso está el botón.
 */
export default function ArmyPanel({
  player, config, colony, origin, soldierTypes, onShowSoldier,
}) {
  const soldiers = player?.soldiers ?? []
  const works = (config?.conquest?.mode ?? 'operations') === 'operations'
  const fronts = works ? (player?.operations ?? []) : []
  // Lo que queda por desenterrar. Ver `game/convoy.js`: es lo que le da un destino a la conquista.
  const lost = convoy({ config, player, parcels: colony, origin })
    .filter((one) => (soldierTypes ?? []).some((type) => type.key === one.key))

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
      {/*
        **Dónde invertir**, antes que nada. Es lo que el jugador viene a preguntar al parque cuando ya
        tiene seis chasis y dinero de sobra: no «qué tengo» —eso lo ve abajo— sino «qué compro». Ver
        `BrigadePanel`, que lo pide al servidor porque la cuenta es de la obra y no del inventario.
      */}
      {works && <BrigadePanel />}
      {/*
        Los frentes abiertos, antes del parque.
        
        Con la brigada repartida entre varias obras, «¿dónde está mi Oruga?» es la pregunta más
        frecuente del modo — y la respuesta no se puede dar en el mapa sin barrerlo. Así que la
        lista de frentes vive donde vive el parque: al lado de las máquinas que hay que repartir,
        con un botón para ir a cada uno. Sin cifras de progreso: eso lo cuenta el panel de la obra,
        y repetirlo aquí sería una segunda verdad que puede quedarse vieja.
      */}
      {fronts.length > 0 && (
        <div className="card">
          <p className="card-title" style={{ marginBottom: 6 }}>Frentes abiertos</p>
          {fronts.map((front) => (
            <div className="brigade-row" key={front.id}>
              <span className="brigade-body">
                <span className="brigade-name">
                  {phaseName(front)}
                  {/* Sin máquinas no está parada, está sin empezar: la misma distinción que hace
                      el panel de la obra con el color del aviso. */}
                  {front.blocked?.length > 0 && (
                    <span className="brigade-trade">
                      {(front.machines ?? []).length === 0 ? 'sin brigada' : 'parada'}
                    </span>
                  )}
                </span>
                <span className="brigade-sub">
                  {(front.machines ?? []).length} máquina
                  {(front.machines ?? []).length === 1 ? '' : 's'} en el sitio
                </span>
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onShowSoldier?.(front.x, front.y)}
                title="Llevar el mapa a la obra"
              >
                <Glyph name="target" size={12} />
                Ver
              </button>
            </div>
          ))}
        </div>
      )}

      {/*
        **El manifiesto del convoy**: lo que queda por desenterrar, de lo más cerca a lo más lejos.

        Es la pieza que le da un destino a la conquista. Sin ella, la primera hora de una partida es
        un círculo: se toma la celda más blanda de la frontera, se le pone una placa, y otra vez —
        sesenta veces, sin una máquina nueva. No porque estén lejos (la primera está a cinco celdas)
        sino porque nada decía que estuvieran ahí.

        Las máquinas ya se dibujan en el mapa, niebla incluida, pero eso solo sirve si el jugador
        mira. Esto es lo que le dice que mire: cuántas celdas faltan, en qué dirección, y un botón
        para llevar la cámara. Y la ficción lo sostiene — son piezas de tu propio convoy, así que la
        colonia sabe lo que traía; lo que no sabe es en qué duna acabó.
      */}
      {lost.length > 0 && (
        <div className="card">
          <p className="card-title" style={{ marginBottom: 6 }}>El convoy perdido</p>
          {lost.slice(0, 4).map((one) => {
            const type = (soldierTypes ?? []).find((t) => t.key === one.key)
            return (
              <div className="brigade-row" key={one.key}>
                <span className="unit-art" style={{ width: 30, height: 30 }}>
                  <AutomatonArt size={30} level={1} role={type?.role} />
                </span>
                <span className="brigade-body">
                  <span className="brigade-name">
                    {type?.name ?? one.key}
                    <span className="brigade-trade">{tradeName(type?.role)}</span>
                  </span>
                  <span className="brigade-sub">
                    {one.steps === 0 ? 'en tu frontera' : `a ${one.steps} celdas`} · {one.bearing}
                  </span>
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onShowSoldier?.(one.x, one.y)}
                  title="Llevar el mapa a la celda donde está enterrada"
                >
                  <Glyph name="target" size={12} />
                  Ver
                </button>
              </div>
            )
          })}
        </div>
      )}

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

            {/*
              Las dos cifras de la ficha **cambian con el modo de conquista**, y no es cosmético: en
              una obra un autómata no dispara ni tiene alcance, cava. Enseñar «4 por ronda ·
              2 casillas» en el modo obra sería enseñar las estadísticas de un juego que no se está
              jugando, que es la forma más barata de que un jugador tome una decisión mala.
            */}
            <span className="troop-stats">
              {works ? (
                <>
                  <span><Glyph name="build" size={11} /> rinde {yieldOf(soldier, config)}</span>
                  <span><Glyph name="target" size={11} /> {tradeName(soldier.role)}</span>
                </>
              ) : (
                <>
                  <span><Glyph name="sword" size={11} /> {Number(soldier.power)} por ronda</span>
                  <span>
                    <Glyph name="reach" size={11} /> {formatReach(soldier.reach)} casillas
                  </span>
                </>
              )}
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
