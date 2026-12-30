import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import AmountTags from './AmountTags'
import Glyph from './Glyph'
import BuildingArt from './BuildingArt'
import ResourceIcon from './ResourceIcon'
import ReserveFix from './ReserveFix'
import { formatAmount, perHour, resourceMeta } from '../game/resources'
import { buildState, flowFix, missingFlows } from '../game/catalogue'
import { formatLeft } from '../game/clock'
import { FAMILIES } from '../game/families'
import { useEscape } from '../hooks/useEscape'

/** Lo que hay que dejar el ratón quieto sobre una ficha de la bandeja para que salga su detalle. */
const HOVER_MS = 400

function capitalize(text) {
  return text ? text[0].toUpperCase() + text.slice(1) : text
}

/**
 * Una ficha del menú de construcción: dibujo, nombre y precio. Si no se puede levantar por algo que
 * no es el dinero, en el sitio del precio va el icono de la causa. Lo demás —qué hace, qué da, qué
 * come, cuánto tarda y por qué no se puede— sale al tocar.
 *
 * La ficha *es* el mando: se arrastra al mapa, o se pulsa cuando hay una parcela seleccionada donde
 * cabe. Cuando no se puede levantar, pulsarla abre el detalle; si se puede, o solo falta dinero, lo
 * abre también el «?» (en la bandeja, sin «?»: dejar el ratón encima, el clic derecho o el foco del
 * teclado).
 *
 * `mini` es la ficha de la bandeja del escritorio: dibujo y precio, con el borde y el icono de su
 * familia, sin icono de causa (lo pone la bandeja, una vez por grupo); el nombre sale al pasar el ratón y el detalle flota encima, abierto por quien la pinta
 * (`detail`, `onDetail`).
 */
