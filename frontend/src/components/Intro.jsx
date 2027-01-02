import { useEffect, useRef } from 'react'

/**
 * La intro a pantalla entera, encima del juego: la historia de las seis máquinas y la llegada.
 *
 * Sale sola la primera vez que se entra con una cuenta nueva y cada vez que se reinicia la partida
 * (ver `GamePage`). Se salta con su botón o con Esc, Enter o Espacio.
 *
 * El guion y el plató se piden **al hacer falta**: son un trozo aparte del build, y quien ya la ha
 * visto no los descarga. Si no llegan, la intro se da por acabada: no puede dejar a nadie sin jugar.
 */
export default function Intro({ onEnd }) {
  const raiz = useRef(null)
  const alAcabar = useRef(onEnd)
  alAcabar.current = onEnd

  useEffect(() => {
    let intro = null
    let fuera = false
    import('../game/intro/intro')
      .then(({ montaIntro }) => {
        if (fuera) return
        intro = montaIntro(raiz.current, { alAcabar: () => alAcabar.current() })
      })
      .catch(() => { if (!fuera) alAcabar.current() })
    return () => {
      fuera = true
      intro?.cierra()
    }
  }, [])

  return <div ref={raiz} className="intro-marco" />
}
