import { useRef, useState } from 'react'
import AutomatonArt from './AutomatonArt'
import Glyph from './Glyph'
import ResourceIcon from './ResourceIcon'
import { chassisCount } from '../game/chasis'
import { formatLeft } from '../game/clock'
import {
  automatasLibres, libresPorChasis, ofreceSaqueo, primerRegreso,
} from '../game/muralla/libres'
import { muroLevantado } from '../game/muralla/muro'
import { formatAmount, resourceMeta } from '../game/resources'
import { NIVELES } from '../game/dificultad'
import { useIntro } from '../hooks/useIntro'

const TIPOS = { muralla: 'Muralla', nido: 'Pilones', oruga: 'Oruga' }
// En las que se juegan a pie, qué hay que hacer: no es lo que enseña el tutorial.
const A_PIE = {
  nido: 'Bajas tú, a pie: enciende los pilones y aguanta.',
  oruga: 'Bajas tú, a pie: protege a la oruga mientras cierra el muro.',
}

/**
 * La dificultad, sin depender solo del color: una, dos o tres barras, la palabra y el tono del marco
 * que la celda lleva en el mapa (verde, ámbar o rojo).
 */
export function Nivel({ nivel }) {
  const cuantas = { facil: 1, normal: 2, dificil: 3 }[nivel] ?? 2
  return (
    <span className="celda-nivel" data-nivel={nivel} role="img" aria-label={`Dificultad: ${NIVELES[nivel]}`}>
      <span className="celda-nivel-barras" aria-hidden="true">
        {[1, 2, 3].map((n) => <i key={n} className={n <= cuantas ? 'on' : ''} />)}
      </span>
      {NIVELES[nivel]}
    </span>
  )
}

/** Una tarjeta de lo que se gana: el icono, la cifra y debajo qué es. */
export function Premio({ icono, cifra, nombre, ...resto }) {
  return (
    <span className="premio" role="img" aria-label={`${nombre}${cifra ? `: ${cifra}` : ''}`} title={nombre} {...resto}>
      <span className="premio-icono">{icono}</span>
      <b>{cifra}</b>
      <small>{nombre}</small>
    </span>
  )
}

/** Un módulo tuyo que sube un nivel: lo que dan, sin planos que falten, las celdas que los guardaban. */
export function PremioMejora() {
  return <Premio icono={<Glyph name="maquinas" size={24} />} cifra="+1" nombre="Nivel a un módulo" data-premio="mejora" />
}

/**
 * La ficha de una celda libre: contesta «¿podré con esa?» (`docs/diseno.md` §18) con de qué tipo
 * es, muralla, nido u oruga (§21), qué hay dentro, qué da (monedas y material o un plano, o un taller) y el botón. Una
 * celda que no toca la colonia lleva un candado en vez del glifo del tipo, sin botín y sin botón.
 */
