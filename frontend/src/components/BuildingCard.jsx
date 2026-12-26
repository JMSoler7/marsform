import { useEffect, useRef, useState } from 'react'
import AmountTags from './AmountTags'
import Glyph from './Glyph'
import BuildingArt from './BuildingArt'
import ResourceIcon from './ResourceIcon'
import {
  FLOW_ORDER, formatAmount, missingText, perHour, resourceMeta,
} from '../game/resources'
import { buildState } from '../game/catalogue'
import { FAMILIES } from '../game/families'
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
 * Una ficha del menú de construcción: dibujo, icono de familia, nombre y precio. Lo demás —qué
 * hace, qué da, qué come, cuánto tarda y por qué no se puede— sale al tocar.
 *
 * La ficha *es* el mando: se arrastra al mapa, o se pulsa cuando hay una parcela seleccionada donde
 * cabe. Cuando no se puede levantar, pulsarla abre el detalle; y el «?» lo abre siempre.
 */
export default function BuildingCard({
  blueprint, wallet, headroom, target, busy, crewsFree = 1, armed = false,
  onBuild, onArm, goals, pointedAt = null,
}) {
  const [open, setOpen] = useState(false)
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
  // Al abrir el detalle, la lista baja hasta que se ve. Solo la lista, como arriba.
  useEffect(() => {
    if (!open) return
    const list = card.current.closest('.console-body')
    const box = card.current.getBoundingClientRect()
    const view = list.getBoundingClientRect()
    if (box.bottom > view.bottom) {
      list.scrollTop += Math.min(box.bottom - view.bottom + 8, box.top - view.top - 8)
    }
  }, [open])
  // Aquí llegan productores y edificios de apoyo. Los talleres de los autómatas no: no se
  // construyen, se encuentran por el mapa. Ver `views.list_blueprints`.
  const output = resourceMeta(blueprint.produces)
  const family = FAMILIES[blueprint.familia]
  const narrow = useNarrow()
  // Lo que tarda la obra. En una colonia grande depende del anillo: con una parcela elegida se dice
  // el suyo, y sin ella el más corto, con un «desde» delante.
  const byRing = blueprint.build_seconds_by_ring
  const exact = byRing && target ? byRing[cellRing(target.x, target.y)] : null
  const duration = byRing && exact == null
    ? `desde ${formatLeft(blueprint.build_seconds)}`
    : formatLeft(exact ?? blueprint.build_seconds)
  // Los de apoyo no producen nada: su detalle no habla de producción.
  const makes = !!blueprint.produces
  // Las condiciones para levantarlo, que son las mismas que cuenta la chapa de la pestaña. La
  // cuadrilla libre es la que convierte el tiempo de obra en una decisión: con una sola, empezar
  // esto es no empezar lo otro.
  const { can, sealed, affordable, short, taken, free } = buildState(
    blueprint, { wallet, headroom, crewsFree, goals })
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
  const upkeep = Object.entries(blueprint.upkeep_lvl1 ?? {})
  const supported = short.length === 0
  const missing = missingFlows(short.map(([key]) => key))
  const ready = !!target && can && !busy

  // Por qué no se puede, dicho en el detalle. Se dice lo que hay que arreglar primero.
  const reason = needs ? `${needs}.`
    : taken ? 'La colonia solo puede tener uno.'
    : !supported ? `No te da la producción: te ${missing}.`
    : !affordable ? `Te faltan: ${missingText(blueprint.build_cost, wallet)}.`
    : !free ? 'Todas tus cuadrillas están ocupadas.'
    : !target
      // Con el dedo no hay ni arrastre ni Ctrl.
      ? (narrow ? 'Toca antes una parcela tuya vacía.' : 'Arrástralo a una parcela tuya vacía.')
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
      className={`build-card${ready ? ' is-ready' : ''}`
        + `${sealed || !supported || taken || !free ? ' is-locked' : ''}`
        + `${open ? ' is-open' : ''}`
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
          else if (target) setOpen(true)
          return
        }
        if (armed) return onArm?.(null)
        return ready ? onBuild(blueprint.key) : setOpen((was) => !was)
      }}
    >
      <div className="build-card-art" style={{ borderColor: family?.color }}>
        {family && (
          <span className="build-card-family" style={{ color: family.color }}>
            <Glyph name={family.glyph} size={13} />
          </span>
        )}
        <BuildingArt kind={blueprint.key} size={46} />
        {/* Por qué no se puede, con un icono: si es el caudal, el del recurso que falta. El precio
            que no llega ya sale en rojo. */}
        {(sealed || taken || !supported || !free) && (
          <span className="build-card-badge" role="img" aria-label={reason} title={reason}>
            {sealed ? <Glyph name="lock" size={12} />
              : taken ? <Glyph name="check" size={12} />
              : !supported ? short.map(([key]) => (
                <ResourceIcon key={key} resource={key} size={13} />
              ))
                : <Glyph name="pause" size={12} />}
          </span>
        )}
        <button
          type="button"
          className="build-card-info"
          aria-label={`Qué es: ${blueprint.name}`}
          aria-expanded={open}
          onClick={(event) => { event.stopPropagation(); setOpen((was) => !was) }}
        >
          <Glyph name="help" size={12} />
        </button>
      </div>

      <p className="build-card-name">{blueprint.name}</p>

      <div className="build-card-cost">
        <AmountTags amounts={blueprint.build_cost} wallet={wallet} />
      </div>

      {open && (
        <div className="build-card-detail">
          <p className="build-card-desc">{blueprint.description}</p>
          {reason && <p className="build-card-reason">{reason}</p>}
          {/* Producción y consumo, los dos por hora: las mismas unidades que los indicadores. */}
          <div className="build-card-rates">
            {makes && (
              <span style={{ color: output.color }}>
                ▲ {formatAmount(perHour(blueprint.rate_lvl1))}/h
              </span>
            )}
            {upkeep.length > 0 && (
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
            <span className="build-card-time">
              <Glyph name="clock" size={12} />
              {duration}
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
