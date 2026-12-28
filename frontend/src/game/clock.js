/**
 * El reloj de la obra, en palabras.
 *
 * Los edificios tardan, así que por primera vez el juego tiene que decir *cuánto queda*. Y eso se
 * dice con una regla: **una sola unidad, y la que corresponda**. «1 h 12 min» es legible; «1 h 12 min
 * 40 s» pide leer tres cifras para tomar la misma decisión, y los segundos de una obra de dos horas
 * no deciden nada.
 */

/** Segundos que le quedan a la obra de esta parcela, contando desde la última sincronización. */
export function liveLeft(parcel) {
  const work = parcel?.building
  if (!work) return 0
  const since = parcel._syncedAt ? (Date.now() - parcel._syncedAt) / 1000 : 0
  return Math.max(0, Number(work.left ?? 0) - since)
}

/** Qué parte de la obra está hecha, de 0 a 1. */
export function liveProgress(parcel) {
  const total = Number(parcel?.building?.total ?? 0)
  if (!(total > 0)) return 0
  return Math.max(0, Math.min(1, 1 - liveLeft(parcel) / total))
}

/**
 * Una cuenta atrás corta: «40 s», «1:34», «29 min», «1 h 12 min», «2 d 3 h».
 *
 * Los minutos van como `min`: en mayúsculas, «29 M» parece dinero, y «37 m» parece metros.
 *
 * Entre un minuto y diez, con segundos (`m:ss`): las esperas son cortas y medio minuto se nota.
 *
 * Con dos unidades solo cuando la grande es hora o día — es donde la segunda cifra cambia la
 * decisión de «vuelvo luego» a «me espero».
 */
export function formatLeft(seconds) {
  const s = Math.max(0, Math.ceil(Number(seconds ?? 0)))
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  if (m < 10) return `${m}:${String(s % 60).padStart(2, '0')}`
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const rest = m % 60
  if (h < 24) return rest ? `${h} h ${rest} min` : `${h} h`
  const d = Math.floor(h / 24)
  const hours = h % 24
  return hours ? `${d} d ${hours} h` : `${d} d`
}

/** Segundos hasta que vuelve la primera avería de esta máquina, o `null` si no tiene. */
export function repairLeft(soldier) {
  if (!soldier?.vuelve) return null
  const since = soldier._syncedAt ? (Date.now() - soldier._syncedAt) / 1000 : 0
  return Math.max(0, Number(soldier.vuelve.segundos) - since)
}
