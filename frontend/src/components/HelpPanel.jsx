import { useEffect, useRef, useState } from 'react'
import Glyph from './Glyph'
import RoleBadge from './RoleBadge'
import { setDebugShown, useDebugShown } from '../game/debug'

/** Los seis chasis y lo que hace cada uno en la partida (`catalogo/muralla.json`). */
const CHASSIS = [
  ['shooter', 'Trípode', 'dispara solo; cañonazo'],
  ['freezer', 'Nevera', 'congela'],
  ['mortar', 'Oruga', 'sin habilidad'],
  ['scout', 'Zumbador', 'rápido y frágil'],
  ['roller', 'Rodillo', 'embiste'],
  ['mender', 'Remachadora', 'cierra un tramo de golpe'],
]

/**
 * Las cuatro entradas del índice. Cada línea es una regla del juego tal como la aplica el servidor:
 * si cambia la regla, cambia la línea.
 */
function sections({ green, probes }) {
  const touch = window.matchMedia('(pointer: coarse)').matches
  return [
    {
      id: 'mapa', glyph: 'target', title: 'Mapa',
      lines: [
        touch ? 'Arrastra para moverte y pellizca para acercar.'
          : 'Arrastra para moverte y usa la rueda para acercar.',
        'El botón de diana vuelve al Núcleo.',
        'Solo se conquista lo que toca tu muralla, también en diagonal.',
        'Niebla: pulsa una celda junto a lo conocido y «Reconocer». Lo cercano tarda segundos; lo lejano, horas.',
        `Reconoce una sonda, no tus máquinas. Hasta ${probes} a la vez.`,
        !touch && 'Ctrl+clic marca varias celdas para abrir sus obras a la vez.',
      ],
    },
    {
      id: 'construir', glyph: 'build', title: 'Construir',
      lines: [
        'La luz y los componentes no se guardan. Si no sobran, no se construye.',
        'Las monedas de los bancos y del Núcleo entran solas.',
        'Cada taller gasta su componente y los de los talleres anteriores.',
        'La perforadora, sobre un yacimiento, saca reservas. Cada nave de acopio guarda 2.100 t más.',
        'Subir de nivel cuesta monedas; desde el nivel 6, también reservas.',
        'Cada cuadrilla lleva una obra. Las grúas, enterradas, dan más.',
        'Cancelar una construcción devuelve lo pagado.',
      ],
    },
    {
      id: 'conquistar', glyph: 'maquinas', title: 'Conquistar',
      lines: [
        'Cada celda es una partida. Cierra el muro y es tuya.',
        'La ficha de la celda dice los bichos y si hay gigante.',
        'Entran todos tus autómatas libres.',
        touch ? 'Arrastra para mover al autómata. Toca otro para cambiar.'
          : 'Mantén el clic para mover al autómata. Clic en otro, o 1–9, para cambiar.',
        !touch && 'Habilidad: Q, espacio o clic derecho.',
        !touch && 'P: pausa. M: silencio.',
        'Quieto junto a un tramo, lo construye.',
        'Los bichos roen los tramos abiertos y muerden. El gigante tumba hasta los cerrados.',
        'Sin vida, un autómata se avería. Otro lo repara al acercarse.',
        'Si pierdes o te retiras, el muro queda a medias y los averiados tardan unos minutos.',
        'Subir un taller mejora su autómata. Una cochera pegada da uno más.',
        'Los talleres están enterrados: conquista su celda.',
      ],
      chassis: true,
    },
    {
      id: 'marte', glyph: 'terraformacion', title: 'Marte',
      lines: [
        'Calefactor: temperatura. Extractor de gas: presión. Condensador: agua.',
        'Invernadero de algas: oxígeno. Pide agua líquida.',
        'Cada umbral cambia las reglas. Toca una barra para ver cuánto falta.',
        'La fuga resta presión y, con frío, la evaporación resta agua. Un hito logrado no se pierde.',
        `Celda verde: primeras plantas, edificio de nivel 3 y cinco vecinas tuyas. Rinde un ${green} más.`,
        'Cada módulo de vivienda trae colonos y cuesta más que el anterior. Cada 15, una cuadrilla más.',
      ],
    },
  ]
}

