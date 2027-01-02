import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../api/client'
import { useCombate } from '../hooks/useCombate'
import { useEscape } from '../hooks/useEscape'
import { useIntro } from '../hooks/useIntro'
import { cierraVieja, guardaAMedias, olvidaAMedias } from '../game/incursion/cierraVieja'
import { cuadrilla } from '../game/incursion/escolta'
import { MANDOS } from '../game/incursion/mandos'
import CargaCelda from './CargaCelda'
import Glyph from './Glyph'
import { Botones, Campo, Pausa, Tarjeta, tarjetas } from './Combate'
import { Averias } from './Muralla'
import './Muralla.css'
import './Incursion.css'

// Lo que tarda en salir el resumen, o en volver al mapa si se ha ganado.
const ESPERA_FIN = { ganas: 3.6, caes: 1.4, revienta: 2.6, retirada: 0.4 }
const TITULOS = {
  caes: 'Has caído', revienta: 'La puerta se ha cerrado sin ti', retirada: 'Retirada',
}

/**
 * Una incursión a pantalla completa (`docs/diseno.md` §19): pide la partida al servidor, la juega
 * en el navegador y le manda el resultado. three y las reglas van en su propio trozo del build.
 */
export default function Incursion({
  nido, escolta, player, onClose, onWon, onRetry, onLoot, onPlayer,
}) {
  const [partida, setPartida] = useState(null)
  const [error, setError] = useState(null)
  const [envio, setEnvio] = useState(null)
  const [seguro, setSeguro] = useState(false)
  const pedida = useRef(false)
  const terminada = useRef(false)
  const principal = useRef(null)
  useIntro(principal)

  // Pedir la partida, una sola vez: cada petición ocupa autómatas.
  useEffect(() => {
    if (pedida.current) return
    pedida.current = true
    const pide = async () => {
      const [reglas, dibujo, minimapa] = await Promise.all([
        import('../game/incursion/simulacion'), import('../game/incursion/escena'),
        import('../game/incursion/minimapa'),
      ])
      for (const vieja of player.incursiones ?? []) await cierraVieja(vieja)
      // En «Otra vez», quien haya quedado averiado ya no puede venir.
      const libres = cuadrilla(player).map((one) => one.id)
      const vienen = escolta?.filter((id) => {
        const i = libres.indexOf(id)
        if (i >= 0) libres.splice(i, 1)
        return i >= 0
      })
      const res = await api.post('/marsform/incursion/empezar/', {
        // Si no puede venir ninguna de las elegidas, entran las primeras libres.
        x: nido.x, y: nido.y, ...(vienen?.length ? { escolta: vienen } : {}),
      })
      onPlayer(res.data.player)
      const J = reglas.crearIncursion(res.data)
      setPartida({
        id: res.data.incursion, J, crearEscena: dibujo.crearEscena,
        pintaMapa: minimapa.crearMinimapa(J),
      })
    }
    pide().catch((e) => setError(e.response?.data?.error || 'No se ha podido bajar al cañón'))
  }, [])

  const envia = useCallback(async () => {
    setEnvio(null)
    try {
      const res = await api.post('/marsform/incursion/terminar/', {
        incursion: partida.id, ...partida.J.resultado(),
      })
      terminada.current = true
      olvidaAMedias(partida.id)
      onPlayer(res.data.player)
      setEnvio({
        vuelven: Date.now() + res.data.averia_segundos * 1000, player: res.data.player, ganado: res.data.ganado,
      })
    } catch (e) {
      setEnvio({
        error: e.response?.data?.error || 'No se ha podido guardar la incursión',
        reintentar: !e.response,
      })
    }
  }, [partida, onPlayer])

  const combate = useCombate(partida, {
    foto,
    alTerminar: envia,
    espera: ESPERA_FIN,
    guarda: (J) => { if (!terminada.current) guardaAMedias(partida.id, J.resultado()) },
    prueba: '__incursion',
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

  const perdida = resumen && J.S.fin !== 'ganas' && envio && !envio.error
  const otraVez = perdida && cuadrilla(envio.player).length > 0
  // Sin ninguna máquina libre, en vez de «Otra vez», el saqueo, que se juega igual (§20).
  const sinNadie = perdida && !otraVez
  const caidos = fin && J.S.fin !== 'ganas' ? J.resultado().caidos.length : 0

  return (
    <div className={`muralla incursion${fin ? ' muralla-entera' : ''}`} role="dialog" aria-label="Incursión">
      <Campo combate={combate} partida={partida} fin={fin} mapa="Lo que llevas recorrido del cañón" />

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
                {hud.automatas.map((a) => <Tarjeta key={a.id} a={a} impulso={a.yo ? hud.salto : null} />)}
              </div>
              <span className={`incursion-meta${hud.apura ? ' apura' : ''}`}>{hud.meta}</span>
            </>
          )}
        </div>
      )}

      {!hud && !error && (
        <CargaCelda titulo="Bajando al cañón…" />
      )}

      {hud && !fin && (
        <>
          <div className="muralla-arriba">
            <p className="muralla-mensaje" role="status">{pausa ? '' : mensaje}</p>
          </div>

          {pausa && !acabada && <Pausa mandos={MANDOS} onSeguir={seguir} />}

          {hud.mando && !pausa && !acabada && (
            <div className="muralla-ayuda incursion-ayuda">
              {hud.mando[0]} <kbd>{hud.mando[1]}</kbd>
            </div>
          )}
        </>
      )}

      {fin && !resumen && !envio && <p className="muralla-espera" role="status">Guardando…</p>}

      {resumen && (
        <div className="muralla-panel">
          <h2 className={ganada ? undefined : 'perdida'}>
            {ganada ? 'Nido destruido' : TITULOS[J.S.fin]}
          </h2>
          {!ganada && <p>{loQueFaltaba(J)}</p>}
          {hud.sellados > 0 && (
            <p>Túneles sellados: <span className="muralla-cifra">{hud.sellados}</span></p>
          )}
          {caidos > 0 && <Averias caidos={caidos} vuelven={envio?.vuelven} />}
          {envio?.error && <p className="alarm">{envio.error}</p>}
          <div className="muralla-acciones">
            {envio?.reintentar && (
              <button type="button" className="btn" onClick={envia}>Reintentar</button>
            )}
            {otraVez && (
              <button
                ref={principal} type="button" className="btn btn-go" title="Intro" onClick={onRetry}
              >
                Otra vez
              </button>
            )}
            {sinNadie && (
              <button
                ref={principal} type="button" className="btn btn-go" title="Intro" onClick={onLoot}
              >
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
              {!envio ? 'Guardando…' : sinNadie ? 'Mapa' : 'Volver al mapa'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Hasta dónde se ha llegado, para el resumen de una perdida. */
function loQueFaltaba(J) {
  if (J.S.fase === 'huida') return 'La carga estaba puesta: faltaba salir'
  if (J.S.fase === 'carga') return `Faltaban ${J.faltan} s de carga`
  return `Coraza del nido al ${Math.ceil(Math.max(0, J.coraza.hp) / J.coraza.max * 100)} %`
}

/** Lo que enseña la pantalla, copiado de la partida unas cuantas veces por segundo. */
function foto(J, hechos) {
  const { S, yo } = J
  const automatas = tarjetas(J)
  const lejos = Math.round(Math.hypot(yo.x - J.canon.nido[0], yo.z - J.canon.nido[1]))
  const meta = S.fase === 'ida'
    ? (J.coraza.sellado ? 'Pon la carga' : S.alerta ? 'Rompe la coraza' : `Al nido · ${lejos} m`)
    : S.fase === 'carga' ? `Carga ${J.faltan} s`
      : `A la puerta · ${S.cuenta.toFixed(1).replace('.', ',')}`
  // La primera explica los mandos de uno en uno, cuando hacen falta.
  let mando = null
  if (J.primera) {
    const cerca = J.bichos.some((b) => Math.hypot(b.x - yo.x, b.z - yo.z) < 20)
    const encima = J.bichos.filter((b) => !b.dormido && Math.hypot(b.x - yo.x, b.z - yo.z) < 12).length
    mando = [
      ['andar', 'Andar', 'W A S D', true],
      ['disparar', 'Disparar', 'Clic izquierdo', cerca],
      ['canon', 'Cañonazo', 'Espacio', encima >= 4],
      ['habilidad', 'Habilidades de la escolta', '1, 2, 3', J.escolta.length > 0 && encima >= 3],
      ['impulso', 'Impulso', 'Mayús', encima >= 3 || S.fase === 'huida'],
      ['escolta', 'Mandar la escolta', 'Clic derecho', J.escolta.length > 0 && encima > 0],
    ].find(([clave, , , toca]) => toca && !hechos.has(clave))?.slice(1, 3) ?? null
  }
  return {
    automatas, meta, mando, salto: 1 - yo.salto / 2.2, apura: S.fase === 'huida' ? S.cuenta < 10 : S.fase === 'carga' && S.fuera,
    sellados: J.tuneles.filter((t) => t.sellado).length,
  }
}