export default function CeldaMuralla({
  briefing, parcel, player, busy, onConquer, onSquad, onLoot,
}) {
  const entrar = useRef(null)
  useIntro(entrar)
  // La escuadra sale plegada: los contadores, solo al pulsarla.
  const [abierta, setAbierta] = useState(false)
  const partida = briefing?.partida
  if (!partida) return <p className="note">Cargando el terreno…</p>
  const fuera = briefing.adjacent === false
  const cofre = Number(briefing.chest ?? 0)
  const enterrado = briefing.enterrado
  // Una partida que se quedó abierta se cierra al entrar, y sus autómatas vuelven.
  const abiertas = (player?.conquistas ?? []).length > 0
  const libres = automatasLibres(player)
  // Lo que falta para que vuelva el primero. Repinta el reloj de la ficha (`ParcelPanel`).
  const regreso = primerRegreso(player)
  const sinLibres = libres === 0 && !abiertas
  const averiados = (player?.soldiers ?? []).reduce(
    (total, one) => total + Number(one.averiados ?? 0), 0)
  // Quién entra, y cuántos como mucho: lo dice el servidor. Solo se enseña si hay algo que elegir.
  const elegidos = briefing.escuadra?.chasis ?? []
  const tope = briefing.escuadra?.max ?? 0
  const clases = libresPorChasis(player)
  const seElige = !fuera && !sinLibres && !abiertas && elegidos.length > 0
    && (clases.length > 1 || libres > tope || elegidos.length < Math.min(tope, libres))
  const entran = elegidos.length || libres
  const tipo = TIPOS[briefing.tipo] ? briefing.tipo : 'muralla'
  const nido = tipo === 'nido' ? briefing.nido : null
  const oruga = tipo === 'oruga' ? briefing.oruga : null
  // A pie no se guarda nada: cada vez empieza de cero.
  const levantado = tipo === 'muralla' ? muroLevantado(parcel) : 0
  const nivel = nido?.nivel ?? oruga?.nivel ?? partida.nivel
  const taller = enterrado?.role ? enterrado : null
  const material = briefing.material
  let boton = levantado > 0 ? `Seguir · ${levantado} %` : 'Conquistar'
  // Todos averiados: en vez de «Conquistar», el saqueo, que se juega igual (§20).
  const reparando = ofreceSaqueo(briefing, player)
  if (sinLibres) {
    boton = 'Sin autómatas libres'
  } else if (!abiertas && levantado === 0 && !seElige) {
    // Con la escuadra a la vista, cuántos entran ya está dicho.
    boton += ` · ${entran}`
  }
  const conCuantos = !sinLibres && !abiertas && levantado === 0
  let etiqueta
  if (conCuantos) etiqueta = `Conquistar · ${entran} ${entran === 1 ? 'autómata' : 'autómatas'}`
  else if (!sinLibres && levantado > 0) etiqueta = `Seguir: muro al ${levantado} %`

  return (
    <div className={`card celda-ficha${taller ? ' es-especial' : ''}`} data-coach="conquer-ficha">
      <div className="celda-reto">
        <span className="celda-tipo" data-tipo={tipo}>
          {fuera ? (
            <span className="celda-fuera" role="img" aria-label="Fuera de la muralla"
              title="Fuera de la muralla">
              <Glyph name="lock" size={18} />
            </span>
          ) : <Glyph name={tipo} size={18} />}
          {TIPOS[tipo]}
        </span>
        <Nivel nivel={nivel} />
        {briefing.infestada && (
          <span className="celda-infestada" title="Más bichos que las de su alrededor, y más premio">Infestada</span>
        )}
        {oruga?.gigante && <span className="celda-gigante">con gigante</span>}
        {tipo === 'muralla' && (
          <>
            {partida.plaga && (
              <span className="celda-plaga" data-plaga={partida.plaga.key}>{partida.plaga.nombre}</span>
            )}
            {partida.gigantes > 0 && (
              <span className="celda-gigante">
                {partida.gigantes === 1 ? 'con gigante' : `con ${partida.gigantes} gigantes`}
              </span>
            )}
          </>
        )}
      </div>
      {!fuera && A_PIE[tipo] && <p className="note celda-a-pie">{A_PIE[tipo]}</p>}
      {/* La celda que guarda una máquina se anuncia en grande: es la especial. */}
      {taller && (
        <div className="celda-taller" data-premio="taller" role="img" aria-label={`Taller: ${taller.name}`}>
          <AutomatonArt size={64} level={1} role={taller.role} />
          <span>
            <small>Celda especial</small>
            <b>Guarda un autómata</b>
            {taller.name}
          </span>
        </div>
      )}
      {/* Fuera de la muralla todavía no se puede cobrar: sin botín. */}
      {!fuera && (
        <div className="celda-premio" aria-label="Lo que da">
          <Premio
            icono={<ResourceIcon resource="money" size={24} />}
            cifra={`+${formatAmount(briefing.loot ?? 0)}`} nombre="Monedas"
          />
          {cofre > 0 && (
            <Premio icono={<Glyph name="chest" size={24} />} cifra={`+${formatAmount(cofre)}`} nombre="Cofre" />
          )}
          {material && (
            <Premio
              icono={<ResourceIcon resource={material.clase} size={24} />}
              cifra={`+${formatAmount(material.cantidad)}`} nombre={resourceMeta(material.clase).label}
            />
          )}
          {/* El plano no dice de qué es ni de quién: se sabe al ganarla. */}
          {briefing.premio === 'plano' && (
            <Premio icono={<Glyph name="plano" size={24} />} cifra="?" nombre="Plano" data-premio="plano" />
          )}
          {briefing.premio === 'mejora' && <PremioMejora />}
        </div>
      )}
      {seElige && (abierta
        ? (
          <Escuadra
            clases={clases} elegidos={elegidos} tope={tope} disabled={busy} onChange={onSquad}
          />
        )
        : <EscuadraPlegada clases={clases} elegidos={elegidos} onOpen={() => setAbierta(true)} />
      )}
      {reparando && (
        <button
          ref={entrar}
          type="button"
          className="btn btn-go btn-block"
          title="Intro"
          onClick={onLoot}
        >
          <Glyph name="chest" size={14} />
          Saqueo
        </button>
      )}
      {!fuera && !reparando && (
        <button
          ref={entrar}
          type="button"
          className="btn btn-go btn-block"
          title="Intro"
          aria-label={etiqueta}
          disabled={busy || sinLibres}
          onClick={onConquer}
          data-conquistar
        >
          {boton}
          {conCuantos && !seElige && <Glyph name="maquinas" size={14} />}
        </button>
      )}
      {!fuera && !sinLibres && regreso != null && averiados > 0 && (
        <p className="note">
          {averiados} {averiados === 1 ? 'averiado' : 'averiados'} · {formatLeft(regreso)}
        </p>
      )}
    </div>
  )
}

