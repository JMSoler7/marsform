import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../api/client'
import { useCombate } from '../hooks/useCombate'
import { useEscape } from '../hooks/useEscape'
import { useIntro } from '../hooks/useIntro'
import { cierraVieja } from '../game/muralla/cierraVieja'
import { automatasLibres } from '../game/muralla/libres'
import { guardaAMedias, olvidaAMedias } from '../game/pilones/cierraVieja'
import { MANDOS } from '../game/pilones/mandos'
import { formatAmount } from '../game/resources'
import AutomatonArt from './AutomatonArt'
import CargaCelda from './CargaCelda'
import { Botones, Campo, Pausa, Tarjeta, tarjetas } from './Combate'
import Glyph from './Glyph'
import { Averias } from './Muralla'
import './Muralla.css'
import './Incursion.css'
import './Saqueo.css'
import './Pilones.css'

// Lo que tarda en salir el resumen, o en volver al mapa si se ha ganado.
const ESPERA_FIN = { ganas: 3, caes: 1.6, retirada: 0.4 }
// Los consejos salen en las primeras: desde la segunda ganada, ya no.
const CLAVE_GANADAS = 'marsform.nido_ganadas'
const PRIMERAS = 2
const ganadas = () => Number(localStorage.getItem(CLAVE_GANADAS)) || 0

/**
 * La conquista a pie a pantalla completa, encerrar un nido con pilones (`docs/diseno.md` §21): pide
 * la partida al servidor, la juega en el navegador y le manda el resultado. three y las reglas van
 * en su propio trozo del build.
 */
