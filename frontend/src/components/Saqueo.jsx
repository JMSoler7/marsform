import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../api/client'
import { useCombate } from '../hooks/useCombate'
import { useEscape } from '../hooks/useEscape'
import { useIntro } from '../hooks/useIntro'
import { formatAmount, resourceMeta } from '../game/resources'
import { cuadrillaDeSaqueo } from '../game/incursion/escolta'
import { cierraVieja, guardaAMedias, olvidaAMedias } from '../game/saqueo/cierraVieja'
import CargaCelda from './CargaCelda'
import { Botones, Campo, Pausa, Tarjeta, tarjetas } from './Combate'
import { Averias } from './Muralla'
import ResourceIcon from './ResourceIcon'
import './Muralla.css'
import './Incursion.css'
import './Saqueo.css'

// Lo que tarda en salir el resumen: en la nave, que se la vea despegar.
const ESPERA_FIN = { ganas: 2, caes: 1.4, retirada: 0.4 }
const MANDOS = [
  ['Andar', 'W A S D, flechas'],
  ['Disparar', 'Clic izquierdo'],
  ['Llamar la nave', 'F'],
  ['Cañonazo', 'Espacio, Q'],
  ['Impulso', 'Mayús'],
  ['Escolta', 'Clic derecho, E'],
  ['Pausa', 'P, Esc'],
  ['Silencio', 'M'],
]

/**
 * Un saqueo a pantalla completa (`docs/diseno.md` §20): pide la partida al servidor, la juega en el
 * navegador y le manda lo que había en la bodega. `destino` es el índice elegido en la entrada.
 */
