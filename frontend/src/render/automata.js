/**
 * Los autómatas en 2D: en su icono y medio enterrados en el mapa.
 *
 * La máquina es la misma de la batalla («Militar», con contorno de tinta), sacada del 3D a imagen
 * (`piezas3d.js`). Aquí solo se coloca. Ver `docs/automatas.md`.
 */

import { pintaPieza, piezaEncajada } from './piezas3d'
import { contactShadow } from './shapes'

/** El cian de las ópticas y de las chapas de función. */
const OPTIC = '#7FD8F7'

/** La imagen de cada rol, con el nombre de su chasis. */
export const CHASIS_DE = {
  shooter: 'raso', freezer: 'cryo', mortar: 'mortero', scout: 'zumbador', roller: 'rodillo',
  mender: 'remachadora',
}
/** Hay dibujo para los niveles 1, 2 y del 3 en adelante. */
const nombreDe = (chasis, nivel) => `${chasis}-${Math.max(1, Math.min(3, nivel || 1))}`

/** El icono: el autómata sobre una chapa redonda que llena un cuadrado de `lado`. */
export function drawIcono(ctx, lado, chasis, nivel = 1) {
  ctx.beginPath()
  ctx.arc(lado / 2, lado / 2, lado * 0.48, 0, Math.PI * 2)
  ctx.fillStyle = '#6D5140'
  ctx.fill()
  ctx.strokeStyle = '#1A1210'
  ctx.lineWidth = Math.max(1, lado * 0.03)
  ctx.stroke()
  piezaEncajada(ctx, nombreDe(chasis, nivel), lado / 2, lado / 2, lado * 0.84)
}

const PICTOGRAM = {
  shooter(ctx, r) {
    // Diana: anillo, cuatro muescas y el punto del centro.
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2)
    ctx.stroke()
    ;[[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
      ctx.beginPath()
      ctx.moveTo(dx * r * 0.66, dy * r * 0.66)
      ctx.lineTo(dx * r, dy * r)
      ctx.stroke()
    })
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.13, 0, Math.PI * 2)
    ctx.fillStyle = ctx.strokeStyle
    ctx.fill()
  },
  freezer(ctx, r) {
    // Copo: tres aspas con la punta bifurcada, que es lo que lo separa de un simple asterisco.
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI / 3
      const [cxx, cyy] = [Math.cos(a), Math.sin(a)]
      ctx.beginPath()
      ctx.moveTo(-cxx * r * 0.9, -cyy * r * 0.9)
      ctx.lineTo(cxx * r * 0.9, cyy * r * 0.9)
      ctx.stroke()
      ;[-1, 1].forEach((end) => {
        const tipX = cxx * r * 0.9 * end
        const tipY = cyy * r * 0.9 * end
        ;[-0.7, 0.7].forEach((turn) => {
          ctx.beginPath()
          ctx.moveTo(tipX, tipY)
          ctx.lineTo(
            tipX - end * (cxx * Math.cos(turn) - cyy * Math.sin(turn)) * r * 0.34,
            tipY - end * (cxx * Math.sin(turn) + cyy * Math.cos(turn)) * r * 0.34,
          )
          ctx.stroke()
        })
      })
    }
  },
  mortar(ctx, r) {
    ctx.beginPath()
    ctx.moveTo(-r * 0.85, r * 0.6)
    ctx.quadraticCurveTo(-r * 0.1, -r * 1.15, r * 0.6, r * 0.1)
    ctx.stroke()
    // El estallido donde cae.
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 4 + 0.4
      ctx.beginPath()
      ctx.moveTo(r * 0.6 - Math.cos(a) * r * 0.42, r * 0.35 - Math.sin(a) * r * 0.42)
      ctx.lineTo(r * 0.6 + Math.cos(a) * r * 0.42, r * 0.35 + Math.sin(a) * r * 0.42)
      ctx.stroke()
    }
  },
  scout(ctx, r) {
    ctx.beginPath()
    ctx.arc(-r * 0.55, 0, r * 0.14, 0, Math.PI * 2)
    ctx.stroke()
    ;[0.45, 0.8, 1.15].forEach((k) => {
      ctx.beginPath()
      ctx.arc(-r * 0.55, 0, r * k, -0.85, 0.85)
      ctx.stroke()
    })
  },
  roller(ctx, r) {
    // La barra central: lo que está aplastando.
    ctx.beginPath()
    ctx.moveTo(0, -r * 0.65)
    ctx.lineTo(0, r * 0.65)
    ctx.stroke()
    ;[-1, 1].forEach((side) => {
      ctx.beginPath()
      ctx.moveTo(side * r * 0.95, 0)
      ctx.lineTo(side * r * 0.28, 0)
      ctx.moveTo(side * r * 0.28, 0)
      ctx.lineTo(side * r * 0.62, -r * 0.32)
      ctx.moveTo(side * r * 0.28, 0)
      ctx.lineTo(side * r * 0.62, r * 0.32)
      ctx.stroke()
    })
  },
  mender(ctx, r) {
    // La barra del marcador, abajo.
    ctx.beginPath()
    ctx.moveTo(-r * 0.8, r * 0.72)
    ctx.lineTo(r * 0.8, r * 0.72)
    ctx.stroke()
    // Y la flecha que la empuja hacia arriba.
    ctx.beginPath()
    ctx.moveTo(0, r * 0.45)
    ctx.lineTo(0, -r * 0.8)
    ctx.moveTo(0, -r * 0.8)
    ctx.lineTo(-r * 0.45, -r * 0.3)
    ctx.moveTo(0, -r * 0.8)
    ctx.lineTo(r * 0.45, -r * 0.3)
    ctx.stroke()
  },
}

