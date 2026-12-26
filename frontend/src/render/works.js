/**
 * Los nueve edificios que no producen: los tres de logística y los seis de conquista.
 *
 * Mismas cuatro reglas que `buildings.js` — un solo sol a 315°, silueta con tinta gruesa y detalle
 * con tinta fina, tres valores por material, y **silueta inconfundible**. La cuarta es la que manda
 * aquí: son ocho piezas nuevas en un mapa que ya tenía seis, y a 48 píxeles el color no distingue
 * nada. Así que cada una se define por su contorno, y los ocho contornos son distintos a propósito:
 *
 * | edificio    | la silueta |
 * | ---         | ---        |
 * | grúa        | torre con brazo horizontal y gancho — la única forma en L del mapa |
 * | almacén     | nave larga y baja con bóveda de cañón |
 * | depuradora  | tanque circular ancho con puente giratorio |
 * | arsenal     | cobertizo con estanterías de proyectiles a la vista |
 * | búnker      | cúpula rasa con una tronera horizontal |
 * | vigía       | mástil delgado con cabina y plato arriba |
 * | silo cargas | cilindro medio enterrado con franjas de peligro |
 * | batería     | un cañón: tubo largo levantado sobre plataforma giratoria |
 * | cochera     | una losa horizontal flotando sobre patas, con algo aparcado debajo |
 * | recolector  | un embudo sobre un tambor, con conductos que llegan de tres lados |
 *
 * Las tres siluetas *altas* — grúa, vigía, batería — son las que hay que poder separar de un
 * vistazo, porque las tres son verticales. Se separan por lo que hacen arriba: la grúa se extiende
 * en horizontal, la vigía termina en cabina, y la batería apunta al cielo en diagonal.
 */

import { P } from './palette'
import { bolt, contactShadow, ink, plate, poly, roundRect } from './shapes'

// El acero frío de la maquinaria de obra, más apagado que el de los autómatas: esto no es una
// máquina de guerra andante, es infraestructura.
const STEEL = '#6E6A64'
const STEEL_HI = '#9C978E'
const DARK = '#40403C'
// El ocre de peligro. Es **pintura, no luz**, igual que la franja del rodillo: es lo que delata
// que una cosa es obra civil y no un vehículo militar.
const HAZARD = '#B8862F'
const HAZARD_HI = '#D9A94A'
const CONCRETE = '#8C8579'
const CONCRETE_HI = '#B3AC9C'

/** Una celosía de dos travesaños dentro de un tramo, para torres y brazos. */
function truss(ctx, x, y, w, h, colour, width) {
  ctx.strokeStyle = colour
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x, y + h)
  ctx.lineTo(x + w, y)
  ctx.moveTo(x + w, y + h)
  ctx.lineTo(x, y)
  ctx.stroke()
}

/** Franjas de peligro en diagonal dentro de un rectángulo. */
function stripes(ctx, x, y, w, h, step) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.strokeStyle = HAZARD
  ctx.lineWidth = step * 0.55
  ctx.beginPath()
  for (let s = -h; s < w + h; s += step) {
    ctx.moveTo(x + s, y + h)
    ctx.lineTo(x + s + h, y)
  }
  ctx.stroke()
  ctx.restore()
}

/* ──────────────────────────── el recolector ──────────────────────────── */

/**
 * Un embudo sobre un tambor, con conductos que llegan de tres lados.
 *
 * ### La silueta que quedaba libre
 *
 * Diez edificios y ninguna forma **radial**. Las tres torres se distinguen por lo que hacen arriba,
 * las tres bajas por su techo, y todas son piezas que miran hacia un lado o hacia el cielo. Ésta es
 * la única que dice «aquí converge todo», que es exactamente lo que hace: los conductos entran por
 * la izquierda, por la derecha y por detrás, a tres alturas distintas para que se lean como tres y
 * no como un cinturón.
 *
 * ### Y el latón, que es el único del mapa
 *
 * El embudo va en latón — el mismo ocre de las monedas — porque es lo que dice de qué va esto sin
 * un icono. No es luz y no late: es metal amarillo sucio. Lo demás es el mismo acero de obra que
 * todo este módulo, para que siga leyéndose como infraestructura y no como un adorno.
 */
function recolector(ctx, cx, base, u, g) {
  const h = 40 * u * g
  contactShadow(ctx, cx, base + 3 * u, 33 * u, 11 * u)

  // Los tres conductos, primero: van *detrás* del tambor, así que se dibujan antes y lo que
  // sobresale por los lados es lo único que se ve.
  const duct = (from, to, y, w) => {
    plate(ctx, Math.min(from, to), base - y, Math.abs(to - from), w, w * 0.4,
      DARK, STEEL, Math.max(1.4, 2 * u))
  }
  duct(cx - 40 * u, cx - 8 * u, 26 * u, 8 * u)
  duct(cx + 8 * u, cx + 40 * u, 20 * u, 7 * u)
  duct(cx - 6 * u, cx + 30 * u, 33 * u, 6 * u)
  // Bocas: un reborde en la punta de cada conducto, que es lo que las separa de un tubo cortado.
  ;[[-40, 26, 8], [40, 20, 7], [30, 33, 6]].forEach(([dx, y, w]) => {
    plate(ctx, cx + dx * u - 3 * u, base - y * u - 1.5 * u, 6 * u, w + 3 * u, 1.2 * u,
      STEEL, STEEL_HI, Math.max(1.2, 1.7 * u))
  })

  // El tambor: cilindro ancho y bajo, con su zuncho.
  plate(ctx, cx - 20 * u, base - h, 40 * u, h, 3 * u, CONCRETE, CONCRETE_HI,
    Math.max(1.8, 2.6 * u))
  ctx.strokeStyle = 'rgba(28,20,16,.4)'
  ctx.lineWidth = Math.max(1.2, 1.8 * u)
  ctx.beginPath()
  ctx.moveTo(cx - 20 * u, base - h * 0.45)
  ctx.lineTo(cx + 20 * u, base - h * 0.45)
  ctx.stroke()

  // El embudo, en latón: trapecio invertido con su labio.
  const lip = base - h - 20 * u
  poly(ctx, [
    [cx - 21 * u, lip],
    [cx + 21 * u, lip],
    [cx + 9 * u, base - h],
    [cx - 9 * u, base - h],
  ])
  ctx.fillStyle = HAZARD
  ctx.fill()
  ink(ctx, Math.max(1.8, 2.6 * u))
  // La cara iluminada del embudo, que es lo que le da volumen con un solo sol a 315°.
  poly(ctx, [
    [cx - 21 * u, lip],
    [cx - 4 * u, lip],
    [cx - 2 * u, base - h],
    [cx - 9 * u, base - h],
  ])
  ctx.fillStyle = HAZARD_HI
  ctx.fill()
  plate(ctx, cx - 23 * u, lip - 4 * u, 46 * u, 5 * u, 1.5 * u, DARK, STEEL,
    Math.max(1.5, 2.2 * u))

  // Y la compuerta de abajo, por donde sale: pequeña, con dos remaches.
  plate(ctx, cx - 7 * u, base - 11 * u, 14 * u, 10 * u, 1.5 * u, DARK, STEEL,
    Math.max(1.5, 2.2 * u))
  bolt(ctx, cx - 14 * u, base - 6 * u, Math.max(1, 1.4 * u))
  bolt(ctx, cx + 14 * u, base - 6 * u, Math.max(1, 1.4 * u))
}


/* ─────────────────────────────── la grúa ─────────────────────────────── */

/**
 * Torre de celosía con brazo horizontal, contrapeso y gancho colgando.
 *
 * Es el único perfil en L del mapa, y eso es deliberado: la grúa **es** el reloj de la colonia —
 * cada una es una cuadrilla más — así que tiene que reconocerse de lejos para poder contarlas de
 * un vistazo sin abrir ningún panel.
 */
