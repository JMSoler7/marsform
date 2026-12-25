import { useEffect, useRef } from 'react'
import AmountTags from './AmountTags'
import Glyph from './Glyph'
import BuildingArt from './BuildingArt'
import ResourceIcon from './ResourceIcon'
import {
  FLOW_ORDER, canAfford, formatAmount, missingText, perHour, resourceMeta,
} from '../game/resources'
import { formatLeft } from '../game/clock'
import { cellRing } from '../game/terrain'
import { useNarrow } from '../hooks/useNarrow'

/**
 * Qué caudal falta, dicho como lo dice la barra de arriba: «falta luz», «faltan piezas», «falta luz
 * y piezas». La luz va primero, y el verbo concuerda con lo primero que se nombra.
 */
function missingFlows(keys) {
  const names = [...keys]
    .sort((a, b) => FLOW_ORDER.indexOf(a) - FLOW_ORDER.indexOf(b))
    .map((key) => (key === 'energy' ? 'luz' : resourceMeta(key).label.toLowerCase()))
  if (names.length === 0) return null
  const list = names.length > 1
    ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
    : names[0]
  return `${names[0].endsWith('s') ? 'faltan' : 'falta'} ${list}`
}

/**
 * Una ficha del menú de construcción: icono, nombre, lo que da, lo que come y lo que cuesta.
 *
 * Sin botón. La ficha *es* el mando: se arrastra al mapa, o se pulsa cuando hay una parcela
 * seleccionada donde cabe. Un botón que casi siempre decía «Arrastra» ocupaba el mismo sitio
 * que una línea de datos y no hacía nada que la propia ficha no hiciera.
 */
