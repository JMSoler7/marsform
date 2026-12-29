import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../api/client'
import { useEscape } from '../hooks/useEscape'
import { useIntro } from '../hooks/useIntro'
import { enciendeSonido, silencia, silenciado, SONIDOS } from '../game/muralla/sonido'
import { cierraVieja, guardaAMedias, olvidaAMedias } from '../game/incursion/cierraVieja'
import { cuadrilla } from '../game/incursion/escolta'
import { MANDOS } from '../game/incursion/mandos'
import AutomatonArt from './AutomatonArt'
import CargaCelda from './CargaCelda'
import Glyph from './Glyph'
import { Averias } from './Muralla'
import './Muralla.css'
import './Incursion.css'

// Lo que tarda en salir el resumen, o en volver al mapa si se ha ganado.
const ESPERA_FIN = { ganas: 3, caes: 1.4, revienta: 2.6, retirada: 0.4 }
// Ganada, a partir de cuándo una pulsación salta el cierre.
const SALTA_DESDE = 1
// Cada cuánto se apunta cómo va, por si se recarga.
const GUARDAR_MS = 2000
const PASO = 1 / 60
const MUEVE = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
}
const SUENA = {
  muerte: 'baja', estallido: 'estallido', canonazo: 'disparo', recalentada: 'recalentada',
  armalista: 'armalista', hielo: 'hielo', mordisco: 'mordisco', pisoton: 'aplasta',
  gigante: 'rugido', oleada: 'oleada', caida: 'caida', levanta: 'metal', recambio: 'metal',
  sellado: 'romper', impulso: 'embestida', pita: 'senuelo', barrera: 'barrera', senuelo: 'senuelo',
}
const TITULOS = {
  caes: 'Tu Trípode ha caído', revienta: 'No has salido a tiempo', retirada: 'Retirada',
}

/**
 * Una incursión a pantalla completa (`docs/diseno.md` §19): pide la partida al servidor, la juega
 * en el navegador y le manda el resultado. three y las reglas van en su propio trozo del build.
 */
