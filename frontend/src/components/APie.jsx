import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../api/client'
import { useCombate } from '../hooks/useCombate'
import { useEscape } from '../hooks/useEscape'
import { useIntro } from '../hooks/useIntro'
import { cierraVieja } from '../game/muralla/cierraVieja'
import { automatasLibres } from '../game/muralla/libres'
import { guardaAMedias, olvidaAMedias } from '../game/pilones/cierraVieja'
import { formatAmount } from '../game/resources'
import AutomatonArt from './AutomatonArt'
import CargaCelda from './CargaCelda'
import { Botones, Campo, Pausa, Tarjeta, tarjetas } from './Combate'
import Glyph from './Glyph'
import { NIDO } from './hudNido'
import { ORUGA } from './hudOruga'
import { Averias } from './Muralla'
import './Muralla.css'
import './Incursion.css'
import './Saqueo.css'
import './APie.css'

// Lo que tarda en salir el resumen, o en volver al mapa si se ha ganado.
const ESPERA_FIN = { ganas: 3, caes: 1.6, retirada: 0.4 }
// Los consejos salen en las primeras: desde la segunda ganada, ya no.
const PRIMERAS = 2
const ganadas = (clave) => Number(localStorage.getItem(clave)) || 0
const MODOS = { nido: NIDO, oruga: ORUGA }

/**
 * La conquista a pie a pantalla completa, el nido o la oruga (`docs/diseno.md` §21): pide la
 * partida al servidor, la juega en el navegador y le manda el resultado. three y las reglas van en
 * su propio trozo del build.
 */
export default function APie({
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
  const modo = MODOS[partida?.tipo ?? celda.tipo] ?? NIDO
  const explica = useRef(ganadas(modo.ganadas) < PRIMERAS)
  useIntro(principal)

  // Pedir la partida, una sola vez: cada petición ocupa autómatas.
  useEffect(() => {
    if (pedida.current) return
    pedida.current = true
    const pide = async () => {
      for (const vieja of player.conquistas ?? []) await cierraVieja(vieja)
      const res = await api.post('/marsform/conquista/empezar/', {
        x: celda.x, y: celda.y, escuadra: celda.escuadra,
      })
      onPlayer(res.data.player)
      // El tipo lo manda el servidor.
      const [reglas, dibujo, minimapa] = await MODOS[res.data.tipo].carga()
      const J = reglas.crearConquista(res.data)
      setPartida({
        id: res.data.partida, tipo: res.data.tipo, J, crearEscena: dibujo.crearEscena,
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
        premio: res.data.premio,
        ganado: res.data.ganado,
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
    foto: (J, hechos) => ({
      automatas: tarjetas(J), salto: 1 - J.yo.salto / 2.2, elegido: J.elegido,
      mandados: J.escolta.map((_, i) => !!J.ordenes[i]),
      ...modo.foto(J, hechos, explica.current),
    }),
    alTerminar: (J) => {
      if (J.S.fin === 'ganas') localStorage.setItem(modo.ganadas, String(ganadas(modo.ganadas) + 1))
      envia()
    },
    espera: ESPERA_FIN,
    guarda: (J) => { if (!terminada.current) guardaAMedias(partida.id, J.resultado()) },
    tecla: (codigo, J, quieto) => {
      const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(codigo.replace('Numpad', 'Digit'))
      if (n < 0 || !J.escolta[n]) return modo.tecla?.(codigo, J, quieto) ?? false
      if (!quieto) J.elegido = J.elegido === n ? null : n
      return true
    },
    prueba: modo.prueba,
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
      <Campo combate={combate} partida={partida} fin={fin} mapa={modo.mapa} />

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
              {hud.descarga != null && (
                <button
                  type="button" tabIndex={-1}
                  className={`apie-descarga${hud.descarga >= 1 ? ' lista' : ''}`}
                  aria-label={hud.descarga >= 1 ? 'Descarga lista (F)' : 'Descarga recargando (F)'}
                  disabled={acabada}
                  onClick={() => J.descarga()}
                >
                  <b>Descarga</b> <kbd>F</kbd> <span><s style={{ width: `${hud.descarga * 100}%` }} /></span>
                </button>
              )}
            </>
          )}
        </div>
      )}

      {!hud && !error && <CargaCelda />}

      {hud && !fin && (
        <>
          <div className={`saqueo-mision nido-mision${hud.mision.alerta ? ' alerta' : ''}`}>
            {hud.mision.texto && <strong>{hud.mision.texto}</strong>}
            {hud.mision.pilones && (
              <span className="saqueo-vetas">
                {hud.mision.pilones.map((v, i) => (
                  <i key={i} className={`${v.hecho ? 'viva' : ''}${v.mal ? ' mal' : ''}`}>
                    <u style={{ width: `${v.lleno * 100}%` }} />
                  </i>
                ))}
              </span>
            )}
            {hud.mision.barras?.map((barra) => (
              <span key={barra.nombre} className={`apie-barra ${barra.clase ?? ''}`}>
                <em>{barra.nombre}</em>
                <span><s style={{ width: `${barra.lleno * 100}%` }} /></span>
              </span>
            ))}
            {hud.mision.torres && (
              <span className="apie-barra apie-torres">
                <em>Torres</em>
                <span role="img" aria-label={`${hud.mision.torres.filter(Boolean).length} de ${hud.mision.torres.length} encendidas`}>
                  {hud.mision.torres.map((si, i) => <i key={i} className={si ? 'viva' : ''} />)}
                </span>
              </span>
            )}
          </div>
          {!pausa && hud.flechas.map((f, i) => (
            <div key={i} className={`saqueo-flecha ${f.clase}`} style={{ transform: `translate(${f.x}px, ${f.y}px)` }}>
              <svg viewBox="0 0 24 24" aria-hidden="true" style={{ transform: `rotate(${f.a}rad)` }}><path fill="currentColor" d="M5 3l15 9-15 9 4-9z" /></svg>
              {f.texto}
            </div>
          ))}
          <div className={`muralla-arriba saqueo-arriba${hud.mision.barras ? ' apie-arriba' : ''}`}>
            <p className="muralla-mensaje" role="status">{pausa ? '' : mensaje}</p>
          </div>
          {pausa && !acabada && <Pausa mandos={modo.mandos} onSeguir={seguir} />}
          {hud.consejo && !pausa && !acabada && (
            <div className="muralla-ayuda incursion-ayuda"><kbd>{hud.consejo[0]}</kbd> {hud.consejo[1]}</div>
          )}
        </>
      )}

      {fin && !resumen && !envio && <p className="muralla-espera" role="status">Guardando…</p>}

      {resumen && (
        <div className="muralla-panel">
          <h2 className={ganada ? undefined : 'perdida'}>{ganada ? 'La celda es tuya' : 'Conquista fallida'}</h2>
          {!ganada && J.S.causa && <p>{J.S.causa}</p>}
          {!ganada && <p>{modo.faltaba(J)}</p>}
          {!ganada && caidos === 0 && envio && !envio.error && <p>Sin averías</p>}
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
