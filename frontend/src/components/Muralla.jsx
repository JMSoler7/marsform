import { CHASIS_DE } from '../render/automata'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import api from '../api/client'
import { useEscape } from '../hooks/useEscape'
import { useIntro } from '../hooks/useIntro'
import { useTicker } from '../hooks/useTicker'
import { enciendeSonido, silencia, silenciado } from '../game/muralla/sonido'
import { COLORES } from '../game/muralla/colores'
import AutomatonArt from './AutomatonArt'
import { cierraVieja, guardaAMedias, olvidaAMedias } from '../game/muralla/cierraVieja'
import { automatasLibres } from '../game/muralla/libres'
import { MANDOS } from '../game/muralla/mandos'
import { formatLeft } from '../game/clock'
import { formatAmount } from '../game/resources'
import CargaCelda from './CargaCelda'
import Glyph from './Glyph'
import './Muralla.css'

// Lo que tarda en salir el resumen, para ver cómo se cierra (o cómo caen).
const ESPERA_FIN = { ganada: 4.2, perdida: 2.2 }
// Ganada, a partir de cuándo una pulsación salta el cierre: antes puede ser de quien aún disparaba.
const SALTA_DESDE = 1
// Cuánto hay que arrastrar el dedo, o dejarlo quieto, para que el autómata lo siga.
const ARRASTRE_PX = 10
const ARRASTRE_MS = 250
// Cada cuánto se apunta cómo va la partida, por si se recarga.
const GUARDAR_MS = 2000
// Se apunta al ganar la primera partida: desde entonces, los mandos no se explican más. La clave
// cambió con los mandos de ratón (#587): quien ya había ganado los ve otra vez.
const CLAVE_GANADA = 'marsform.muralla_ganada_raton'
// Cada mando deja de explicarse la primera vez que se usa (#686).
const CLAVES_USADO = {
  disparar: 'marsform.muralla_disparo_usado',
  mover: 'marsform.muralla_mover_usado',
}

/**
 * «La muralla avanza» a pantalla completa (`docs/diseno.md` §18): pide la partida al servidor, la
 * juega en el navegador y le manda el resultado. three y las reglas van en su propio trozo del
 * build, que solo se baja al entrar aquí.
 */
