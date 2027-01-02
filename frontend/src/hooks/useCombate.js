import { useEffect, useRef, useState } from 'react'
import { enciendeSonido, silencia, silenciado, SONIDOS } from '../game/muralla/sonido'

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
  arregla: 'metal', rota: 'romper', torre: 'puesta', descarga: 'descarga', moneda: 'moneda',
  armalista: 'armalista', hielo: 'hielo', mordisco: 'mordisco', pisoton: 'aplasta',
  gigante: 'rugido', oleada: 'oleada', caida: 'caida', levanta: 'metal', recambio: 'metal',
  sellado: 'romper', brota: 'aplasta', impulso: 'embestida', pita: 'senuelo', barrera: 'barrera',
  senuelo: 'senuelo', puesta: 'puesta', trozo: 'impacto', vacia: 'metal', llama: 'senuelo', aterriza: 'estallido',
  encendido: 'puesta', apagado: 'romper', cerrado: 'romper',
  planta: 'puesta', tramo: 'metal', pulso: 'barrera',
}

/**
 * La partida a pie en pantalla, igual en la incursión y en el saqueo: el bucle, el teclado y el
 * ratón, la pausa, el sonido, los mensajes y lo que se ve cuando te dan.
 *
 * `partida` es `{ J, crearEscena, pintaMapa }`, o `null` mientras carga. `modo`:
 *
 * - `foto(J, hechos)`: lo que enseña la pantalla. `hechos`, los mandos que ya se han usado.
 * - `alTerminar(J)`: la partida se ha acabado (una vez), para mandar el resultado.
 * - `espera`: segundos de cierre por cada final antes de dar por vista la escena.
 * - `guarda(J)`: apuntar cómo va, por si se recarga.
 * - `tecla(codigo, J)`: los mandos propios; `true` si la ha usado.
 * - `prueba`: el nombre con el que las pruebas manejan la partida.
 */
export function useCombate(partida, modo) {
  const [hud, setHud] = useState(null)
  const [mensaje, setMensaje] = useState('')
  const [fin, setFin] = useState(false)
  const [pausa, setPausa] = useState(false)
  const [mudo, setMudo] = useState(silenciado)
  const enPausa = useRef(false)
  const lienzo = useRef(null)
  const escena = useRef(null)
  const mira = useRef(null)
  const mapa = useRef(null)
  const dano = useRef(null)
  const teclas = useRef(new Set())
  const raton = useRef(null)
  // Lo que ya se ha hecho: en la primera, los mandos se explican de uno en uno.
  const hechos = useRef(new Set())
  const ahora = useRef(modo)
  ahora.current = modo

  useEffect(() => { document.activeElement?.blur?.() }, [])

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
    const guarda = () => ahora.current.guarda(J)
    const oye = () => {
      for (const e of J.sucesos) {
        if (e.tipo === 'di') {
          clearTimeout(reloj)
          setMensaje(e.texto)
          reloj = setTimeout(() => setMensaje(''), e.s * 1000)
        } else if (e.tipo === 'tiro') SONIDOS[e.yo ? 'ametralladora' : 'rafaga']()
        else if (e.tipo === 'golpe') {
          golpe = Math.min(1, golpe + 0.35)
          SONIDOS.herido()
        } else if (e.tipo === 'muerte' && e.k === 2) SONIDOS.caegigante()
        // La barrera late mientras dura: solo suena al ponerla.
        else if (e.tipo === 'barrera' && e.late) continue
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
    let fallo = false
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
        ahora.current.alTerminar(J)
        relojFin = setTimeout(acaba, ahora.current.espera[J.S.fin] * 1000)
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
      setHud(ahora.current.foto(J, hechos.current))
      if (mapa.current) partida.pintaMapa(mapa.current)
    }
    const fotograma = (t) => {
      raf = requestAnimationFrame(fotograma)
      const real = Math.max(0, (t - antes) / 1000)
      antes = t
      if (enPausa.current) return
      // Si algo falla a media partida, que no se quede clavada sin decir nada: se sigue, se enseña
      // el fallo y se guarda (`marsform.ultimo_fallo`) para poder arreglarlo.
      try {
        manda()
        avanza(Math.min(real, 0.05), real)
        if (t - ultimoHud > 80) {
          ultimoHud = t
          repinta()
        }
      } catch (e) {
        if (!fallo) {
          fallo = true
          console.error(e)
          localStorage.setItem('marsform.ultimo_fallo', `${new Date().toISOString()} ${e.stack ?? e}`.slice(0, 3000))
          setMensaje(`Fallo: ${e.message}`)
        }
        J.sucesos.length = 0
      }
    }
    avanza(PASO, PASO)
    repinta()
    raf = requestAnimationFrame(fotograma)
    // Cambiar el tamaño borra el lienzo: en pausa hay que volver a pintarlo.
    const repintaQuieto = () => { if (enPausa.current) dibujo.mide() }
    window.addEventListener('resize', repintaQuieto)
    const cadaTanto = setInterval(guarda, GUARDAR_MS)
    window.addEventListener('pagehide', guarda)

    // Las pruebas paran el reloj y avanzan la partida a mano. Ver `scripts/incursion.mjs`.
    const { prueba } = ahora.current
    if (localStorage.getItem('marsform_prueba')) {
      window[prueba] = {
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
      delete window[prueba]
      escena.current = null
      dibujo.cierra()
    }
  }, [partida])

  // Acabada no hay barra: el juego ocupa también su sitio.
  useEffect(() => { if (fin) escena.current?.mide() }, [fin])

  const J = partida?.J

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
      } else if (/^(Digit|Numpad)[1-4]$/.test(e.code)) {
        // La habilidad de cada máquina de la escolta, hacia el ratón.
        if (!e.repeat && !enPausa.current && J.escolta[e.code.at(-1) - 1]) {
          J.lanza(e.code.at(-1) - 1)
          hechos.current.add('habilidad')
        }
      } else if (!ahora.current.tecla?.(e.code, J, e.repeat || enPausa.current)) return
      enciendeSonido()
      // Las teclas del juego no llegan a los atajos del mapa que hay debajo.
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

  return {
    hud, mensaje, fin, pausa, mudo, mira, mapa, dano, pausar, seguir, alternaSilencio,
    /** Lo que lleva el lienzo de la partida. */
    lienzo: {
      ref: lienzo,
      onPointerDown: pulsa,
      onPointerMove: mueve,
      onPointerLeave: () => { if (mira.current) mira.current.hidden = true },
      onContextMenu: (e) => e.preventDefault(),
    },
  }
}
