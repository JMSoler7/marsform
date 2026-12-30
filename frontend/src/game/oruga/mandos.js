/** Los mandos de la oruga (§21): los del nido y la descarga. */
import { MANDOS as A_PIE } from '../pilones/mandos'

export const MANDOS = [...A_PIE.slice(0, 7), ['Descarga de la oruga', 'F'], ...A_PIE.slice(7)]
