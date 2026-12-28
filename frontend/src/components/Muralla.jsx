import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../api/client'
import { useEscape } from '../hooks/useEscape'
import { enciendeSonido } from '../game/muralla/sonido'
import { COLORES } from '../game/muralla/colores'
import { formatAmount } from '../game/resources'
import './Muralla.css'

// Lo que tarda en salir el resumen, para ver cómo se cierra (o cómo caen).
const ESPERA_FIN = { ganada: 4.2, perdida: 2.2 }
// Cuánto hay que arrastrar el dedo, o dejarlo quieto, para que el autómata lo siga.
const ARRASTRE_PX = 10
const ARRASTRE_MS = 250
// Se apunta al ganar la primera partida: desde entonces, los mandos no se explican más.
const CLAVE_GANADA = 'marsform.muralla_ganada'

/**
 * «La muralla avanza» a pantalla completa (`docs/diseno.md` §18): pide la partida al servidor, la
 * juega en el navegador y le manda el resultado. three y las reglas van en su propio trozo del
 * build, que solo se baja al entrar aquí.
 */
export default function Muralla({ celda, player, onClose, onPlayer, onParcel }) {
  const [partida, setPartida] = useState(null)
  const [error, setError] = useState(null)
  const [hud, setHud] = useState(null)
  const [mensaje, setMensaje] = useState('')
  const [fin, setFin] = useState(false)
  // Lo que ha contestado el servidor al terminar: `null` mientras no conteste.
  const [envio, setEnvio] = useState(null)
  const [seguro, setSeguro] = useState(false)
  // Los mandos a la vista: solo con ratón y teclado, y hasta la primera victoria.
  const [ayuda] = useState(
    () => !window.matchMedia('(pointer: coarse)').matches && !localStorage.getItem(CLAVE_GANADA))
  const lienzo = useRef(null)
  const escena = useRef(null)
  const dedo = useRef(null)
  const pedida = useRef(false)

  // Pedir la partida, una sola vez: cada petición ocupa autómatas.
  useEffect(() => {
    if (pedida.current) return
    pedida.current = true
    const pide = async () => {
      // Primero el juego: sin él no se ocupa ningún autómata.
      const [reglas, dibujo] = await Promise.all([
        import('../game/muralla/simulacion'), import('../game/muralla/escena'),
      ])
      for (const vieja of player.conquistas ?? []) await cierraVieja(vieja)
      const res = await api.post('/marsform/conquista/empezar/', { x: celda.x, y: celda.y })
      onPlayer(res.data.player)
      setPartida({
        id: res.data.partida,
        J: reglas.crearPartida(res.data),
        semilla: res.data.semilla,
        crearEscena: dibujo.crearEscena,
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
      onPlayer(res.data.player)
      onParcel(res.data.parcel)
      setEnvio({ botin: res.data.botin })
    } catch (e) {
      setEnvio({
        error: e.response?.data?.error || 'No se ha podido guardar la partida',
        reintentar: !e.response,
      })
    }
  }, [partida, onPlayer, onParcel])

  // El bucle: avanzar las reglas, pintar y contar.
  useEffect(() => {
    if (!partida) return undefined
    const { J } = partida
    const dibujo = partida.crearEscena(lienzo.current, J, { semilla: partida.semilla })
    escena.current = dibujo
    let raf = 0
    let antes = performance.now()
    let ritmo = 1
    let ultimoHud = 0
    let reloj = null
    let mandado = false
    let relojFin = null

    const avanza = (dt, real, pintando = true) => {
      J.S.lenta = Math.max(0, J.S.lenta - dt)
      // La cámara lenta de los grandes momentos.
      ritmo += ((J.S.lenta > 0 ? 0.28 : 1) - ritmo) * 0.25
      J.paso(dt * ritmo)
      if (pintando) dibujo.pinta(dt * ritmo, real)
      for (const e of J.sucesos) {
        if (e.tipo !== 'di') continue
        clearTimeout(reloj)
        setMensaje(e.texto)
        reloj = setTimeout(() => setMensaje(''), e.s * 1000)
      }
      J.sucesos.length = 0
      if (J.S.end && !mandado) {
        mandado = true
        if (J.S.ganada) localStorage.setItem(CLAVE_GANADA, '1')
        envia()
        // Por reloj y no por fotogramas: en un móvil lento el resumen tardaría una eternidad.
        relojFin = setTimeout(
          () => setFin(true), (J.S.ganada ? ESPERA_FIN.ganada : ESPERA_FIN.perdida) * 1000)
      }
    }
    const fotograma = (ahora) => {
      raf = requestAnimationFrame(fotograma)
      const real = Math.max(0, (ahora - antes) / 1000)
      antes = ahora
      avanza(Math.min(real, 0.05), real)
      if (ahora - ultimoHud > 80) {
        ultimoHud = ahora
        setHud(foto(J))
      }
    }
    avanza(0.016, 0.016)
    setHud(foto(J))
    setMensaje('¡Levantad el muro!')
    reloj = setTimeout(() => setMensaje(''), 2500)
    raf = requestAnimationFrame(fotograma)

    // Las pruebas paran el reloj y avanzan la partida a mano. Ver `scripts/muralla.mjs`.
    if (localStorage.getItem('marsform_prueba')) {
      window.__muralla = {
        J,
        parar: () => cancelAnimationFrame(raf),
        // Sin `pinta`, solo las reglas: sin tarjeta gráfica cada fotograma cuesta medio segundo.
        avanza: (dt, pinta) => avanza(dt, dt, pinta),
        repinta: () => setHud(foto(J)),
      }
    }

    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(reloj)
      clearTimeout(relojFin)
      delete window.__muralla
      escena.current = null
      dibujo.cierra()
    }
  }, [partida])

  const J = partida?.J
  const acabada = !!J?.S.end

  const retirarse = () => {
    if (!J || acabada) return
    if (!seguro) {
      setSeguro(true)
      return
    }
    J.rendirse()
    setSeguro(false)
  }
  useEffect(() => {
    if (!seguro) return undefined
    const reloj = setTimeout(() => setSeguro(false), 3000)
    return () => clearTimeout(reloj)
  }, [seguro])
  useEscape(() => {
    if (error || fin) onClose()
    else retirarse()
  })

  useEffect(() => {
    if (!J) return undefined
    const onKey = (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      const n = '123456789'.indexOf(e.key)
      if (e.key.length === 1 && n >= 0) J.elige(n)
      if (e.code === 'KeyQ' || e.code === 'Space') {
        e.preventDefault()
        J.habilidad()
      }
    }
    const suelta = () => {
      dedo.current = null
      J.mando.sujeta = false
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerup', suelta)
    window.addEventListener('pointercancel', suelta)
    window.addEventListener('blur', suelta)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerup', suelta)
      window.removeEventListener('pointercancel', suelta)
      window.removeEventListener('blur', suelta)
    }
  }, [J])

  const apunta = (e) => {
    const p = escena.current?.apunta(e.clientX, e.clientY)
    if (p) Object.assign(J.mando, p)
    return p
  }

  const pulsa = (e) => {
    if (!J) return
    enciendeSonido()
    const raton = e.pointerType === 'mouse'
    if (!raton && !e.isPrimary) return
    const p = apunta(e)
    if (!p) return
    if (e.button === 2) {
      J.habilidad()
      return
    }
    // Con el dedo hace falta más margen para acertar en un autómata.
    const radio = raton ? 1.4 : 2.4
    const tocado = J.bots.find((b) => b.i !== J.mando.sel && Math.hypot(b.x - p.x, b.z - p.z) < radio)
    if (tocado) J.elige(tocado.i)
    if (raton) {
      if (!tocado) J.mando.sujeta = true
      return
    }
    // Con el dedo, un toque solo apunta: el autómata sale al arrastrar o al mantenerlo.
    const gesto = { x: e.clientX, y: e.clientY }
    dedo.current = gesto
    setTimeout(() => {
      if (dedo.current === gesto) J.mando.sujeta = true
    }, ARRASTRE_MS)
  }

  const mueve = (e) => {
    if (!J || (e.pointerType !== 'mouse' && !e.isPrimary)) return
    apunta(e)
    const gesto = dedo.current
    if (gesto && Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) > ARRASTRE_PX) {
      J.mando.sujeta = true
    }
  }

  const tarjeta = (i) => {
    enciendeSonido()
    if (J.mando.sel === i) J.habilidad()
    else J.elige(i)
    setHud(foto(J))
  }

  const elegido = hud?.bots[hud.sel]

  return (
    <div className="muralla" role="dialog" aria-label="La muralla avanza">
      <canvas
        ref={lienzo} onPointerDown={pulsa} onPointerMove={mueve}
        onContextMenu={(e) => e.preventDefault()}
      />

      {!partida && !error && <p className="muralla-espera" role="status">Bajando a la celda…</p>}

      {error && (
        <div className="muralla-panel plate riveted">
          <p className="alarm">{error}</p>
          <button type="button" className="btn btn-go" onClick={onClose}>Volver al mapa</button>
        </div>
      )}

      {hud && !fin && (
        <>
          <div className="muralla-arriba">
            <div className="muralla-tramos" aria-label={`Muro: ${hud.muro} %`}>
              {hud.tramos.map((t, i) => (
                // eslint-disable-next-line react/no-array-index-key
                <i key={i} className={t.lock ? 'ok' : ''}><b style={{ width: `${t.h * 100}%` }} /></i>
              ))}
            </div>
            <p className="muralla-mensaje" role="status">{mensaje}</p>
          </div>

          {!acabada && (
            <button type="button" className="btn muralla-salir" onClick={retirarse}>
              {seguro ? '¿Seguro?' : 'Retirarse'}
            </button>
          )}

          {hud.combo > 2 && <p className="muralla-combo">×{hud.combo}<small>de golpe</small></p>}

          <div className="muralla-mandos">
            <div className="muralla-tarjetas">
              {ayuda && !acabada && (
                <div className="muralla-ayuda">
                  <p>Quietos junto a un tramo, lo levantan</p>
                  <ul aria-label="Mandos">
                    <li>Mover <kbd>Mantén clic</kbd></li>
                    <li>Cambiar <kbd>1–9</kbd><kbd>Clic autómata</kbd></li>
                    <li>Habilidad <kbd>Espacio</kbd><kbd>Q</kbd><kbd>Clic derecho</kbd></li>
                  </ul>
                </div>
              )}
              {hud.bots.map((b, i) => (
                <button
                  key={b.id} type="button"
                  className={`${i === hud.sel ? 'sel' : ''}${b.down ? ' down' : ''}`}
                  aria-pressed={i === hud.sel}
                  onPointerDown={() => tarjeta(i)}
                >
                  <u style={{ transform: `scaleX(${b.down ? b.rev : b.espera})` }} />
                  <span><i style={{ background: COLORES[b.chasis] }}>{i + 1}</i>{b.nombre}</span>
                  <em>{b.down ? 'Averiado' : b.parado ? 'Parada' : b.accion}</em>
                  <s className={b.vida < 0.35 ? 'poca' : ''} style={{ width: `${b.vida * 100}%` }} />
                </button>
              ))}
            </div>
            {elegido?.habilidad && (
              <button
                type="button" className="muralla-habilidad"
                disabled={elegido.down || elegido.parado || elegido.espera > 0}
                style={{ borderColor: COLORES[elegido.chasis] }}
                onPointerDown={() => { enciendeSonido(); J.habilidad() }}
              >
                <u style={{ transform: `scaleY(${elegido.espera})` }} />
                <span>{elegido.accion}</span>
              </button>
            )}
          </div>
        </>
      )}

      {fin && (
        <div className="muralla-panel plate riveted">
          <h2>{J.S.ganada ? 'La celda es tuya' : 'La muralla queda a medias'}</h2>
          <p>
            {J.S.ganada
              ? `Cerrada en ${Math.round(J.S.duracion)} s`
              : `Muro: ${Math.round(J.prog() * 100)} %`}
            {` · ${J.S.muertos} bichos fuera`}
          </p>
          {envio?.botin > 0 && <p className="muralla-botin">+{formatAmount(envio.botin)} monedas</p>}
          {!J.S.ganada && J.bots.some((b) => b.down) && (
            <p className="muralla-averias">
              {J.bots.filter((b) => b.down).length} averiados unos minutos
            </p>
          )}
          {envio?.error && <p className="alarm">{envio.error}</p>}
          {envio?.reintentar && (
            <button type="button" className="btn" onClick={envia}>Reintentar</button>
          )}
          <button type="button" className="btn btn-go" disabled={!envio} onClick={onClose}>
            {envio ? 'Volver al mapa' : 'Guardando…'}
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * Cerrar como perdida una partida que se quedó abierta (se recargó la página), para que sus
 * autómatas vuelvan. La celda conserva los tramos que tenía al empezarla.
 */
async function cierraVieja({ partida, x, y }) {
  try {
    const informe = await api.get('/marsform/parcels/briefing/', { params: { x, y } })
    await api.post('/marsform/conquista/terminar/', {
      partida, ganada: false, alturas: informe.data.partida.alturas, duracion: 0, caidos: [],
    })
  } catch {
    // Si ya no está abierta, el servidor lo dirá al empezar la nueva.
  }
}

/** Lo que enseñan los mandos, copiado de la partida unas cuantas veces por segundo. */
function foto(J) {
  return {
    sel: J.mando.sel,
    combo: J.S.combo,
    muro: Math.round(J.prog() * 100),
    tramos: J.segs.map((s) => ({ h: s.h, lock: s.lock })),
    bots: J.bots.map((b) => ({
      id: b.id, chasis: b.chasis, nombre: b.nombre, accion: b.accion, habilidad: b.habilidad,
      down: b.down, rev: b.rev, parado: b.stun > 0, espera: b.cd ? b.c / b.cd : 0,
      vida: b.hp / b.max,
    })),
  }
}