function grua(ctx, cx, base, u, g) {
  const h = 74 * u * g
  const arm = 46 * u * g
  contactShadow(ctx, cx, base + 3 * u, 34 * u, 11 * u)

  // Base lastrada.
  plate(ctx, cx - 19 * u, base - 12 * u, 38 * u, 13 * u, 2 * u, DARK, STEEL,
    Math.max(1.7, 2.5 * u))

  // Mástil: tres tramos de celosía entre dos largueros.
  //
  // Ancho de verdad. La primera versión medía once unidades — siete píxeles con la celda a tamaño
  // normal — y una torre de siete píxeles no es una torre, es un alambre: se perdía contra el
  // muro. La regla que salió de aquí sirve para las tres siluetas altas: **lo alto tiene que ser
  // ancho**, o a tamaño de juego desaparece.
  const mw = 17 * u
  plate(ctx, cx - mw / 2, base - h, mw, h - 8 * u, 1.5 * u, STEEL, STEEL_HI,
    Math.max(1.6, 2.4 * u))
  for (let i = 0; i < 3; i++) {
    truss(ctx, cx - mw / 2 + 2 * u, base - h + (h * 0.28) * i + 4 * u,
      mw - 4 * u, h * 0.26, 'rgba(28,20,16,.5)', Math.max(1.2, 1.8 * u))
  }

  // Brazo y contrapeso, a alturas distintas para que la L se lea limpia.
  const top = base - h
  plate(ctx, cx - 5 * u, top - 4 * u, arm, 11 * u, 1.5 * u, STEEL, STEEL_HI,
    Math.max(1.8, 2.6 * u))
  plate(ctx, cx - 23 * u, top - 6 * u, 19 * u, 15 * u, 2 * u, DARK, STEEL,
    Math.max(1.6, 2.3 * u))
  // Tirantes: la diagonal que hace que el brazo no parezca pegado con cola.
  ctx.strokeStyle = 'rgba(28,20,16,.55)'
  ctx.lineWidth = Math.max(1, 1.4 * u)
  ctx.beginPath()
  ctx.moveTo(cx, top - 10 * u)
  ctx.lineTo(cx + arm * 0.85, top - 1 * u)
  ctx.moveTo(cx, top - 10 * u)
  ctx.lineTo(cx - 16 * u, top - 1 * u)
  ctx.stroke()
  // El palo corto del que salen los tirantes.
  plate(ctx, cx - 2 * u, top - 12 * u, 4 * u, 10 * u, 1 * u, STEEL, STEEL_HI,
    Math.max(1.2, 1.6 * u))

  // Cable y gancho, y con ellos la carga: un palé colgando dice que la grúa **trabaja**.
  const hookX = cx + arm * 0.7
  ctx.strokeStyle = P.ink
  ctx.lineWidth = Math.max(1, 1.3 * u)
  ctx.beginPath()
  ctx.moveTo(hookX, top + 5 * u)
  ctx.lineTo(hookX, top + 26 * u)
  ctx.stroke()
  plate(ctx, hookX - 8 * u, top + 26 * u, 16 * u, 7 * u, 1.5 * u, P.wood, P.woodHi,
    Math.max(1.2, 1.8 * u))

  // Lámpara de obra en lo alto, el único punto encendido.
  ctx.fillStyle = HAZARD_HI
  ctx.beginPath()
  ctx.arc(cx + 2 * u, top - 13 * u, 2.4 * u, 0, Math.PI * 2)
  ctx.fill()
}

/* ─────────────────────────────── el almacén ─────────────────────────────── */

/** Nave larga con bóveda de cañón, portón corredero y cajas apiladas fuera. */
function almacen(ctx, cx, base, u, g) {
  const w = 62 * u * g
  const h = 30 * u * g
  contactShadow(ctx, cx, base + 3 * u, w * 0.62, 12 * u)

  // La bóveda: un semicilindro. Se dibuja como arco cerrado para que el contorno sea la forma.
  ctx.beginPath()
  ctx.moveTo(cx - w / 2, base)
  ctx.lineTo(cx - w / 2, base - h * 0.45)
  ctx.quadraticCurveTo(cx - w / 2, base - h * 1.35, cx, base - h * 1.35)
  ctx.quadraticCurveTo(cx + w / 2, base - h * 1.35, cx + w / 2, base - h * 0.45)
  ctx.lineTo(cx + w / 2, base)
  ctx.closePath()
  ctx.fillStyle = P.metal
  ctx.fill()
  // Nervios de la bóveda: cuatro arcos claros, que es lo que dice «chapa curva».
  ctx.save()
  ctx.clip()
  ctx.strokeStyle = 'rgba(255,236,208,.22)'
  ctx.lineWidth = Math.max(1, 1.6 * u)
  for (let i = 1; i < 5; i++) {
    const x = cx - w / 2 + (w / 5) * i
    ctx.beginPath()
    ctx.moveTo(x, base)
    ctx.lineTo(x, base - h * 1.3)
    ctx.stroke()
  }
  // Sombra en el faldón derecho.
  ctx.fillStyle = 'rgba(28,20,16,.22)'
  ctx.fillRect(cx + w * 0.16, base - h * 1.4, w * 0.34, h * 1.5)
  ctx.restore()
  ctx.beginPath()
  ctx.moveTo(cx - w / 2, base)
  ctx.lineTo(cx - w / 2, base - h * 0.45)
  ctx.quadraticCurveTo(cx - w / 2, base - h * 1.35, cx, base - h * 1.35)
  ctx.quadraticCurveTo(cx + w / 2, base - h * 1.35, cx + w / 2, base - h * 0.45)
  ctx.lineTo(cx + w / 2, base)
  ctx.closePath()
  ink(ctx, Math.max(2, 3 * u))

  // Portón corredero, con su guía y sus franjas.
  const dw = 24 * u * g
  plate(ctx, cx - dw / 2, base - h * 0.86, dw, h * 0.86, 1.5 * u, DARK, STEEL,
    Math.max(1.5, 2.2 * u))
  stripes(ctx, cx - dw / 2 + 2 * u, base - h * 0.3, dw - 4 * u, 6 * u, 6 * u)
  ctx.strokeStyle = 'rgba(28,20,16,.5)'
  ctx.lineWidth = Math.max(1, 1.4 * u)
  ctx.beginPath()
  ctx.moveTo(cx - dw * 0.62, base - h * 0.9)
  ctx.lineTo(cx + dw * 0.62, base - h * 0.9)
  ctx.stroke()

  // Cajas apiladas fuera: es un almacén, así que rebosa.
  plate(ctx, cx + w * 0.4, base - 14 * u, 14 * u, 14 * u, 1.5 * u, P.wood, P.woodHi,
    Math.max(1.3, 1.9 * u))
  plate(ctx, cx + w * 0.44, base - 26 * u, 11 * u, 12 * u, 1.5 * u, P.wood, P.woodHi,
    Math.max(1.2, 1.7 * u))
  plate(ctx, cx - w * 0.5, base - 12 * u, 12 * u, 12 * u, 1.5 * u, P.wood, P.woodHi,
    Math.max(1.3, 1.9 * u))
}

/* ─────────────────────────────── la depuradora ─────────────────────────────── */

/**
 * Tanque de decantación: un cilindro ancho y bajo con un puente giratorio encima.
 *
 * La silueta es un **óvalo**, y no hay otro óvalo horizontal en el mapa. Lo que la hace legible a
 * tamaño pequeño es el puente: una barra que cruza el círculo por el diámetro.
 */