/**
 * La chapa que dice qué hace la máquina de este taller.
 *
 * Va **encima del edificio**, en el mapa. El motivo es que el número que el panel enseña — daño
 * por ronda — no contesta la pregunta que el jugador se hace mirando su ciudad, que es *cuál de
 * estos congela*. Una cifra de daño no distingue a una Nevera de un Zumbador: los dos pegan cero
 * y hacen cosas opuestas.
 *
 * Misma chapa para los seis y solo cambia el gesto de dentro: el marco constante es lo que hace
 * que el ojo aprenda a mirar ahí, y a partir de ahí solo tiene que leer el interior.
 *
 * El pictograma va en cian, que es el color de lo humano y emisivo. No compite con el ámbar de
 * los avisos ni con el naranja de los bichos, y así una ciudad llena de chapas no se lee como una
 * ciudad llena de alarmas.
 */
export function drawRoleBadge(ctx, cx, cy, radius, role) {
  const draw = PICTOGRAM[role]
  if (!draw) return

  ctx.save()
  // Sombra corta, para que la chapa flote sobre el edificio y no parezca pintada en el tejado.
  ctx.fillStyle = 'rgba(20,14,11,.35)'
  ctx.beginPath()
  ctx.arc(cx + radius * 0.12, cy + radius * 0.16, radius, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = 'rgba(24,32,40,.94)'
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(127,216,247,.55)'
  ctx.lineWidth = Math.max(1, radius * 0.11)
  ctx.stroke()

  ctx.translate(cx, cy)
  ctx.strokeStyle = OPTIC
  ctx.lineWidth = Math.max(1.2, radius * 0.15)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  draw(ctx, radius * 0.6)
  ctx.restore()
}

/* ══════════════════════════════ el depósito ══════════════════════════════ */

/**
 * Una máquina medio enterrada en el suelo libre: el depósito de un chasis.
 *
 * ### Qué tiene que conseguir
 *
 * Que el jugador **intuya** que ahí hay algo sin que se le diga. Ni un cartel, ni un icono, ni un
 * texto: una silueta que asoma de la arena a media pantalla de distancia y que hace que quiera ir
 * a ver. Es el único objeto del mapa cuyo trabajo es *dar curiosidad*, y por eso está resuelto al
 * revés que todo lo demás — todo lo demás se dibuja para leerse claro y esto se dibuja para
 * leerse a medias.
 *
 * ### Cómo
 *
 * Tres cosas, y las tres importan:
 *
 * 1. **Recortada por una línea de arena.** La máquina se dibuja entera y se tapa la mitad de
 *    abajo con una duna, así que lo que sobresale es un fragmento reconocible y no una silueta
 *    completa medio transparente — que se leería como un fantasma de interfaz y no como un objeto
 *    enterrado.
 * 2. **Sin su color de facción.** Va desaturada y con el polvo del planeta encima: lleva años
 *    ahí. Una máquina en azul de colonia se leería como *tuya*, y no lo es todavía.
 * 3. **Con la óptica encendida.** Un único punto cian que respira. Es lo que separa «hay chatarra
 *    aquí» de «hay algo que todavía funciona», y es la mitad de la razón para acercarse.
 *
 * ### Por qué recibe el pincel en vez de elegirlo
 *
 * Porque lo enterrado dejó de ser solo máquinas: hay cuatro grúas y tres vigías
 * repartidas por el mapa, y son edificios. El tratamiento —la duna, el recorte, el polvo, la
 * óptica— es lo que dice «esto está enterrado» y no puede duplicarse por cada familia de dibujos;
 * pero `render/buildings.js` ya importa de aquí, así que no se puede importar de allí sin cerrar un
 * ciclo. La salida es que quien llama traiga el pincel: `chassisPainter` o `buildingPainter`.
 */
/**
 * El pincel de un chasis enterrado: la misma máquina, sin su color. Ver `drawCache`.
 */
export function chassisPainter(role) {
  const chasis = CHASIS_DE[role]
  if (!chasis) return null
  return (ctx, cx, base, size) => pintaPieza(ctx, `${chasis}-1`, cx, base, size * 0.78, true)
}

export function drawCache(ctx, x, y, tile, painter, clock = 0) {
  const cx = x * tile + tile / 2
  const base = y * tile + tile * 0.66
  const s = tile * 0.3
  if (!painter) return

  // El montículo de arena removida donde está clavada, primero: es lo que la asienta en el suelo.
  ctx.save()
  contactShadow(ctx, cx, base + tile * 0.04, s * 1.5, s * 0.42)
  ctx.fillStyle = '#B08B60'
  ctx.beginPath()
  ctx.ellipse(cx, base + tile * 0.02, s * 1.45, s * 0.42, 0, 0, Math.PI * 2)
  ctx.fill()

  // La máquina, recortada por la línea de arena. El recorte va desde el cielo hasta un poco por
  // encima de la duna, así que lo que sobresale es un fragmento y no el chasis entero.
  const line = base - tile * 0.07
  ctx.save()
  ctx.beginPath()
  ctx.rect(cx - tile, line - tile * 1.2, tile * 2, tile * 1.2)
  ctx.clip()
  painter(ctx, cx, base, s)

  // **El polvo, por encima y dentro del recorte.** Cambiar la paleta del chasis no bastaba: los
  // detalles que un chasis pinta con color fijo — la boquilla de la nevera, la escarcha, la franja
  // del rodillo — se quedaban recién salidos de fábrica y la máquina se leía como aparcada ahí,
  // no como enterrada desde hace años. Un lavado de arena sobre todo lo dibujado lo arregla de
  // una vez y sin tocar los seis dibujos.
  ctx.globalAlpha = 0.5
  ctx.fillStyle = '#C08A5C'
  ctx.fillRect(cx - tile, line - tile * 1.2, tile * 2, tile * 1.2)
  ctx.globalAlpha = 1
  ctx.restore()

  // El labio de la duna, por encima del recorte: sin él, el corte se ve como un corte.
  ctx.fillStyle = '#C69A6C'
  ctx.beginPath()
  ctx.ellipse(cx, line + tile * 0.02, s * 1.5, s * 0.4, 0, Math.PI, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 0.45
  ctx.fillStyle = '#E7C296'
  ctx.beginPath()
  ctx.ellipse(cx - s * 0.2, line, s * 0.95, s * 0.17, 0, Math.PI, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1

  // Y la óptica, **después del polvo**: es el único punto que no se lava, porque es lo único que
  // hay que ver. Late despacio — una luz fija se lee como un adorno y una que respira, como algo
  // encendido — y es la mitad de la razón para acercarse a mirar.
  const pulse = 0.55 + 0.45 * Math.sin(clock * 1.7 + x * 1.3 + y * 0.7)
  ctx.globalAlpha = 0.25 + pulse * 0.4
  ctx.fillStyle = OPTIC
  ctx.beginPath()
  ctx.arc(cx, base - s * 0.75, s * 0.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.fillStyle = OPTIC
  ctx.beginPath()
  ctx.arc(cx, base - s * 0.75, s * 0.13, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/**
 * La silueta de un chasis que está en la niebla: el mismo pincel que `drawCache`, apagado y sin
 * nada de la celda (ni duna, ni sombra, ni óptica).
 */
export function drawFarCache(ctx, x, y, tile, late = null) {
  // Solo se intuye que hay algo: un resplandor, el mismo para todas las máquinas. `late` (de 0 a 1)
  // lo enciende: es de la zona del nido elegido.
  const cx = x * tile + tile / 2
  const cy = y * tile + tile / 2
  const r = tile * (late === null ? 0.8 : 0.85 + late * 0.15)
  const d = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
  if (late === null) {
    d.addColorStop(0, 'rgba(255,196,120,0.4)')
    d.addColorStop(1, 'rgba(255,150,70,0)')
  } else {
    d.addColorStop(0, 'rgba(255,224,140,1)')
    d.addColorStop(0.4, `rgba(255,186,60,${0.7 + late * 0.25})`)
    d.addColorStop(1, 'rgba(255,150,40,0)')
  }
  ctx.save()
  ctx.fillStyle = d
  ctx.fillRect(cx - tile, cy - tile, tile * 2, tile * 2)
  ctx.restore()
}
