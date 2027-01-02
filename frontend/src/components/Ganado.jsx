import { useEffect, useState } from 'react'
import AutomatonArt from './AutomatonArt'
import ModuloIcono from './ModuloIcono'
import Precio from './Precio'
import ResourceIcon from './ResourceIcon'
import { Tramos } from './Maquinas'
import { useEscape } from '../hooks/useEscape'
import { loQueFalta, maquinasSin, precioDe, sitiosDe } from '../game/construir'
import { formatAmount, resourceMeta } from '../game/resources'

/**
 * Lo que te llevas al ganar una celda o despejar un nido. Manda lo especial —un plano, un módulo que
 * sube o una máquina—, con su edificio en grande; debajo, las monedas y el material. Un plano enseña
 * su pieza mitad a línea y mitad acabada, y se puede construir desde aquí.
 *
 * Sale una vez, al volver al mapa; la celda después ya no lo cuenta.
 */
export default function Ganado({
  ganado, player, config, parcels, busy, error, onBuild, onMachines, onClose,
}) {
  useEscape(onClose, !!ganado)
  if (!ganado) return null
  const { plano, maquina, mejora, nido } = ganado
  const titulo = nido ? 'Nido despejado' : 'Celda conquistada'
  const especial = plano || mejora || maquina
  return (
    <div className="notice-scrim" role="presentation">
      <div className={`notice-card ganado ${especial ? 'is-especial' : ''}`} role="dialog" aria-label={titulo} data-testid="ganado">
        {!especial && <span className="notice-name">{titulo}</span>}
        {plano && (
          <>
            <Retrato key={plano.modulo} clave={`modulo:${plano.modulo}`} partido>
              <ModuloIcono modulo={plano.modulo} obras={config?.obras} size={120} />
            </Retrato>
            <Cabeza sobre="Plano nuevo" nombre={plano.modulo_nombre} chasis={plano.chasis}>
              {/* La pieza propia no tiene cifra: su efecto es su nombre. */}
              {plano.efecto !== plano.modulo_nombre
                ? <><b>{plano.efecto}</b> para tu {plano.chasis_nombre}</>
                : `Para tu ${plano.chasis_nombre}`}
            </Cabeza>
          </>
        )}
        {mejora && (
          <>
            <Retrato key={mejora.modulo} clave={`modulo:${mejora.modulo}`}>
              <ModuloIcono modulo={mejora.modulo} obras={config?.obras} size={120} />
            </Retrato>
            <Cabeza sobre="Módulo mejorado" nombre={mejora.modulo_nombre} chasis={mejora.chasis}>
              El de tu {mejora.chasis_nombre} sube gratis a <b>nivel {mejora.nivel}</b>
              <Tramos nivel={mejora.nivel} />
            </Cabeza>
          </>
        )}
        {maquina && (
          <>
            <Retrato key={maquina.chasis} clave={`edificio:${maquina.chasis}`}>
              <AutomatonArt size={180} level={1} chasis={maquina.chasis} />
            </Retrato>
            <Cabeza sobre="Autómata nuevo" nombre={maquina.nombre} chasis={maquina.chasis}>
              Su taller ya es tuyo, y puede ir a la próxima batalla
            </Cabeza>
          </>
        )}

        <Botin ganado={ganado} titulo={especial ? titulo : null} />
        {plano ? (
          <Obra
            plano={plano} player={player} config={config} parcels={parcels} busy={busy} error={error}
            onBuild={onBuild} onClose={onClose}
          />
        ) : (
          <div className="ganado-botones">
            <AlMapa onClose={onClose} fuerte={!maquina} />
            {maquina && (
              <button type="button" className="btn btn-go" onClick={onMachines}>Ver en Máquinas</button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/** El edificio en grande; `partido`, con la mitad como plano. Si no hay dibujo, sale `children`. */
function Retrato({ clave, partido = false, children }) {
  // `undefined` mientras se dibuja; `null` si no se ha podido.
  const [fotos, setFotos] = useState()
  useEffect(() => {
    let vivo = true
    import('../game/mapa3d/retrato')
      .then(({ retrata }) => { if (vivo) setFotos(retrata(clave, partido)) })
      .catch(() => { if (vivo) setFotos(null) })
    return () => { vivo = false }
  }, [clave, partido])
  return (
    <div className={`ganado-retrato ${fotos ? 'is-listo' : ''}`} aria-hidden="true">
      {fotos === null && children}
      {fotos && <img src={fotos.solido} alt="" />}
      {partido && fotos !== null && (
        <>
          <div className="ganado-papel">{fotos && <img src={fotos.linea} alt="" />}</div>
          <svg className="ganado-corte" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M55 0L45 100" /></svg>
          <span className="ganado-lado">El plano</span>
          <span className="ganado-lado is-hecho">Lo que construyes</span>
        </>
      )}
    </div>
  )
}

function Cabeza({ sobre, nombre, chasis, children }) {
  return (
    <div className="ganado-cabeza">
      <div>
        <span className="ganado-sobre">{sobre}</span>
        <h2>{nombre}</h2>
        <p>{children}</p>
      </div>
      <AutomatonArt size={104} level={1} chasis={chasis} />
    </div>
  )
}

/** Las monedas y el material. Con algo especial encima, en una franja con su título. */
function Botin({ ganado: { monedas, materiales }, titulo }) {
  return (
    <div className="ganado-botin">
      {titulo && <span>{titulo}</span>}
      <ul>
        {Number(monedas) > 0 && (
          <li><ResourceIcon resource="money" size={22} /><b>+{formatAmount(monedas)}</b> monedas</li>
        )}
        {Object.entries(materiales).map(([key, cantidad]) => (
          <li key={key}>
            <ResourceIcon resource={key} size={22} /><b>+{cantidad}</b> {resourceMeta(key).label.toLowerCase()}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Lo que cuesta levantar el plano y el botón: va al primer hueco libre junto a su taller. */
function Obra({ plano, player, config, parcels, busy, error, onBuild, onClose }) {
  if (!config?.obras) return <div className="ganado-botones"><AlMapa onClose={onClose} fuerte /></div>
  const opcion = { tipo: 'modulo', chasis: plano.chasis, key: plano.modulo }
  const precio = precioDe(opcion, config.obras, player)
  const sitio = sitiosDe(opcion, { player, config, parcels, origin: config.origin }).celdas[0]
  const falta = loQueFalta(player, precio)
  const pega = maquinasSin(player, opcion).length === 0
    ? 'Aún no tienes su taller: el plano te espera'
    : falta ? 'No te llega todavía'
      : !sitio ? 'No hay hueco libre junto a su taller' : null
  return (
    <>
      <div className="ganado-precio">
        Construirlo cuesta <Precio {...precio} player={player} />
        <span className={pega ? '' : 'is-bien'}>{pega ?? 'Ya te llega'}</span>
      </div>
      {error && <p className="console-error">{error}</p>}
      <div className="ganado-botones">
        <AlMapa onClose={onClose} fuerte={!!pega} />
        {!pega && (
          <button
            type="button" className="btn btn-go" disabled={busy} data-testid="ganado-construir"
            onClick={() => onBuild(opcion, sitio)}
          >
            Construir {plano.modulo_nombre.toLowerCase()}
          </button>
        )}
      </div>
    </>
  )
}

/** El que tiene el foco: un Intro de más, recién acabada la batalla, no gasta nada. */
function AlMapa({ onClose, fuerte }) {
  return (
    <button
      type="button" className={`btn ${fuerte ? 'btn-go' : ''}`} onClick={onClose}
      // Un Intro que venía mantenido de antes no cierra lo que aún no se ha visto.
      onKeyDown={(event) => { if (event.repeat) event.preventDefault() }}
      autoFocus
    >
      Al mapa
    </button>
  )
}