function depuradora(ctx, cx, base, u, g) {
  const r = 34 * u * g
  const wall = 13 * u * g
  contactShadow(ctx, cx, base + 3 * u, r * 1.05, r * 0.34)

  // Cuerpo: la pared del tanque, como un cilindro visto en perspectiva.
  ctx.beginPath()
  ctx.moveTo(cx - r, base - wall)
  ctx.lineTo(cx - r, base - wall + wall)
  ctx.ellipse(cx, base, r, r * 0.3, 0, Math.PI, 0, true)
  ctx.lineTo(cx + r, base - wall)
  ctx.closePath()
  ctx.fillStyle = CONCRETE
  ctx.fill()
  ink(ctx, Math.max(2, 2.8 * u))

  // La lámina de agua: el único azul del edificio, y lo que dice para qué sirve.
  ctx.beginPath()
  ctx.ellipse(cx, base - wall, r, r * 0.3, 0, 0, Math.PI * 2)
  ctx.fillStyle = P.water
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,236,208,.3)'
  ctx.lineWidth = Math.max(1, 1.4 * u)
  ctx.beginPath()
  ctx.ellipse(cx, base - wall, r * 0.62, r * 0.18, 0, Math.PI * 0.9, Math.PI * 1.9)
  ctx.stroke()
  ctx.beginPath()
  ctx.ellipse(cx, base - wall, r, r * 0.3, 0, 0, Math.PI * 2)
  ink(ctx, Math.max(1.6, 2.4 * u))

  // El puente giratorio, con su torreta central.
  plate(ctx, cx - r * 0.98, base - wall - 4 * u, r * 1.96, 5 * u, 1.5 * u, STEEL, STEEL_HI,
    Math.max(1.4, 2 * u))
  plate(ctx, cx - 6 * u, base - wall - 16 * u, 12 * u, 14 * u, 2 * u, STEEL, STEEL_HI,
    Math.max(1.4, 2 * u))
  bolt(ctx, cx, base - wall - 11 * u, 1.6 * u)

  // Tubería de entrada, que es lo que la conecta con la manzana.
  plate(ctx, cx - r - 12 * u, base - wall - 2 * u, 14 * u, 6 * u, 2 * u, DARK, STEEL,
    Math.max(1.3, 1.8 * u))
}

/* ─────────────────────────────── el arsenal ─────────────────────────────── */

/** Cobertizo abierto con estanterías de proyectiles, polipasto y cajas de munición. */
function arsenal(ctx, cx, base, u, g) {
  const w = 54 * u * g
  const h = 38 * u * g
  contactShadow(ctx, cx, base + 3 * u, w * 0.6, 12 * u)

  // Losa y pilares: el cobertizo está abierto por delante, y eso es lo que deja ver la carga.
  plate(ctx, cx - w / 2, base - 5 * u, w, 6 * u, 1.5 * u, CONCRETE, CONCRETE_HI,
    Math.max(1.5, 2.2 * u))
  plate(ctx, cx - w / 2, base - h, 6 * u, h - 4 * u, 1.5 * u, STEEL, STEEL_HI,
    Math.max(1.5, 2.1 * u))
  plate(ctx, cx + w / 2 - 6 * u, base - h, 6 * u, h - 4 * u, 1.5 * u, STEEL, STEEL_HI,
    Math.max(1.5, 2.1 * u))

  // Cubierta a un agua, con su alero.
  poly(ctx, [
    [cx - w / 2 - 4 * u, base - h],
    [cx + w / 2 + 4 * u, base - h * 1.16],
    [cx + w / 2 + 4 * u, base - h * 1.04],
    [cx - w / 2 - 4 * u, base - h * 0.88],
  ])
  ctx.fillStyle = P.metal
  ctx.fill()
  ink(ctx, Math.max(1.8, 2.6 * u))

  // Las estanterías: dos baldas con proyectiles de punta clara. Es lo que dice «munición».
  for (let row = 0; row < 2; row++) {
    const y = base - 12 * u - row * 13 * u * g
    plate(ctx, cx - w * 0.38, y, w * 0.76, 3 * u, 1 * u, DARK, STEEL, Math.max(1, 1.4 * u))
    for (let i = 0; i < 5; i++) {
      const sx = cx - w * 0.32 + i * (w * 0.16)
      ctx.beginPath()
      ctx.moveTo(sx, y)
      ctx.lineTo(sx, y - 8 * u)
      ctx.quadraticCurveTo(sx + 2.4 * u, y - 12 * u, sx + 4.8 * u, y - 8 * u)
      ctx.lineTo(sx + 4.8 * u, y)
      ctx.closePath()
      ctx.fillStyle = row === 0 ? HAZARD : '#8A7A5E'
      ctx.fill()
      ink(ctx, Math.max(0.9, 1.2 * u))
    }
  }

  // Polipasto en el alero: la pieza que dice que aquí se carga y se descarga.
  ctx.strokeStyle = P.ink
  ctx.lineWidth = Math.max(1, 1.3 * u)
  ctx.beginPath()
  ctx.moveTo(cx + w * 0.3, base - h * 1.02)
  ctx.lineTo(cx + w * 0.3, base - h * 0.72)
  ctx.stroke()
  plate(ctx, cx + w * 0.24, base - h * 0.72, 9 * u, 7 * u, 1.5 * u, HAZARD, HAZARD_HI,
    Math.max(1.2, 1.7 * u))
}

/* ─────────────────────────────── el búnker ─────────────────────────────── */

/**
 * Cúpula rasa de hormigón con una tronera horizontal y sacos terreros.
 *
 * La única silueta **baja y ancha con la parte de arriba plana curvada** del mapa. La tronera es
 * lo que la separa del almacén a tamaño pequeño: una ranura oscura horizontal, muy cerca del suelo.
 */
function bunker(ctx, cx, base, u, g) {
  const w = 56 * u * g
  const h = 24 * u * g
  contactShadow(ctx, cx, base + 3 * u, w * 0.6, 11 * u)

  // Sacos terreros al pie, primero para que la cúpula los tape por detrás.
  for (let i = 0; i < 5; i++) {
    const sx = cx - w * 0.5 + i * (w * 0.25)
    ctx.beginPath()
    ctx.ellipse(sx, base - 3 * u, 8 * u, 4.5 * u, 0, 0, Math.PI * 2)
    ctx.fillStyle = i % 2 ? '#A08A68' : '#8E7A5E'
    ctx.fill()
    ink(ctx, Math.max(1, 1.4 * u))
  }

  // La cúpula: un rectángulo con la tapa redondeada, aplastado.
  ctx.beginPath()
  ctx.moveTo(cx - w / 2, base - 2 * u)
  ctx.lineTo(cx - w / 2, base - h * 0.6)
  ctx.quadraticCurveTo(cx - w / 2, base - h, cx - w * 0.3, base - h)
  ctx.lineTo(cx + w * 0.3, base - h)
  ctx.quadraticCurveTo(cx + w / 2, base - h, cx + w / 2, base - h * 0.6)
  ctx.lineTo(cx + w / 2, base - 2 * u)
  ctx.closePath()
  ctx.fillStyle = CONCRETE
  ctx.fill()
  ctx.save()
  ctx.clip()
  ctx.fillStyle = 'rgba(255,236,208,.2)'
  ctx.fillRect(cx - w / 2, base - h, w * 0.42, h)
  ctx.fillStyle = 'rgba(28,20,16,.2)'
  ctx.fillRect(cx + w * 0.18, base - h, w * 0.4, h)
  ctx.restore()
  ctx.beginPath()
  ctx.moveTo(cx - w / 2, base - 2 * u)
  ctx.lineTo(cx - w / 2, base - h * 0.6)
  ctx.quadraticCurveTo(cx - w / 2, base - h, cx - w * 0.3, base - h)
  ctx.lineTo(cx + w * 0.3, base - h)
  ctx.quadraticCurveTo(cx + w / 2, base - h, cx + w / 2, base - h * 0.6)
  ctx.lineTo(cx + w / 2, base - 2 * u)
  ctx.closePath()
  ink(ctx, Math.max(2, 3 * u))

  // La tronera, con su dintel. Oscura de verdad: es un hueco, no un panel.
  roundRect(ctx, cx - w * 0.34, base - h * 0.62, w * 0.68, 6.5 * u, 1.5 * u)
  ctx.fillStyle = '#16110E'
  ctx.fill()
  plate(ctx, cx - w * 0.37, base - h * 0.72, w * 0.74, 4 * u, 1 * u, DARK, STEEL,
    Math.max(1.2, 1.7 * u))

  // Antena corta: dice que dentro hay un puesto de mando y no un depósito.
  ctx.strokeStyle = P.ink
  ctx.lineWidth = Math.max(1.2, 1.7 * u)
  ctx.beginPath()
  ctx.moveTo(cx + w * 0.28, base - h)
  ctx.lineTo(cx + w * 0.34, base - h - 16 * u)
  ctx.stroke()
  ctx.fillStyle = P.mineHi
  ctx.beginPath()
  ctx.arc(cx + w * 0.34, base - h - 17 * u, 2.2 * u, 0, Math.PI * 2)
  ctx.fill()
}