export default function Pilones({
  celda, player, onClose, onWon, onRetry, onLoot, onPlayer, onParcel,
}) {
  const [partida, setPartida] = useState(null)
  const [error, setError] = useState(null)
  // Lo que ha contestado el servidor al terminar: `null` mientras no conteste.
  const [envio, setEnvio] = useState(null)
  const [seguro, setSeguro] = useState(false)
  const pedida = useRef(false)
  const terminada = useRef(false)
  const principal = useRef(null)
  const explica = useRef(ganadas() < PRIMERAS)
  useIntro(principal)

  // Pedir la partida, una sola vez: cada petición ocupa autómatas.
  useEffect(() => {
    if (pedida.current) return
    pedida.current = true
    const pide = async () => {
      const [reglas, dibujo, minimapa] = await Promise.all([
        import('../game/pilones/simulacion'), import('../game/pilones/escena'),
        import('../game/pilones/minimapa'),
      ])
      for (const vieja of player.conquistas ?? []) await cierraVieja(vieja)
      const res = await api.post('/marsform/conquista/empezar/', {
        x: celda.x, y: celda.y, escuadra: celda.escuadra,
      })
      onPlayer(res.data.player)
      const J = reglas.crearConquista(res.data)
      setPartida({
        id: res.data.partida, J, crearEscena: dibujo.crearEscena,
        pintaMapa: minimapa.crearMinimapa(J),
      })
    }
    pide().catch((e) => setError(e.response?.data?.error || 'No se ha podido entrar en la celda'))
  }, [])

  const envia = useCallback(async () => {
    setEnvio(null)
    try {
      const res = await api.post('/marsform/conquista/terminar/', {
        partida: partida.id, ...partida.J.resultado(),
      })
      terminada.current = true
      olvidaAMedias(partida.id)
      onPlayer(res.data.player)
      onParcel(res.data.parcel)
      setEnvio({
        botin: res.data.botin,
        // La hora a la que vuelven los caídos.
        vuelven: Date.now() + res.data.averia_segundos * 1000,
        parcel: res.data.parcel,
      })
    } catch (e) {
      setEnvio({
        error: e.response?.data?.error || 'No se ha podido guardar la partida',
        reintentar: !e.response,
      })
    }
  }, [partida, onPlayer, onParcel])

  const combate = useCombate(partida, {
    foto: (J, hechos) => foto(J, hechos, explica.current),
    alTerminar: (J) => {
      if (J.S.fin === 'ganas') localStorage.setItem(CLAVE_GANADAS, String(ganadas() + 1))
      envia()
    },
    espera: ESPERA_FIN,
    guarda: (J) => { if (!terminada.current) guardaAMedias(partida.id, J.resultado()) },
    tecla: (codigo, J, quieto) => {
      const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(codigo.replace('Numpad', 'Digit'))
      if (n < 0 || !J.escolta[n]) return false
      if (!quieto) J.elegido = J.elegido === n ? null : n
      return true
    },
    prueba: '__nido',
  })
  const { hud, mensaje, fin, pausa, seguir } = combate

  const J = partida?.J
  const acabada = !!J?.S.fin

  const retirarse = () => {
    if (!J || acabada) return
    if (!seguro) {
      setSeguro(true)
      return
    }
    J.rendirse()
    setSeguro(false)
    // Se puede pulsar en pausa: el final tiene que correr.
    seguir()
  }
  useEffect(() => {
    if (!seguro) return undefined
    const reloj = setTimeout(() => setSeguro(false), 3000)
    return () => clearTimeout(reloj)
  }, [seguro])

  // Ganada no hay resumen: visto el cierre y guardada, se vuelve solo al mapa.
  const ganada = J?.S.fin === 'ganas'
  useEffect(() => {
    if (fin && ganada && envio && !envio.error) onWon(envio)
  }, [fin, ganada, envio])
  const resumen = fin && (!ganada || !!envio?.error)
  useEscape(() => { if (error || fin) onClose() })

  const perdida = fin && !ganada && envio && !envio.error
  const otraVez = perdida && automatasLibres(player) > 0
  // Sin nadie en pie queda el saqueo, con el Trípode de repuesto (§20).
  const sinNadie = perdida && automatasLibres(player) === 0
  const caidos = fin && !ganada ? J.resultado().caidos.length : 0

  return (
    <div className={`muralla incursion saqueo conquista${fin ? ' muralla-entera' : ''}`} role="dialog" aria-label="Conquista a pie">
      <Campo combate={combate} partida={partida} fin={fin} mapa="El nido y sus pilones" />

      {(error || resumen) && <div className="muralla-velo" />}

      {error && (
        <div className="muralla-panel">
          <p className="alarm">{error}</p>
          <button type="button" className="btn btn-go" onClick={onClose}>Volver al mapa</button>
        </div>
      )}

      {!fin && (
        <div className="muralla-barra">
          {hud && (
            <>
              <Botones combate={combate} acabada={acabada}>
                <button type="button" className="btn muralla-retirarse" disabled={acabada} onClick={retirarse}>
                  {seguro ? '¿Seguro?' : 'Retirarse'}
                </button>
              </Botones>
              <div className="muralla-tarjetas">
                {hud.automatas.map((a, i) => (a.yo ? <Tarjeta key="yo" a={a} impulso={hud.salto} /> : (
                  <button
                    key={a.id} type="button" tabIndex={-1}
                    aria-label={`${i}: ${a.nombre}${a.estado ? `, ${a.estado}` : ''}`}
                    aria-pressed={hud.elegido === i - 1}
                    className={`combate-ficha${a.caido ? ' caida' : ''}`}
                    onClick={() => { J.elegido = J.elegido === i - 1 ? null : i - 1 }}
                  >
                    <kbd className={hud.mandados[i - 1] ? 'guardia' : ''}>{i}</kbd>
                    <span className="muralla-icono-automata"><AutomatonArt size={42} chasis={a.chasis} level={a.nivel} /></span>
                    <span className="muralla-vida">
                      <s className={!a.caido && a.vida < 0.35 ? 'poca' : ''} style={{ width: `${(a.caido ? a.carga : a.vida) * 100}%` }} />
                    </span>
                  </button>
                )))}
              </div>
            </>
          )}
        </div>
      )}

      {!hud && !error && <CargaCelda />}

      {hud && !fin && (
        <>
          <div className={`saqueo-mision nido-mision${hud.mision.alerta ? ' alerta' : ''}`}>
            <strong>{hud.mision.texto}</strong>
            <span className="saqueo-vetas">
              {hud.mision.pilones.map((v, i) => (
                <i key={i} className={`${v.hecho ? 'viva' : ''}${v.mal ? ' mal' : ''}`}>
                  <u style={{ width: `${v.lleno * 100}%` }} />
                </i>
              ))}
            </span>
          </div>
          {!pausa && hud.flechas.map((f, i) => (
            <div key={i} className={`saqueo-flecha ${f.clase}`} style={{ transform: `translate(${f.x}px, ${f.y}px)` }}>
              <svg viewBox="0 0 24 24" aria-hidden="true" style={{ transform: `rotate(${f.a}rad)` }}><path fill="currentColor" d="M5 3l15 9-15 9 4-9z" /></svg>
              {f.texto}
            </div>
          ))}
          <div className="muralla-arriba saqueo-arriba">
            <p className="muralla-mensaje" role="status">{pausa ? '' : mensaje}</p>
          </div>
          {pausa && !acabada && <Pausa mandos={MANDOS} onSeguir={seguir} />}
          {hud.consejo && !pausa && !acabada && (
            <div className="muralla-ayuda incursion-ayuda"><kbd>{hud.consejo[0]}</kbd> {hud.consejo[1]}</div>
          )}
        </>
      )}

      {fin && !resumen && !envio && <p className="muralla-espera" role="status">Guardando…</p>}

      {resumen && (
        <div className="muralla-panel">
          <h2 className={ganada ? undefined : 'perdida'}>{ganada ? 'La celda es tuya' : 'Celda perdida'}</h2>
          {!ganada && J.S.causa && <p>{J.S.causa}</p>}
          {envio?.botin > 0 && (
            <p className="muralla-botin">
              <span className="muralla-cifra">+{formatAmount(envio.botin)}</span> monedas
            </p>
          )}
          {caidos > 0 && !sinNadie && <Averias caidos={caidos} vuelven={envio?.vuelven} />}
          {envio?.error && <p className="alarm">{envio.error}</p>}
          <div className="muralla-acciones">
            {envio?.reintentar && (
              <button type="button" className="btn" onClick={envia}>Reintentar</button>
            )}
            {otraVez && (
              <button ref={principal} type="button" className="btn btn-go" title="Intro" onClick={onRetry}>
                Otra vez
              </button>
            )}
            {sinNadie && (
              <button ref={principal} type="button" className="btn btn-go" title="Intro" onClick={onLoot}>
                <Glyph name="chest" size={14} />
                Saqueo
              </button>
            )}
            <button
              ref={otraVez || sinNadie ? undefined : principal}
              type="button" className={otraVez || sinNadie ? 'btn' : 'btn btn-go'}
              title={otraVez || sinNadie ? undefined : 'Intro'}
              disabled={!envio} onClick={onClose}
            >
              {!envio ? 'Guardando…' : 'Mapa'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Las flechas de lo que no se ve: el pilón que muerden o, si no toca otra cosa, el más cercano por encender. */
function flechas(J) {
  const { S, yo, pilones } = J
  if (S.fin) return []
  const hacia = (o, texto, clase) => {
    const a = Math.atan2((o.z - yo.z) * 0.82, o.x - yo.x)
    const x = Math.cos(a) * Math.min(window.innerWidth * 0.36, 520)
    // Que no tape el marcador.
    const y = Math.max(Math.abs(x) < 260 ? 230 - window.innerHeight / 2 : -999, Math.sin(a) * window.innerHeight * 0.23 - 30)
    return { a, texto, clase, x, y }
  }
  const lejos = (o) => Math.hypot(o.x - yo.x, o.z - yo.z)
  const out = pilones
    .filter((p) => !p.down && p.calma < 1.2 && p.hp < p.max * 0.8 && lejos(p) > 14)
    .map((p) => hacia(p, p.hp < p.max * 0.4 ? '¡Cae un pilón!' : 'Muerden un pilón', ''))
  if (!out.length && !S.encendiendo) {
    const [p] = pilones.filter((o) => o.down).sort((a, b) => lejos(a) - lejos(b))
    if (p && lejos(p) > 13) out.push(hacia(p, 'Pilón', 'azul'))
  }
  return out
}

/** El marcador: qué toca ahora, y la carga o la vida de cada pilón. */
function mision(J) {
  const { S, nido, G } = J
  const casillas = J.pilones.map((p) => ({
    hecho: !p.down, lleno: p.down ? p.carga : p.hp / p.max, mal: !p.down && p.calma < 1.2,
  }))
  const dice = (texto, alerta = false) => ({ texto, alerta, pilones: casillas })
  if (nido.cerrado) return dice('Nido encerrado')
  if (J.pilones.every((p) => !p.down)) {
    return dice(`Que no caiga ninguno: ${Math.max(0, Math.ceil(G.aguanta - nido.aguanta))} s`, true)
  }
  if (S.queda != null) return dice(`¡Ciérralo! El nido te echa en ${Math.max(0, Math.ceil(S.queda))} s`, true)
  if (S.encendiendo) return dice('Encendiendo: aguanta aquí')
  if (!nido.despierto) return dice('Encierra el nido')
  return dice(nido.oleada ? 'Oleada: defiende los pilones' : 'Calma: enciende el siguiente', nido.oleada)
}

/** En las primeras, los mandos y las reglas sobre la marcha, de uno en uno. */
function consejo(J, hechos) {
  const { t } = J.S
  if (!hechos.has('andar')) return ['W A S D', 'para andar']
  if (!hechos.has('disparar')) return ['Clic izquierdo', 'para disparar']
  if (!hechos.has('canon') && t > 8) return ['Espacio', 'para el cañonazo']
  if (!hechos.has('escolta') && J.escolta.length > 0 && t > 14) return ['1, 2, 3 y clic derecho', 'para dejar a uno de guardia']
  if (t > 16 && t < 30) return ['Pilones seguidos', 'el muro los protege']
  if (t > 32 && t < 44) return ['Espacio', 'el cañonazo rompe a los blindados']
  return null
}

/** Lo que enseña la pantalla, copiado de la partida unas cuantas veces por segundo. */
function foto(J, hechos, explica) {
  return {
    automatas: tarjetas(J), salto: 1 - J.yo.salto / 2.2, mision: mision(J), flechas: flechas(J),
    elegido: J.elegido, mandados: J.escolta.map((_, i) => !!J.ordenes[i]),
    consejo: explica ? consejo(J, hechos) : null,
  }
}