export default function BuildingCard({
  blueprint, wallet, headroom, target, busy, crewsFree = 1, armed = false,
  onBuild, onArm, onBlocked, goals, pointedAt = null,
}) {
  // Señalada desde «Lo sube: …»: la ficha se pone arriba de la lista. Se desplaza la lista y solo
  // la lista, que `scrollIntoView` movería también la página con la consola aún entrando.
  const card = useRef(null)
  useEffect(() => {
    if (!pointedAt) return
    const list = card.current.closest('.console-body')
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // Los 8 px dejan aire sobre el contorno.
    const offset = card.current.getBoundingClientRect().top - list.getBoundingClientRect().top - 8
    list.scrollTo({ top: list.scrollTop + offset, behavior: still ? 'auto' : 'smooth' })
  }, [pointedAt])
  // Aquí llegan productores y edificios de apoyo. Los talleres de los autómatas no: no se
  // construyen, se encuentran por el mapa. Ver `views.list_blueprints`.
  const output = resourceMeta(blueprint.produces)
  const narrow = useNarrow()
  // Lo que tarda la obra. En una colonia grande depende del anillo: con una parcela elegida se dice
  // el suyo, y sin ella el más corto, con un «desde» delante.
  const byRing = blueprint.build_seconds_by_ring
  const exact = byRing && target ? byRing[cellRing(target.x, target.y)] : null
  const duration = byRing && exact == null
    ? `desde ${formatLeft(blueprint.build_seconds)}`
    : formatLeft(exact ?? blueprint.build_seconds)
  // Los de apoyo no producen nada, así que su ficha no puede hablar de producción: lo que dicen
  // en su lugar es **lo que hacen**, que está en la descripción, y lo que tardan.
  const makes = !!blueprint.produces
  const taken = blueprint.built
  // El umbral del planeta que pide y todavía no está cruzado, o nada. Sale del planeta que llega
  // con cada sincronización, así que la ficha se desbloquea sola al cruzarlo.
  const sealed = goals?.find((goal) => goal.key === blueprint.pide_umbral && !goal.conseguido)
  const needs = sealed ? `Necesita ${sealed.name.toLowerCase()}` : null
  /*
   * Aquí vivía `known`, el estado de «esto todavía no lo sabes construir»: la ficha salía atenuada,
   * con la chapa «sin descubrir», y el clic contestaba que su máquina estaba enterrada ahí fuera.
   *
   * Se ha ido con la lista: **el catálogo ya no trae lo que no se puede construir** (ver
   * `views.list_blueprints`). El juego que queda por jugar lo cuentan el mapa, que dibuja las
   * máquinas enterradas, y el manifiesto del convoy del parque; el menú contesta «¿qué puedo
   * levantar ahora?». Media lista con candado era media lista que hay que saltarse cada vez.
   */
  const affordable = canAfford(wallet, blueprint.build_cost)
  const upkeep = Object.entries(blueprint.upkeep_lvl1 ?? {})
  // **Y la segunda condición, que es la nueva:** que este edificio no empeore el margen. Energía,
  // agua y comida no se pagan, se sostienen. Se cuenta lo que el edificio aporta además de lo que
  // se lleva, igual que hace el servidor: un pozo bebe luz y da agua.
  //
  // Lo que se mira es **antes contra después**, no si el resultado llega a cero, porque el margen
  // puede partir de rojo: los edificios que se desentierran por el mapa se plantan sin pasar por
  // esta puerta. Ver `Player.can_support`. Con la regla absoluta, una colonia a la que un
  // recolector dejó sin energía no podía construir la placa solar que lo arreglaba.
  const short = Object.entries(blueprint.upkeep_lvl1 ?? {}).filter(([key, rate]) => {
    const spare = Number(headroom?.[key] ?? 0)
    const gain = key === blueprint.produces ? perHour(blueprint.rate_lvl1) : 0
    const after = spare + gain - perHour(rate)
    return after < 0 && after < spare
  })
  const supported = short.length === 0
  const missing = missingFlows(short.map(([key]) => key))
  // Y la tercera condición: que haya cuadrilla libre. Es la que convierte el tiempo de obra en una
  // decisión — con una sola cuadrilla, empezar esto es no empezar lo otro.
  const free = crewsFree > 0
  const ready = !!target && !sealed && affordable && supported && free && !taken && !busy

  /*
   * **Por qué no se puede, en una frase.**
   *
   * La ficha ya dice el motivo en una chapa de dos palabras y en el `title`, y no bastaba: sin
   * cuadrilla la tarjeta no se puede arrastrar y el clic no hace nada, así que el jugador hacía el
   * gesto y **no pasaba absolutamente nada**. Un gesto sin respuesta se lee como un juego roto, no
   * como una regla — y encima la regla es de las que se pueden arreglar (esperar, acelerar o
   * cancelar la obra que hay en marcha).
   *
   * Así que un clic en una ficha que no está lista contesta con esto. El orden importa: se dice lo
   * que hay que arreglar primero, no todo lo que falla.
   */
  const reason = needs ? `${needs}.`
    : taken ? `La colonia solo puede tener un ${blueprint.name.toLowerCase()}.`
    : !supported
        ? `No te da la producción: te ${missing}. Levanta lo que lo produzca antes.`
        : !affordable ? `No te llega: ${blueprint.name} cuesta `
          + Object.entries(blueprint.build_cost ?? {})
            .map(([key, amount]) => `${formatAmount(amount)} de ${resourceMeta(key).label
              .toLowerCase()}`).join(' y ')
          + `. Te faltan: ${missingText(blueprint.build_cost, wallet)}.`
          : !free
            ? 'Todas tus cuadrillas están ocupadas. Espera a que acabe la obra que tienes en '
              + 'marcha, acelérala con dinero o cancélala — y una grúa te da otra cuadrilla.'
            : !target
              ? narrow
                // Con el dedo no hay ni arrastre ni Ctrl.
                ? 'Toca primero una parcela tuya vacía y después la ficha.'
                : 'Arrástralo sobre una parcela tuya vacía, o selecciona una y vuelve a pulsar. Con '
                + 'Ctrl se queda en la mano y se planta con un clic.'
              : null

  const tooltip = [
    blueprint.description,
    needs ? `${needs}.` : null,
    makes
      ? `Produce ${formatAmount(perHour(blueprint.rate_lvl1))} de `
        + `${output.label.toLowerCase()} a la hora.`
      : null,
    missing ? `No te da la producción: te ${missing}` : null,
    `La obra tarda ${duration}.`,
    taken ? 'Ya tienes uno, y la colonia solo puede tener uno.' : null,
    free ? null : 'Todas tus cuadrillas están ocupadas.',
    target
      ? (affordable ? 'Pulsa para construirlo en la parcela seleccionada.'
        : `Te faltan: ${missingText(blueprint.build_cost, wallet)}.`)
      : 'Arrástralo sobre una parcela tuya vacía.',
    armed
      ? 'La tienes en la mano: pulsa en el mapa para plantar otro. Escape la suelta.'
      : 'Ctrl + clic la deja en la mano para plantar varios.',
  ].filter(Boolean).join('\n')

  return (
    <div
      ref={card}
      className={`build-card${makes ? '' : ' is-wide'}${ready ? ' is-ready' : ''}`
        + `${sealed || !supported || taken || !free ? ' is-locked' : ''}`
        + `${armed ? ' is-armed' : ''}${pointedAt ? ' is-pointed' : ''}`}
      title={tooltip}
      // El asidero del tutorial: es lo que su foco ilumina cuando toca construir esto. Ver
      // `Coach.jsx`; la clave del plano es la misma que usa el resto del juego.
      data-coach={`build-${blueprint.key}`}
      /*
       * La ficha es el asa de arrastre; MapCanvas lee esta clave al soltar. Y **se puede arrastrar
       * siempre**: antes se bloqueaba cuando faltaba cuadrilla o caudal, y una tarjeta que no se
       * levanta del sitio no comunica una regla, comunica una avería. Si el arrastre no era legal,
       * lo dice el servidor al soltarla —con su frase, en la consola— que es una respuesta.
       */
      draggable={!busy}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', blueprint.key)
        /*
         * Y la misma clave **en el nombre del tipo**, que es lo único que un `dragover` puede leer:
         * el valor de un `setData` está tapado hasta que se suelta, por seguridad, pero la lista de
         * tipos no. Sin esto el mapa no sabe qué se está arrastrando mientras se arrastra, y una
         * cochera —que solo cabe pegada a un taller— se marcaría como válida en toda la ciudad.
         */
        e.dataTransfer.setData(`application/x-marsform+${blueprint.key}`, '1')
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
      /*
       * **Ctrl no la suelta.**
       *
       * > «Cuando estemos construyendo, vamos a hacer que si al instalar un edificio se tiene
       * > apretado Ctrl, no se desmarque el edificio para poder instalar más de uno.»
       *
       * Tres gestos, y los tres son el mismo: coger la ficha, plantarla, soltarla.
       *
       * * **Ctrl + clic** la deja cogida. Si además hay una parcela seleccionada, planta una ahí de
       *   paso — es lo que pedía el jugador— y sigue cogida; si no hay ninguna, solo la coge, que es
       *   como se empieza a plantar en fila sin haber seleccionado nada primero.
       * * **Clic** en una ficha cogida la suelta. La otra forma de soltarla es Escape, y es la que
       *   se usa: pulsar la ficha otra vez es para quien no lo sabe.
       * * **Clic** normal: lo de siempre, plantar en la parcela seleccionada.
       *
       * Cogida, se planta con un clic en el mapa (ver `MapCanvas`), que es lo que hace que instalar
       * cinco placas sean cinco clics y no cinco arrastres.
       */
      onClick={(event) => {
        const sticky = event.ctrlKey || event.metaKey
        if (sticky) {
          onArm?.(blueprint.key)
          if (ready) onBuild(blueprint.key, true)
          // Con una parcela elegida y aun así sin poder, el motivo importa. Sin parcela elegida no
          // hay nada que explicar: cogerla **es** lo que se ha pedido.
          else if (target) onBlocked?.(reason)
          return
        }
        if (armed) return onArm?.(null)
        return ready ? onBuild(blueprint.key) : onBlocked?.(reason)
      }}
    >
      <div className="build-card-art" style={{ borderColor: `${output.color}66` }}>
        <BuildingArt kind={blueprint.key} size={46} />
      </div>

      <p className="build-card-name">
        {blueprint.name}
        {/* El motivo por el que no se puede, en pocas palabras. Si es el caudal, se dice cuál falta:
            con el dedo no hay `title` donde mirarlo. */}
        {needs ? <span className="build-card-tag">{needs}</span>
          : armed ? <span className="build-card-tag is-armed">en mano</span>
          : taken ? <span className="build-card-tag">ya tienes uno</span>
            : !supported ? <span className="build-card-tag">{missing}</span>
              : !free ? <span className="build-card-tag">sin cuadrilla</span>
                : blueprint.unique ? <span className="build-card-tag">único</span> : null}
      </p>

      {/* Los que no producen se distinguen por lo que hacen, así que va escrito en la ficha y entero:
          en el `title` no se puede leer con el dedo. */}
      {!makes && <p className="build-card-desc">{blueprint.description}</p>}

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
            {duration}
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
            {duration}
          </span>
        )}
      </div>
    </div>
  )
}