/* ─────────────────────────────── la torre de vigía ─────────────────────────────── */

/** Mástil de celosía con cabina acristalada y plato de radar arriba. */
function vigia(ctx, cx, base, u, g) {
  const h = 80 * u * g
  contactShadow(ctx, cx, base + 3 * u, 26 * u, 9 * u)

  // Patas abiertas en A: es lo que la distingue de la grúa, que tiene base lastrada. Gruesas por
  // la misma razón que el mástil de la grúa — una torre delgada desaparece a tamaño de juego.
  const neck = base - h * 0.72
  const foot = 21 * u
  ctx.strokeStyle = STEEL
  ctx.lineWidth = Math.max(2.6, 4 * u)
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(cx - foot, base)
  ctx.lineTo(cx - 6 * u, neck)
  ctx.moveTo(cx + foot, base)
  ctx.lineTo(cx + 6 * u, neck)
  ctx.stroke()
  ctx.strokeStyle = P.ink
  ctx.lineWidth = Math.max(1, 1.3 * u)
  ctx.beginPath()
  ctx.moveTo(cx - foot, base)
  ctx.lineTo(cx - 6 * u, neck)
  ctx.moveTo(cx + foot, base)
  ctx.lineTo(cx + 6 * u, neck)
  ctx.stroke()
  // Travesaños y aspas: cuatro tramos, que es lo que la lee como celosía y no como horquilla.
  for (let i = 0; i < 4; i++) {
    const t = (i + 1) / 5
    const y = base - (base - neck) * t
    const spread = foot - (foot - 6 * u) * t
    const yNext = base - (base - neck) * ((i + 2) / 5)
    const spreadNext = foot - (foot - 6 * u) * ((i + 2) / 5)
    ctx.strokeStyle = 'rgba(28,20,16,.5)'
    ctx.lineWidth = Math.max(1.2, 1.7 * u)
    ctx.beginPath()
    ctx.moveTo(cx - spread, y)
    ctx.lineTo(cx + spread, y)
    ctx.moveTo(cx - spread, y)
    ctx.lineTo(cx + spreadNext, yNext)
    ctx.stroke()
  }

  // Cabina: la pieza que remata la torre, con su cinta de ventanas y su alero.
  const cy = neck
  plate(ctx, cx - 22 * u, cy - 26 * u, 44 * u, 26 * u, 3 * u, P.canvasMine, P.canvasMineHi,
    Math.max(2, 3 * u))
  plate(ctx, cx - 26 * u, cy - 30 * u, 52 * u, 6 * u, 2 * u, STEEL, STEEL_HI,
    Math.max(1.5, 2.2 * u))
  roundRect(ctx, cx - 17 * u, cy - 20 * u, 34 * u, 10 * u, 2 * u)
  ctx.fillStyle = '#2B3D4E'
  ctx.fill()
  ctx.fillStyle = 'rgba(200,232,246,.5)'
  ctx.fillRect(cx - 15 * u, cy - 18 * u, 12 * u, 6 * u)

  // El plato, inclinado. Es lo que dice «esto mira lejos».
  ctx.save()
  ctx.translate(cx + 6 * u, cy - 38 * u)
  ctx.rotate(-0.5)
  ctx.beginPath()
  ctx.ellipse(0, 0, 15 * u, 6 * u, 0, 0, Math.PI * 2)
  ctx.fillStyle = P.metalHi
  ctx.fill()
  ink(ctx, Math.max(1.2, 1.8 * u))
  ctx.strokeStyle = P.ink
  ctx.lineWidth = Math.max(1, 1.3 * u)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(0, 7 * u)
  ctx.stroke()
  ctx.restore()

  // Baliza roja arriba, latiendo no: fija. Es una torre, no una alarma.
  ctx.fillStyle = P.rivalHi
  ctx.beginPath()
  ctx.arc(cx - 16 * u, cy - 33 * u, 2.4 * u, 0, Math.PI * 2)
  ctx.fill()
}

/* ─────────────────────────────── el silo de cargas ─────────────────────────────── */

/** Cilindro medio enterrado con franjas de peligro, puerta blindada y terraplén. */
function cargas(ctx, cx, base, u, g) {
  const r = 24 * u * g
  const h = 34 * u * g
  contactShadow(ctx, cx, base + 3 * u, r * 1.5, 12 * u)

  // Terraplén: la tierra amontonada alrededor, que es lo que dice «medio enterrado».
  ctx.beginPath()
  ctx.moveTo(cx - r * 2, base + 2 * u)
  ctx.quadraticCurveTo(cx - r * 1.1, base - h * 0.42, cx, base - h * 0.44)
  ctx.quadraticCurveTo(cx + r * 1.1, base - h * 0.42, cx + r * 2, base + 2 * u)
  ctx.closePath()
  ctx.fillStyle = P.oxideLo
  ctx.fill()
  ink(ctx, Math.max(1.4, 2 * u))

  // El cilindro, asomando.
  ctx.beginPath()
  ctx.moveTo(cx - r, base - h * 0.4)
  ctx.lineTo(cx - r, base - h)
  ctx.ellipse(cx, base - h, r, r * 0.32, 0, Math.PI, 0)
  ctx.lineTo(cx + r, base - h * 0.4)
  ctx.closePath()
  ctx.fillStyle = P.metal
  ctx.fill()
  ctx.save()
  ctx.clip()
  ctx.fillStyle = 'rgba(28,20,16,.22)'
  ctx.fillRect(cx + r * 0.3, base - h * 1.1, r, h)
  stripes(ctx, cx - r, base - h * 0.72, r * 2, 9 * u, 8 * u)
  ctx.restore()
  ctx.beginPath()
  ctx.moveTo(cx - r, base - h * 0.4)
  ctx.lineTo(cx - r, base - h)
  ctx.ellipse(cx, base - h, r, r * 0.32, 0, Math.PI, 0)
  ctx.lineTo(cx + r, base - h * 0.4)
  ctx.closePath()
  ink(ctx, Math.max(2, 2.8 * u))

  // Tapa superior con sus pernos.
  ctx.beginPath()
  ctx.ellipse(cx, base - h, r, r * 0.32, 0, 0, Math.PI * 2)
  ctx.fillStyle = P.metalHi
  ctx.fill()
  ink(ctx, Math.max(1.4, 2 * u))
  bolt(ctx, cx - r * 0.5, base - h, 1.5 * u)
  bolt(ctx, cx + r * 0.5, base - h, 1.5 * u)

  // Puerta blindada al frente, con su volante.
  roundRect(ctx, cx - 9 * u, base - h * 0.38, 18 * u, h * 0.38, 2 * u)
  ctx.fillStyle = DARK
  ctx.fill()
  ink(ctx, Math.max(1.4, 2 * u))
  ctx.strokeStyle = STEEL_HI
  ctx.lineWidth = Math.max(1.1, 1.5 * u)
  ctx.beginPath()
  ctx.arc(cx, base - h * 0.2, 4 * u, 0, Math.PI * 2)
  ctx.stroke()
}