export default function HelpPanel({ config, player, onReset, onNews, onTutorial, onLogout, busy }) {
  const [open, setOpen] = useState(null)
  const top = useRef(null)
  const debugShown = useDebugShown()
  const list = sections({
    probes: player?.niebla?.plazas ?? 2,
    green: (Number(player?.planeta?.rendimiento_en_verde ?? 1.25) - 1)
      .toLocaleString('es-ES', { style: 'percent' }),
  })
  const section = list.find((one) => one.id === open)

  // La consola es la que hace scroll: cada sección empieza por arriba.
  useEffect(() => { top.current?.parentElement?.scrollTo(0, 0) }, [open])

  if (section) {
    return (
      <div ref={top}>
        <div className="help-tools">
          <button type="button" className="btn" onClick={() => setOpen(null)}>‹ Ayuda</button>
        </div>
        <p className="section-title">{section.title}</p>
        <ul className="list">
          {section.lines.filter(Boolean).map((line) => <li key={line}>{line}</li>)}
          {section.chassis && CHASSIS.map(([role, name, what]) => (
            <li key={role} style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <RoleBadge role={role} size={26} />
              <span><strong>{name}</strong>: {what}</span>
            </li>
          ))}
        </ul>
      </div>
    )
  }

  return (
    <div ref={top}>
      <nav className="help-index" aria-label="Índice de la ayuda">
        {list.map((one) => (
          <button key={one.id} type="button" className="btn btn-block" onClick={() => setOpen(one.id)}>
            <Glyph name={one.glyph} size={16} />
            {one.title} ›
          </button>
        ))}
      </nav>

      <div className="help-tools">
        {onTutorial && (
          <button type="button" className="btn" onClick={onTutorial} disabled={busy}>Tutorial</button>
        )}
        {/* `onNews` es `null` mientras no haya novedades que releer. */}
        {onNews && <button type="button" className="btn" onClick={onNews}>Novedades</button>}
        {onLogout && (
          <button type="button" className="btn" onClick={onLogout}>
            <Glyph name="exit" size={13} />
            Salir
          </button>
        )}
      </div>

      {/* Solo donde el servidor concede las herramientas: en los demás no habría nada que enseñar. */}
      {config?.debug?.tools && (
        <div className="help-tools">
          <button
            type="button"
            role="switch"
            aria-checked={debugShown}
            className="btn help-switch"
            onClick={() => setDebugShown(!debugShown)}
          >
            <span>Botones de depuración</span>
            <strong>{debugShown ? 'Encendido' : 'Apagado'}</strong>
          </button>
        </div>
      )}

      {onReset && <ResetButton onReset={onReset} busy={busy} />}
    </div>
  )
}

/**
 * El botón de reiniciar, en dos pulsaciones.
 *
 * Es la única acción del juego que destruye lo que el jugador ha hecho, y no hay deshacer ni
 * copia: un clic accidental le cuesta la partida. Así que se arma primero y se dispara después, y
 * el botón **cambia de texto y de color** entre los dos estados — «Empezar de nuevo» es una
 * opción, «Sí: borrar la colonia» es una frase que nadie pulsa sin querer.
 *
 * Dos detalles que lo hacen seguro de verdad:
 *
 * 1. **Se desarma solo.** A los cinco segundos vuelve a su sitio. Un botón que se queda armado es
 *    una trampa esperando el siguiente clic distraído, y el temporizador se limpia al desmontar
 *    para no tocar un componente que ya no está.
 * 2. **Y se puede cancelar.** Armado sale un «déjalo» al lado: si el segundo paso es el único
 *    camino de salida, la confirmación deja de ser una pregunta.
 *
 * `window.confirm` habría sido una línea, pero es un diálogo del navegador encima de un juego de
 * chapa remachada: rompe la ilusión justo en el momento en que hay que leer con atención.
 */
const ARMED_MS = 5000

function ResetButton({ onReset, busy }) {
  const [armed, setArmed] = useState(false)
  const timer = useRef(null)

  useEffect(() => {
    if (!armed) return undefined
    timer.current = setTimeout(() => setArmed(false), ARMED_MS)
    return () => clearTimeout(timer.current)
  }, [armed])

  if (!armed) {
    return (
      <button
        type="button"
        className="btn btn-block"
        disabled={busy}
        onClick={() => setArmed(true)}
      >
        <Glyph name="build" size={13} />
        Empezar de nuevo
      </button>
    )
  }

  return (
    <div className="reset-confirm">
      <p className="note">Se pierde la colonia entera. Tu cuenta se queda.</p>
      <button
        type="button"
        className="btn btn-danger btn-block"
        disabled={busy}
        onClick={() => { setArmed(false); onReset() }}
      >
        Sí: borrar la colonia
      </button>
      <button type="button" className="btn btn-ghost" onClick={() => setArmed(false)}>
        Déjalo
      </button>
    </div>
  )
}