export default function Saqueo({
  destino, escolta, player, onClose, onAgain, onPlayer,
}) {
  const [partida, setPartida] = useState(null)
  const [error, setError] = useState(null)
  const [envio, setEnvio] = useState(null)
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
        import('../game/saqueo/simulacion'), import('../game/saqueo/escena'),
        import('../game/saqueo/minimapa'),
      ])
      for (const viejo of player.saqueos ?? []) await cierraVieja(viejo)
      // Quien ya no esté libre no puede venir.
      const libres = cuadrillaDeSaqueo(player).libres.map((one) => one.id)
      const vienen = escolta?.filter((id) => {
        const i = libres.indexOf(id)
        if (i >= 0) libres.splice(i, 1)
        return i >= 0
      })
      const res = await api.post('/marsform/saqueo/empezar/', {
        destino, ...(vienen ? { escolta: vienen } : {}),
      })
      onPlayer(res.data.player)
      const J = reglas.crearSaqueo(res.data)
      setPartida({
        id: res.data.saqueo, J, primeros: res.data.primeros, crearEscena: dibujo.crearEscena,
        pintaMapa: minimapa.crearMinimapa(J),
      })
    }
    pide().catch((e) => setError(e.response?.data?.error || 'No se ha podido salir de saqueo'))
  }, [])

  const envia = useCallback(async () => {
    setEnvio(null)
    try {
      const res = await api.post('/marsform/saqueo/terminar/', {
        saqueo: partida.id, ...partida.J.resultado(),
      })
      terminada.current = true
      olvidaAMedias(partida.id)
      onPlayer(res.data.player)
      setEnvio({ botin: res.data.botin, vuelven: Date.now() + res.data.averia_segundos * 1000 })
    } catch (e) {
      setEnvio({
        error: e.response?.data?.error || 'No se ha podido guardar el botín',
        reintentar: !e.response,
      })
    }
  }, [partida, onPlayer])

  const combate = useCombate(partida, {
    foto: (J, hechos) => foto(J, hechos, partida.primeros),
    alTerminar: envia,
    espera: ESPERA_FIN,
    guarda: (J) => { if (!terminada.current) guardaAMedias(partida.id, J.resultado()) },
    tecla: (codigo, J, quieto) => {
      if (codigo !== 'KeyF') return false
      if (!quieto) J.mando.nave = true
      return true
    },
    prueba: '__saqueo',
  })
  const { hud, mensaje, fin, pausa, seguir } = combate
  const J = partida?.J
  const acabado = !!J?.S.fin
  useEscape(() => { if (error || fin) onClose() })

  const llama = () => { if (J && !acabado && !pausa) J.mando.nave = true }
  const botin = envio?.botin
  const caidos = fin ? J.resultado().caidos.filter((id) => id !== 0).length : 0

  return (
    <div className={`muralla incursion saqueo${fin ? ' muralla-entera' : ''}`} role="dialog" aria-label="Saqueo">
      <Campo combate={combate} partida={partida} fin={fin} mapa="El campo, con las vetas" />

      {(error || fin) && <div className="muralla-velo" />}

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
              <Botones combate={combate} acabada={acabado} />
              <div className="muralla-tarjetas">
                {hud.automatas.map((a) => <Tarjeta key={a.id} a={a} />)}
              </div>
              <span className={`saqueo-salto${hud.salto >= 1 ? ' lista' : ''}`}>
                Impulso <kbd>Mayús</kbd>
              </span>
              <button
                type="button" className={`saqueo-nave ${hud.nave.estado}`} onClick={llama}
                disabled={hud.nave.estado !== 'libre' || acabado}
              >
                {hud.nave.estado === 'viene' && <u style={{ width: `${hud.nave.carga * 100}%` }} />}
                <b>{hud.nave.texto}</b>
                <kbd>{hud.nave.cuenta ?? 'F'}</kbd>
              </button>
              <span className="saqueo-bodega">
                <b>{formatAmount(hud.monedas)}</b>
                {hud.material != null && (
                  <small>{formatAmount(hud.material)} t de {resourceMeta(J.recurso).label.toLowerCase()}</small>
                )}
                {hud.monedas >= 5 && <em>Si caes, salvas {formatAmount(Math.floor(hud.monedas * J.salva))}</em>}
              </span>
            </>
          )}
        </div>
      )}

      {!hud && !error && <CargaCelda titulo="Bajando al campo…" />}

      {hud && !fin && (
        <>
          <div className="saqueo-mision">
            <Vetas vetas={hud.vetas} texto={hud.vetasTexto} />
            <span className={`saqueo-ruido ${hud.ruido.clase}`}>
              {hud.ruido.texto}
              <span><s style={{ width: `${hud.ruido.lleno * 100}%` }} /></span>
            </span>
          </div>
          {hud.flechas.map((f, i) => (
            <div
              key={i}
              className={`saqueo-flecha${f.nave ? ' azul' : ''}`}
              style={{ transform: `translate(${f.x}px, ${f.y}px)` }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" style={{ transform: `rotate(${f.a}rad)` }}>
                <path fill="currentColor" d="M5 3l15 9-15 9 4-9z" />
              </svg>
              {f.texto}
            </div>
          ))}
          <div className="muralla-arriba saqueo-arriba">
            <p className="muralla-mensaje" role="status">{pausa ? '' : mensaje}</p>
          </div>
          {pausa && !acabado && <Pausa mandos={MANDOS} onSeguir={seguir} />}
          {hud.consejo && !pausa && !acabado && (
            <div className="muralla-ayuda incursion-ayuda saqueo-consejo">{hud.consejo}</div>
          )}
        </>
      )}

      {fin && !envio && <p className="muralla-espera" role="status">Guardando…</p>}

      {fin && !!envio && (
        <div className="muralla-panel saqueo-final">
          <h2 className={J.S.fin === 'ganas' ? undefined : 'perdida'}>{titulo(J, botin)}</h2>
          {botin && (
            <>
              <p className="saqueo-botin">
                <span>
                  <b role="img" aria-label={`+${formatAmount(botin.monedas)} monedas`}>
                    <ResourceIcon resource="money" size={26} />+{formatAmount(botin.monedas)}
                  </b>
                  {botin.perdido > 0 && (
                    <s role="img" aria-label={`Perdido: ${formatAmount(botin.perdido)} monedas`}>
                      −{formatAmount(botin.perdido)}
                    </s>
                  )}
                </span>
                {botin.recurso !== 'monedas' && (
                  <b
                    role="img"
                    aria-label={`+${formatAmount(botin.material)} t de ${resourceMeta(botin.recurso).label.toLowerCase()}`}
                  >
                    <ResourceIcon resource={botin.recurso} size={26} />+{formatAmount(botin.material)} t
                  </b>
                )}
              </p>
              {botin.no_cabe > 0 && (
                <p className="alarm">Almacén lleno: se pierden {formatAmount(botin.no_cabe)} t</p>
              )}
              <Vetas
                vetas={J.vetas.map((v) => ({ clase: v.vacia ? 'hecha' : '' }))}
                texto={`Vetas vaciadas: ${botin.vetas} de ${J.vetas.length}`}
              />
            </>
          )}
          {caidos > 0 && <Averias caidos={caidos} vuelven={envio?.vuelven} />}
          {envio?.error && <p className="alarm">{envio.error}</p>}
          <div className="muralla-acciones">
            {envio?.reintentar && <button type="button" className="btn" onClick={envia}>Reintentar</button>}
            {botin && (
              <button ref={principal} type="button" className="btn btn-go" title="Intro" onClick={onAgain}>
                Otro saqueo
              </button>
            )}
            <button
              ref={botin ? undefined : principal}
              type="button" className={botin ? 'btn' : 'btn btn-go'} onClick={onClose}
            >
              Mapa
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function titulo(J, botin) {
  if (J.S.fin !== 'ganas') return 'Trípode caído'
  return botin?.pleno ? 'Campo vacío' : 'Botín a salvo'
}

/** Las seis casillas; la que se está picando se va llenando. */
function Vetas({ vetas, texto }) {
  return (
    <span className="saqueo-vetas" role="img" aria-label={texto}>
      {vetas.map((v, i) => (
        <i key={i} className={v.clase}>
          {v.lleno != null && <u style={{ width: `${v.lleno * 100}%` }} />}
        </i>
      ))}
    </span>
  )
}

/** Las flechas: de dónde viene la horda y dónde está la nave si no se ve. */
function flechas(J) {
  const { S, yo } = J
  if (S.fin) return []
  const hacia = (o, texto, nave) => {
    const a = Math.atan2((o.z - yo.z) * 0.82, o.x - yo.x)
    return {
      a, texto, nave,
      x: Math.cos(a) * Math.min(window.innerWidth * 0.36, 520),
      y: Math.sin(a) * window.innerHeight * 0.23 - 30,
    }
  }
  const out = []
  if (S.viene) {
    const texto = S.nave ? '' : `${Math.ceil(S.viene.falta)} s`
    for (const o of [S.viene, S.viene.otro]) if (o) out.push(hacia(o, texto, false))
  }
  if (S.nave && Math.hypot(S.nave.x - yo.x, S.nave.z - yo.z) > 14) out.push(hacia(S.nave, 'Nave', true))
  return out
}

/** Los primeros viajes, unas palabras que dicen qué toca. */
function consejo(J) {
  const { S } = J
  if (S.nave) return 'Al círculo azul'
  if (S.picando) return S.hordas || S.vacias ? null : 'Quédate al lado'
  if (!S.vacias) return 'Ve a una veta'
  return 'Otra veta, o F'
}

/** Lo que enseña la pantalla, copiado de la partida unas cuantas veces por segundo. */
function foto(J, hechos, primeros) {
  const { S, yo } = J
  const n = S.nave
  const nave = !n ? { estado: 'libre', texto: 'Nave' }
    : n.falta > 0
      ? { estado: 'viene', texto: 'La nave viene', cuenta: `${Math.ceil(n.falta)} s`, carga: 1 - n.falta / n.tarda }
      : { estado: 'lista', texto: 'Súbete ya', cuenta: `${Math.ceil(n.espera)} s` }
  const viene = S.viene || n
  return {
    automatas: tarjetas(J),
    salto: 1 - yo.salto / 2.2,
    nave,
    monedas: Math.floor(S.monedas),
    material: J.recurso === 'monedas' ? null : Math.floor(S.material),
    vetasTexto: S.picando
      ? `Picando la ${S.picando.i + 1}: ${Math.round(S.picando.pica * 100)} %`
      : `Vetas: ${S.vacias} de ${J.vetas.length}`,
    vetas: J.vetas.map((v) => ({
      clase: `${v.vacia ? 'hecha' : ''} ${S.picando === v ? 'aqui' : ''}`,
      lleno: S.picando === v && !v.vacia ? v.pica : null,
    })),
    ruido: {
      clase: viene ? 'viene' : S.ruido > 0.7 ? 'alto' : '',
      texto: n ? 'Os oyen' : S.viene ? 'Horda' : 'Ruido',
      lleno: viene ? 1 : S.ruido,
    },
    flechas: flechas(J),
    consejo: primeros && !S.fin ? consejo(J) : null,
  }
}