/* ─────────────────────────────── la batería de sitio ─────────────────────────────── */

/**
 * Un cañón: tubo largo levantado en diagonal sobre plataforma giratoria, con freno de boca.
 *
 * Es el edificio más importante de los ocho y tiene la silueta más agresiva del mapa a propósito:
 * es lo único de la colonia que **actúa a distancia** sobre una celda que no es tuya, y eso hay que
 * verlo desde lejos. Apunta arriba-derecha, fijo: hacia dónde dispara de verdad lo dice el mapa con
 * su línea de puntería, no el dibujo, porque el dibujo tendría que rotar y un cañón rotando se
 * lee como una torreta de asedio y no como una pieza de artillería instalada.
 */
function bateria(ctx, cx, base, u, g) {
  const barrel = 62 * u * g
  contactShadow(ctx, cx, base + 3 * u, 36 * u, 12 * u)

  // Plataforma giratoria: dos discos, el de abajo anclado con pernos.
  ctx.beginPath()
  ctx.ellipse(cx, base - 2 * u, 30 * u, 10 * u, 0, 0, Math.PI * 2)
  ctx.fillStyle = CONCRETE
  ctx.fill()
  ink(ctx, Math.max(1.6, 2.4 * u))
  for (let i = 0; i < 4; i++) {
    bolt(ctx, cx - 22 * u + i * 15 * u, base - 2 * u, 1.5 * u)
  }
  ctx.beginPath()
  ctx.ellipse(cx, base - 10 * u, 20 * u, 7 * u, 0, 0, Math.PI * 2)
  ctx.fillStyle = STEEL
  ctx.fill()
  ink(ctx, Math.max(1.4, 2 * u))

  // Mantelete: el bloque del que sale el tubo.
  plate(ctx, cx - 14 * u, base - 30 * u, 26 * u, 22 * u, 3 * u, DARK, STEEL,
    Math.max(1.8, 2.6 * u))
  stripes(ctx, cx - 12 * u, base - 16 * u, 22 * u, 5 * u, 6 * u)

  // El tubo, en diagonal. Cuerpo, y encima el freno de boca.
  ctx.save()
  ctx.translate(cx + 2 * u, base - 26 * u)
  ctx.rotate(-0.72)
  plate(ctx, 0, -5 * u, barrel, 10 * u, 2 * u, STEEL, STEEL_HI, Math.max(1.8, 2.6 * u))
  // Manguito de refuerzo en la raíz, y freno de boca en la punta.
  plate(ctx, 6 * u, -7 * u, 14 * u, 14 * u, 2 * u, DARK, STEEL, Math.max(1.4, 2 * u))
  plate(ctx, barrel - 12 * u, -8 * u, 12 * u, 16 * u, 2 * u, DARK, STEEL,
    Math.max(1.5, 2.1 * u))
  ctx.fillStyle = '#16110E'
  roundRect(ctx, barrel - 4 * u, -4 * u, 5 * u, 8 * u, 1.2 * u)
  ctx.fill()
  ctx.restore()

  // Recuperador: el cilindro corto paralelo al tubo, debajo. Es lo que hace que se lea como
  // artillería y no como un tubo pegado a una caja.
  ctx.save()
  ctx.translate(cx - 1 * u, base - 18 * u)
  ctx.rotate(-0.72)
  plate(ctx, 4 * u, -3 * u, 30 * u, 6 * u, 1.5 * u, DARK, STEEL, Math.max(1.2, 1.8 * u))
  ctx.restore()

  // Proyectiles listos al pie: la munición se paga por hora, y aquí se ve.
  for (let i = 0; i < 3; i++) {
    const sx = cx + 22 * u + i * 7 * u
    ctx.beginPath()
    ctx.moveTo(sx, base - 4 * u)
    ctx.lineTo(sx, base - 13 * u)
    ctx.quadraticCurveTo(sx + 2.6 * u, base - 18 * u, sx + 5.2 * u, base - 13 * u)
    ctx.lineTo(sx + 5.2 * u, base - 4 * u)
    ctx.closePath()
    ctx.fillStyle = HAZARD
    ctx.fill()
    ink(ctx, Math.max(0.9, 1.2 * u))
  }
}

/* ─────────────────────────────── la cochera ─────────────────────────────── */

/**
 * Una marquesina plana sobre cuatro postes, con una máquina aparcada debajo y su rampa.
 *
 * La silueta es **una losa horizontal flotando sobre patas**, y no hay otra igual en el mapa: el
 * almacén es una bóveda, el arsenal un cobertizo a un agua, el búnker una cúpula rasa. A cuarenta y
 * ocho píxeles lo que se lee es la línea del techo separada del suelo.
 *
 * Lo de dentro es un casco genérico —un bloque bajo con orugas y una óptica— y no un chasis de
 * verdad a propósito: la cochera se pega al taller que sea, así que dibujar una Nevera aquí mentiría
 * en cinco de cada seis casos. Lo que tiene que decir es «aquí duerme una máquina más».
 */
function cochera(ctx, cx, base, u, g) {
  const w = 52 * u * g
  const h = 30 * u * g
  contactShadow(ctx, cx, base + 3 * u, w * 0.6, 11 * u)

  // La rampa, primero: queda por debajo de todo lo demás.
  poly(ctx, [
    [cx - w * 0.34, base],
    [cx + w * 0.34, base],
    [cx + w * 0.26, base + 7 * u],
    [cx - w * 0.26, base + 7 * u],
  ])
  ctx.fillStyle = CONCRETE
  ctx.fill()
  ink(ctx, Math.max(1.4, 2 * u))

  // El casco aparcado: bloque bajo, dos orugas y la óptica apagada — está durmiendo.
  plate(ctx, cx - 17 * u, base - 17 * u, 34 * u, 13 * u, 2 * u, '#43617F', '#7FA6C9',
    Math.max(1.6, 2.3 * u))
  plate(ctx, cx - 19 * u, base - 6 * u, 38 * u, 6 * u, 2 * u, DARK, STEEL,
    Math.max(1.4, 2 * u))
  ctx.fillStyle = 'rgba(127,216,247,.45)'
  ctx.beginPath()
  ctx.arc(cx + 11 * u, base - 11 * u, 2.6 * u, 0, Math.PI * 2)
  ctx.fill()

  // Los cuatro postes. Los de atrás más cortos y más oscuros: es lo que da la profundidad.
  ;[[-1, 0.86, DARK], [1, 0.86, DARK], [-1, 1, STEEL], [1, 1, STEEL]].forEach(
    ([side, scale, colour], index) => {
      const px = cx + side * w * (index < 2 ? 0.38 : 0.46)
      plate(ctx, px - 2.5 * u, base - h * scale, 5 * u, h * scale, 1 * u, colour, STEEL_HI,
        Math.max(1.3, 1.9 * u))
    },
  )

  // La losa del techo, con su canto y su ligera inclinación.
  poly(ctx, [
    [cx - w * 0.56, base - h * 1.02],
    [cx + w * 0.56, base - h * 1.12],
    [cx + w * 0.56, base - h * 0.98],
    [cx - w * 0.56, base - h * 0.88],
  ])
  ctx.fillStyle = P.metal
  ctx.fill()
  ink(ctx, Math.max(1.8, 2.6 * u))
  // Franja de peligro en el canto: es obra civil, y el ocre es pintura y no luz.
  ctx.save()
  poly(ctx, [
    [cx - w * 0.56, base - h * 0.98],
    [cx + w * 0.56, base - h * 0.88 - h * 0.1],
    [cx + w * 0.56, base - h * 0.98],
    [cx - w * 0.56, base - h * 0.88],
  ])
  ctx.clip()
  stripes(ctx, cx - w * 0.56, base - h * 1.02, w * 1.12, h * 0.16, 7 * u)
  ctx.restore()

  // Un bidón y una caja al lado, que es lo que dice que aquí se trabaja.
  plate(ctx, cx + w * 0.46, base - 13 * u, 11 * u, 13 * u, 1.5 * u, P.wood, P.woodHi,
    Math.max(1.2, 1.8 * u))
}

