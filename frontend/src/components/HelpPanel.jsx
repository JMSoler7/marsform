import { useEffect, useRef, useState } from 'react'
import Glyph from './Glyph'
import RoleBadge from './RoleBadge'
import { setDebugShown, useDebugShown } from '../game/debug'
import { CHASSIS } from '../game/muralla/chasis'

/**
 * Las cuatro entradas del índice. Cada fila es una regla del juego tal como la aplica el servidor:
 * si cambia la regla, cambia la fila. Etiqueta y dato, sin frases.
 */
function sections() {
  const touch = window.matchMedia('(pointer: coarse)').matches
  return [
    {
      id: 'mapa', glyph: 'target', title: 'Mapa',
      rows: [
        ['Mover', 'Arrastra'],
        ['Acercar', touch ? 'Pellizca' : 'Rueda'],
        ['Núcleo', 'Diana'],
        ['Conquistar', 'Junto al muro'],
        ['Niebla', '«Reconocer»'],
      ],
    },
    {
      id: 'construir', glyph: 'build', title: 'Construir',
      rows: [
        ['Luz y piezas', 'Deben sobrar'],
        ['Reservas', 'Perforadora'],
        ['Más almacén', 'Nave de acopio'],
        ['Desde nivel 6', 'Pide reservas'],
        ['Más obras', 'Grúas'],
        ['Cancelar', 'Devuelve todo'],
      ],
    },
    {
      id: 'conquistar', glyph: 'maquinas', title: 'Conquistar',
      // En táctil no hay filas de teclado.
      rows: [
        !touch && ['Disparar', 'Clic izquierdo'],
        !touch && ['Arma al rojo', 'Suelta'],
        ['Mover', touch ? 'Arrastra' : 'Clic derecho'],
        ['Cambiar', touch ? 'Toca otro' : '1–9, clic derecho'],
        !touch && ['Habilidad', 'Espacio, Q'],
        !touch && ['Entrar y seguir', 'Intro'],
        !touch && ['Pausa', 'P'],
        !touch && ['Silencio', 'M'],
        ['Construir', 'Matar bichos'],
        ['Elegir tramo', 'Quieto junto a él'],
        ['Avería', 'Otro lo repara'],
        ['Derrota', 'El muro queda'],
        ['Mejorar', 'Taller, cochera'],
      ],
      chassis: true,
    },
    {
      id: 'marte', glyph: 'terraformacion', title: 'Marte',
      rows: [
        ['Temperatura', 'Calefactor'],
        ['Presión', 'Extractor de gas'],
        ['Agua', 'Condensador'],
        ['Oxígeno', 'Invernadero de algas'],
        ['Celda verde', 'Plantas, nivel 3, 5 vecinas'],
        ['Colonos', 'Módulos de vivienda'],
      ],
    },
  ]
}

export default function HelpPanel({ config, onReset, onNews, onTutorial, onLogout, busy }) {
  const [open, setOpen] = useState(null)
  const top = useRef(null)
  const debugShown = useDebugShown()
  const list = sections()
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
          {section.rows.filter(Boolean).map(([label, value]) => (
            <li key={label}><strong>{label}</strong> · {value}</li>
          ))}
          {section.chassis && CHASSIS.map(({ role, name, ayuda }) => (
            <li key={role} style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <RoleBadge role={role} size={26} />
              <span><strong>{name}</strong>: {ayuda}</span>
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