export default function Incursion({
  nido, escolta, player, onClose, onWon, onRetry, onPlayer,
}) {
  const [partida, setPartida] = useState(null)
  const [error, setError] = useState(null)
  const [hud, setHud] = useState(null)
  const [mensaje, setMensaje] = useState('')
  const [fin, setFin] = useState(false)
  const [envio, setEnvio] = useState(null)
  const [seguro, setSeguro] = useState(false)
  const [pausa, setPausa] = useState(false)
  const enPausa = useRef(false)
  const [mudo, setMudo] = useState(silenciado)
  const lienzo = useRef(null)
  const escena = useRef(null)
  const mira = useRef(null)
  const mapa = useRef(null)
  const dano = useRef(null)
  const teclas = useRef(new Set())
  const raton = useRef(null)
  // Lo que ya se ha hecho: en la primera, los mandos se explican de uno en uno.
  const hechos = useRef(new Set())
  const pedida = useRef(false)
  const terminada = useRef(false)
  const principal = useRef(null)
  useIntro(principal)

  useEffect(() => { document.activeElement?.blur?.() }, [])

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
      const libres = cuadrilla(player).libres.map((one) => one.id)
      const vienen = escolta?.filter((id) => {
        const i = libres.indexOf(id)
        if (i >= 0) libres.splice(i, 1)
        return i >= 0
      })
      const res = await api.post('/marsform/incursion/empezar/', {
        x: nido.x, y: nido.y, ...(vienen ? { escolta: vienen } : {}),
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
      setEnvio({ vuelven: Date.now() + res.data.averia_segundos * 1000, player: res.data.player })
    } catch (e) {
      setEnvio({
        error: e.response?.data?.error || 'No se ha podido guardar la incursión',
        reintentar: !e.response,
      })
    }
  }, [partida, onPlayer])

  // El bucle: avanzar las reglas, pintar y contar.
  useEffect(() => {
    if (!partida) return undefined
    const { J } = partida
    const dibujo = partida.crearEscena(lienzo.current, J)
    escena.current = dibujo
    let raf = 0
    let antes = performance.now()
    let resto = 0
    let ultimoHud = 0
    let reloj = null
    let relojFin = null
    let relojSalta = null
    let mandado = false
    let golpe = 0
    const salta = (e) => {
      const vale = e.type === 'mousedown'
        ? e.button === 0
        : (e.key === 'Enter' || e.code === 'Space')
          && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey
      if (!vale) return
      e.preventDefault()
      e.stopPropagation()
      acaba()
    }
    const dejaSalto = () => {
      clearTimeout(relojSalta)
      window.removeEventListener('mousedown', salta, true)
      window.removeEventListener('keydown', salta, true)
    }
    const acaba = () => {
      clearTimeout(relojFin)
      dejaSalto()
      setFin(true)
    }
    const guarda = () => {
      if (!terminada.current) guardaAMedias(partida.id, J.resultado())
    }
    const oye = () => {
      for (const e of J.sucesos) {
        if (e.tipo === 'di') {
          clearTimeout(reloj)
          setMensaje(e.texto)
          reloj = setTimeout(() => setMensaje(''), e.s * 1000)
        } else if (e.tipo === 'tiro') SONIDOS[e.yo ? 'ametralladora' : 'rafaga']()
        else if (e.tipo === 'golpe') golpe = Math.min(1, golpe + 0.35)
        else if (e.tipo === 'fin') SONIDOS[e.ganada ? 'victoria' : 'caida']()
        else SONIDOS[SUENA[e.tipo]]?.()
      }
    }
    /** Lo que se esté apretando, al mando de la partida. */
    const manda = () => {
      let x = 0
      let z = 0
      for (const t of teclas.current) {
        x += MUEVE[t][0]
        z += MUEVE[t][1]
      }
      J.mando.x = Math.sign(x)
      J.mando.z = Math.sign(z)
      const p = raton.current && dibujo.apunta(...raton.current)
      if (p) Object.assign(J.mando, { ax: p.x, az: p.z })
    }
    const avanza = (dt, real, pintando = true) => {
      resto = Math.min(0.1, resto + dt)
      while (resto >= PASO) {
        J.paso(PASO)
        resto -= PASO
      }
      oye()
      if (pintando) dibujo.pinta(dt, real)
      J.sucesos.length = 0
      golpe = Math.max(0, golpe - dt * 1.8)
      if (dano.current) dano.current.style.opacity = golpe * 0.7
      if (mira.current) {
        mira.current.style.setProperty('--calor', J.yo.calor.toFixed(3))
        mira.current.classList.toggle('bloqueada', J.yo.bloqueo > 0)
      }
      if (J.S.fin && !mandado) {
        mandado = true
        guarda()
        envia()
        relojFin = setTimeout(acaba, ESPERA_FIN[J.S.fin] * 1000)
        // Perdida no se salta: una pulsación de más daría a «Otra vez».
        if (J.S.fin === 'ganas') {
          relojSalta = setTimeout(() => {
            window.addEventListener('mousedown', salta, true)
            window.addEventListener('keydown', salta, true)
          }, SALTA_DESDE * 1000)
        }
      }
    }
    const repinta = () => {
      setHud(foto(J, hechos.current))
      if (mapa.current) partida.pintaMapa(mapa.current)
    }
    const fotograma = (ahora) => {
      raf = requestAnimationFrame(fotograma)
      const real = Math.max(0, (ahora - antes) / 1000)
      antes = ahora
      if (enPausa.current) return
      manda()
      avanza(Math.min(real, 0.05), real)
      if (ahora - ultimoHud > 80) {
        ultimoHud = ahora
        repinta()
      }
    }
    avanza(PASO, PASO)
    repinta()
    setMensaje('Llega al nido')
    reloj = setTimeout(() => setMensaje(''), 3000)
    raf = requestAnimationFrame(fotograma)
    // Cambiar el tamaño borra el lienzo: en pausa hay que volver a pintarlo.
    const repintaQuieto = () => { if (enPausa.current) dibujo.mide() }
    window.addEventListener('resize', repintaQuieto)
    const cadaTanto = setInterval(guarda, GUARDAR_MS)
    window.addEventListener('pagehide', guarda)

    // Las pruebas paran el reloj y avanzan la partida a mano. Ver `scripts/incursion.mjs`.
    if (localStorage.getItem('marsform_prueba')) {
      window.__incursion = {
        J,
        parar: () => cancelAnimationFrame(raf),
        avanza: (dt, pinta = true) => {
          avanza(dt, PASO, pinta)
          if (pinta) repinta()
        },
        seguir: () => {
          cancelAnimationFrame(raf)
          antes = performance.now()
          raf = requestAnimationFrame(fotograma)
        },
      }
    }

    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(reloj)
      clearTimeout(relojFin)
      dejaSalto()
      window.removeEventListener('resize', repintaQuieto)
      clearInterval(cadaTanto)
      window.removeEventListener('pagehide', guarda)
      delete window.__incursion
      escena.current = null
      dibujo.cierra()
    }
  }, [partida])

  useEffect(() => { if (fin) escena.current?.mide() }, [fin])

  const J = partida?.J
  const acabada = !!J?.S.fin

  const suelta = () => {
    teclas.current.clear()
    if (J) J.mando.fuego = false
  }
  const pausar = () => {
    if (!J || J.S.fin) return
    suelta()
    enPausa.current = true
    setPausa(true)
  }
  const seguir = () => {
    enPausa.current = false
    setPausa(false)
  }
  const alternaSilencio = () => {
    silencia(!silenciado())
    setMudo(silenciado())
  }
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
    if (fin && ganada && envio && !envio.error) onWon()
  }, [fin, ganada, envio])
  const resumen = fin && (!ganada || !!envio?.error)
  useEscape(() => { if (error || fin) onClose() })

  useEffect(() => {
    if (!J) return undefined
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || J.S.fin) return
      const letra = e.key.toLowerCase()
      // El mapa de debajo también escucha la «p»: aquí se queda.
      if (letra === 'p') e.stopPropagation()
      if (letra === 'p' || letra === 'escape') {
        if (e.repeat) return
        if (enPausa.current) seguir()
        else pausar()
        return
      }
      if (letra === 'm') {
        if (!e.repeat) alternaSilencio()
        return
      }
      if (MUEVE[e.code]) {
        if (!enPausa.current) {
          teclas.current.add(e.code)
          hechos.current.add('andar')
        }
      } else if (e.code === 'Space' || e.code === 'KeyQ') {
        if (!e.repeat && !enPausa.current) {
          J.mando.canon = true
          hechos.current.add('canon')
        }
      } else if (e.code.startsWith('Shift')) {
        if (!e.repeat && !enPausa.current) {
          J.mando.salto = true
          hechos.current.add('impulso')
        }
      } else if (e.code === 'KeyE') {
        if (!enPausa.current) J.manda()
      } else return
      enciendeSonido()
      e.preventDefault()
    }
    const sueltaTecla = (e) => teclas.current.delete(e.code)
    const sueltaBoton = (e) => { if (e.button === 0) J.mando.fuego = false }
    const oculta = () => { if (document.hidden) pausar() }
    const fuera = () => {
      suelta()
      pausar()
    }
    if (document.hidden || !document.hasFocus()) pausar()
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keyup', sueltaTecla)
    window.addEventListener('pointerup', sueltaBoton)
    window.addEventListener('blur', fuera)
    document.addEventListener('visibilitychange', oculta)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('keyup', sueltaTecla)
      window.removeEventListener('pointerup', sueltaBoton)
      window.removeEventListener('blur', fuera)
      document.removeEventListener('visibilitychange', oculta)
    }
  }, [J])

  const ponRaton = (e) => {
    raton.current = [e.clientX, e.clientY]
    if (!mira.current) return
    mira.current.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`
    mira.current.hidden = false
  }
  const pulsa = (e) => {
    if (!J || J.S.fin || enPausa.current) return
    enciendeSonido()
    ponRaton(e)
    const p = escena.current?.apunta(e.clientX, e.clientY)
    if (p) Object.assign(J.mando, { ax: p.x, az: p.z })
    if (e.button === 0) {
      e.currentTarget.setPointerCapture(e.pointerId)
      J.mando.fuego = true
      hechos.current.add('disparar')
    }
    if (e.button === 2 && p) {
      J.manda(p.x, p.z)
      hechos.current.add('escolta')
    }
  }
  // Con un botón ya apretado, el otro no da `pointerdown`: se mira al moverse.
  const mueve = (e) => {
    ponRaton(e)
    if (J && e.buttons === 0) J.mando.fuego = false
  }

  const otraVez = resumen && J.S.fin !== 'ganas' && envio && !envio.error
    && !!cuadrilla(envio.player).lider
  const caidos = fin && J.S.fin !== 'ganas' ? J.resultado().caidos.length : 0

  return (
    <div className={`muralla incursion${fin ? ' muralla-entera' : ''}`} role="dialog" aria-label="Incursión">
      <canvas
        ref={lienzo} onPointerDown={pulsa} onPointerMove={mueve}
        onPointerLeave={() => { if (mira.current) mira.current.hidden = true }}
        onContextMenu={(e) => e.preventDefault()}
      />
      {partida && !fin && (
        <>
          <div ref={dano} className="incursion-dano" aria-hidden="true" />
          <div className="muralla-minimapa">
            <canvas ref={mapa} role="img" aria-label="Lo que llevas recorrido del cañón" />
          </div>
        </>
      )}
      {!fin && !acabada && <div ref={mira} className="muralla-mira" aria-hidden="true" hidden />}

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
              <div className="muralla-botones">
                <button type="button" className="btn muralla-retirarse" disabled={acabada} onClick={retirarse}>
                  {seguro ? '¿Seguro?' : 'Retirarse'}
                </button>
                <button
                  type="button" className="btn muralla-icono" disabled={acabada}
                  onClick={pausa ? seguir : pausar}
                  aria-label="Pausa" aria-pressed={pausa} title="Pausa (Esc)"
                >
                  <Glyph name={pausa ? 'play' : 'pause'} size={20} />
                </button>
                <button
                  type="button" className="btn muralla-icono muralla-sonido" onClick={alternaSilencio}
                  aria-label="Silencio" aria-pressed={mudo} title="Silencio (M)"
                >
                  <Glyph name={mudo ? 'silencio' : 'sonido'} size={20} />
                </button>
              </div>
              <div className="muralla-tarjetas">
                {hud.automatas.map((a) => <Tarjeta key={a.id} a={a} />)}
              </div>
              <span className={`incursion-meta${hud.apura ? ' apura' : ''}`}>{hud.meta}</span>
            </>
          )}
        </div>
      )}

      {!hud && !error && (
        <CargaCelda titulo="Bajando al cañón…" texto="Llega al nido, pon la carga y sal." />
      )}

      {hud && !fin && (
        <>
          <div className="muralla-arriba">
            <p className="muralla-mensaje" role="status">{pausa ? '' : mensaje}</p>
          </div>

          {pausa && !acabada && (
            <div className="muralla-pausa" onClick={seguir} onContextMenu={(e) => e.preventDefault()}>
              <button type="button">Pausa</button>
              <ul aria-label="Mandos">
                {MANDOS.map(([etiqueta, tecla]) => (
                  <li key={etiqueta}>{etiqueta} <kbd>{tecla}</kbd></li>
                ))}
              </ul>
            </div>
          )}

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
            <button
              ref={otraVez ? undefined : principal}
              type="button" className={otraVez ? 'btn' : 'btn btn-go'}
              title={otraVez ? undefined : 'Intro'}
              disabled={!envio} onClick={onClose}
            >
              {envio ? 'Volver al mapa' : 'Guardando…'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Un autómata en la barra: tú, con la recarga del cañón; los que te siguen, con su vida. */
function Tarjeta({ a }) {
  return (
    <button type="button" className={a.yo ? 'sel' : ''} tabIndex={-1} aria-label={`${a.nombre}: ${a.estado}`}>
      <span className="muralla-tarjeta">
        <span className="muralla-icono-automata">
          <AutomatonArt size={42} chasis={a.chasis} level={a.nivel} />
        </span>
        <span className="muralla-datos">
          <span className={`muralla-estado${a.lista ? ' lista' : ''}${a.caido ? ' caido' : ''}`}>
            {!a.lista && <u style={{ width: `${a.carga * 100}%` }} />}
            <b>{a.estado}</b>
            {a.lista && a.yo && <kbd>Espacio</kbd>}
          </span>
          <span className="muralla-vida">
            <s className={a.vida < 0.35 ? 'poca' : ''} style={{ width: `${a.vida * 100}%` }} />
          </span>
        </span>
      </span>
    </button>
  )
}

/** Lo que enseña la pantalla, copiado de la partida unas cuantas veces por segundo. */
function foto(J, hechos) {
  const { S, yo } = J
  const recarga = Math.max(0, 1 - yo.canon / yo.recarga)
  const automatas = [
    {
      id: yo.id, yo: true, chasis: yo.chasis, nombre: yo.nombre, nivel: yo.nivel,
      estado: 'Cañón', lista: yo.canon <= 0, carga: recarga, vida: yo.hp / yo.max,
    },
    ...J.escolta.map((m) => ({
      id: m.id, chasis: m.chasis, nombre: m.nombre, nivel: m.nivel, caido: m.down,
      // Caída, se levanta si te quedas a su lado.
      estado: m.down ? 'Acércate' : m.nombre, carga: m.down ? m.rev / 2 : 0, vida: m.hp / m.max,
    })),
  ]
  const meta = S.fase === 'ida' ? 'Al nido'
    : S.fase === 'carga' ? `Carga ${Math.round(S.carga * 100)} %`
      : S.cuenta.toFixed(1).replace('.', ',')
  // La primera explica los mandos de uno en uno, cuando hacen falta.
  let mando = null
  if (J.primera) {
    const cerca = J.bichos.some((b) => Math.hypot(b.x - yo.x, b.z - yo.z) < 20)
    const encima = J.bichos.filter((b) => !b.dormido && Math.hypot(b.x - yo.x, b.z - yo.z) < 12).length
    mando = [
      ['andar', 'Andar', 'W A S D', true],
      ['disparar', 'Disparar', 'Clic izquierdo', cerca],
      ['canon', 'Cañonazo', 'Espacio', encima >= 4],
      ['impulso', 'Impulso', 'Mayús', encima >= 3 || S.fase === 'huida'],
      ['escolta', 'Mandar la escolta', 'Clic derecho', J.escolta.length > 0 && encima > 0],
    ].find(([clave, , , toca]) => toca && !hechos.has(clave))?.slice(1, 3) ?? null
  }
  return {
    automatas, meta, mando, apura: S.fase === 'huida' && S.cuenta < 10,
    sellados: J.tuneles.filter((t) => t.sellado).length,
  }
}