/* ─────────────────────────────── el calefactor ─────────────────────────────── */

/**
 * Un radiador: una fila de aletas altas sobre un zócalo, con el hueco entre ellas al rojo.
 *
 * La silueta es **un peine**, con el contorno de arriba dentado, y no hay otra en el mapa: lo demás
 * alto es una sola pieza. El rojo entre aletas es lo que dice «calor» sin ningún icono.
 */
function calefactor(ctx, cx, base, u, g) {
  const w = 52 * u * g
  const h = 46 * u * g
  contactShadow(ctx, cx, base + 3 * u, w * 0.64, 11 * u)

  plate(ctx, cx - w / 2 - 4 * u, base - 11 * u, w + 8 * u, 12 * u, 2 * u, CONCRETE, CONCRETE_HI,
    Math.max(1.7, 2.5 * u))

  // La resistencia, detrás de las aletas: solo asoma por los huecos.
  plate(ctx, cx - w / 2 + 3 * u, base - h * 0.78, w - 6 * u, h * 0.78 - 11 * u, 2 * u,
    '#A8432A', '#E07A3C', Math.max(1.4, 2 * u))

  const fin = w / 8.2
  for (let i = 0; i < 5; i++) {
    const x = cx - w / 2 + i * ((w - fin) / 4)
    plate(ctx, x, base - h, fin, h - 9 * u, fin * 0.45, STEEL, STEEL_HI,
      Math.max(1.5, 2.2 * u))
  }

  // El colector que las une, con sus pernos.
  plate(ctx, cx - w / 2 - 2 * u, base - h * 0.42, w + 4 * u, 7 * u, 2 * u, DARK, STEEL,
    Math.max(1.4, 2 * u))
  bolt(ctx, cx - w * 0.3, base - h * 0.42 + 3.5 * u, 1.5 * u)
  bolt(ctx, cx + w * 0.3, base - h * 0.42 + 3.5 * u, 1.5 * u)
  stripes(ctx, cx - w / 2, base - 7 * u, w, 5 * u, 7 * u)
}

/* ─────────────────────────────── el extractor de gas ─────────────────────────────── */

/**
 * Un caballito de bombeo: caballete en A, balancín inclinado con su cabeza curva y un depósito.
 *
 * La silueta es **una barra en balancín sobre un triángulo**. La grúa también tiene brazo, pero
 * horizontal y en lo alto de una torre; este es bajo, va torcido y baja hasta el pozo.
 */
function extractor(ctx, cx, base, u, g) {
  const h = 44 * u * g
  contactShadow(ctx, cx, base + 3 * u, 36 * u, 11 * u)

  // El depósito de gas, a la derecha: una esfera con su zuncho.
  const tx = cx + 23 * u
  ctx.beginPath()
  ctx.arc(tx, base - 14 * u, 13 * u * g, 0, Math.PI * 2)
  ctx.fillStyle = P.metal
  ctx.fill()
  ink(ctx, Math.max(1.8, 2.6 * u))
  ctx.beginPath()
  ctx.arc(tx - 4 * u, base - 18 * u, 5 * u * g, 0, Math.PI * 2)
  ctx.fillStyle = P.metalHi
  ctx.fill()
  stripes(ctx, tx - 12 * u, base - 14 * u, 24 * u, 5 * u, 6 * u)

  // La boca del pozo, a la izquierda, y el tubo que va al depósito.
  plate(ctx, cx - 28 * u, base - 4 * u, 46 * u, 5 * u, 1.5 * u, DARK, STEEL,
    Math.max(1.3, 1.9 * u))
  plate(ctx, cx - 29 * u, base - 13 * u, 10 * u, 13 * u, 1.5 * u, DARK, STEEL,
    Math.max(1.5, 2.2 * u))

  // El caballete en A.
  poly(ctx, [
    [cx - 14 * u, base],
    [cx - 4 * u, base - h],
    [cx + 6 * u, base],
    [cx + 1 * u, base],
    [cx - 4 * u, base - h * 0.62],
    [cx - 9 * u, base],
  ])
  ctx.fillStyle = STEEL
  ctx.fill()
  ink(ctx, Math.max(1.6, 2.4 * u))

  // El balancín, con la cabeza curva sobre el pozo y el contrapeso al otro lado.
  ctx.save()
  ctx.translate(cx - 4 * u, base - h)
  ctx.rotate(0.24)
  plate(ctx, -20 * u, -4 * u, 38 * u * g, 8 * u, 1.5 * u, HAZARD, HAZARD_HI,
    Math.max(1.7, 2.5 * u))
  poly(ctx, [
    [-18 * u, -9 * u],
    [-27 * u, -5 * u],
    [-28 * u, 9 * u],
    [-21 * u, 12 * u],
    [-18 * u, 4 * u],
  ])
  ctx.fillStyle = HAZARD
  ctx.fill()
  ink(ctx, Math.max(1.6, 2.4 * u))
  plate(ctx, 13 * u, -6 * u, 11 * u, 14 * u, 2 * u, DARK, STEEL, Math.max(1.5, 2.2 * u))
  ctx.restore()
  bolt(ctx, cx - 4 * u, base - h, 2.2 * u)

  // El vástago, de la cabeza a la boca del pozo.
  ctx.strokeStyle = P.ink
  ctx.lineWidth = Math.max(1.2, 1.7 * u)
  ctx.beginPath()
  ctx.moveTo(cx - 26 * u, base - h + 2 * u)
  ctx.lineTo(cx - 24 * u, base - 13 * u)
  ctx.stroke()
}

/* ─────────────────────────────── la perforadora ─────────────────────────────── */

/**
 * Una torre de sondeo: un mástil fino en celosía, con la broca clavada en el suelo por el centro.
 *
 * La silueta es **una aguja alta y vertical**: la grúa tiene brazo y el caballito balancín.
 */
function perforadora(ctx, cx, base, u, g) {
  const h = 56 * u * g
  contactShadow(ctx, cx, base + 3 * u, 32 * u, 11 * u)

  plate(ctx, cx - 24 * u, base - 8 * u, 48 * u, 9 * u, 2 * u, CONCRETE, CONCRETE_HI,
    Math.max(1.7, 2.5 * u))

  // El mástil: dos patas que se cierran arriba.
  poly(ctx, [
    [cx - 17 * u, base - 8 * u],
    [cx - 4 * u, base - h],
    [cx + 4 * u, base - h],
    [cx + 17 * u, base - 8 * u],
    [cx + 10 * u, base - 8 * u],
    [cx, base - h * 0.82],
    [cx - 10 * u, base - 8 * u],
  ])
  ctx.fillStyle = STEEL
  ctx.fill()
  ink(ctx, Math.max(1.6, 2.4 * u))

  // La sarta, del remate al suelo, con el motor a media altura.
  plate(ctx, cx - 2.5 * u, base - h * 0.82, 5 * u, h * 0.82 - 4 * u, 1 * u, DARK, STEEL,
    Math.max(1.2, 1.8 * u))
  plate(ctx, cx - 8 * u, base - h * 0.56, 16 * u, 12 * u, 2 * u, HAZARD, HAZARD_HI,
    Math.max(1.6, 2.4 * u))
  plate(ctx, cx - 6 * u, base - h - 5 * u, 12 * u, 6 * u, 1.5 * u, DARK, STEEL,
    Math.max(1.4, 2 * u))

  // Lo que ya ha sacado, en un montón al lado.
  poly(ctx, [
    [cx + 16 * u, base + 1 * u],
    [cx + 25 * u, base - 12 * u * g],
    [cx + 34 * u, base + 1 * u],
  ])
  ctx.fillStyle = P.metal
  ctx.fill()
  ink(ctx, Math.max(1.4, 2 * u))
}

