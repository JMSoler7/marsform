import AmountTags from './AmountTags'
import Glyph from './Glyph'
import BuildingArt from './BuildingArt'
import ResourceIcon from './ResourceIcon'
import { canAfford, formatAmount, perHour, resourceMeta } from '../game/resources'
import { formatLeft } from '../game/clock'

/**
 * Una ficha del menú de construcción: icono, nombre, lo que da, lo que come y lo que cuesta.
 *
 * Sin botón. La ficha *es* el mando: se arrastra al mapa, o se pulsa cuando hay una parcela
 * seleccionada donde cabe. Un botón que casi siempre decía «Arrastra» ocupaba el mismo sitio
 * que una línea de datos y no hacía nada que la propia ficha no hiciera.
 */
export default function BuildingCard({
  blueprint, wallet, headroom, target, busy, crewsFree = 1, onBuild,
}) {
  // Aquí llegan productores y edificios de apoyo. Los talleres de los autómatas no: no se
  // construyen, se encuentran por el mapa. Ver `views.list_blueprints`.
  const output = resourceMeta(blueprint.produces)
  // Los de apoyo no producen nada, así que su ficha no puede hablar de producción: lo que dicen
  // en su lugar es **lo que hacen**, que está en la descripción, y lo que tardan.
  const makes = !!blueprint.produces
  const taken = blueprint.built
  const affordable = canAfford(wallet, blueprint.build_cost)
  const upkeep = Object.entries(blueprint.upkeep_lvl1 ?? {})
  // **Y la segunda condición, que es la nueva:** que la colonia produzca de sobra lo que este
  // edificio va a consumir. Energía, agua y comida no se pagan, se sostienen — si no hay margen,
  // no se construye. Se cuenta lo que el edificio aporta además de lo que se lleva, igual que hace
  // el servidor: un pozo bebe luz y da agua.
  const short = Object.entries(blueprint.upkeep_lvl1 ?? {}).filter(([key, rate]) => {
    const spare = Number(headroom?.[key] ?? 0)
    const gain = key === blueprint.produces ? perHour(blueprint.rate_lvl1) : 0
    return spare + gain < perHour(rate)
  })
  const supported = short.length === 0
  // Y la tercera condición: que haya cuadrilla libre. Es la que convierte el tiempo de obra en una
  // decisión — con una sola cuadrilla, empezar esto es no empezar lo otro.
  const free = crewsFree > 0
  const ready = !!target && affordable && supported && free && !taken && !busy

  const tooltip = [
    blueprint.description,
    makes
      ? `Produce ${formatAmount(perHour(blueprint.rate_lvl1))} de `
        + `${output.label.toLowerCase()} a la hora.`
      : null,
    short.length > 0
      ? 'No te da la producción: te falta '
        + short.map(([key]) => resourceMeta(key).label.toLowerCase()).join(' y ')
      : null,
    `La obra tarda ${formatLeft(blueprint.build_seconds)}.`,
    taken ? 'Ya tienes uno, y la colonia solo puede tener uno.' : null,
    free ? null : 'Todas tus cuadrillas están ocupadas.',
    target
      ? (affordable ? 'Pulsa para construirlo en la parcela seleccionada.' : 'No te llega.')
      : 'Arrástralo sobre una parcela tuya vacía.',
  ].filter(Boolean).join('\n')

  return (
    <div
      className={`build-card${ready ? ' is-ready' : ''}`
        + `${!supported || taken ? ' is-locked' : ''}`}
      title={tooltip}
      // La ficha es el asa de arrastre; MapCanvas lee esta clave al soltar.
      draggable={supported && free && !taken}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', blueprint.key)
        e.dataTransfer.effectAllowed = 'copy'
        /*
         * **Lo que se arrastra es el edificio, no su ficha.**
         *
         * Por defecto el navegador se lleva una foto del elemento que tiene el `draggable`, y aquí
         * ese elemento es la tarjeta entera: nombre, producción, consumo, precio y reloj. El
         * jugador acababa moviendo un rectángulo de doscientos píxeles por encima del mapa, tapando
         * justo las parcelas sobre las que estaba decidiendo — y un párrafo de texto sobrevolando
         * la colonia no se lee como «voy a plantar esto aquí».
         *
         * Así que la foto se toma del lienzo del arte, que es el edificio y nada más, y se engancha
         * por su centro para que quede bajo el cursor: lo que se ve volando es la misma silueta que
         * va a quedarse en la celda. `setDragImage` acepta cualquier elemento del documento y lo
         * retrata tal cual está pintado, así que no hay que preparar una imagen aparte.
         */
        const art = e.currentTarget.querySelector('canvas')
        if (art) e.dataTransfer.setDragImage(art, art.offsetWidth / 2, art.offsetHeight / 2)
      }}
      onClick={() => ready && onBuild(blueprint.key)}
    >
      <div className="build-card-art" style={{ borderColor: `${output.color}66` }}>
        <BuildingArt kind={blueprint.key} size={46} />
      </div>

      <p className="build-card-name">
        {blueprint.name}
        {/* El motivo por el que no se puede, en una palabra. «Sin caudal» y no «bloqueado»: lo que
            falta es producción, y decir cuál se dice justo debajo. */}
        {taken ? <span className="build-card-tag">ya tienes uno</span>
          : !supported ? <span className="build-card-tag">sin caudal</span>
            : !free ? <span className="build-card-tag">sin cuadrilla</span>
              : blueprint.unique ? <span className="build-card-tag">único</span> : null}
      </p>

      {/* Producción y consumo, los dos por hora: son las mismas unidades que los indicadores de
          arriba, y elegir qué construir es compararlas. */}
      <div className="build-card-rates">
        {makes ? (
          <span style={{ color: output.color }}>
            ▲ {formatAmount(perHour(blueprint.rate_lvl1))}/h
          </span>
        ) : (
          // El reloj en lugar de la producción. Es la cifra que decide entre dos edificios de
          // apoyo, porque los dos compiten por la misma cuadrilla.
          <span className="build-card-time">
            <Glyph name="clock" size={12} />
            {formatLeft(blueprint.build_seconds)}
          </span>
        )}
        <span>
          {upkeep.length === 0
            ? <span className="tag is-muted">▼ nada</span>
            : (
              <span className="tags">
                <span style={{ color: '#E0684C' }}>▼</span>
                {upkeep.map(([key, rate]) => {
                  const meta = resourceMeta(key)
                  const lacking = short.some(([missing]) => missing === key)
                  return (
                    <span
                      key={key}
                      className={`tag${lacking ? ' is-short' : ''}`}
                      style={{ '--res': meta.color }}
                    >
                      <ResourceIcon resource={key} size={13} />
                      {formatAmount(perHour(rate))}/h
                    </span>
                  )
                })}
              </span>
            )}
        </span>
      </div>

      <div className="build-card-cost">
        <AmountTags amounts={blueprint.build_cost} wallet={wallet} />
        {/* En los productores el tiempo va aquí abajo, junto al precio: son las dos cosas que
            cuesta. En los de apoyo ya está arriba, donde iría la producción que no tienen. */}
        {makes && (
          <span className="build-card-time">
            <Glyph name="clock" size={12} />
            {formatLeft(blueprint.build_seconds)}
          </span>
        )}
      </div>
    </div>
  )
}
