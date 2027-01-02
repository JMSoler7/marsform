/**
 * El papel de cada máquina en los combates a pie (#970): lo que hace sola y a qué alcance.
 *
 * `cada`, los segundos entre golpes; `dano`, lo que quita cada uno; `alcance`, desde dónde; `vida`, la
 * suya. Y lo propio: `frena`, los segundos que va lento a quien le da; `arrolla`, que golpea a
 * todo lo que tiene alrededor en vez de disparar; `tapa`, cuánto más la buscan los bichos.
 */
export const PAPELES = {
  raso: { cada: 0.22, dano: 4, alcance: 13, vida: 90 },
  cryo: { cada: 0.34, dano: 2.5, alcance: 13, vida: 90, frena: 0.9 },
  rodillo: { cada: 0.5, dano: 9, alcance: 3.6, vida: 110, arrolla: true },
  remachadora: { cada: 0.4, dano: 4, alcance: 11, vida: 110 },
  mortero: { cada: 0.5, dano: 4, alcance: 11, vida: 150, tapa: 0.65 },
  zumbador: { cada: 0.26, dano: 2.6, alcance: 18, vida: 80 },
}

/** Lo que llega y lo que hace la habilidad de cada una. Los radios se multiplican por `area`. */
export const HABILIDADES = {
  raso: { nombre: 'Cañonazo', lejos: 22 },
  cryo: { nombre: 'Congelar', lejos: 13, radio: 5, dura: 2.6, gigante: 1.2 },
  rodillo: { nombre: 'Embestir', dura: 0.4, corre: 26, golpe: 30, ancho: 2, radio: 4, estalla: 45 },
  remachadora: { nombre: 'Reparar', radio: 10, arregla: 0.35, cosas: 0.12 },
  mortero: { nombre: 'Barrera', lejos: 13, radio: 5, dura: 6 },
  zumbador: { nombre: 'Señuelo', radio: 10, dura: 4 },
}

/** El jugador simulado lanza las habilidades cuando valen la pena. Se llama en cada paso. */
export function lanzaSolo(J) {
  const { yo } = J
  J.escolta.forEach((m, i) => {
    if (m.down || m.hab > 0) return
    if (m.chasis === 'remachadora') {
      if ([yo, ...J.escolta].some((o) => Math.hypot(o.x - m.x, o.z - m.z) < 10 && (o.down || o.hp < o.max * 0.55))) J.lanza(i)
      return
    }
    const cerca = J.bichos.filter((b) => !b.dead && !b.dormido && Math.hypot(b.x - m.x, b.z - m.z) < 11)
    for (const b of cerca) {
      const juntos = cerca.reduce((n, o) => n + (Math.hypot(o.x - b.x, o.z - b.z) < 4.5), 0)
      if (juntos < 4 && b.k !== 2) continue
      J.lanza(i, b.x, b.z)
      return
    }
  })
}