/* ─────────────────────────────── la pila de isótopos ─────────────────────────────── */

/**
 * La fuente de Ceniza que no mira al sol: una cápsula en pie sobre tres patas, con discos de
 * radiador y una mirilla al rojo.
 *
 * La silueta es **un huso con costillas a los dos lados**: el calefactor tiene las aletas en
 * vertical y sobre una losa, y aquí van en horizontal y levantadas del suelo.
 */
function pila(ctx, cx, base, u, g) {
  const h = 52 * u * g
  const w = 22 * u * g
  contactShadow(ctx, cx, base + 3 * u, 30 * u, 10 * u)

  // Las patas, abiertas.
  for (const side of [-1, 1, 0]) {
    plate(ctx, cx + side * 14 * u - 2.5 * u, base - 13 * u, 5 * u, side ? 14 * u : 11 * u, 1.5 * u,
      DARK, STEEL, Math.max(1.4, 2 * u))
  }

  // La cápsula, rematada en redondo.
  plate(ctx, cx - w / 2, base - h, w, h - 10 * u, w * 0.45, STEEL, STEEL_HI,
    Math.max(1.8, 2.6 * u))

  // Los discos del radiador, más anchos abajo.
  for (const [alto, ancho] of [[0.68, 38], [0.51, 44], [0.34, 50]]) {
    const span = ancho * u * g
    plate(ctx, cx - span / 2, base - h * alto, span, 5 * u, 2 * u, DARK, STEEL,
      Math.max(1.4, 2 * u))
  }

  // La mirilla: lo que sigue caliente de noche.
  ctx.beginPath()
  ctx.arc(cx, base - h * 0.84, 4.5 * u * g, 0, Math.PI * 2)
  ctx.fillStyle = '#E07A3C'
  ctx.fill()
  ink(ctx, Math.max(1.3, 1.9 * u))
  stripes(ctx, cx - w / 2, base - h * 0.24, w, 5 * u, 6 * u)
}

/* ─────────────────────────────── la nave de acopio ─────────────────────────────── */

/**
 * Una nave de techo redondo con un portón grande. La silueta es **una bóveda**, baja y ancha.
 */
function acopio(ctx, cx, base, u, g) {
  const w = 60 * u * g
  const h = 36 * u * g
  contactShadow(ctx, cx, base + 3 * u, w * 0.62, 11 * u)

  ctx.beginPath()
  ctx.moveTo(cx - w / 2, base)
  ctx.lineTo(cx - w / 2, base - h * 0.45)
  ctx.quadraticCurveTo(cx - w / 2, base - h, cx, base - h)
  ctx.quadraticCurveTo(cx + w / 2, base - h, cx + w / 2, base - h * 0.45)
  ctx.lineTo(cx + w / 2, base)
  ctx.closePath()
  ctx.fillStyle = STEEL
  ctx.fill()
  ink(ctx, Math.max(1.8, 2.6 * u))

  // Las costillas de la bóveda y el portón.
  for (const side of [-1, 1]) {
    plate(ctx, cx + side * w * 0.33 - 2 * u, base - h * 0.86, 4 * u, h * 0.86, 1.5 * u,
      DARK, STEEL, Math.max(1.3, 1.9 * u))
  }
  plate(ctx, cx - w * 0.2, base - h * 0.62, w * 0.4, h * 0.62, 2 * u, DARK, STEEL,
    Math.max(1.6, 2.4 * u))
  stripes(ctx, cx - w * 0.2, base - h * 0.62, w * 0.4, 5 * u, 6 * u)
}

/* ─────────────────────────────── el condensador ─────────────────────────────── */

/**
 * Una torre de refrigeración: ancha abajo, estrecha en la cintura y abierta arriba, con un depósito
 * de agua al pie.
 *
 * La silueta es **una torre acinturada**: las otras cosas altas son mástiles, agujas o aletas rectas,
 * y ninguna tiene los dos costados curvados hacia dentro.
 */
function condensador(ctx, cx, base, u, g) {
  const w = 40 * u * g
  const h = 48 * u * g
  const tower = cx - 7 * u
  contactShadow(ctx, cx, base + 3 * u, 36 * u, 11 * u)

  plate(ctx, cx - 30 * u, base - 6 * u, 62 * u, 7 * u, 2 * u, CONCRETE, CONCRETE_HI,
    Math.max(1.7, 2.5 * u))

  // El cuerpo, con la luz por la izquierda.
  const body = () => {
    ctx.beginPath()
    ctx.moveTo(tower - w / 2, base - 5 * u)
    ctx.quadraticCurveTo(tower - w * 0.18, base - h * 0.62, tower - w * 0.36, base - h)
    ctx.lineTo(tower + w * 0.36, base - h)
    ctx.quadraticCurveTo(tower + w * 0.18, base - h * 0.62, tower + w / 2, base - 5 * u)
    ctx.closePath()
  }
  body()
  ctx.fillStyle = STEEL
  ctx.fill()
  ctx.save()
  body()
  ctx.clip()
  ctx.fillStyle = STEEL_HI
  ctx.fillRect(tower - w / 2, base - h, w * 0.34, h)
  // La escarcha del remate, que es lo que dice que ahí arriba hace frío.
  ctx.fillStyle = '#C9DDE0'
  ctx.fillRect(tower - w / 2, base - h, w, 8 * u)
  ctx.restore()
  body()
  ink(ctx, Math.max(1.8, 2.6 * u))

  // La boca.
  ctx.beginPath()
  ctx.ellipse(tower, base - h, w * 0.36, 4 * u, 0, 0, Math.PI * 2)
  ctx.fillStyle = DARK
  ctx.fill()
  ink(ctx, Math.max(1.6, 2.4 * u))

  // El tubo y el depósito donde cae lo condensado, con su nivel a la vista.
  plate(ctx, tower + w * 0.3, base - 13 * u, cx + 20 * u - tower - w * 0.3, 5 * u, 1.5 * u,
    DARK, STEEL, Math.max(1.3, 1.9 * u))
  plate(ctx, cx + 16 * u, base - 24 * u * g, 15 * u, 24 * u * g - 4 * u, 3 * u, P.metal, P.metalHi,
    Math.max(1.6, 2.4 * u))
  plate(ctx, cx + 21 * u, base - 18 * u * g, 5 * u, 18 * u * g - 8 * u, 1.5 * u, P.water, '#6FB3C2',
    Math.max(1.1, 1.6 * u))
}

/* ─────────────────────────────── el invernadero de algas ─────────────────────────────── */

/**
 * Un bastidor de tubos de vidrio llenos de algas: tres columnas de punta redonda, de distinta
 * altura, unidas por arriba con una tubería.
 *
 * La silueta es **un peine de tubos**: es la única que se abre en varias columnas separadas, con
 * suelo y cielo entre ellas. El verde va dentro del vidrio, que es lo que cultiva.
 */