/** Los retratos con su número, en un solo botón que abre los contadores. */
function EscuadraPlegada({ clases, elegidos, onOpen }) {
  return (
    <button
      type="button" className="escuadra escuadra-plegada"
      title="Cambiar escuadra" aria-label="Cambiar escuadra"
      onClick={onOpen}
    >
      {clases.map(({ chasis, level }) => {
        const van = elegidos.filter((one) => one === chasis).length
        return (
          <span key={chasis} className={`escuadra-uno${van > 0 ? ' va' : ''}`} data-chasis={chasis}>
            <AutomatonArt size={32} level={level} chasis={chasis} />
            <span>{van}</span>
          </span>
        )
      })}
    </button>
  )
}

/** Cuántos de cada chasis entran, entre los libres. */
function Escuadra({ clases, elegidos, tope, disabled, onChange }) {
  const lleno = elegidos.length >= tope
  return (
    <div className="escuadra" role="group" aria-label={`Escuadra: ${elegidos.length} de ${tope}`}>
      {clases.map(({ chasis, role, level, libres }) => {
        const van = elegidos.filter((one) => one === chasis).length
        const nombre = chassisCount(role, 1)
        const sinEl = [...elegidos]
        sinEl.splice(sinEl.lastIndexOf(chasis), 1)
        return (
          <div key={chasis} className={`escuadra-uno${van > 0 ? ' va' : ''}`} data-chasis={chasis}>
            <span role="img" aria-label={nombre} title={nombre}>
              <AutomatonArt size={32} level={level} chasis={chasis} />
            </span>
            <span className="escuadra-cuantos">
              <button
                type="button" aria-label={`${nombre}: uno menos`}
                disabled={disabled || van === 0 || elegidos.length === 1}
                onClick={() => onChange(sinEl)}
              >
                −
              </button>
              <output aria-label={`${nombre}: ${van} de ${libres}`}>{van}</output>
              <button
                type="button" aria-label={`${nombre}: uno más`}
                disabled={disabled || lleno || van >= libres}
                onClick={() => onChange([...elegidos, chasis])}
              >
                +
              </button>
            </span>
          </div>
        )
      })}
    </div>
  )
}
