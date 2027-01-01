/**
 * Lo que comparten los guiones que juegan en un navegador (`*:navegador`): adelantar el reloj del
 * servidor y ganar la primera celda, que siempre es una muralla.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { juegaPaso } from './muralla-ia.mjs'

const REPO = fileURLToPath(new URL('../..', import.meta.url))

/**
 * Adelanta el reloj de las partidas y las averías tocando la base de pruebas: el servidor ya no
 * tiene ninguna puerta para hacerlo.
 */
export function adelanta(segundos) {
  enLaBase([
    'from datetime import timedelta as t',
    'from django.db.models import F',
    'from marsform.models import Averia, ConquistaJugada, Incursion, Saqueo',
    'for cual in (ConquistaJugada, Incursion, Saqueo):',
    `    cual.objects.update(iniciada_en=F('iniciada_en') - t(seconds=${segundos}))`,
    `Averia.objects.update(hasta=F('hasta') - t(seconds=${segundos}))`,
  ])
}

/** Le da a la cuenta una máquina más, con su taller lejos de la colonia. */
export function daMaquina(username, chasis) {
  enLaBase([
    'from marsform.models import BuildingBlueprint, Parcel, Planeta, Player, Soldier',
    `p = Player.objects.get(user__username='${username}')`,
    `celda = Parcel.objects.create(planeta=Planeta.de(p), x=12, y=12, owner=p, level=1, blueprint=BuildingBlueprint.objects.get(key='${chasis}'))`,
    'Soldier.objects.get_or_create(parcel=celda)',
  ])
}

/** Corre unas líneas de Python en la base de pruebas que levanta `testserver`. */
function enLaBase(lineas) {
  const orden = [
    'from django.db import connection as c',
    "c.settings_dict['NAME'] = c.creation._get_test_db_name()", ...lineas, '',
  ].join('\n')
  const hecho = spawnSync('python', ['backend/manage.py', 'shell', '-c', orden], { cwd: REPO, encoding: 'utf8' })
  assert.equal(hecho.status, 0, hecho.stderr)
}

/** Abre la ficha de la primera celda pegada a la colonia que cumpla `vale(ficha)`. Devuelve su ficha. */
export async function eligeCelda(page, pide, vale = () => true) {
  const { origin } = await pide('config/')
  for (const [dx, dy] of [[1, 1], [-1, 1], [0, 1], [1, 0], [-1, 0], [1, 2], [-1, 2], [0, 2], [0, -1], [0, 3]]) {
    const [x, y] = [origin.x + dx, origin.y + dy]
    const ficha = await pide(`parcels/briefing/?x=${x}&y=${y}`).catch(() => null)
    if (!ficha?.adjacent || ficha.parcel?.owner || !vale(ficha)) continue
    await page.evaluate(([a, b]) => window.__juego.elige(a, b), [x, y])
    await page.locator('[data-conquistar]').waitFor()
    return { ...ficha, x, y }
  }
  return assert.fail('ninguna celda pegada a la colonia')
}

/** Gana la primera celda, de muralla, jugando a saltos. */
export async function ganaLaPrimera(page, pide) {
  await eligeCelda(page, pide)
  await page.locator('.celda-tipo[data-tipo="muralla"]').waitFor()
  await page.locator('[data-conquistar]').click()
  await page.waitForFunction(() => window.__muralla)
  await page.evaluate(() => window.__muralla.parar())
  adelanta(240)
  for (let ganada = false; !ganada;) {
    ganada = await page.evaluate((ia) => {
      // eslint-disable-next-line no-new-func
      const paso = new Function(`return (${ia})`)()
      const M = window.__muralla
      for (let i = 0; i < 90 && !M.J.S.end; i++) {
        paso(M.J)
        M.avanza(1 / 30, false)
      }
      if (M.J.S.end && !M.J.S.ganada) throw new Error('la conquista se ha perdido')
      return !!M.J.S.end
    }, juegaPaso.toString())
  }
  await page.locator('.muralla').waitFor({ state: 'detached' })
}