function invernadero(ctx, cx, base, u, g) {
  contactShadow(ctx, cx, base + 3 * u, 36 * u, 11 * u)
  plate(ctx, cx - 30 * u, base - 8 * u, 60 * u, 9 * u, 2 * u, CONCRETE, CONCRETE_HI,
    Math.max(1.7, 2.5 * u))

  const tubes = [[-19, 36], [0, 46], [19, 40]]
  // La tubería que los une, por detrás de las puntas.
  plate(ctx, cx - 19 * u, base - 32 * u * g, 38 * u, 4 * u, 1.5 * u, DARK, STEEL,
    Math.max(1.3, 1.9 * u))

  for (const [dx, height] of tubes) {
    const x = cx + dx * u
    const h = height * u * g
    plate(ctx, x - 6.5 * u, base - 8 * u - h, 13 * u, h, 6.5 * u, P.green, P.greenNew,
      Math.max(1.6, 2.4 * u))
    // Las burbujas, que dicen que ahí dentro hay agua.
    ctx.fillStyle = P.iceHi
    for (const [bx, by] of [[-1.5, 0.3], [2, 0.55], [-0.5, 0.75]]) {
      ctx.beginPath()
      ctx.arc(x + bx * u, base - 8 * u - h * by, 1.4 * u, 0, Math.PI * 2)
      ctx.fill()
    }
    // El casquillo del pie.
    plate(ctx, x - 8 * u, base - 12 * u, 16 * u, 6 * u, 1.5 * u, DARK, STEEL,
      Math.max(1.3, 1.9 * u))
  }
}

/* ─────────────────────────────── el módulo de vivienda ─────────────────────────────── */

/**
 * Dos cápsulas presurizadas apiladas y desplazadas, con ojos de buey y una esclusa al pie.
 *
 * La silueta es **un escalón de dos píldoras**: la nave de acopio y el almacén son una sola masa
 * apoyada en el suelo, y ninguna otra pieza tiene un piso de arriba con los extremos redondos. Las
 * ventanas en fila son lo que dice que ahí vive gente.
 */
function vivienda(ctx, cx, base, u, g) {
  contactShadow(ctx, cx, base + 3 * u, 42 * u, 12 * u)
  plate(ctx, cx - 38 * u, base - 6 * u, 76 * u, 7 * u, 2 * u, CONCRETE, CONCRETE_HI,
    Math.max(1.7, 2.5 * u))
  const h = 26 * u * g
  const floor = base - 5 * u

  const capsule = (x, y, w, windows) => {
    plate(ctx, x, y, w, h, h / 2, P.canvasMine, P.canvasMineHi, Math.max(1.8, 2.6 * u))
    for (let i = 0; i < windows; i += 1) {
      ctx.beginPath()
      ctx.arc(x + (w * (i + 1)) / (windows + 1), y + h * 0.5, 5 * u, 0, Math.PI * 2)
      ctx.fillStyle = P.iceHi
      ctx.fill()
      ink(ctx, Math.max(1.3, 1.9 * u))
    }
  }

  // La de abajo, con la de arriba montada hacia un lado.
  capsule(cx - 37 * u, floor - h, 72 * u, 3)
  capsule(cx - 22 * u, floor - 2 * h - 1 * u, 52 * u, 2)

  // La esclusa, en el extremo de abajo a la derecha.
  plate(ctx, cx + 24 * u, floor - 19 * u * g, 16 * u, 20 * u * g, 4 * u, P.metal, P.metalHi,
    Math.max(1.6, 2.4 * u))
  plate(ctx, cx + 28 * u, floor - 14 * u * g, 8 * u, 15 * u * g, 4 * u, DARK, STEEL,
    Math.max(1.1, 1.6 * u))
}

/* ─────────────────────────────── el huerto al aire libre ─────────────────────────────── */

/**
 * Tres bancales de tierra con matas, sin cubierta, y una persona trabajando entre ellos.
 *
 * La silueta es **baja y abierta**: ninguna otra pieza es un suelo en franjas, ni tiene a nadie
 * fuera sin casco. Que no haya vidrio es lo que lo separa del invernadero.
 */
function huerto(ctx, cx, base, u, g) {
  contactShadow(ctx, cx, base + 3 * u, 40 * u, 11 * u)

  for (const [y, w] of [[-30, 58], [-17, 66], [-4, 74]]) {
    plate(ctx, cx - (w / 2) * u, base + y * u, w * u, 9 * u, 3 * u, P.wood, P.woodHi,
      Math.max(1.6, 2.4 * u))
    for (let x = -w / 2 + 9; x <= w / 2 - 9; x += 13) {
      ctx.beginPath()
      ctx.arc(cx + x * u, base + y * u, 5 * u * g, 0, Math.PI * 2)
      ctx.fillStyle = P.greenNew
      ctx.fill()
      ink(ctx, Math.max(1.2, 1.8 * u))
    }
  }

  // Quien lo atiende: el cuerpo y la cabeza al descubierto.
  plate(ctx, cx + 20 * u, base - 36 * u, 10 * u, 18 * u, 4 * u, P.canvasMine, P.canvasMineHi,
    Math.max(1.5, 2.2 * u))
  ctx.beginPath()
  ctx.arc(cx + 25 * u, base - 41 * u, 5.5 * u, 0, Math.PI * 2)
  ctx.fillStyle = P.woodHi
  ctx.fill()
  ink(ctx, Math.max(1.3, 1.9 * u))
}

/* ─────────────────────────────── el puerto ─────────────────────────────── */

/**
 * Una plataforma redonda y ancha con dos brazos de amarre curvos que se abren hacia arriba. Entre
 * ellos no hay nada: las naves todavía no salen.
 *
 * La silueta es **una U sobre un disco**: ninguna otra pieza tiene dos cuernos enfrentados con el
 * hueco en medio.
 */
function puerto(ctx, cx, base, u, g) {
  const h = 56 * u * g
  contactShadow(ctx, cx, base + 3 * u, 44 * u, 13 * u)

  // El canto de la plataforma y, encima, la pista con su diana.
  const disc = (y, rx, ry, fill, width) => {
    ctx.beginPath()
    ctx.ellipse(cx, y, rx * u, ry * u, 0, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    ink(ctx, Math.max(1.2, width * u))
  }
  disc(base - 5 * u, 40, 12, CONCRETE, 2.6)
  disc(base - 10 * u, 40, 12, CONCRETE_HI, 2.6)
  disc(base - 10 * u, 24, 7, HAZARD, 1.9)
  disc(base - 10 * u, 14, 4, DARK, 1.6)

  // Los dos brazos, uno a cada lado, con la baliza en la punta.
  for (const side of [-1, 1]) {
    const x = (dx) => cx + side * dx * u
    ctx.beginPath()
    ctx.moveTo(x(36), base - 10 * u)
    ctx.quadraticCurveTo(x(42), base - h * 0.75, x(19), base - h)
    ctx.lineTo(x(15), base - h + 7 * u)
    ctx.quadraticCurveTo(x(30), base - h * 0.66, x(25), base - 10 * u)
    ctx.closePath()
    ctx.fillStyle = side < 0 ? STEEL_HI : STEEL
    ctx.fill()
    ink(ctx, Math.max(1.8, 2.6 * u))
    bolt(ctx, x(31), base - h * 0.45, 2.2 * u)

    ctx.beginPath()
    ctx.arc(x(17), base - h + 1 * u, 4.5 * u, 0, Math.PI * 2)
    ctx.fillStyle = HAZARD_HI
    ctx.fill()
    ink(ctx, Math.max(1.3, 1.9 * u))
  }
}

/** Por su clave de plano. Se registran en `buildings.js`. */
export const WORK_PAINTERS = {
  pila,
  recolector,
  grua,
  almacen,
  depuradora,
  arsenal,
  bunker,
  vigia,
  cargas,
  bateria,
  cochera,
  calefactor,
  extractor,
  perforadora,
  acopio,
  condensador,
  invernadero,
  vivienda,
  huerto_exterior: huerto,
  puerto,
}
