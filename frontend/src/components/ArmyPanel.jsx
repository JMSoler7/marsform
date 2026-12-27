import AutomatonArt from './AutomatonArt'
import RoleBadge from './RoleBadge'
import { bearingArrow, convoy } from '../game/convoy'

/**
 * El parque de máquinas: una ficha por autómata construido, y nada más.
 *
 * Sin barra de forma ni porcentaje: un autómata no tiene vida. Lo que se lee aquí es qué chasis
 * tienes, de qué serie, lo que pega, hasta dónde llega y cuántas plazas tiene ocupadas.
 *
 * Sin coordenadas, que son ruido en una ficha. Lo que hace falta es poder ir a mirarlo, y
 * para eso está el botón.
 */
export default function ArmyPanel({
  player, config, colony, origin, soldierTypes, onShowSoldier,
}) {
  const soldiers = player?.soldiers ?? []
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
        **El manifiesto del convoy**: lo que queda por desenterrar, de lo más cerca a lo más lejos.

        Es la pieza que le da un destino a la conquista. Sin ella, la primera hora de una partida es
        un círculo: se toma la celda más blanda de la frontera, se le pone una placa, y otra vez —
        sesenta veces, sin una máquina nueva. No porque estén lejos (la primera está a cinco celdas)
        sino porque nada decía que estuvieran ahí.

        Las máquinas ya se dibujan en el mapa, niebla incluida, pero eso solo sirve si el jugador
        mira. Esto es lo que le dice que mire: cuántas celdas faltan y en qué dirección, y la fila
        entera lleva la cámara. Y la ficción lo sostiene — son piezas de tu propio convoy, así que la
        colonia sabe lo que traía; lo que no sabe es en qué duna acabó.
      */}
      {lost.length > 0 && (
        <div className="card">
          {lost.slice(0, 4).map((one) => {
            const type = (soldierTypes ?? []).find((t) => t.key === one.key)
            const name = type?.name ?? one.key
            const distance = one.steps === 0 ? 'en tu frontera'
              : `a ${one.steps} ${one.steps === 1 ? 'celda' : 'celdas'}`
            return (
              <button
                type="button"
                className="brigade-row park-row"
                key={one.key}
                onClick={() => onShowSoldier?.(one.x, one.y)}
                aria-label={`${name}, ${distance}, ${one.bearing}`}
                title="Llevar el mapa a la celda donde está enterrada"
              >
                <span className="unit-art" style={{ width: 30, height: 30 }}>
                  <AutomatonArt size={30} level={1} role={type?.role} />
                </span>
                <RoleBadge role={type?.role} size={18} />
                <span className="brigade-body brigade-name">{name}</span>
                <span className="park-distance">{one.steps} {bearingArrow(one.bearing)}</span>
              </button>
            )
          })}
        </div>
      )}

      {soldiers.map((soldier) => {
        const slots = Number(soldier.slots ?? 1)
        const out = soldier.out ?? 0
        return (
          <button
            type="button"
            key={soldier.id}
            className="unit-card"
            onClick={() => onShowSoldier?.(soldier.x, soldier.y)}
            aria-label={`${soldier.type.name}, serie ${soldier.level}${
              slots > 1 ? `, ${out} de ${slots} fuera` : ''}`}
            title="Centrar el mapa en su taller"
          >
            <span className="unit-art">
              <AutomatonArt size={42} level={soldier.level} role={soldier.role} />
            </span>
            {/* La chapa antes del nombre: es la misma que el mapa le pone encima a su taller,
                así que la lista del parque y la ciudad se leen con el mismo vocabulario. */}
            <span className="unit-title">
              <RoleBadge role={soldier.role} size={18} />
              <span className="unit-name">{soldier.type.name}</span>
              {/* Las plazas, cuando hay más de una: fuera / las que hay. */}
              {slots > 1 && <span className="unit-slots">{out}/{slots}</span>}
            </span>
            <span className="unit-level">{soldier.level}</span>
          </button>
        )
      })}
    </div>
  )
}