export default function Muralla({
  celda, player, onClose, onWon, onRetry, onLoot, onPlayer, onParcel,
}) {
  const [partida, setPartida] = useState(null)
  const [error, setError] = useState(null)
  const [hud, setHud] = useState(null)
  const [mensaje, setMensaje] = useState('')
  const [fin, setFin] = useState(false)
  // Lo que ha contestado el servidor al terminar: `null` mientras no conteste.
  const [envio, setEnvio] = useState(null)
  const [seguro, setSeguro] = useState(false)
  const [pausa, setPausa] = useState(false)
  // La misma pausa para el bucle, que no puede esperar a que React repinte.
  const enPausa = useRef(false)
  const [mudo, setMudo] = useState(silenciado)
  // Los mandos a la vista: solo con ratón y teclado, hasta usarlos o hasta la primera victoria.
  const [ayuda, setAyuda] = useState(() => {
    const explica = !window.matchMedia('(pointer: coarse)').matches
      && !localStorage.getItem(CLAVE_GANADA)
    return {
      disparar: explica && !localStorage.getItem(CLAVES_USADO.disparar),
      mover: explica && !localStorage.getItem(CLAVES_USADO.mover),
    }
  })
  const lienzo = useRef(null)
  const escena = useRef(null)
  const dedo = useRef(null)
  // Los botones del ratón apretados desde que se pulsó sobre el juego; 0, ninguno.
  const botones = useRef(0)
  // La mira: sigue al ratón y dice el calor del arma.
  const mira = useRef(null)
  const mapa = useRef(null)
  const pedida = useRef(false)
  // El servidor ya tiene el final: no queda nada que guardar.
  const terminada = useRef(false)
  // El botón principal del resumen: el que pulsa Intro.
  const principal = useRef(null)
  useIntro(principal)

  // El foco puede haberse quedado en un botón de debajo («Conquistar»): Intro lo volvería a pulsar.
  useEffect(() => { document.activeElement?.blur?.() }, [])

  // Pedir la partida, una sola vez: cada petición ocupa autómatas.
  useEffect(() => {
    if (pedida.current) return
    pedida.current = true
    const pide = async () => {
      // Primero el juego: sin él no se ocupa ningún autómata.
      const [reglas, dibujo, minimapa] = await Promise.all([
        import('../game/muralla/simulacion'), import('../game/muralla/escena'),
        import('../game/muralla/minimapa'),
        // La letra de las chapas con número del 3D se pinta una sola vez: tiene que estar ya.
        document.fonts.load("80px 'Share Tech Mono'").catch(() => {}),
      ])
      for (const vieja of player.conquistas ?? []) await cierraVieja(vieja)
      const res = await api.post('/marsform/conquista/empezar/', {
        x: celda.x, y: celda.y, escuadra: celda.escuadra,
      })
      onPlayer(res.data.player)
      setPartida({
        id: res.data.partida,
        J: reglas.crearPartida(res.data),
        semilla: res.data.semilla,
        anillo: res.data.dificultad.anillo,
        crearEscena: dibujo.crearEscena,
        dibujaMinimapa: minimapa.dibujaMinimapa,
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

  // El bucle: avanzar las reglas, pintar y contar.
  useEffect(() => {
    if (!partida) return undefined
    const { J } = partida
    const dibujo = partida.crearEscena(lienzo.current, J, {
      semilla: partida.semilla, anillo: partida.anillo,
      // Las máquinas que no han salido a esta batalla se ven dentro del muro.
      reserva: (player?.soldiers ?? []).filter((one) => !J.bots.some((b) => b.id === one.id))
        .map((one) => ({ chasis: CHASIS_DE[one.type?.key] ?? 'raso', nivel: one.level, roto: !!one.vuelve })),
    })
    escena.current = dibujo
    let raf = 0
    let antes = performance.now()
    let ritmo = 1
    let ultimoHud = 0
    let reloj = null
    let mandado = false
    let relojFin = null
    let relojSalta = null
    // Una pulsación nueva da el cierre por visto. Lo que ya estaba apretado no vuelve a dar
    // `mousedown`, y las teclas vienen con `repeat`. Se escucha `mousedown` y no `pointerdown`, que
    // no avisa del izquierdo con el derecho apretado.
    const salta = (e) => {
      const vale = e.type === 'mousedown'
        ? e.button === 0
        : (e.key === 'Enter' || e.code === 'Space')
          && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey
      if (!vale) return
      // Que no pulse nada más, ni aquí ni en el mapa.
      e.preventDefault()
      e.stopPropagation()
      acaba()
    }
    const escuchaSalto = () => {
      window.addEventListener('mousedown', salta, true)
      window.addEventListener('keydown', salta, true)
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

    const pintaMapa = () => {
      if (mapa.current) partida.dibujaMinimapa(mapa.current, J)
    }
    const avanza = (dt, real, pintando = true) => {
      J.S.lenta = Math.max(0, J.S.lenta - dt)
      // La cámara lenta de los grandes momentos.
      ritmo += ((J.S.lenta > 0 ? 0.28 : 1) - ritmo) * 0.25
      J.paso(dt * ritmo)
      if (pintando) dibujo.pinta(dt * ritmo, real)
      if (mira.current && J.tirador) {
        mira.current.style.setProperty('--calor', J.tirador.calor.toFixed(3))
        mira.current.classList.toggle('bloqueada', J.tirador.bloqueada)
      }
      for (const e of J.sucesos) {
        if (e.tipo !== 'di') continue
        clearTimeout(reloj)
        setMensaje(e.texto)
        reloj = setTimeout(() => setMensaje(''), e.s * 1000)
      }
      J.sucesos.length = 0
      if (J.S.end && !mandado) {
        mandado = true
        guarda()
        if (J.S.ganada) localStorage.setItem(CLAVE_GANADA, '1')
        envia()
        // Por reloj y no por fotogramas: en un móvil lento el resumen tardaría una eternidad.
        relojFin = setTimeout(acaba, (J.S.ganada ? ESPERA_FIN.ganada : ESPERA_FIN.perdida) * 1000)
        // Perdida no se salta: una pulsación de más daría a «Otra vez».
        if (J.S.ganada) relojSalta = setTimeout(escuchaSalto, SALTA_DESDE * 1000)
      }
    }
    const fotograma = (ahora) => {
      raf = requestAnimationFrame(fotograma)
      const real = Math.max(0, (ahora - antes) / 1000)
      antes = ahora
      if (enPausa.current) return
      avanza(Math.min(real, 0.05), real)
      if (ahora - ultimoHud > 80) {
        ultimoHud = ahora
        setHud(foto(J))
        pintaMapa()
      }
    }
    avanza(0.016, 0.016)
    setHud(foto(J))
    pintaMapa()
    // Hasta la primera victoria, el saludo dice la regla central (§18) y dura para leerlo.
    // Quien ya ha ganado no ve saludo.
    // Ni si la máquina dormida ha despertado al empezar: su aviso manda.
    if (!localStorage.getItem(CLAVE_GANADA) && !J.bots.some((b) => b.prestada && !b.dormida)) {
      setMensaje('Cada baja levanta muro')
      reloj = setTimeout(() => setMensaje(''), 4000)
    }
    raf = requestAnimationFrame(fotograma)
    // Cambiar el tamaño borra el lienzo: en pausa hay que volver a pintarlo, sin mover nada. Los
    // diez segundos de reloj son para que no se quede temblando.
    const repintaQuieto = () => {
      if (!enPausa.current) return
      dibujo.pinta(0, 10)
      pintaMapa()
    }
    window.addEventListener('resize', repintaQuieto)
    const cadaTanto = setInterval(guarda, GUARDAR_MS)
    window.addEventListener('pagehide', guarda)

    // Las pruebas paran el reloj y avanzan la partida a mano. Ver `scripts/muralla.mjs`.
    if (localStorage.getItem('marsform_prueba')) {
      window.__muralla = {
        J,
        parar: () => cancelAnimationFrame(raf),
        // Sin `pinta`, solo las reglas: sin tarjeta gráfica cada fotograma cuesta medio segundo.
        avanza: (dt, pinta = true) => {
          avanza(dt, dt, pinta)
          if (pinta) pintaMapa()
        },
        // Dónde cae en la pantalla un punto de la celda: para comprobar la puntería.
        enPantalla: (x, y, z) => dibujo.enPantalla(x, y, z),
        repinta: () => {
          setHud(foto(J))
          pintaMapa()
        },
        // Vuelve a echar a andar el reloj parado.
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
      delete window.__muralla
      escena.current = null
      dibujo.cierra()
    }
  }, [partida])

  // Sin barra, el juego crece hacia arriba. Antes de pintar, para que no se vea el salto.
  useLayoutEffect(() => { if (fin) escena.current?.mide() }, [fin])

  const J = partida?.J
  const acabada = !!J?.S.end

  const pausar = () => {
    if (!J || J.S.end) return
    // Lo que se estuviera arrastrando se suelta, y el gatillo.
    suelta()
    enPausa.current = true
    setPausa(true)
  }
  const seguir = () => {
    enPausa.current = false
    setPausa(false)
  }
  function suelta() {
    dedo.current = null
    botones.current = 0
    if (J) Object.assign(J.mando, { sujeta: false, fuego: false })
  }
  const alternaSilencio = () => {
    silencia(!mudo)
    setMudo(!mudo)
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
  // Ganada no hay resumen: visto el cierre y guardada la partida, se vuelve solo al mapa.
  const ganada = !!J?.S.ganada
  useEffect(() => {
    if (fin && ganada && envio && !envio.error) onWon(envio)
  }, [fin, ganada, envio])
  // El resumen: al perder, o al ganar si no se ha podido guardar.
  const resumen = fin && (!ganada || !!envio?.error)
  // En partida, Esc pausa (abajo, con la P): rendirse queda solo en su botón.
  useEscape(() => { if (error || fin) onClose() })

  useEffect(() => {
    if (!J) return undefined
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const letra = e.key.toLowerCase()
      // El mapa de debajo también escucha la «p» (`MapCanvas`): aquí se queda.
      if (letra === 'p') e.stopPropagation()
      if (e.repeat) return
      if (letra === 'p' || letra === 'escape') {
        if (enPausa.current) seguir()
        else pausar()
        return
      }
      if (letra === 'm') {
        silencia(!silenciado())
        setMudo(silenciado())
        return
      }
      if (enPausa.current) {
        if (e.code === 'Space') e.preventDefault()
        return
      }
      const n = '123456789'.indexOf(e.key)
      if (e.key.length === 1 && n >= 0) J.elige(n)
      if (e.code === 'KeyQ' || e.code === 'Space') {
        e.preventDefault()
        J.habilidad()
      }
    }
    const oculta = () => { if (document.hidden) pausar() }
    // Puede que se haya cambiado de ventana mientras bajaba la partida.
    if (document.hidden || !document.hasFocus()) pausar()
    // En captura, para llegar antes que el mapa.
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('blur', pausar)
    document.addEventListener('visibilitychange', oculta)
    window.addEventListener('pointerup', suelta)
    window.addEventListener('pointercancel', suelta)
    window.addEventListener('blur', suelta)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', pausar)
      document.removeEventListener('visibilitychange', oculta)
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

  /** El autómata que hay bajo el ratón o el dedo, si no es el elegido. */
  const automataEn = (p, radio) => J.bots.find((b) => b.i !== J.mando.sel && !b.dormida
    && [p, p.tiro].some((q) => Math.hypot(b.x - q.x, b.z - q.z) < radio))

  const usado = (mando) => {
    if (!ayuda[mando]) return
    localStorage.setItem(CLAVES_USADO[mando], '1')
    setAyuda((antes) => ({ ...antes, [mando]: false }))
  }

  // Con ratón: el izquierdo dispara y el derecho mueve o elige. Se mira qué botones hay apretados
  // (`e.buttons`) y no cuál avisa: con uno pulsado, el navegador no vuelve a dar `pointerdown`.
  const raton = (e, p) => {
    const ahora = e.buttons & 3
    const nuevos = ahora & ~botones.current
    botones.current = ahora
    if (nuevos & 1) {
      J.mando.pulso = true
      usado('disparar')
    }
    J.mando.fuego = !!(ahora & 1)
    if (nuevos & 2) {
      const tocado = automataEn(p, 1.4)
      if (tocado) J.elige(tocado.i)
      else {
        J.manda()
        J.mando.sujeta = true
        // Averiado, el elegido no se mueve: no cuenta.
        if (!J.bots[J.mando.sel]?.down) usado('mover')
      }
    }
    if (!(ahora & 2)) J.mando.sujeta = false
  }

  const pulsa = (e) => {
    if (!J) return
    enciendeSonido()
    const conRaton = e.pointerType === 'mouse'
    if (!conRaton && !e.isPrimary) return
    const p = apunta(e)
    if (!p) return
    if (conRaton) {
      // Sin esto, al pasar disparando por encima de una tarjeta se pierde el ratón.
      e.currentTarget.setPointerCapture(e.pointerId)
      ponMira(e)
      raton(e, p)
      return
    }
    // Con el dedo hace falta más margen para acertar en un autómata.
    const tocado = automataEn(p, 2.4)
    if (tocado) J.elige(tocado.i)
    // Con el dedo, un toque solo apunta: el autómata sale al arrastrar o al mantenerlo.
    const gesto = { x: e.clientX, y: e.clientY }
    dedo.current = gesto
    setTimeout(() => {
      if (dedo.current === gesto) J.mando.sujeta = true
    }, ARRASTRE_MS)
  }

  const ponMira = (e) => {
    if (!mira.current) return
    mira.current.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`
    mira.current.hidden = false
  }

  const mueve = (e) => {
    if (!J || (e.pointerType !== 'mouse' && !e.isPrimary)) return
    const p = apunta(e)
    if (e.pointerType === 'mouse') {
      ponMira(e)
      // Solo cuenta lo que se apretó sobre el juego, no lo que entra ya apretado.
      if (p && botones.current) raton(e, p)
      return
    }
    const gesto = dedo.current
    if (gesto && Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) > ARRASTRE_PX) {
      J.mando.sujeta = true
    }
  }

  const tarjeta = (i, e) => {
    enciendeSonido()
    // Con ratón la tarjeta solo elige: la habilidad va adonde apunta, con Espacio.
    if (J.mando.sel === i && e.pointerType !== 'mouse') J.habilidad()
    else J.elige(i)
    setHud(foto(J))
  }

  const elegido = hud?.bots[hud.sel]
  const caidos = fin && !J.S.ganada ? J.bots.filter((b) => b.down && !b.prestada).length : 0
  // Otra partida en la misma celda: perdida, ya guardada y con quien entrar.
  const otraVez = fin && !J.S.ganada && envio && !envio.error && automatasLibres(player) > 0
  // Perdida, ya guardada y sin nadie en pie: queda el saqueo, con el Trípode de repuesto (§20).
  // Antes de guardar, `player` aún cuenta como ocupados a los que jugaban.
  const sinNadie = fin && !J.S.ganada && envio && !envio.error && automatasLibres(player) === 0

  return (
    <div className={`muralla${fin ? ' muralla-entera' : ''}`} role="dialog" aria-label="La muralla avanza">
      <canvas
        ref={lienzo} onPointerDown={pulsa} onPointerMove={mueve}
        onPointerLeave={() => { if (mira.current) mira.current.hidden = true }}
        onContextMenu={(e) => e.preventDefault()}
      />
      {/* Antes que la mira, que pasa por encima. Deja pasar el ratón al juego. */}
      {partida && !fin && (
        <div className="muralla-minimapa">
          <canvas ref={mapa} role="img" aria-label={`Muro: ${hud?.muro ?? 0} %`} />
        </div>
      )}
      {/* Antes que la pausa y el resumen, que la tapan. */}
      {!fin && !acabada && <div ref={mira} className="muralla-mira" aria-hidden="true" hidden />}

      {(error || resumen) && <div className="muralla-velo" />}

      {error && (
        <div className="muralla-panel">
          <p className="alarm">{error}</p>
          <button type="button" className="btn btn-go" onClick={onClose}>Volver al mapa</button>
        </div>
      )}

      {/* La barra de arriba: el lienzo empieza debajo. Sin z-index propio, para que los tres botones
          queden sobre el velo de la pausa y lo demás debajo. Acabada la partida, se quita. */}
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
                {hud.bots.map((b, i) => (
                  <Tarjeta
                    key={b.id} b={b} n={i + 1} elegida={i === hud.sel}
                    onPointerDown={(e) => tarjeta(i, e)}
                  />
                ))}
              </div>
              <span className="muralla-quedan" role="img" aria-label={`Quedan ${hud.horda} bichos`}>
                {hud.horda}
              </span>
            </>
          )}
        </div>
      )}

      {/* Hasta que la escena está montada. Después de la barra, para taparla. */}
      {!hud && !error && <CargaCelda />}

      {hud && !fin && (
        <>
          <div className="muralla-arriba">
            <p className="muralla-mensaje" role="status">{pausa ? '' : mensaje}</p>
          </div>

          {/* Tapa el juego y las tarjetas: el clic que sigue no llega a ninguno. El clic en cualquier
              punto, botón incluido, sube hasta aquí; el botón es el que sigue con el teclado. */}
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

          {hud.combo > 2 && (
            <p className="muralla-combo">
              <span className="muralla-cifra">×{hud.combo}</span>
            </p>
          )}

          {(ayuda.disparar || ayuda.mover) && !acabada && (
            <div className="muralla-ayuda">
              <ul aria-label="Mandos">
                {ayuda.disparar && <li>Disparar <kbd>Clic izquierdo</kbd></li>}
                {ayuda.mover && <li>Mover <kbd>Clic derecho</kbd></li>}
              </ul>
            </div>
          )}

          <div className="muralla-mandos">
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

      {fin && !resumen && !envio && <p className="muralla-espera" role="status">Guardando…</p>}

      {resumen && (
        <div className="muralla-panel">
          <h2 className={J.S.ganada ? undefined : 'perdida'}>
            {J.S.ganada ? 'La celda es tuya' : 'Conquista fallida'}
          </h2>
          {!J.S.ganada && <p>{J.S.causa}</p>}
          {!J.S.ganada && <p>{`Muro al ${Math.round(J.prog() * 100)} %`}</p>}
          {J.S.ganada && (
            <p>
              Cerrada en <span className="muralla-cifra">{`${Math.round(J.S.duracion)} s`}</span>
            </p>
          )}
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
              {!envio ? 'Guardando…' : J.S.ganada ? 'Volver al mapa' : 'Mapa'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Los caídos y lo que falta para que vuelvan; cuando vuelven, nada. Sin hora (el servidor no ha
 * guardado la partida), solo cuántos son.
 */
export function Averias({ caidos, vuelven }) {
  useTicker(250)
  const quedan = vuelven ? (vuelven - Date.now()) / 1000 : null
  if (quedan !== null && quedan <= 0) return null
  return (
    <p className="muralla-averias">
      <span className="muralla-cifra">{caidos}</span> {caidos === 1 ? 'averiado' : 'averiados'}
      {quedan !== null && <span className="muralla-cifra">{` · ${formatLeft(quedan)}`}</span>}
    </p>
  )
}

/**
 * Un autómata en la barra. El elegido, una tarjeta grande: su icono con el número sobre su color, la
 * habilidad (lista, recargando, averiado o parado) y la vida. Los demás, una ficha pequeña sin texto:
 * icono, número, vida y, debajo, la recarga; caído, la barra de vida dice cuánto va de reparación.
 * El nombre no se escribe: queda en el `title` y en la etiqueta.
 */
function Tarjeta({ b, n, elegida, onPointerDown }) {
  const caido = b.down || b.parado
  const lista = !caido && b.falta <= 0
  const estado = b.down ? 'Averiado' : b.parado ? 'Parada' : b.accion
  const vida = Math.round(b.vida * 100)
  const dice = caido ? estado
    : lista ? `${b.accion}, lista` : `${b.accion}, faltan ${Math.ceil(b.falta)} s`
  const boton = {
    type: 'button',
    'aria-pressed': elegida,
    'aria-label': `${n}. ${b.nombre}: ${dice}. Vida: ${vida} %`,
    title: b.nombre,
    onPointerDown,
  }
  const icono = (
    <span className="muralla-icono-automata">
      <AutomatonArt size={42} chasis={b.chasis} level={b.nivel} />
      <i style={{ background: COLORES[b.chasis] }}>{n}</i>
    </span>
  )
  if (!elegida) {
    return (
      <button {...boton} className={`combate-ficha${b.down ? ' caida' : b.parado ? ' parada' : ''}`}>
        {icono}
        <span className="muralla-vida">
          <s
            className={!b.down && b.vida < 0.35 ? 'poca' : ''}
            style={{ width: `${(b.down ? b.rev : b.vida) * 100}%` }}
          />
        </span>
        <span className={`muralla-recarga${lista ? ' lista' : ''}`}>
          <u style={{ width: `${(caido ? 0 : lista ? 1 : 1 - b.espera) * 100}%` }} />
        </span>
      </button>
    )
  }
  return (
    <button {...boton} className={`sel${b.down ? ' down' : ''}`}>
      <span className="muralla-tarjeta">
        {icono}
        <span className="muralla-datos">
          <span className={`muralla-estado${lista ? ' lista' : ''}${caido ? ' caido' : ''}`}>
            {!lista && <u style={{ width: `${(b.down ? b.rev : caido ? 0 : 1 - b.espera) * 100}%` }} />}
            <b>{estado}</b>
            {lista && <kbd>Espacio</kbd>}
            {!lista && !caido && <em>{Math.ceil(b.falta)} s</em>}
          </span>
          <span className="muralla-vida">
            <s className={b.vida < 0.35 ? 'poca' : ''} style={{ width: `${b.vida * 100}%` }} />
          </span>
        </span>
      </span>
    </button>
  )
}

/** Lo que enseñan los mandos, copiado de la partida unas cuantas veces por segundo. */
function foto(J) {
  return {
    sel: J.mando.sel,
    combo: J.S.combo,
    // Los que esperan fuera y los que ya están encima, gigantes incluidos.
    horda: J.restan,
    muro: Math.round(J.prog() * 100),
    // La dormida no tiene tarjeta hasta despertar. Es la última: los números no se corren.
    bots: J.bots.filter((b) => !b.dormida).map((b) => ({
      id: b.id, chasis: b.chasis, nombre: b.nombre, accion: b.accion, habilidad: b.habilidad,
      nivel: b.nivel, down: b.down, rev: b.rev, parado: b.stun > 0, espera: b.cd ? b.c / b.cd : 0, falta: b.c,
      vida: b.hp / b.max,
    })),
  }
}