export default function BuildingCard({
  blueprint, wallet, headroom, target, busy, armed = false,
  onBuild, onArm, goals, pointedAt = null, reservas, onShowSources, onLoot,
  blueprints, mini = false, detail = false, onDetail,
}) {
  const [own, setOwn] = useState(false)
  const open = mini ? detail : own
  const setOpen = mini ? onDetail : setOwn
  const family = FAMILIES[blueprint.familia]
  // En la bandeja el detalle sale solo, al dejar el ratón encima. Cogida o arrastrándose, no.
  const hover = useRef(null)
  const stopHover = () => clearTimeout(hover.current)
  const hide = () => {
    stopHover()
    setOpen(false)
  }
  const show = () => {
    stopHover()
    if (!armed) setOpen(true)
  }
  useEscape(hide, mini && open)
  // Si la ficha cambia de fila, su nodo nuevo no tiene el ratón encima: el detalle se cierra.
  const leave = useRef(hide)
  leave.current = hide
  useEffect(() => () => { if (mini) leave.current() }, [mini])
  const tray = mini ? {
    onMouseEnter: () => {
      stopHover()
      hover.current = setTimeout(show, HOVER_MS)
    },
    onMouseLeave: hide,
    // Quien pulsa o arrastra antes de tiempo no está pidiendo el detalle.
    onMouseDown: stopHover,
    onContextMenu: (event) => {
      event.preventDefault()
      show()
    },
    // Solo el foco del teclado: el del clic ya tiene su gesto.
    onFocus: (event) => { if (event.target.matches(':focus-visible')) show() },
    onBlur: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) hide() },
  } : {}
  // Señalada desde el botón del edificio en Marte: la ficha se pone arriba de la lista. Se desplaza la lista y solo
  // la lista, que `scrollIntoView` movería también la página con la consola aún entrando.
  const card = useRef(null)
  useEffect(() => {
    if (!pointedAt) return
    // En la bandeja no hay lista que desplazar.
    const list = card.current.closest('.console-body')
    if (!list) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // Los 8 px dejan aire sobre el contorno.
    const offset = card.current.getBoundingClientRect().top - list.getBoundingClientRect().top - 8
    list.scrollTo({ top: list.scrollTop + offset, behavior: still ? 'auto' : 'smooth' })
  }, [pointedAt])
  // Al abrir el detalle, la lista baja hasta que se ve. Solo la lista, como arriba.
  useEffect(() => {
    if (!open) return
    const list = card.current.closest('.console-body')
    if (!list) return
    const box = card.current.getBoundingClientRect()
    const view = list.getBoundingClientRect()
    if (box.bottom > view.bottom) {
      list.scrollTop += Math.min(box.bottom - view.bottom + 8, box.top - view.top - 8)
    }
  }, [open])
  // En la bandeja el detalle flota centrado sobre la ficha; en las de los extremos se corre para no
  // salirse de la pantalla.
  const floating = useRef(null)
  useLayoutEffect(() => {
    const node = floating.current
    if (!mini || !node) return
    node.style.marginLeft = '0px'
    const box = node.getBoundingClientRect()
    const shift = Math.max(8 - box.left, 0) || Math.min(window.innerWidth - 8 - box.right, 0)
    node.style.marginLeft = `${shift}px`
  }, [mini, open])
  // Aquí llegan productores y edificios de apoyo. Los talleres de los autómatas no: no se
  // construyen, se encuentran por el mapa. Ver `views.list_blueprints`.
  const output = resourceMeta(blueprint.produces)
  // Solo lo que tarda (el Puerto) dice su tiempo; lo demás está al momento.
  const duration = blueprint.build_seconds > 0 ? formatLeft(blueprint.build_seconds) : null
  // Los de apoyo no producen nada: su detalle no habla de producción.
  const makes = !!blueprint.produces
  // Las condiciones para levantarlo, que son las mismas que cuenta la chapa de la pestaña.
  const { can, sealed, affordable, short, taken } = buildState(
    blueprint, { wallet, headroom, goals })
  const needs = sealed ? `Necesita ${sealed.name.toLowerCase()}` : null
  /*
   * Aquí vivía `known`, el estado de «esto todavía no lo sabes construir»: la ficha salía atenuada,
   * con la chapa «sin descubrir», y el clic contestaba que su máquina estaba enterrada ahí fuera.
   *
   * Se ha ido con la lista: **el catálogo ya no trae lo que no se puede construir** (ver
   * `views.list_blueprints`). El juego que queda por jugar lo cuentan el mapa, que dibuja las
   * máquinas enterradas, igual que el sector (▦); el menú contesta «¿qué puedo
   * levantar ahora?». Media lista con candado era media lista que hay que saltarse cada vez.
   */
  const upkeep = Object.entries(blueprint.upkeep_lvl1 ?? {})
  const supported = short.length === 0
  const missing = missingFlows(short.map(([key]) => key))
  const ready = !!target && can && !busy
  // Lo que no se arregla con dinero. El precio que no llega ya sale en rojo.
  const locked = !!sealed || taken || !supported
  // A quién llevar si falta caudal.
  const fix = !sealed && !taken && !supported ? flowFix(short, blueprints) : null
  // Lo que ya dice el botón de falta no se repite en la línea de consumo.
  const drain = upkeep.filter(([key]) => key !== fix?.key)

  // Por qué no se puede, dicho en el detalle. Se dice lo que hay que arreglar primero.
  const reason = needs ? `${needs}.`
    : taken ? 'La colonia solo puede tener uno.'
    : !supported ? capitalize(missing)
    // Si no llega el dinero no se dice nada: el precio ya sale en rojo.
    // En la bandeja no hace falta: pulsar la ficha la coge y el mapa marca dónde cabe.
    : affordable && !target && !mini ? 'Elige parcela'
    : null

  // La ficha con el teclado, cuando no hay «?»: en la bandeja, todas; fuera, las bloqueadas. No es
  // un `<button>`: en Firefox no dejaría arrastrar desde él.
  const opener = {
    role: 'button',
    tabIndex: 0,
    'aria-label': reason ? `${blueprint.name}: ${reason}` : blueprint.name,
    'aria-expanded': open,
    // En la bandeja el globo del navegador taparía el detalle.
    title: mini ? undefined : reason,
    onKeyDown: (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      event.currentTarget.click()
    },
  }

  return (
    <div
      ref={card}
      className={`build-card${mini ? ' is-mini' : ''}${ready ? ' is-ready' : ''}`
        + `${locked ? ' is-locked' : ''}`
        + `${open ? ' is-open' : ''}`
        + `${armed ? ' is-armed' : ''}${pointedAt ? ' is-pointed' : ''}`}
      // En la bandeja el nombre va en el detalle; cogida no lo abre, y lo dice el globo.
      title={mini ? (armed ? blueprint.name : undefined) : blueprint.description}
      {...tray}
      role={mini ? 'group' : undefined}
      aria-label={mini ? blueprint.name : undefined}
      style={mini ? { '--familia': family?.color } : undefined}
      // El asidero del tutorial: es lo que su foco ilumina cuando toca construir esto. Ver
      // `Coach.jsx`; la clave del plano es la misma que usa el resto del juego.
      data-coach={`build-${blueprint.key}`}
      /*
       * La ficha es el asa de arrastre; MapCanvas lee esta clave al soltar. Y **se puede arrastrar
       * siempre**: antes se bloqueaba cuando faltaba caudal, y una tarjeta que no se
       * levanta del sitio no comunica una regla, comunica una avería. Si el arrastre no era legal,
       * lo dice el servidor al soltarla —con su frase, en la consola— que es una respuesta.
       */
      draggable={!busy}
      onDragStart={(e) => {
        if (mini) hide()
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
       *
       * En la bandeja, **sin parcela elegida el clic normal también la coge**, pero para plantar una
       * sola: al plantarla se suelta (ver `GamePage.handleSelect`).
       */
      onClick={(event) => {
        const sticky = event.ctrlKey || event.metaKey
        if (sticky) {
          onArm?.(blueprint.key, true)
          if (ready) onBuild(blueprint.key, true)
          // Con una parcela elegida y aun así sin poder, el motivo importa. Sin parcela elegida no
          // hay nada que explicar: cogerla **es** lo que se ha pedido.
          if (target && !ready) setOpen(true)
          else if (mini) hide()
          return
        }
        if (armed) return onArm?.(null)
        if (mini && can && !target) {
          hide()
          return onArm?.(blueprint.key)
        }
        if (ready) {
          if (mini) hide()
          return onBuild(blueprint.key)
        }
        // En la bandeja el ratón ya puede haberlo abierto: pulsar no lo cierra.
        return mini ? show() : setOpen(!open)
      }}
    >
      {/* En la bandeja el foco del teclado va en el dibujo. */}
      <div className="build-card-art" {...(mini ? opener : {})}>
        <BuildingArt kind={blueprint.key} size={mini ? 60 : 72} />
        {mini && family && (
          <span className="build-card-family" title={family.name}>
            <Glyph name={family.glyph} size={12} />
          </span>
        )}
        {!mini && !locked && (
          <button
            type="button"
            className="build-card-info"
            aria-label={`Qué es: ${blueprint.name}`}
            aria-expanded={open}
            onClick={(event) => { event.stopPropagation(); setOpen(!open) }}
          >
            <Glyph name="help" size={12} />
          </button>
        )}
      </div>

      {!mini && <p className="build-card-name">{blueprint.name}</p>}

      {locked ? !mini && (
        // El clic y el arrastre son los de la ficha.
        <div className="build-card-cause" {...opener}>
          {sealed ? <Glyph name="lock" size={18} />
            : taken ? <Glyph name="check" size={18} />
            : short.map(([key]) => (
              <ResourceIcon key={key} resource={key} size={18} />
            ))}
        </div>
      ) : (
        <div className="build-card-cost">
          <AmountTags amounts={blueprint.build_cost} wallet={wallet} />
        </div>
      )}

      {open && (
        <div
          ref={floating}
          className={`build-card-detail${mini ? ' plate' : ''}`}
          // Flotando sobre la bandeja, pulsar en él no es pulsar la ficha.
          onClick={mini ? (event) => event.stopPropagation() : undefined}
        >
          {mini && <p className="build-card-name">{blueprint.name}</p>}
          <p className="build-card-desc">{blueprint.description}</p>
          {fix ? (
            <button
              type="button"
              className="btn btn-block"
              aria-label={capitalize(missingFlows([fix.key]))}
              // El clic no puede llegar a la ficha, que la plegaría.
              onClick={(event) => { event.stopPropagation(); onShowSources?.(fix.source.key) }}
            >
              Falta
              <ResourceIcon resource={fix.key} size={13} />
              {/* Los botones van en mayúsculas; la unidad, no. */}
              <span className="btn-tiempo">{formatAmount(perHour(blueprint.upkeep_lvl1[fix.key]))}/h{'\u00a0'}›</span>
            </button>
          ) : reason && <p className="build-card-reason">{reason}</p>}
          {/* Sin fila de precio en la ficha, el precio se dice aquí. */}
          {locked && (
            <div className="build-card-price">
              <AmountTags amounts={blueprint.build_cost} wallet={wallet} />
            </div>
          )}
          {/* Producción y consumo, los dos por hora: las mismas unidades que los indicadores. */}
          <div className="build-card-rates">
            {makes && (
              <span style={{ color: output.color }}>
                ▲ {formatAmount(perHour(blueprint.rate_lvl1))}/h
              </span>
            )}
            {drain.length > 0 && (
              <span className="tags">
                <span style={{ color: '#E0684C' }}>▼</span>
                {drain.map(([key, rate]) => {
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
            {duration && (
              <span className="build-card-time">
                <Glyph name="clock" size={12} />
                {duration}
              </span>
            )}
          </div>
          {!sealed && !taken && (
            <ReserveFix
              cost={blueprint.build_cost} wallet={wallet} reservas={reservas}
              onShowSources={onShowSources} onLoot={supported ? onLoot : undefined}
            />
          )}
        </div>
      )}
    </div>
  )
}
